import { copyFile, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse as parseToml } from 'smol-toml';

/**
 * Confiança do projeto no Codex (P236.F9.T4b, decisão D24 (1)): o `init`/`update` grava, sem perguntar, a seção
 * `[projects.'<caminho>'] trust_level = "trusted"` em `~/.codex/config.toml` (ou `$CODEX_HOME/config.toml`), como grava o `CLAUDE.md`.
 *
 * Desenho de segurança (do desenho, não de pergunta):
 * - cópia de backup ao lado do config antes de gravar (`config.toml.seedgrid-ai-<AAAAMMDDHHMMSS>[-n].bak`; nunca sobrescreve outra);
 * - idempotente; o resto do arquivo fica byte a byte igual (só se acrescenta ao fim, com o fim de linha do arquivo);
 * - o TOML é validado com `smol-toml` antes (arquivo inválido: não toca) e depois (o novo texto tem de ter só a seção a mais; senão não grava);
 * - nunca sobrepõe confiança existente: projeto já `trusted` = `present`; `untrusted` ou outro valor = `skipped` com aviso;
 * - a seção leva um comentário do toolkit (`# seedgrid-ai:codex-trust`); o `remove` tira só o par comentário + seção idêntico ao que o toolkit gravou;
 * - sem a pasta do Codex não cria nada e só avisa;
 * - caminho com aspas simples não cabe em string literal TOML: não grava (aviso).
 * Travas de teste: `SEEDGRID_AI_SKIP_CODEX_TRUST=1` (definida em `tests/helpers.ts`, como a `SEEDGRID_AI_SKIP_MCP`) desliga a gravação e a remoção; segunda camada: dentro do `node --test` (`NODE_TEST_CONTEXT`) e sem `CODEX_HOME` o config REAL do usuário nunca é tocado.
 * O arquivo é lido como UTF-8 estrito (BOM preservado): bytes inválidos recusam com aviso, para nunca regravar um config alterado.
 * A confiança dos HOOKS (o `/hooks` do Codex) NÃO é gravada: ver `LIMITE_HOOKS`.
 */
export const MARCA_CONFIANCA = '# seedgrid-ai:codex-trust (gravado pelo seedgrid-ai; o remove tira só esta seção)';

/** O que se sabe (binário do Codex 0.179.0, só leitura) e o que não se provou sobre a confiança dos hooks. */
export const LIMITE_HOOKS =
  'Hooks do Codex: o Codex persiste a confiança de cada hook em `[hooks.state."<chave>"]` do config.toml (campos `enabled`, `trusted_hash`, `trusted_content_hash`), ' +
  'mas o formato da chave e o algoritmo do hash não são públicos; o init não grava isso. Rode `/hooks` no Codex e confie nos hooks do SeedGrid (ou o dono decide o plano próprio do Codex).';

export interface CodexTrustResult {
  file: string;
  status: 'added' | 'present' | 'skipped';
  reason: string;
  backup?: string;
}

export interface CodexTrustOptions {
  env?: NodeJS.ProcessEnv;
  /** Relógio dos testes (nome da cópia). */
  now?: () => Date;
}

export function codexHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CODEX_HOME && env.CODEX_HOME.trim() ? path.resolve(env.CODEX_HOME) : path.join(os.homedir(), '.codex');
}

const norm = (p: string): string => {
  const n = p.replace(/\//g, '\\').replace(/\\+$/, '');
  return process.platform === 'win32' ? n.toLowerCase() : n.replace(/\\/g, '/');
};
const caminhoDoProjeto = (projectRoot: string): string => path.resolve(projectRoot).replace(/[\\/]+$/, '');

/** Lê o config como UTF-8 estrito, sem tirar o BOM; null se há bytes inválidos (regravar os alteraria). */
async function lerEstrito(p: string): Promise<string | null> {
  const bytes = await readFile(p);
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return null; }
}

async function existe(p: string): Promise<boolean> {
  try { await stat(p); return true; } catch { return false; }
}

/** Seção que o toolkit grava (sem fim de linha final). */
function secao(caminho: string, eol: string): string {
  return [MARCA_CONFIANCA, `[projects.'${caminho}']`, 'trust_level = "trusted"'].join(eol);
}

