#!/usr/bin/env node
// Linha do tempo de uma sessao do Claude Code (transcript .jsonl): onde o tempo foi, por etapa do AIDLC de produto e por papel.
// Node sem dependencia. SO LE o transcript; nao grava nada (quem grava em docs/ai/meter/ e o medicao.mjs, e so com a medicao ligada).
//
//   node linha-do-tempo.mjs <transcript.jsonl> [--subagentes <pasta>] [--marcas <etapas.jsonl>] [--json]
//
// Como o tempo e repartido (a soma das partes e SEMPRE o tempo total da sessao, sem sobra nem repeticao):
//   cada intervalo entre dois eventos consecutivos da sessao principal vira uma de quatro categorias:
//     gerar    o modelo pensando ou escrevendo (intervalo que termina num bloco do assistente)
//     exec     uma ferramenta rodando (intervalo que termina no resultado da ferramenta)
//     humana   espera humana: da resposta do assistente ate a proxima mensagem do usuario (pergunta, aprovacao). NAO e lentidao
//     fundo    espera ociosa por tarefa em segundo plano (termina numa task-notification)
//   "Tempo de maquina" = total - humana. A lentidao do processo e o tempo de maquina.
// A etapa vem da chamada de ferramenta (regras em classificar()); a taxonomia esta em ETAPAS.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Etapas (taxonomia da F1.T1 do P196) e o papel do fluxo que normalmente responde por cada uma. */
export const ETAPAS = {
  entrevista: { rotulo: 'Entrevista (perguntas e respostas ate gravar as respostas)', papelDoFluxo: 'coordenador' },
  scaffold: { rotulo: 'Scaffold (scaffold-produto.mjs)', papelDoFluxo: 'coordenador' },
  sondagem: { rotulo: 'Sondagem do ambiente (docker, podman, portas, versoes)', papelDoFluxo: 'coordenador' },
  plano: { rotulo: 'Plano (sg-plan-goal)', papelDoFluxo: 'arquiteto' },
  ux: { rotulo: 'UX (especificacao de tela)', papelDoFluxo: 'ux-design' },
  documentos: { rotulo: 'Documentos (ADR, README, handoff, relatorio, demanda)', papelDoFluxo: 'documentador' },
  indices: { rotulo: 'Indices e cerimonia (adr-index, docs-index, controle.mjs)', papelDoFluxo: 'documentador' },
  'implementacao-back': { rotulo: 'Implementacao do backend', papelDoFluxo: 'backend-java' },
  'implementacao-front': { rotulo: 'Implementacao do front', papelDoFluxo: 'frontend-react' },
  'build-testes': { rotulo: 'Build e testes (mvn, pnpm build/test)', papelDoFluxo: 'qa' },
  subida: { rotulo: 'Subir e verificar (verificar-subida e acompanhamento)', papelDoFluxo: 'qa' },
  coordenacao: { rotulo: 'Coordenacao (subagentes, sg-branch-status)', papelDoFluxo: 'coordenador' },
  encerramento: { rotulo: 'Encerramento (relato final)', papelDoFluxo: 'coordenador' },
  contexto: { rotulo: 'Carga de contexto sem etapa definida', papelDoFluxo: 'coordenador' },
  outros: { rotulo: 'Outros', papelDoFluxo: 'coordenador' },
};

/** Intervalo acima disto, terminando em geracao ou resultado, e sessao pausada e retomada (conta como espera humana). */
const PAUSA_MS = 30 * 60 * 1000;
const SHELL = new Set(['Bash', 'PowerShell']);
const ARQ_AGENTE = /[\\/]\.(?:ai|claude)[\\/]agents[\\/]([a-z0-9-]+)\.md$/i;
const CARGA = /[\\/]\.(?:ai|claude)[\\/](?:rules|skills|templates|references|agents|brain)[\\/]/i;
const BLOQUEIO = /Contains brace|can't be checked|changes directory before running|contains multiple operations|requires approval|permission|not allowed|was denied|negad/i;

const ms = (iso) => Date.parse(iso);
const so = (n) => Math.round(n) / 1000; // ms -> s com 3 casas

