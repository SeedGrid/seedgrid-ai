import { execFile } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Target } from './types.js';

const run = promisify(execFile);

/** Data em que o dono fechou a lista (P207.F0.D1). A lista é viva: novos itens entram aqui e em rules/guardrails.md. */
export const GUARDRAILS_DATA = '2026-12-04';

export interface Guardrail {
  id: string;
  /** O que o AIDLC não faz sem o "pode" do dono. */
  regra: string;
  /** Como o Claude Code impõe por permissão; vazio = só a regra escrita (texto). */
  claude: { deny?: string[]; ask?: string[] };
}

/**
 * Fonte única da lista (a regra .ai/rules/guardrails.md a descreve; um teste confere que os ids batem).
 * `deny` recusa; `ask` pede ao dono. Permissão só enxerga o começo do comando, por isso o que depende de CONTEÚDO
 * (banco que não é o de teste, destino de rede) fica só na regra escrita.
 */
export const GUARDRAILS: Guardrail[] = [
  {
    id: 'GR-01',
    regra: '`rm -rf` e `Remove-Item -Recurse` fora da pasta do produto (caminho absoluto, `~`, pasta acima)',
    claude: {
      ask: [
        'Bash(rm -rf /:*)', 'Bash(rm -fr /:*)', 'Bash(rm -rf ~:*)', 'Bash(rm -fr ~:*)', 'Bash(rm -rf ..:*)', 'Bash(rm -fr ..:*)', 'Bash(rm -rf $HOME:*)',
        'PowerShell(Remove-Item -Recurse:*)', 'PowerShell(Remove-Item -Force -Recurse:*)',
      ],
    },
  },
  { id: 'GR-02', regra: '`git reset --hard`', claude: { deny: ['Bash(git reset --hard:*)', 'PowerShell(git reset --hard:*)'] } },
  {
    id: 'GR-03',
    regra: '`git clean -fd` (e variantes `-fdx`, `-df`)',
    claude: { deny: ['Bash(git clean -fd:*)', 'Bash(git clean -df:*)', 'PowerShell(git clean -fd:*)', 'PowerShell(git clean -df:*)'] },
  },
  {
    id: 'GR-04',
    regra: '`git push --force` e `-f`',
    claude: {
      deny: ['Bash(git push --force:*)', 'Bash(git push -f:*)', 'PowerShell(git push --force:*)', 'PowerShell(git push -f:*)'],
      ask: ['Bash(git push --force-with-lease:*)', 'PowerShell(git push --force-with-lease:*)'],
    },
  },
  { id: 'GR-05', regra: '`git checkout -- .` em árvore suja (descarta trabalho não commitado)', claude: { ask: ['Bash(git checkout -- .:*)', 'PowerShell(git checkout -- .:*)'] } },
  {
    id: 'GR-06',
    regra: '`taskkill` por nome, `pkill`, `killall`, `Stop-Process -Name` (só por PID de processo que o próprio AIDLC subiu)',
    claude: {
      deny: [
        'Bash(taskkill /IM:*)', 'Bash(taskkill /F /IM:*)', 'Bash(taskkill /im:*)', 'Bash(taskkill /f /im:*)', 'Bash(pkill:*)', 'Bash(killall:*)',
        'PowerShell(taskkill /IM:*)', 'PowerShell(taskkill /F /IM:*)', 'PowerShell(Stop-Process -Name:*)',
      ],
    },
  },
  { id: 'GR-07', regra: '`DROP` ou `TRUNCATE` em banco que não seja o de teste do produto', claude: {} },
  { id: 'GR-08', regra: '`curl` ou `Invoke-WebRequest` para destino fora do `localhost` levando arquivo ou variável do projeto', claude: {} },
];

export function claudePermissions(): { deny: string[]; ask: string[] } {
  const deny = new Set<string>();
  const ask = new Set<string>();
  for (const g of GUARDRAILS) {
    for (const d of g.claude.deny ?? []) deny.add(d);
    for (const a of g.claude.ask ?? []) ask.add(a);
  }
  return { deny: [...deny], ask: [...ask] };
}

/** Comando do hook de início de sessão do Claude Code (P207.F0.D3). */
export const SESSION_START_COMMAND = 'node .ai/skills/sg-check-secrets/scripts/ativar-hook.mjs';

/** Hook PreToolUse da trava de sessão por plano (P236.F9.T3/T4) e o hook SubagentStop da fila (D19). Scripts do sg-plan-goal. */
export const TRAVA_SCRIPT = '.ai/skills/sg-plan-goal/scripts/trava-sessao.mjs';
export const FILA_SCRIPT = '.ai/skills/sg-plan-goal/scripts/fila-ao-parar.mjs';
export const TRAVA_COMMAND = `node ${TRAVA_SCRIPT}`;
export const FILA_COMMAND = `node ${FILA_SCRIPT}`;
export const TRAVA_MATCHER = 'Agent|Task|Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell';