type Tabela = Record<string, unknown>;
/** Igualdade estrutural independente do prototipo dos objetos que o smol-toml devolve. */
const iguais = (a: unknown, b: unknown): boolean => isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
function projetos(texto: string): { ok: true; projects: Tabela; todo: Tabela } | { ok: false; erro: string } {
  try {
    const todo = parseToml(texto) as Tabela;
    const p = todo.projects;
    return { ok: true, projects: p && typeof p === 'object' && !Array.isArray(p) ? (p as Tabela) : {}, todo };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}
const achar = (projects: Tabela, caminho: string): { chave: string; valor: unknown } | null => {
  const alvo = norm(caminho);
  for (const [k, v] of Object.entries(projects)) if (norm(k) === alvo) return { chave: k, valor: v };
  return null;
};

function destino(env: NodeJS.ProcessEnv): { home: string; file: string } | { skip: string } {
  if (env.SEEDGRID_AI_SKIP_CODEX_TRUST === '1') return { skip: 'SEEDGRID_AI_SKIP_CODEX_TRUST=1: a confiança do projeto no Codex não é gravada (testes e CI)' };
  if (!env.CODEX_HOME?.trim() && process.env.NODE_TEST_CONTEXT) return { skip: 'dentro do node --test sem CODEX_HOME: o config real do Codex não é tocado' };
  const home = codexHome(env);
  return { home, file: path.join(home, 'config.toml') };
}

const stamp = (d: Date): string => d.toISOString().replace(/\D/g, '').slice(0, 14);

/** Nome livre da cópia: nunca sobrescreve outra (mesmo segundo: acrescenta -2, -3...). */
async function nomeDaCopia(home: string, agora: Date): Promise<string> {
  const base = path.join(home, `config.toml.seedgrid-ai-${stamp(agora)}`);
  for (let n = 1; ; n++) {
    const c = n === 1 ? `${base}.bak` : `${base}-${n}.bak`;
    if (!(await existe(c))) return c;
  }
}

/** Grava a confiança do projeto no Codex (só quando o alvo `codex` está instalado). */
export async function setupCodexTrust(projectRoot: string, targets: readonly string[], opts: CodexTrustOptions = {}): Promise<CodexTrustResult | null> {
  if (!targets.includes('codex')) return null;
  const env = opts.env ?? process.env;
  const d = destino(env);
  const rotulo = '~/.codex/config.toml';
  if ('skip' in d) return { file: rotulo, status: 'skipped', reason: d.skip };
  const { home, file } = d;
  if (!(await existe(home))) return { file, status: 'skipped', reason: `a pasta do Codex (${home}) não existe; nada foi criado. ${LIMITE_HOOKS}` };
  const caminho = caminhoDoProjeto(projectRoot);
  if (caminho.includes("'")) return { file, status: 'skipped', reason: 'o caminho do projeto tem aspas simples e não cabe em string literal TOML; marque o projeto como confiável pelo Codex' };

  let raw = '';
  const jaExiste = await existe(file);
  if (jaExiste) {
    const lido = await lerEstrito(file);
    if (lido === null) return { file, status: 'skipped', reason: 'config.toml tem bytes que não são UTF-8 válido; não alterado' };
    raw = lido;
  }
  const antes = projetos(raw);
  if (!antes.ok) return { file, status: 'skipped', reason: `config.toml inválido (${antes.erro}); não alterado` };
  const achado = achar(antes.projects, caminho);
  if (achado) {
    const nivel = (achado.valor as Tabela | undefined)?.trust_level;
    if (nivel === 'trusted') return { file, status: 'present', reason: `o projeto já é confiável no Codex. ${LIMITE_HOOKS}` };
    return { file, status: 'skipped', reason: `o projeto está no config do Codex com trust_level = ${JSON.stringify(nivel ?? null)}; não sobreposto. Mude por conta própria se quiser` };
  }

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const prefixo = raw.length === 0 ? '' : eol; // sempre um fim de linha antes do bloco: o remove tira exatamente ele
  const novo = raw + prefixo + secao(caminho, eol) + eol;
  const depois = projetos(novo);
  const esperado = { ...antes.todo, projects: { ...antes.projects, [caminho]: { trust_level: 'trusted' } } };
  if (!depois.ok || !iguais(depois.todo, esperado)) {
    return { file, status: 'skipped', reason: 'a seção nova alteraria o significado do config.toml; não alterado' };
  }
  let backup: string | undefined;
  if (jaExiste) {
    backup = await nomeDaCopia(home, (opts.now ?? (() => new Date()))());
    await copyFile(file, backup);
  }
  await writeFile(file, novo);
  return { file, status: 'added', reason: `projeto marcado como confiável no Codex (cópia: ${backup ?? 'arquivo novo, sem cópia'}). ${LIMITE_HOOKS}`, ...(backup ? { backup } : {}) };
}

/** Tira só a seção que o toolkit gravou para este projeto (comentário + seção idênticos). null = nada a fazer. */
export async function removeCodexTrust(projectRoot: string, opts: CodexTrustOptions = {}): Promise<CodexTrustResult | null> {
  const env = opts.env ?? process.env;
  const d = destino(env);
  if ('skip' in d) return null;
  const { home, file } = d;
  let raw: string;
  try {
    const lido = await lerEstrito(file);
    if (lido === null) return { file, status: 'skipped', reason: 'config.toml tem bytes que não são UTF-8 válido; não alterado' };
    raw = lido;
  } catch { return null; }
  const caminho = caminhoDoProjeto(projectRoot);
  if (!raw.includes(MARCA_CONFIANCA)) return null;
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const bloco = secao(caminho, eol) + eol;
  const i = raw.indexOf(bloco);
  if (i < 0) return null;
  const antes = projetos(raw);
  if (!antes.ok) return { file, status: 'skipped', reason: 'config.toml inválido; não alterado' };
  // tira o bloco e o fim de linha que o toolkit pôs antes dele (o arquivo volta byte a byte ao que era)
  let ini = i;
  if (i > 0) {
    if (!raw.slice(0, i).endsWith(eol)) return { file, status: 'skipped', reason: 'a seção não está no formato gravado pelo toolkit; não alterado' };
    ini = i - eol.length;
  }
  const novo = raw.slice(0, ini) + raw.slice(i + bloco.length);
  const depois = projetos(novo);
  const { [caminho]: _tirado, ...resto } = antes.projects;
  const todoEsperado: Tabela = { ...antes.todo };
  if (Object.keys(resto).length) todoEsperado.projects = resto; else delete todoEsperado.projects;
  // sobrou um `[projects]` vazio declarado pelo dono: `projects: {}` tambem e o resultado certo
  const todoVazio: Tabela = { ...antes.todo, projects: {} };
  if (!depois.ok || !(iguais(depois.todo, todoEsperado) || (Object.keys(resto).length === 0 && iguais(depois.todo, todoVazio)))) return { file, status: 'skipped', reason: 'a remoção alteraria o significado do config.toml; não alterado' };
  const backup = await nomeDaCopia(home, (opts.now ?? (() => new Date()))());
  await copyFile(file, backup);
  await writeFile(file, novo);
  return { file, status: 'added', reason: `confiança do projeto gravada pelo seedgrid-ai removida do Codex (cópia: ${backup})`, backup };
}
