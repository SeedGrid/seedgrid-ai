#!/usr/bin/env node
// trava-sessao.mjs - hook PreToolUse da trava de sessao (P236.F9.T3; decisoes D14 (e), D16).
//
// Uma sessao de coordenacao por plano: a sessao fica presa ao primeiro plano em que AGE (o primeiro Agent com marca `P<n>.` ou a primeira
// escrita no arquivo do plano a registra em `sessoes-coordenacao`, via sessao-plano.mjs). Depois disso o hook PARA e avisa quando ela tenta
// agir em OUTRO plano: Agent com marca de outro plano; Write/Edit/MultiEdit no arquivo de outro plano (work: `planos/`; host: `docs/ai/plans/`);
// Bash com `gerar-indice.mjs --proximo` (plano novo). Ler/analisar qualquer plano passa. A sessao "geral" (scripts/sessoes-gerais.json) passa.
//
// Entrada (stdin, JSON; formato da evidencia da F9.T0): session_id, cwd, tool_name, tool_input (Agent: description, subagent_type;
// Write/Edit: file_path; Bash: command). Saida (stdout, exit 0): so quando para, `hookSpecificOutput` com `hookEventName: "PreToolUse"`,
// `permissionDecision` ("ask" no Claude, "deny" no Codex ou com --deny) e `permissionDecisionReason`. Sem saida = deixa passar.
// Erro interno NUNCA bloqueia: avisa em stderr e deixa passar.
//
// Uso:
//   node trava-sessao.mjs               Claude (ask)
//   node trava-sessao.mjs --codex       Codex (so deny; mensagem "peca a liberacao ao dono")
//   node trava-sessao.mjs --deny        Claude, mas com deny
//   node trava-sessao.mjs --liberar     (ou SEEDGRID_LIBERAR_SESSAO=1) o dono liberou: grava `sessoes-liberadas` e deixa passar
//   node trava-sessao.mjs --apos        para PostToolUse: se a ferramenta rodou onde a trava pararia (o dono aprovou o `ask`), grava a liberacao; nunca bloqueia
// Pastas de planos procuradas: cwd, a raiz do arquivo alvo, SEEDGRID_WORK, `<cwd>-work`.
// Plano = `<raiz>/planos/**.md` so se a raiz tem `scripts/gerar-indice.mjs` (work), ou `<raiz>/docs/ai/plans/**.md` (host); `src/planos/x.md` nao e plano.
// `--proximo` so conta como comando `node ... gerar-indice.mjs ... --proximo` (Bash ou PowerShell); grep/git commit -m "..." nao param.
//
// ATENCAO sobre o `--apos`: ele grava a liberacao sempre que a ferramenta rodou onde a trava pararia, inclusive quando o `ask` foi aprovado
// automaticamente (modo auto, bypassPermissions) e nao pelo dono. Por isso fica INERTE (nao instalado) ate decisao do dono.
//
// LIMITES (por desenho ou nao provados):
//  - Bash/PowerShell que escrevem no plano com `>`, `tee` ou `sed -i` passam (falha aberta, por desenho): so Write/Edit/MultiEdit/NotebookEdit, Agent e --proximo sao vigiados.
//  - O Codex edita por `apply_patch` (sem `file_path`) e nao tem Agent: a cobertura no Codex NAO esta provada.
//  - O `session_id` do hook ser igual ao nome do transcrito do custo nao foi provado.
// Sem dependencia de pacote.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { acharPlanosDaSessao, caminhoGerais, ehSessaoGeral, lerSessoes, liberacoesDaSessao, liberarSessao, pastasDePlanos, registrarSessao } from './sessao-plano.mjs';

const FERRAMENTAS_ESCRITA = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const FERRAMENTAS_AGENTE = ['Agent', 'Task'];
const norm = (p) => String(p).replace(/\\/g, '/');
const RE_PLANO_HOST = /^(.*)\/docs\/ai\/plans\/(?!arquivo\/).+\.md$/;
const RE_PLANO_WORK = /^(.*)\/planos\/(?!arquivo\/).+\.md$/;