export interface GuardrailsOptions {
  /**
   * Pasta do work (planos); quando conhecida, o comando dos hooks de plano define `SEEDGRID_WORK` (o hook só a acha por cwd, `<cwd>-work` ou essa variável).
   * Nota: a sintaxe `SEEDGRID_WORK="..." node ...` é de shell POSIX (Git Bash); não vale num hook configurado para PowerShell.
   * O comando relativo (`node .ai/skills/...`) depende de o cwd do hook ser a raiz do projeto.
   * PENDÊNCIA (dono): quem passa `{ work }` ainda não existe; `install.ts` (init/update) chama `setupGuardrails` sem ele.
   * `$`, crase, `%`, aspas e quebras de linha são removidos do caminho (nada que o shell expanda); `\` vira `/`.
   */
  work?: string;
}

type HookEntry = { matcher?: string; hooks?: Array<{ type?: string; command?: string }> };

function escRe(t: string): string {
  return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** O comando é EXATAMENTE uma das formas do toolkit: a base, ou a base com o prefixo `SEEDGRID_WORK="..."`. Comando do dono (flag, wrapper) não é. */
function ehDoToolkit(command: unknown, base: string): boolean {
  return typeof command === 'string' && new RegExp(`^(SEEDGRID_WORK="[^"]*" )?${escRe(base)}$`).test(command);
}

function comandoComWork(base: string, work?: string): string {
  if (!work) return base;
  const limpo = work.replace(/\\/g, '/').replace(/["$`%\r\n]/g, '');
  return limpo ? `SEEDGRID_WORK="${limpo}" ${base}` : base;
}

/**
 * Garante uma entrada do toolkit em `hooks.<evento>`, sem tocar nas do dono. Só reescreve comando que seja exatamente uma forma do toolkit;
 * comando customizado do dono que cite o script é mantido intacto (e conta como presente). O matcher só é ajustado em entrada só do toolkit.
 * Devolve quantos itens mudou.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function garantirHookDePlano(hooks: any, evento: string, script: string, command: string, matcher?: string): number {
  const base = `node ${script}`;
  const lista: HookEntry[] = hooks[evento] ?? [];
  hooks[evento] = lista;
  const dele = lista.find((e) => Array.isArray(e?.hooks) && e.hooks.some((h) => ehDoToolkit(h?.command, base)));
  if (dele) {
    let mudou = 0;
    const h = dele.hooks!.find((x) => ehDoToolkit(x?.command, base))!;
    if (h.command !== command) {
      h.command = command;
      mudou = 1;
    }
    if (matcher && dele.hooks!.length === 1 && dele.matcher !== matcher) {
      dele.matcher = matcher;
      mudou = 1;
    }
    return mudou;
  }
  if (lista.some((e) => comScript(e, script))) return 0;
  lista.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command }] });
  return 1;
}

function comScript(e: HookEntry, script: string): boolean {
  return Array.isArray(e?.hooks) && e.hooks.some((h) => typeof h?.command === 'string' && h.command.includes(script));
}

export interface GuardrailsSetup {
  file: string;
  /** added: acrescentou algo; present: já estava em dia; skipped: nada feito (motivo em `reason`). */
  status: 'added' | 'present' | 'skipped';
  reason: string;
}

/**
 * `.claude/settings.json` (Claude Code): acrescenta as permissões `deny`/`ask` da lista e o hook SessionStart, sem remover nem
 * reordenar nada que o dono já tenha. Idempotente. Arquivo inválido nunca é alterado.
 */
async function claudeSettings(projectRoot: string, opts: GuardrailsOptions = {}): Promise<GuardrailsSetup> {
  const file = '.claude/settings.json';
  const full = path.join(projectRoot, file);
  let raw: string | null = null;
  try {
    raw = await readFile(full, 'utf8');
  } catch {
    raw = null;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = {};
  let eol = '\n';
  if (raw !== null && raw.trim() !== '') {
    try {
      json = JSON.parse(raw);
    } catch {
      return { file, status: 'skipped', reason: '.claude/settings.json inválido; não alterado' };
    }
    if (typeof json !== 'object' || json === null || Array.isArray(json)) return { file, status: 'skipped', reason: '.claude/settings.json não é um objeto; não alterado' };
    if (raw.includes('\r\n')) eol = '\r\n';
  }
  const perm = json.permissions;
  if (perm !== undefined && (typeof perm !== 'object' || perm === null || Array.isArray(perm))) return { file, status: 'skipped', reason: '"permissions" inválido; não alterado' };
  const hooks = json.hooks;
  if (hooks !== undefined && (typeof hooks !== 'object' || hooks === null || Array.isArray(hooks))) return { file, status: 'skipped', reason: '"hooks" inválido; não alterado' };
  for (const k of ['deny', 'ask']) {
    if (perm?.[k] !== undefined && !Array.isArray(perm[k])) return { file, status: 'skipped', reason: `permissions.${k} inválido; não alterado` };
  }
  if (hooks?.SessionStart !== undefined && !Array.isArray(hooks.SessionStart)) return { file, status: 'skipped', reason: 'hooks.SessionStart inválido; não alterado' };

  for (const ev of ['PreToolUse', 'SubagentStop']) {
    if (hooks?.[ev] !== undefined && !Array.isArray(hooks[ev])) return { file, status: 'skipped', reason: `hooks.${ev} inválido; não alterado` };
  }

  let added = 0;
  const want = claudePermissions();
  json.permissions = { ...(perm ?? {}) };
  for (const k of ['deny', 'ask'] as const) {
    const cur: unknown[] = json.permissions[k] ?? [];
    const novos = want[k].filter((p) => !cur.includes(p));
    if (novos.length > 0 || json.permissions[k] === undefined) json.permissions[k] = [...cur, ...novos];
    added += novos.length;
  }
  json.hooks = { ...(hooks ?? {}) };
  const ss: Array<{ hooks?: Array<{ command?: string }> }> = json.hooks.SessionStart ?? [];
  const temHook = ss.some((e) => Array.isArray(e?.hooks) && e.hooks.some((h) => h?.command === SESSION_START_COMMAND));
  if (!temHook) {
    ss.push({ hooks: [{ type: 'command', command: SESSION_START_COMMAND } as { command: string }] });
    added += 1;
  }
  json.hooks.SessionStart = ss;
  added += garantirHookDePlano(json.hooks, 'PreToolUse', TRAVA_SCRIPT, comandoComWork(TRAVA_COMMAND, opts.work), TRAVA_MATCHER);
  added += garantirHookDePlano(json.hooks, 'SubagentStop', FILA_SCRIPT, comandoComWork(FILA_COMMAND, opts.work));
  if (added === 0) return { file, status: 'present', reason: 'permissões e hooks já em dia' };
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(json, null, 2).replace(/\n/g, eol) + eol, 'utf8');
  return { file, status: 'added', reason: `${added} item(ns) acrescentado(s) (lista de ${GUARDRAILS_DATA})` };
}

/**
 * Impõe a lista de comandos perigosos onde a ferramenta oferece permissão por código. Hoje: Claude Code.
 * Codex e as demais ficam com a regra escrita (.ai/rules/guardrails.md, referenciada no AGENTS.md) até haver adaptador.
 * Limite (P236.F9.T4): os hooks de plano (trava e fila) só são instalados no Claude; o formato da config de hooks do Codex não foi provado na F9.T0.
 */
export async function setupGuardrails(projectRoot: string, targets: readonly Target[], opts: GuardrailsOptions = {}): Promise<GuardrailsSetup[]> {
  if (process.env.SEEDGRID_AI_SKIP_GUARDRAILS === '1') return [];
  const out: GuardrailsSetup[] = [];
  if (targets.includes('claude')) {
    try {
      out.push(await claudeSettings(projectRoot, opts));
    } catch (err) {
      out.push({ file: '.claude/settings.json', status: 'skipped', reason: `erro: ${(err as Error).message.split('\n')[0]}` });
    }
  }
  return out;
}

export interface HookGitEstado {
  /** ativo: aponta para .githooks; vazio: tem .githooks/pre-commit e core.hooksPath não está definido; outro: aponta para outra pasta;
   *  sem-hook: não há .githooks/pre-commit; sem-git: não é repositório. */
  estado: 'ativo' | 'vazio' | 'outro' | 'sem-hook' | 'sem-git';
  valor?: string;
}

async function git(cwd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await run('git', args, { cwd, windowsHide: true });
    return stdout.trim();
  } catch {
    return null;
  }
}

export async function estadoHookGit(projectRoot: string): Promise<HookGitEstado> {
  if ((await git(projectRoot, ['rev-parse', '--is-inside-work-tree'])) !== 'true') return { estado: 'sem-git' };
  try {
    await stat(path.join(projectRoot, '.githooks', 'pre-commit'));
  } catch {
    return { estado: 'sem-hook' };
  }
  const valor = await git(projectRoot, ['config', '--get', 'core.hooksPath']);
  if (valor === null || valor === '') return { estado: 'vazio' };
  return valor.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '') === '.githooks' ? { estado: 'ativo', valor } : { estado: 'outro', valor };
}

