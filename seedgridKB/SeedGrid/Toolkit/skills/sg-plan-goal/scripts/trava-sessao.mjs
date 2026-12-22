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
// `permissionDecision` sempre "deny" (decisao do dono, D21: a trava NEGA, nunca pergunta; sem "ask") e `permissionDecisionReason`. Sem saida = deixa passar.
// Erro interno NUNCA bloqueia: avisa em stderr e deixa passar.
//
// Uso:
//   node trava-sessao.mjs               Claude (deny; mensagem "abra outra sessao ou rode /clear")
//   node trava-sessao.mjs --codex       Codex (deny; so troca a mensagem para "peca a liberacao ao dono")
//   node trava-sessao.mjs --liberar     (ou SEEDGRID_LIBERAR_SESSAO=1) o dono liberou: grava `sessoes-liberadas` e deixa passar
// Pastas de planos procuradas (D24): cwd e a raiz do repositorio (pasta com .git acima do cwd), a raiz do arquivo alvo, SEEDGRID_WORK (por cima)
// e a pasta IRMA `seedgrid-platform-work` (so se tem `scripts/gerar-indice.mjs`) ao lado do repositorio, em qualquer repositorio da plataforma.
// Sem a irma e sem SEEDGRID_WORK e um PRODUTO: os planos ficam em `<raiz>/docs/ai/plans` (o custo, em `docs/ai/custos`, nao e da trava). O palpite `<cwd>-work` saiu.
// Codex (P236.F9.T3c): o nome da ferramenta decide, com ou sem --codex. `apply_patch` traz o patch em `tool_input.command`: os caminhos de
// `*** Add File:`, `*** Update File:`, `*** Delete File:` e `*** Move to:` seguem a regra do Write/Edit (varios caminhos: para se algum e de outro plano).
// `collaborationspawn_agent` traz a marca `P<n>.` em `tool_input.task_name` (a `message` chega cifrada); sem marca passa. `collaborationwait_agent` passa.
// Plano = `<raiz>/planos/**.md` so se a raiz tem `scripts/gerar-indice.mjs` (work), ou `<raiz>/docs/ai/plans/**.md` (host); `src/planos/x.md` nao e plano.
// `--proximo` so conta como comando `node ... gerar-indice.mjs ... --proximo` (Bash ou PowerShell); grep/git commit -m "..." nao param.
//
// A liberacao do dono e SO explicita (`--liberar` ou SEEDGRID_LIBERAR_SESSAO=1): sem pergunta (`ask`) nao ha aprovacao a registrar.
//
// LIMITES (por desenho ou nao provados):
//  - Bash/PowerShell que escrevem no plano com `>`, `tee` ou `sed -i` passam (falha aberta, por desenho): so Write/Edit/MultiEdit/NotebookEdit, Agent e --proximo sao vigiados.
//  - Codex: `apply_patch` escrito DENTRO de um comando Bash (`apply_patch <<EOF`) nao e lido (so o hook `apply_patch` proprio); a `message` do subagente e cifrada, so o `task_name` conta.
//  - Formato dos nomes e da entrada do Codex provado em sessao real do Codex 0.179.0 (2026-12-21, P236.F9.T4); o bloqueio real depende de o projeto e os hooks serem confiaveis no Codex (P236.F9.T4b).
//  - O `session_id` do hook ser igual ao nome do transcrito do custo nao foi provado.
// Sem dependencia de pacote.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { acharPlanosDaSessao, caminhoGerais, ehSessaoGeral, lerSessoes, liberacoesDaSessao, liberarSessao, pastasDePlanos, registrarSessao } from './sessao-plano.mjs';

const FERRAMENTAS_ESCRITA = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const FERRAMENTAS_AGENTE = ['Agent', 'Task'];
const CODEX_SPAWN = 'collaborationspawn_agent';
const CODEX_PATCH = 'apply_patch';
const PASTA_WORK = 'seedgrid-platform-work';
const RE_ARQ_PATCH = /^\*\*\* (?:Add File|Update File|Delete File|Move to):\s*(.+?)\s*$/;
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

/** Raiz do repositorio: a primeira pasta com `.git` (pasta ou arquivo de worktree) subindo do cwd; sem ela, o proprio cwd. */
export function raizDoRepositorio(cwd) {
  const inicio = resolve(cwd);
  for (let d = inicio; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return d;
    if (dirname(d) === d) return inicio;
  }
}

/** Work pela pasta irma `seedgrid-platform-work` ao lado do repositorio (D24); null se nao existe ou nao tem `scripts/gerar-indice.mjs` (= produto). */
export function workIrmao(cwd) {
  const w = join(dirname(raizDoRepositorio(cwd)), PASTA_WORK);
  return existsSync(join(w, 'scripts', 'gerar-indice.mjs')) ? w : null;
}