/** Raiz do repositorio se `arquivo` e um plano: host = `<raiz>/docs/ai/plans/**.md`; work = `<raiz>/planos/**.md` SO se a raiz tem `scripts/gerar-indice.mjs` (senao `src/planos/x.md` de um produto seria tomado por plano). Senao null. */
export function raizDoPlano(arquivo) {
  const a = norm(arquivo);
  const h = RE_PLANO_HOST.exec(a);
  if (h) return h[1];
  const w = RE_PLANO_WORK.exec(a);
  if (w && existsSync(join(w[1], 'scripts', 'gerar-indice.mjs'))) return w[1];
  return null;
}
const RE_ARQUIVADO = /\/(?:planos|docs\/ai\/plans)\/arquivo\//;
// ancorado no comando real: `node [--flags] <caminho>/gerar-indice.mjs ... --proximo` no inicio ou depois de && ; ||  (grep/git commit -m "..." nao casam)
const RE_PROXIMO = /(?:^|&&|;|\|\|)\s*(?:\S*[\\/])?node(?:\.exe)?\s+(?:--\S+\s+)*["']?(?:\S*[\\/])?gerar-indice\.mjs["']?(?:\s[^\n;&|]*)?\s--proximo\b/;

/** Raizes onde procurar planos (work e host), sem repetir. */
export function raizesDe(cwd, alvo, env = process.env) {
  const l = [];
  const add = (r) => { if (r && !l.includes(r)) l.push(r); };
  add(resolve(cwd));
  if (alvo) { const r = raizDoPlano(alvo); if (r) add(resolve(r)); }
  if (env.SEEDGRID_WORK) add(resolve(env.SEEDGRID_WORK));
  add(`${resolve(cwd)}-work`);
  return l.filter((r) => existsSync(r));
}

/** `numero:` do cabecalho; senao o numero do nome do arquivo (`P236-...`); null se nao achar. */
export function numeroDoPlano(arquivo, texto) {
  const cab = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(texto ?? '');
  const m = cab ? /^numero:\s*(\d+)\s*$/m.exec(cab[1]) : null;
  if (m) return Number(m[1]);
  const f = /^P?(\d+)-/.exec(basename(arquivo));
  return f ? Number(f[1]) : null;
}

function mdsDe(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== 'arquivo') mdsDe(join(dir, e.name), out); }
    else if (e.name.endsWith('.md')) out.push(join(dir, e.name));
  }
  return out;
}

/** Arquivo do plano aberto de numero `n` nas raizes (null se nao achar). */
export function acharPlanoPorNumero(raizes, n) {
  for (const raiz of raizes) for (const dir of pastasDePlanos(raiz)) for (const arq of mdsDe(dir)) {
    let t; try { t = readFileSync(arq, 'utf8'); } catch { continue; }
    if (numeroDoPlano(arq, t) !== n) continue;
    const s = lerSessoes(t);
    if (s.ok && ['concluido', 'abandonado'].includes(s.status)) continue;
    return arq;
  }
  return null;
}

/** Classifica a ferramenta: { tipo: 'agente'|'escrita'|'novo', numero, arquivo } ou null (passa: leitura, Agent sem marca, escrita fora de planos). */
export function classificar(entrada) {
  const nome = entrada.tool_name;
  const ti = entrada.tool_input ?? {};
  if (FERRAMENTAS_AGENTE.includes(nome)) {
    const m = /^\s*P(\d+)\./.exec(String(ti.description ?? ''));
    return m ? { tipo: 'agente', numero: Number(m[1]) } : null;
  }
  if (FERRAMENTAS_ESCRITA.includes(nome)) {
    const bruto = ti.file_path ?? ti.notebook_path;
    if (!bruto) return null;
    const arquivo = norm(isAbsolute(bruto) ? bruto : resolve(entrada.cwd ?? process.cwd(), bruto));
    if (RE_ARQUIVADO.test(arquivo) || !raizDoPlano(arquivo)) return null;
    let texto = ''; try { texto = readFileSync(arquivo, 'utf8'); } catch { /* arquivo novo */ }
    return { tipo: 'escrita', numero: numeroDoPlano(arquivo, texto), arquivo };
  }
  if ((nome === 'Bash' || nome === 'PowerShell') && RE_PROXIMO.test(String(ti.command ?? ''))) return { tipo: 'novo', numero: null };
  return null;
}