/** Le um .jsonl e devolve as linhas validas (linha quebrada e ignorada). */
export function lerLinhas(arquivo) {
  return readFileSync(arquivo, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const blocos = (o) => (Array.isArray(o.message?.content) ? o.message.content : [{ type: 'text', text: String(o.message?.content ?? '') }]);
const textoDe = (b) => (typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? ''));
const comandoDe = (c) => String(c.input?.command ?? '');
const caminhoDe = (c) => String(c.input?.file_path ?? c.input?.path ?? c.input?.pattern ?? '');

function skillEtapa(nome) {
  if (/^sg-plan/.test(nome)) return 'plano';
  if (/^sg-adr/.test(nome)) return 'documentos';
  if (/^sg-docs-index/.test(nome)) return 'indices';
  if (/^sg-crud-back/.test(nome)) return 'implementacao-back';
  if (/^sg-crud-front|^sg-componente/.test(nome)) return 'implementacao-front';
  if (/^sg-new-screen/.test(nome)) return 'ux';
  if (/^sg-branch-status|^sg-custo/.test(nome)) return 'coordenacao';
  if (/^sg-new-product/.test(nome)) return 'entrevista';
  if (/^sg-(validate|code-review|review)/.test(nome)) return 'build-testes';
  return null;
}

/** Etapa de uma leitura de regra, skill, template ou agente do toolkit (a carga de contexto). */
function etapaDaCarga(caminho) {
  const p = caminho.replace(/\\/g, '/');
  if (/matriz-produto|catalogo\.json/.test(p)) return 'entrevista';
  if (/sg-plan-goal|plano-de-tarefas|especificacao-tarefa/.test(p)) return 'plano';
  if (/sg-adr|decisao-arquitetura|rules\/documentos|relatorio-validacao|docs-index/.test(p)) return 'documentos';
  if (/sg-crud-back|backend-/.test(p)) return 'implementacao-back';
  if (/sg-crud-front|frontend-|rules\/frontend/.test(p)) return 'implementacao-front';
  if (/sg-new-screen|ux-design|especificacao-de-tela/.test(p)) return 'ux';
  if (/coordenacao|sg-branch-status|fluxo-de-trabalho/.test(p)) return 'coordenacao';
  if (/agents\/qa|agents\/revisor|frontend-tester/.test(p)) return 'build-testes';
  if (/arquiteto/.test(p)) return 'plano';
  return 'contexto';
}

/**
 * Classifica UMA chamada de ferramenta. `estado` guarda o que ja aconteceu (scaffold e subida vistos).
 * Devolve { etapa, subpasso, contexto, papel? }.
 */
export function classificar(chamada, estado) {
  const nome = chamada.name;
  const cmd = comandoDe(chamada);
  const alvo = caminhoDe(chamada).replace(/\\/g, '/');
  const r = (etapa, subpasso = null, extra = {}) => ({ etapa, subpasso, contexto: false, ...extra });

  if (nome === 'Agent' || nome === 'Task') {
    const tipo = String(chamada.input?.subagent_type ?? 'general-purpose');
    return r('coordenacao', `subagente:${tipo}`, { papel: papelDeSubagente(tipo, chamada.input?.description, chamada.input?.prompt) });
  }
  if (nome === 'Skill') return r(skillEtapa(String(chamada.input?.skill ?? '')) ?? 'outros', `skill:${chamada.input?.skill ?? ''}`);
  if (SHELL.has(nome)) {
    if (/scaffold-produto/.test(cmd)) { estado.scaffold = true; return r('scaffold', 'scaffold-produto'); }
    if (/verificar-subida\.mjs/.test(cmd) && !/^\s*(grep|rg|cat|sed)\b/.test(cmd)) { estado.subidas = (estado.subidas ?? 0) + 1; estado.subida = true; return r('subida', 'verificar-subida'); }
    if (estado.subida && /(^|\s)(until|sleep|timeout)\b|tail -f|\bwait\b/.test(cmd)) return r('subida', 'espera-ociosa');
    if (/adr-index|docs-index|controle\.mjs|brain-index/.test(cmd)) return r('indices', 'indices');
    if (/\bpnpm(\.cmd)?\s+install\b/.test(cmd)) return r('subida', 'pnpm-install');
    if (/\bmvn(\.cmd)?\b(?!\s+(-v|--version))|pnpm\s+(run\s+)?(build|test|lint|typecheck)|npm\s+(run\s+)?(build|test)|\btsc\b|vitest|playwright|next build/.test(cmd)) return r('build-testes', 'build-testes');
    if (/(docker|podman)\s+(--version|ps|info|compose\s+ps|images|volume|network)|netstat|mvn\s+(-v|--version)|pnpm\s+(-v|--version)|node\s+(-v|--version)|java\s+-version|\bwhere\b|\bwhich\b|Get-Command|Get-Process|Get-NetTCP|git\s+(status|branch|worktree)|^\s*(ls|dir)\b|--version|\bdocker\b|\bpodman\b/.test(cmd)) {
      if (estado.subida) return r('subida', 'limpeza-conferencia');
      return estado.scaffold ? r('sondagem', 'sondagem') : r('entrevista', 'sondagem-previa');
    }
    const grava = />\s*["']?[^\s"'|&;>]*docs[\\/]ai[\\/]/.exec(cmd);
    if (grava) return porCaminho(cmd.slice(grava.index), estado) ?? r('outros');
    if (/^\s*git\b/.test(cmd)) return r('outros', 'git');
    return r('outros');
  }
  if (nome === 'Write' || nome === 'Edit' || nome === 'NotebookEdit' || nome === 'MultiEdit') return porCaminho(alvo, estado) ?? r('outros');
  if (nome === 'Read' || nome === 'Grep' || nome === 'Glob') {
    if (estado.subida && /[\\/]tasks[\\/]|Temp[\\/]claude/i.test(alvo)) return r('subida', 'acompanhar-saida');
    if (CARGA.test(alvo) || /matriz-produto|catalogo\.json/.test(alvo)) return { ...r(etapaDaCarga(alvo), 'carga-de-contexto'), contexto: true, arquivo: alvo };
    const p = porCaminho(alvo, estado);
    if (p && nome === 'Read') return { ...p, subpasso: 'leitura:' + (p.subpasso ?? p.etapa) };
    return r(estado.scaffold ? 'outros' : 'entrevista', 'leitura');
  }
  return r('outros', nome);
}

/** Etapa de uma escrita pelo caminho do arquivo. */
function porCaminho(caminho, estado) {
  const p = String(caminho).replace(/\\/g, '/');
  const r = (etapa, subpasso) => ({ etapa, subpasso, contexto: false });
  if (/respostas-produto\.json/.test(p)) return r('entrevista', 'respostas');
  if (/docs\/ai\/adrs\//.test(p)) return r('documentos', 'adr');
  if (/docs\/ai\/handoffs?\//.test(p)) return r('documentos', 'handoff');
  if (/docs\/ai\/reports\//.test(p)) return r('documentos', 'relatorio');
  if (/docs\/ai\/demands\//.test(p)) return r('documentos', 'demanda');
  if (/(^|\/)README\.md$/.test(p)) return r('documentos', 'readme');
  if (/docs\/ai\/plans\//.test(p)) return r('plano', 'plano');
  if (/docs\/ai\/designs\//.test(p)) return r('ux', 'design-de-tela');
  if (/docs\/ai\/meter\//.test(p)) return r('outros', 'medicao');
  if (/(^|\/)backend\/.*\.(java|sql|xml|properties|yml)$/.test(p)) return r('implementacao-back', 'codigo-back');
  if (/(^|\/)(frontend|admin)\//.test(p) || /\.(tsx|ts|css)$/.test(p)) return r('implementacao-front', 'codigo-front');
  return null;
}

/** Papel de um subagente: o id do papel do AIDLC (arquiteto, frontend-react...), nao o tipo generico da ferramenta. */
export function papelDeSubagente(tipo, descricao = '', prompt = '') {
  if (tipo && tipo !== 'general-purpose') return tipo;
  const ids = Object.values(ETAPAS).map((e) => e.papelDoFluxo).concat(['backend-rust', 'frontend-flutter', 'frontend-tester', 'seguranca', 'dados-migracao', 'a11y-i18n', 'revisor']);
  const m = /pap[eé]l\s+`([a-z0-9-]+)`/i.exec(String(prompt)) ?? /(?:^|\s)([a-z]+(?:-[a-z0-9]+)*)(?::|\s|$)/.exec(String(descricao));
  for (const cand of [m?.[1], ...String(descricao).split(/[\s:]+/)]) if (cand && ids.includes(cand)) return cand;
  const lido = /\.(?:ai|claude)[\\/]agents[\\/]([a-z0-9-]+)\.md/.exec(String(prompt));
  if (lido) return lido[1];
  return 'subagente-generico';
}

function mensagemUsuarioEhHumana(o) {
  if (o.isMeta || o.origin?.kind === 'task-notification' || o.isCompactSummary) return false;
  const bs = blocos(o);
  if (bs.some((b) => b.type === 'tool_result')) return false;
  const texto = bs.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!texto) return false;
  if (/^<(task-notification|system-reminder|command-name|local-command|command-message)/.test(texto)) return false;
  return true;
}

const usoVazio = () => ({ entrada: 0, saida: 0, cacheLeitura: 0, cacheCriacao: 0 });
const somaUso = (a, u) => { a.entrada += u.input_tokens ?? 0; a.saida += u.output_tokens ?? 0; a.cacheLeitura += u.cache_read_input_tokens ?? 0; a.cacheCriacao += u.cache_creation_input_tokens ?? 0; return a; };

/**
 * Analisa as linhas de UMA sessao (principal ou de subagente).
 * @returns objeto com tempos por etapa/categoria/papel, humano, subida, sondagem, contexto, usage e a lista de chamadas.
 */
export function analisar(linhas, { papelPadrao = 'coordenador' } = {}) {
  const msgs = linhas.filter((o) => (o.type === 'user' || o.type === 'assistant') && o.timestamp && o.message);
  const eventos = [];
  const chamadas = new Map(); // tool_use_id -> chamada
  const porMsg = new Map(); // message.id -> { chamadas: [], ultimo: entrada, usage }
  let papelAtivo = papelPadrao;
  const estado = {};
  let ordem = 0;

  for (const o of msgs) {
    const t = ms(o.timestamp);
    if (o.type === 'assistant') {
      const id = o.message.id ?? `semid-${ordem}`;
      let m = porMsg.get(id);
      if (!m) { m = { id, chamadas: [], usage: null, ts: t }; porMsg.set(id, m); }
      if (o.message.usage && (!m.usage || (o.message.usage.output_tokens ?? 0) >= (m.usage.output_tokens ?? 0))) m.usage = o.message.usage;
      for (const b of blocos(o)) {
        if (b.type === 'tool_use') {
          // O papel ativo muda quando a sessao le a definicao de um agente (modo shared: a propria sessao assume o papel).
          const a = ARQ_AGENTE.exec(String(b.input?.file_path ?? ''));
          const c = { id: b.id, name: b.name, input: b.input ?? {}, ts: t, msgId: id };
          const k = classificar(c, estado);
          if (a && b.name === 'Read') papelAtivo = a[1];
          Object.assign(c, k);
          c.papel = k.papel ?? papelAtivo;
          chamadas.set(b.id, c); m.chamadas.push(c);
        }
        eventos.push({ tipo: 'A', t, ordem: ordem++, msgId: id });
      }
    } else if (mensagemUsuarioEhHumana(o)) {
      eventos.push({ tipo: 'H', t, ordem: ordem++, texto: blocos(o).filter((b) => b.type === 'text').map((b) => b.text).join('\n') });
    } else {
      const bs = blocos(o);
      const notif = bs.find((b) => b.type === 'text' && /<task-notification>/.test(b.text));
      if (notif) {
        eventos.push({ tipo: 'N', t, ordem: ordem++, usoId: /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(notif.text)?.[1] });
        continue;
      }
      for (const b of bs) if (b.type === 'tool_result') {
        const c = chamadas.get(b.tool_use_id);
        if (c) { c.resultado = textoDe(b); c.tsResultado = t; c.erro = !!b.is_error; }
        eventos.push({ tipo: 'R', t, ordem: ordem++, usoId: b.tool_use_id });
      }
    }
  }
  eventos.sort((a, b) => a.t - b.t || a.ordem - b.ordem);

  // Etapa de cada mensagem do assistente: a da primeira chamada; mensagem so de texto herda a da proxima chamada
  // (sem humano no meio), ou a etapa corrente (pergunta ao dono), ou "encerramento" (a ultima).
  const ordemMsgs = [...porMsg.values()].sort((a, b) => a.ts - b.ts);
  const etapaMsg = new Map();
  let corrente = 'entrevista';
  for (let i = 0; i < ordemMsgs.length; i++) {
    const m = ordemMsgs[i];
    if (m.chamadas.length) { etapaMsg.set(m.id, m.chamadas[0].etapa); corrente = m.chamadas[0].etapa; continue; }
    const seguinte = ordemMsgs.slice(i + 1).find((x) => x.chamadas.length);
    const haHumanoEntre = eventos.some((e) => e.tipo === 'H' && e.t > m.ts && (!seguinte || e.t < seguinte.ts));
    if (i === ordemMsgs.length - 1) etapaMsg.set(m.id, 'encerramento');
    else if (!haHumanoEntre && seguinte) etapaMsg.set(m.id, seguinte.chamadas[0].etapa);
    else etapaMsg.set(m.id, corrente);
  }

  const acc = { gerar: 0, exec: 0, humana: 0, fundo: 0 };
  const porEtapa = {}; const porPapel = {}; const porSubpasso = {};
  const tem = (m, k, a, v) => { m[k] ??= {}; m[k][a] = (m[k][a] ?? 0) + v; };
  const soma = (etapa, papel, subpasso, cat, d) => {
    acc[cat] += d;
    porEtapa[etapa] ??= { gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 0 }; porEtapa[etapa][cat] += d;
    porPapel[papel] ??= { gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 0 }; porPapel[papel][cat] += d;
    if (subpasso) { porSubpasso[subpasso] ??= { etapa, gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 0 }; porSubpasso[subpasso][cat] += d; }
  };
  const papelDoFluxo = (etapa) => ETAPAS[etapa]?.papelDoFluxo ?? 'coordenador';
  const interacoes = [];
  let ultimaEtapa = 'entrevista'; let ultimoPapel = papelPadrao;
  const inicio = eventos[0]?.t ?? 0; const fim = eventos.at(-1)?.t ?? 0;
  let prev = eventos[0];
  for (const e of eventos.slice(1)) {
    const d = Math.max(0, e.t - prev.t);
    if (d > PAUSA_MS && (e.tipo === 'A' || e.tipo === 'R')) {
      // Sessao parada e retomada depois (o dono saiu): nao e tempo de maquina nem de geracao.
      soma(ultimaEtapa, 'dono', 'pausa-da-sessao', 'humana', d);
    } else if (e.tipo === 'A') {
      const etapa = etapaMsg.get(e.msgId) ?? ultimaEtapa; const m = porMsg.get(e.msgId);
      const papel = m?.chamadas[0]?.papel ?? ultimoPapel;
      soma(etapa, papel, m?.chamadas[0]?.subpasso, 'gerar', d); ultimaEtapa = etapa; ultimoPapel = papel;
    } else if (e.tipo === 'R') {
      const c = chamadas.get(e.usoId);
      const etapa = c?.etapa ?? ultimaEtapa; const papel = c?.papel ?? ultimoPapel;
      soma(etapa, papel, c?.subpasso, 'exec', d); ultimaEtapa = etapa; ultimoPapel = papel;
    } else if (e.tipo === 'N') {
      const c = chamadas.get(e.usoId);
      const etapa = c?.etapa ?? ultimaEtapa; const papel = c?.papel ?? ultimoPapel;
      soma(etapa, papel, c?.subpasso ? `${c.subpasso}:espera-fundo` : 'espera-fundo', 'fundo', d);
    } else if (e.tipo === 'H') {
      soma(ultimaEtapa, 'dono', 'espera-humana', 'humana', d);
      interacoes.push({ ts: new Date(e.t).toISOString(), esperaMs: d, etapa: ultimaEtapa, aprovacao: /\b(aprov|pode|sim|confirm|ok|vai)\b/i.test(e.texto.slice(0, 120)), texto: e.texto.slice(0, 120) });
    }
    prev = e;
  }
  for (const c of chamadas.values()) {
    if (porEtapa[c.etapa]) porEtapa[c.etapa].chamadas++; else porEtapa[c.etapa] = { gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 1 };
    porPapel[c.papel] ??= { gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 0 }; porPapel[c.papel].chamadas++;
    if (c.subpasso) { porSubpasso[c.subpasso] ??= { etapa: c.etapa, gerar: 0, exec: 0, humana: 0, fundo: 0, chamadas: 0 }; porSubpasso[c.subpasso].chamadas++; }
  }

  // Usage (tokens) por etapa e tamanho do contexto por turno.
  const usoPorEtapa = {}; const uso = usoVazio(); const turnos = []; let n = 0;
  for (const m of ordemMsgs) {
    if (!m.usage) continue;
    const etapa = etapaMsg.get(m.id) ?? 'outros';
    usoPorEtapa[etapa] ??= usoVazio(); somaUso(usoPorEtapa[etapa], m.usage); somaUso(uso, m.usage);
    n++;
    turnos.push({ n, ts: new Date(m.ts).toISOString(), etapa, contextoTokens: (m.usage.input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0), saidaTokens: m.usage.output_tokens ?? 0 });
  }

  // Sondagem e bloqueios.
  const lista = [...chamadas.values()].sort((a, b) => a.ts - b.ts);
  const bloqueadas = lista.filter((c) => c.resultado && BLOQUEIO.test(c.resultado.slice(0, 220)) && !/^\s*\d+\s/.test(c.resultado));
  const sondagemCh = lista.filter((c) => c.etapa === 'sondagem' || c.subpasso === 'sondagem-previa');
  const comErro = lista.filter((c) => /^Exit code [1-9]|command not found|not recognized/i.test(c.resultado ?? '') || c.erro);

  // Subida.
  const subidas = lista.filter((c) => c.subpasso === 'verificar-subida' && !(c.resultado && BLOQUEIO.test(c.resultado.slice(0, 220)))).map((c) => ({ ts: new Date(c.ts).toISOString(), execMs: c.tsResultado ? c.tsResultado - c.ts : null, emSegundoPlano: /running in background/i.test(c.resultado ?? '') || c.input?.run_in_background === true, argumentos: comandoDe(c).replace(/^.*verificar-subida\.mjs/, '').trim() }));
  const ociosa = porSubpasso['espera-ociosa']?.exec ?? 0;
  const fundoSubida = Object.entries(porSubpasso).filter(([k]) => /espera-fundo$/.test(k)).reduce((s, [, v]) => s + v.fundo, 0);

  // Carga de contexto: leituras de regras/skills/templates/agentes e releituras.
  const leituras = lista.filter((c) => c.contexto);
  const porArquivo = new Map();
  for (const c of leituras) {
    const a = porArquivo.get(c.arquivo) ?? { arquivo: c.arquivo, leituras: 0, bytes: 0, etapas: new Set() };
    a.leituras++; a.bytes = Math.max(a.bytes, (c.resultado ?? '').length); a.etapas.add(c.etapa); porArquivo.set(c.arquivo, a);
  }
  const arquivosLidos = [...porArquivo.values()].map((a) => ({ ...a, etapas: [...a.etapas] })).sort((a, b) => b.bytes - a.bytes);
  const releituras = arquivosLidos.filter((a) => a.leituras > 1);
  const leiturasTodas = new Map();
  for (const c of lista.filter((x) => x.name === 'Read')) { const k = String(c.input?.file_path ?? ''); leiturasTodas.set(k, (leiturasTodas.get(k) ?? 0) + 1); }

  const total = fim - inicio;
  const naoMaquina = acc.humana;
  return {
    sessao: linhas.find((o) => o.sessionId)?.sessionId ?? null,
    inicio: inicio ? new Date(inicio).toISOString() : null, fim: fim ? new Date(fim).toISOString() : null,
    totalMs: total, maquinaMs: total - naoMaquina,
    categorias: acc,
    etapas: porEtapa, papeis: porPapel, subpassos: porSubpasso,
    chamadas: lista.length,
    lista: lista.map((c) => ({ ts: new Date(c.ts).toISOString(), ferramenta: c.name, etapa: c.etapa, subpasso: c.subpasso, papel: c.papel, execMs: c.tsResultado ? c.tsResultado - c.ts : null })),
    humano: { esperaMs: acc.humana, interacoes: interacoes.length, aprovacoes: interacoes.filter((i) => i.aprovacao).length, detalhe: interacoes },
    subida: { execucoes: subidas.length, detalhe: subidas, esperaOciosaMs: ociosa + fundoSubida },
    sondagem: { chamadas: sondagemCh.length, comErro: comErro.length, bloqueadasPorPermissao: bloqueadas.length },
    contexto: { arquivosLidos, releituras, totalBytesLidos: arquivosLidos.reduce((s, a) => s + a.bytes * a.leituras, 0), turnos, primeiroTurnoTokens: turnos[0]?.contextoTokens ?? null, maiorContextoTokens: Math.max(0, ...turnos.map((t) => t.contextoTokens)), leiturasRepetidas: [...leiturasTodas].filter(([, v]) => v > 1).map(([arquivo, vezes]) => ({ arquivo, vezes })) },
    usage: { total: uso, porEtapa: usoPorEtapa },
  };
}

/** Pasta de subagentes ao lado do transcript: <id>/subagents. */
export function pastaDeSubagentes(transcript) {
  const p = join(dirname(transcript), basename(transcript, '.jsonl'), 'subagents');
  return existsSync(p) ? p : null;
}

/** Tempo, etapas e tokens de cada subagente (um transcript por agente, com .meta.json ao lado). */
export function analisarSubagentes(pasta) {
  if (!pasta || !existsSync(pasta)) return [];
  const out = [];
  for (const nome of readdirSync(pasta).filter((n) => /^agent-.*\.jsonl$/.test(n)).sort()) {
    const arq = join(pasta, nome);
    const metaArq = arq.replace(/\.jsonl$/, '.meta.json');
    let meta = {}; try { meta = JSON.parse(readFileSync(metaArq, 'utf8')); } catch { /* sem meta */ }
    const linhas = lerLinhas(arq);
    const primeiro = linhas.find((o) => o.type === 'user');
    const prompt = typeof primeiro?.message?.content === 'string' ? primeiro.message.content : blocos(primeiro ?? { message: {} }).map((b) => b.text ?? '').join('\n');
    const papel = papelDeSubagente(meta.agentType ?? 'general-purpose', meta.description ?? '', prompt);
    const a = analisar(linhas, { papelPadrao: papel });
    out.push({ agente: basename(nome, '.jsonl'), tipo: meta.agentType ?? null, papel, descricao: meta.description ?? null, toolUseId: meta.toolUseId ?? null, inicio: a.inicio, fim: a.fim, ms: a.totalMs, chamadas: a.chamadas, etapas: a.etapas, categorias: a.categorias, usage: a.usage.total, contextoMaior: a.contexto.maiorContextoTokens });
  }
  return out;
}

/** Marcas de etapa gravadas pelos scripts (docs/ai/meter/etapas.jsonl). */
export function lerMarcas(arquivo) {
  if (!arquivo || !existsSync(arquivo)) return [];
  return readFileSync(arquivo, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/** Analise completa: sessao principal + subagentes + marcas. */
export function analisarTranscript(transcript, { subagentes, marcas } = {}) {
  const a = analisar(lerLinhas(transcript));
  const ag = analisarSubagentes(subagentes === undefined ? pastaDeSubagentes(transcript) : subagentes);
  const m = lerMarcas(marcas);
  return { transcript: basename(transcript), ...a, subagentes: ag, marcas: m };
}

// ---------- relatorio em texto ----------
const seg = (v) => (v / 1000).toFixed(1);
const pct = (v, t) => (t ? `${Math.round((100 * v) / t)}%` : '-');
const tab = (cab, linhas) => [`| ${cab.join(' | ')} |`, `| ${cab.map(() => '---').join(' | ')} |`, ...linhas.map((l) => `| ${l.join(' | ')} |`)].join('\n');

export function paraMarkdown(a, { titulo = 'Medicao do AIDLC' } = {}) {
  const T = a.totalMs;
  const linhasEtapa = Object.entries(a.etapas).sort((x, y) => soma4(y[1]) - soma4(x[1])).map(([e, v]) => [e, seg(soma4(v)), pct(soma4(v), T), seg(v.gerar), seg(v.exec), seg(v.fundo), seg(v.humana), String(v.chamadas)]);
  const linhasPapel = Object.entries(a.papeis).sort((x, y) => soma4(y[1]) - soma4(x[1])).map(([p, v]) => [p, seg(soma4(v)), pct(soma4(v), T), seg(v.gerar), seg(v.exec), seg(v.fundo), String(v.chamadas)]);
  const out = [`# ${titulo}`, '', `Sessao ${a.sessao ?? '-'} de ${a.inicio} ate ${a.fim}.`, '',
    `- Total: **${seg(T)} s**; espera humana: **${seg(a.categorias.humana)} s** (${a.humano.interacoes} mensagens do dono, ${a.humano.aprovacoes} parecem aprovacao); **tempo de maquina: ${seg(a.maquinaMs)} s**.`,
    `- Categorias (s): gerar ${seg(a.categorias.gerar)}, exec ${seg(a.categorias.exec)}, espera de segundo plano ${seg(a.categorias.fundo)}, espera humana ${seg(a.categorias.humana)}.`,
    `- ${a.chamadas} chamadas de ferramenta; ${a.subagentes.length} subagente(s).`, '',
    '## Por etapa (tempo em s; a espera humana aparece na etapa em que o assistente perguntou)', '',
    tab(['Etapa', 'Total', '% do total', 'Gerar', 'Exec', 'Fundo', 'Humana', 'Chamadas'], linhasEtapa), '',
    '## Por papel (quem gastou o tempo)', '',
    tab(['Papel', 'Total', '% do total', 'Gerar', 'Exec', 'Fundo', 'Chamadas'], linhasPapel), '',
    '## Subida', '', `- verificar-subida rodou **${a.subida.execucoes}** vez(es): ${a.subida.detalhe.map((d) => `${d.execMs != null ? seg(d.execMs) + ' s' : '?'}${d.emSegundoPlano ? ' (2o plano)' : ''}`).join('; ') || '-'}.`,
    `- Espera ociosa pela subida: ${seg(a.subida.esperaOciosaMs)} s.`, '',
    '## Sondagem do ambiente', '', `- ${a.sondagem.chamadas} chamadas de sondagem; ${a.sondagem.comErro} chamadas com erro; ${a.sondagem.bloqueadasPorPermissao} bloqueadas por permissao.`, ''];
  const sub = Object.entries(a.subpassos).filter(([, v]) => soma4(v) > 0).sort((x, y) => soma4(y[1]) - soma4(x[1]));
  if (sub.length) out.push('## Subpassos (por tipo de chamada)', '', tab(['Subpasso', 'Etapa', 'Total', 'Chamadas'], sub.map(([k, v]) => [k, v.etapa, seg(soma4(v)), String(v.chamadas)])), '');
  if (a.marcas?.length) {
    out.push('## Marcas de etapa dos scripts (relogio do script)', '', tab(['Origem', 'Etapa', 'Inicio', 'ms', 'ok'], a.marcas.map((m) => [m.origem, m.etapa, m.inicio, String(m.ms), String(m.ok)])), '');
  }
  if (a.subagentes.length) {
    out.push('## Subagentes', '', tab(['Agente', 'Papel', 'Inicio', 'Duracao s', 'Chamadas', 'Tokens saida', 'Tokens cache lido'], a.subagentes.map((s) => [s.agente, s.papel, s.inicio ?? '-', seg(s.ms), String(s.chamadas), String(s.usage.saida), String(s.usage.cacheLeitura)])), '');
  }
  out.push('## Tokens por etapa (sessao principal)', '', tab(['Etapa', 'Entrada', 'Saida', 'Cache lido', 'Cache criado'], Object.entries(a.usage.porEtapa).map(([e, u]) => [e, String(u.entrada), String(u.saida), String(u.cacheLeitura), String(u.cacheCriacao)])), '');
  out.push('## Carga de contexto', '', `- Contexto do primeiro turno: ${a.contexto.primeiroTurnoTokens ?? '-'} tokens; maior: ${a.contexto.maiorContextoTokens} tokens; ${a.contexto.turnos.length} turnos.`,
    `- Arquivos do toolkit lidos: ${a.contexto.arquivosLidos.length} (${Math.round(a.contexto.totalBytesLidos / 1024)} KB lidos no total); releituras: ${a.contexto.releituras.length}.`, '',
    tab(['Arquivo lido', 'Leituras', 'KB', 'Etapas'], a.contexto.arquivosLidos.slice(0, 25).map((f) => [f.arquivo.replace(/^.*[\\/](\.(?:ai|claude)[\\/])/, '$1').replace(/\\/g, '/'), String(f.leituras), (f.bytes / 1024).toFixed(1), f.etapas.join(', ')])), '');
  return out.join('\n');
}
const soma4 = (v) => v.gerar + v.exec + v.fundo + v.humana;

// ---------- CLI ----------
async function main() {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
  const arquivo = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
  if (!arquivo) { console.error('uso: node linha-do-tempo.mjs <transcript.jsonl> [--subagentes <pasta>] [--marcas <etapas.jsonl>] [--json]'); process.exit(2); }
  const a = analisarTranscript(resolve(arquivo), { subagentes: arg('subagentes') ? resolve(arg('subagentes')) : undefined, marcas: arg('marcas') ? resolve(arg('marcas')) : undefined });
  console.log(process.argv.includes('--json') ? JSON.stringify(a, null, 2) : paraMarkdown(a));
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main().catch((e) => { console.error(e?.stack ?? String(e)); process.exit(1); });