/** Raizes onde procurar planos (work e host), sem repetir. */
export function raizesDe(cwd, alvo, env = process.env) {
  const l = [];
  const add = (r) => { if (r && !l.includes(r)) l.push(r); };
  add(resolve(cwd));
  add(raizDoRepositorio(cwd));
  for (const a of alvo ? (Array.isArray(alvo) ? alvo : [alvo]) : []) { const r = raizDoPlano(a); if (r) add(resolve(r)); }
  if (env.SEEDGRID_WORK) add(resolve(env.SEEDGRID_WORK));
  add(workIrmao(cwd));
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

/** Caminhos de arquivo de um patch do `apply_patch` (Add/Update/Delete File e Move to), na ordem em que aparecem. */
export function caminhosDoPatch(patch) {
  const out = [];
  for (const linha of String(patch ?? '').split(/\r?\n/)) { const m = RE_ARQ_PATCH.exec(linha); if (m) out.push(m[1]); }
  return out;
}

/** Alvo de escrita em um caminho (relativo ao cwd): { tipo: 'escrita', numero, arquivo } se e plano aberto da trava, senao null. */
function alvoDeArquivo(bruto, cwd) {
  const arquivo = norm(isAbsolute(bruto) ? bruto : resolve(cwd ?? process.cwd(), bruto));
  if (RE_ARQUIVADO.test(arquivo) || !raizDoPlano(arquivo)) return null;
  let texto = ''; try { texto = readFileSync(arquivo, 'utf8'); } catch { /* arquivo novo */ }
  return { tipo: 'escrita', numero: numeroDoPlano(arquivo, texto), arquivo };
}

/** Todos os alvos da ferramenta (um por plano tocado; o apply_patch pode tocar varios). [] = passa. */
export function classificarTodos(entrada) {
  const nome = entrada.tool_name;
  const ti = entrada.tool_input ?? {};
  if (FERRAMENTAS_AGENTE.includes(nome)) {
    const m = /^\s*P(\d+)\./.exec(String(ti.description ?? ''));
    return m ? [{ tipo: 'agente', numero: Number(m[1]) }] : [];
  }
  if (nome === CODEX_SPAWN) {
    const m = /^\s*P(\d+)\./.exec(String(ti.task_name ?? ''));
    return m ? [{ tipo: 'agente', numero: Number(m[1]) }] : [];
  }
  if (nome === CODEX_PATCH) {
    return caminhosDoPatch(ti.command).map((c) => alvoDeArquivo(c, entrada.cwd)).filter(Boolean);
  }
  if (FERRAMENTAS_ESCRITA.includes(nome)) {
    const bruto = ti.file_path ?? ti.notebook_path;
    const a = bruto ? alvoDeArquivo(bruto, entrada.cwd) : null;
    return a ? [a] : [];
  }
  if ((nome === 'Bash' || nome === 'PowerShell') && RE_PROXIMO.test(String(ti.command ?? ''))) return [{ tipo: 'novo', numero: null }];
  return [];
}

/** Primeiro alvo da ferramenta ou null (passa: leitura, Agent sem marca, escrita fora de planos). */
export function classificar(entrada) {
  return classificarTodos(entrada)[0] ?? null;
}

/** Decide. Devolve { acao: 'passa'|'registra'|'para', ... }. `liberar` = o dono liberou na hora (grava e passa). Nao grava nada (quem grava e o main). */
export function decidir(entrada, { env = process.env } = {}) {
  const sessao = entrada.session_id;
  if (!sessao || !/^[\w.-]+$/.test(String(sessao))) return { acao: 'passa', motivo: 'sem session_id valido' };
  const alvos = classificarTodos(entrada);
  if (!alvos.length) return { acao: 'passa', motivo: 'ferramenta fora da trava' };
  const ds = alvos.map((a) => decidirAlvo(entrada, sessao, a, env));
  const d = ds.find((x) => x.acao === 'para') ?? ds.find((x) => x.acao === 'registra') ?? ds[0];
  // subagente (agent_id; o Codex usa o session_id do pai): nao registra plano novo, so o pai registra
  if (d.acao === 'registra' && entrada.agent_id) return { acao: 'passa', motivo: 'subagente nao registra sessao' };
  return d;
}

function decidirAlvo(entrada, sessao, alvo, env) {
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
export function saidaDePara(numeros, { codex = false } = {}) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: mensagem(numeros, codex) } };
}

/** Roda o hook. Devolve o objeto de saida (ou null = deixa passar). Grava registro/liberacao quando cabe. */
export function executar(entrada, { codex = false, liberar = false, env = process.env, hoje = () => new Date().toISOString().slice(0, 10) } = {}) {
  const d = decidir(entrada, { env });
  if (d.acao === 'registra') { registrarSessao(d.arquivo, entrada.session_id); return null; }
  if (d.acao !== 'para') return null;
  if (liberar) { liberarSessao(d.arquivoLiberar, entrada.session_id, hoje()); return null; }
  return saidaDePara(d.numeros, { codex });
}

function lerStdin() { try { return readFileSync(0, 'utf8'); } catch { return ''; } }

function main(args) {
  try {
    const entrada = JSON.parse(lerStdin().replace(/^﻿/, ''));
    const saida = executar(entrada, {
      codex: args.includes('--codex'),
      liberar: args.includes('--liberar') || process.env.SEEDGRID_LIBERAR_SESSAO === '1',
    });
    if (saida) console.log(JSON.stringify(saida));
  } catch (e) {
    console.error(`[trava-sessao] aviso: erro interno, a ferramenta segue sem a trava (${e instanceof Error ? e.message : e})`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