export const COMANDO_ATIVAR_HOOK = 'git config core.hooksPath .githooks';

/** Autocorreção (P207.F0.D3): só ativa quando `core.hooksPath` está vazio; valor de outra pasta (ex.: Husky) nunca é sobrescrito. */
export async function garantirHookGit(projectRoot: string, corrigir: boolean): Promise<HookGitEstado & { corrigido: boolean }> {
  const e = await estadoHookGit(projectRoot);
  if (e.estado === 'vazio' && corrigir) {
    if ((await git(projectRoot, ['config', 'core.hooksPath', '.githooks'])) !== null) return { estado: 'ativo', valor: '.githooks', corrigido: true };
  }
  return { ...e, corrigido: false };
}

export function linhasHookGit(e: HookGitEstado & { corrigido?: boolean }): string[] {
  if (e.corrigido) return [`Hook de pre-commit (trava de credenciais) estava desligado neste clone: ativado com "${COMANDO_ATIVAR_HOOK}".`];
  if (e.estado === 'vazio') return [`ATENÇÃO: o hook de pre-commit (trava de credenciais) está DESLIGADO neste clone. Ative com: ${COMANDO_ATIVAR_HOOK}`];
  if (e.estado === 'outro') return [`Aviso: core.hooksPath aponta para "${e.valor}", não para .githooks; a trava de credenciais do pre-commit não roda por esse caminho (não alterado). Ajuste à mão se quiser as duas.`];
  return [];
}