/** Decide. Devolve { acao: 'passa'|'registra'|'para', ... }. `liberar` = o dono liberou na hora (grava e passa). Nao grava nada (quem grava e o main). */
export function decidir(entrada, { env = process.env } = {}) {
  const sessao = entrada.session_id;
  if (!sessao || !/^[\w.-]+$/.test(String(sessao))) return { acao: 'passa', motivo: 'sem session_id valido' };
  const alvo = classificar(entrada);
  if (!alvo) return { acao: 'passa', motivo: 'ferramenta fora da trava' };
  const cwd = entrada.cwd ?? process.cwd();
  const raizes = raizesDe(cwd, alvo.arquivo, env);
  if (raizes.some((r) => ehSessaoGeral(sessao, caminhoGerais(r)))) return { acao: 'passa', motivo: 'sessao geral' };
  const minhas = [];
  for (const r of raizes) for (const p of acharPlanosDaSessao(r, sessao)) if (!minhas.some((x) => x.arquivo === p.arquivo)) minhas.push(p);
  const arquivoAlvo = alvo.tipo === 'escrita' ? alvo.arquivo : alvo.tipo === 'agente' ? acharPlanoPorNumero(raizes, alvo.numero) : null;
  if (!minhas.length) {
    if (alvo.tipo === 'novo') return { acao: 'passa', motivo: 'sessao ainda sem plano' };
    if (arquivoAlvo && existsSync(arquivoAlvo)) return { acao: 'registra', arquivo: arquivoAlvo, numero: alvo.numero };
    return { acao: 'passa', motivo: 'plano alvo nao encontrado' };
  }
  if (alvo.numero != null && minhas.some((p) => p.numero === alvo.numero)) return { acao: 'passa', motivo: 'plano da sessao' };
  if (minhas.some((p) => p.liberada.length)) return { acao: 'passa', motivo: 'liberada pelo dono' };
  if (arquivoAlvo && existsSync(arquivoAlvo)) {
    try { if (liberacoesDaSessao(readFileSync(arquivoAlvo, 'utf8'), sessao).length) return { acao: 'passa', motivo: 'liberada pelo dono' }; } catch { /* segue */ }
  }
  return { acao: 'para', numeros: minhas.map((p) => p.numero).filter((n) => n != null), arquivoLiberar: arquivoAlvo && existsSync(arquivoAlvo) ? arquivoAlvo : minhas[0].arquivo };
}

export function mensagem(numeros, codex) {
  const p = numeros.length ? numeros.map((n) => `P${n}`).join(', ') : 'outro plano';
  return codex ? `esta sessão é do ${p}; peça a liberação ao dono` : `esta sessão é do ${p}; abra outra sessão ou rode /clear`;
}

/** Saida do hook que para. */
export function saidaDePara(numeros, { codex = false, deny = false } = {}) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: codex || deny ? 'deny' : 'ask', permissionDecisionReason: mensagem(numeros, codex) } };
}

/** Roda o hook. Devolve o objeto de saida (ou null = deixa passar). Grava registro/liberacao quando cabe. */
export function executar(entrada, { codex = false, deny = false, liberar = false, apos = false, env = process.env, hoje = () => new Date().toISOString().slice(0, 10) } = {}) {
  const d = decidir(entrada, { env });
  if (d.acao === 'registra') { if (!apos) registrarSessao(d.arquivo, entrada.session_id); return null; }
  if (d.acao !== 'para') return null;
  if (liberar || apos) { liberarSessao(d.arquivoLiberar, entrada.session_id, hoje()); return null; }
  return saidaDePara(d.numeros, { codex, deny });
}

function lerStdin() { try { return readFileSync(0, 'utf8'); } catch { return ''; } }

function main(args) {
  try {
    const entrada = JSON.parse(lerStdin().replace(/^﻿/, ''));
    const saida = executar(entrada, {
      codex: args.includes('--codex'), deny: args.includes('--deny'), apos: args.includes('--apos'),
      liberar: args.includes('--liberar') || process.env.SEEDGRID_LIBERAR_SESSAO === '1',
    });
    if (saida) console.log(JSON.stringify(saida));
  } catch (e) {
    console.error(`[trava-sessao] aviso: erro interno, a ferramenta segue sem a trava (${e instanceof Error ? e.message : e})`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