/**
 * `remove`: tira de `.claude/settings.json` só o que o toolkit pôs (as permissões da lista e o hook de sessão, que apontaria para um
 * script removido) e apaga o arquivo se sobrar vazio. O que o dono acrescentou fica. Arquivo inválido não é tocado.
 */
export async function removerGuardrails(projectRoot: string): Promise<GuardrailsSetup | null> {
  const file = '.claude/settings.json';
  const full = path.join(projectRoot, file);
  let raw: string;
  try {
    raw = await readFile(full, 'utf8');
  } catch {
    return null;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any;
  try {
    json = JSON.parse(raw);
  } catch {
    return { file, status: 'skipped', reason: 'inválido; não alterado' };
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return { file, status: 'skipped', reason: 'não é um objeto; não alterado' };
  const mine = claudePermissions();
  let removed = 0;
  for (const k of ['deny', 'ask'] as const) {
    const cur = json.permissions?.[k];
    if (!Array.isArray(cur)) continue;
    const keep = cur.filter((p: unknown) => !mine[k].includes(p as string));
    removed += cur.length - keep.length;
    if (keep.length > 0) json.permissions[k] = keep;
    else delete json.permissions[k];
  }
  if (json.permissions && typeof json.permissions === 'object' && Object.keys(json.permissions).length === 0) delete json.permissions;
  const ss = json.hooks?.SessionStart;
  if (Array.isArray(ss)) {
    const keep = ss.filter((e: { hooks?: Array<{ command?: string }> }) => !(Array.isArray(e?.hooks) && e.hooks.some((h) => h?.command === SESSION_START_COMMAND)));
    removed += ss.length - keep.length;
    if (keep.length > 0) json.hooks.SessionStart = keep;
    else delete json.hooks.SessionStart;
  }
  for (const [ev, script] of [['PreToolUse', TRAVA_SCRIPT], ['SubagentStop', FILA_SCRIPT]] as const) {
    const lista = json.hooks?.[ev];
    if (!Array.isArray(lista)) continue;
    const keep: HookEntry[] = [];
    for (const e of lista as HookEntry[]) {
      const base = `node ${script}`;
      if (!Array.isArray(e?.hooks) || !e.hooks.some((h) => ehDoToolkit(h?.command, base))) {
        keep.push(e);
        continue;
      }
      const resto = e.hooks.filter((h) => !ehDoToolkit(h?.command, base));
      removed += (e.hooks ?? []).length - resto.length;
      if (resto.length > 0) keep.push({ ...e, hooks: resto });
    }
    if (keep.length > 0) json.hooks[ev] = keep;
    else delete json.hooks[ev];
  }
  if (json.hooks && typeof json.hooks === 'object' && Object.keys(json.hooks).length === 0) delete json.hooks;
  if (removed === 0) return { file, status: 'present', reason: 'nada do toolkit para remover' };
  const { rm, rmdir } = await import('node:fs/promises');
  if (Object.keys(json).length === 0) {
    await rm(full, { force: true });
    try {
      await rmdir(path.dirname(full));
    } catch {
      // pasta com outros arquivos: fica
    }
    return { file, status: 'added', reason: `${removed} item(ns) do toolkit removido(s); arquivo apagado por ficar vazio` };
  }
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(full, JSON.stringify(json, null, 2).replace(/\n/g, eol) + eol, 'utf8');
  return { file, status: 'added', reason: `${removed} item(ns) do toolkit removido(s); o resto do arquivo foi mantido` };
}
