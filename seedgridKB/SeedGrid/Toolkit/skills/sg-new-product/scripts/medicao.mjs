#!/usr/bin/env node
// Medicao do AIDLC de um produto: chave liga/desliga, marcas de etapa dos scripts e relatorio por sessao.
// Node sem dependencia. A medicao vem DESLIGADA: o sg-new-product pergunta no inicio do projeto ("vai medir o AIDLC deste produto?",
// padrao: nao). Desligada, NENHUM script grava nada e docs/ai/meter/ nao existe. Ligada, tudo vai para docs/ai/meter/ do produto.
//
//   node medicao.mjs estado   [--destino <pasta>]            mostra se a medicao esta ligada
//   node medicao.mjs ligar    [--destino <pasta>]            liga (grava .seedgrid/medicao.json)
//   node medicao.mjs desligar [--destino <pasta>]            desliga (nao apaga o que ja foi medido)
//   node medicao.mjs relatorio [--destino <pasta>] [--transcrito <arquivo.jsonl> | --sessao <id>] [--json]
//                                                            analisa a sessao (e as marcas) e grava docs/ai/meter/AAAA-MM-DD-HHMM-<sessao>.md/.json
//
// Marcas de etapa: docs/ai/meter/etapas.jsonl, uma linha por etapa: { schema, origem, etapa, inicio, fim, ms, ok, execucao, ...extra }.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ARQUIVO_CHAVE = '.seedgrid/medicao.json';
export const PASTA_MEDICAO = 'docs/ai/meter';

/** A medicao esta ligada? Sem arquivo, ou com `ativa` diferente de true: desligada (o padrao). */
export function medicaoAtiva(destino) {
  try { return JSON.parse(readFileSync(join(destino, ARQUIVO_CHAVE), 'utf8')).ativa === true; } catch { return false; }
}

/** Liga ou desliga. Desligar nao apaga nada: so para de gravar. */
export function definirMedicao(destino, ativa) {
  mkdirSync(join(destino, '.seedgrid'), { recursive: true });
  writeFileSync(join(destino, ARQUIVO_CHAVE), JSON.stringify({ schema: 1, ativa: !!ativa }, null, 2) + '\n');
  return !!ativa;
}

/**
 * Medidor de marcas de etapa. Desligado, e um objeto inerte (nao cria pasta nem arquivo).
 *   const m = criarMedidor(destino, 'verificar-subida');
 *   const fim = m.inicio('boot-backend'); ...; fim({ porta: 8080 });   // idempotente
 *   m.fecharAbertas(ok)   // no finally: fecha o que ficou aberto por retorno antecipado
 */
export function criarMedidor(destino, origem, { agora = () => Date.now(), execucao = String(Date.now()) } = {}) {
  const ligado = !!destino && medicaoAtiva(destino);
  const abertas = new Map();
  let seq = 0;
  const gravar = (linha) => {
    const pasta = join(destino, PASTA_MEDICAO);
    mkdirSync(pasta, { recursive: true });
    appendFileSync(join(pasta, 'etapas.jsonl'), JSON.stringify(linha) + '\n');
  };
  return {
    ligado,
    inicio(etapa, extra = {}) {
      if (!ligado) return () => {};
      const id = ++seq; const t0 = agora();
      const fechar = (extraFim = {}, ok = true) => {
        if (!abertas.has(id)) return;
        abertas.delete(id);
        const t1 = agora();
        gravar({ schema: 1, origem, etapa, inicio: new Date(t0).toISOString(), fim: new Date(t1).toISOString(), ms: t1 - t0, ok, execucao, ...extra, ...extraFim });
      };
      abertas.set(id, fechar);
      return fechar;
    },
    fecharAbertas(ok = false) { for (const f of [...abertas.values()]) f({}, ok); },
  };
}

/** Marcas gravadas (todas as execucoes). */
export function lerEtapas(destino) {
  const f = join(destino, PASTA_MEDICAO, 'etapas.jsonl');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/** Subpassos da subida: tempo de cada um e numero de execucoes do verificar-subida (por execucao distinta). */
export function resumoSubida(marcas) {
  const v = marcas.filter((m) => m.origem === 'verificar-subida');
  const execucoes = new Set(v.map((m) => m.execucao));
  const total = v.filter((m) => m.etapa === 'verificar-subida');
  const sub = {};
  for (const m of v.filter((x) => x.etapa !== 'verificar-subida')) { sub[m.etapa] ??= { ms: 0, vezes: 0 }; sub[m.etapa].ms += m.ms; sub[m.etapa].vezes++; }
  const totalMs = total.reduce((s, m) => s + m.ms, 0);
  return { execucoes: execucoes.size, totalMs, subpassos: Object.entries(sub).map(([etapa, x]) => ({ etapa, ms: x.ms, vezes: x.vezes, pct: totalMs ? Math.round((100 * x.ms) / totalMs) : null })).sort((a, b) => b.ms - a.ms) };
}

/** Pasta de transcripts do Claude Code para o diretorio do produto (o nome troca separadores por "-"). */
export function pastaDeTranscritosDe(destino) {
  const nome = resolve(destino).replace(/[:\\/._ ]/g, '-');
  return join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects', nome);
}

function transcritoMaisNovo(destino) {
  const pasta = pastaDeTranscritosDe(destino);
  if (!existsSync(pasta)) return null;
  const arqs = readdirSync(pasta).filter((n) => n.endsWith('.jsonl')).map((n) => ({ n, t: statSync(join(pasta, n)).mtimeMs })).sort((a, b) => b.t - a.t);
  return arqs[0] ? join(pasta, arqs[0].n) : null;
}

/** Gera e grava o relatorio da sessao. Desligada, nao grava nada e diz isso. */
export async function relatorio({ destino, transcrito, sessao, agora = new Date() }) {
  if (!medicaoAtiva(destino)) return { gravou: false, motivo: 'medicao desligada (node medicao.mjs ligar --destino <pasta>); nada foi gravado' };
  const lt = await import(pathToFileURL(join(fileURLToPath(new URL('.', import.meta.url)), 'linha-do-tempo.mjs')).href);
  let arq = transcrito ? resolve(transcrito) : sessao ? join(pastaDeTranscritosDe(destino), `${sessao}.jsonl`) : transcritoMaisNovo(destino);
  if (!arq || !existsSync(arq)) return { gravou: false, motivo: 'transcript da sessao nao encontrado (use --transcrito <arquivo.jsonl>)' };
  const marcas = join(destino, PASTA_MEDICAO, 'etapas.jsonl');
  const a = lt.analisarTranscript(arq, { marcas });
  const subida = resumoSubida(a.marcas);
  const pasta = join(destino, PASTA_MEDICAO);
  mkdirSync(pasta, { recursive: true });
  const stamp = agora.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const base = `${agora.toISOString().slice(0, 10)}-${stamp.slice(9)}-${String(a.sessao ?? 'sessao').slice(0, 8)}`;
  let aidlc = '0.0.0';
  try { aidlc = JSON.parse(readFileSync(join(destino, '.ai', 'toolkit-lock.json'), 'utf8')).contentVersion ?? aidlc; } catch { /* sem lock */ }
  let md = `---\naidlc: ${aidlc}\ntipo: medicao\nsessao: ${a.sessao ?? '-'}\n---\n` + lt.paraMarkdown(a, { titulo: 'Medicao do AIDLC desta sessao' });
  if (subida.execucoes) {
    md += `\n## Subida desmembrada (marcas do verificar-subida)\n\n- Execucoes distintas do verificar-subida: **${subida.execucoes}**; tempo total medido pelo script: ${(subida.totalMs / 1000).toFixed(1)} s.\n\n| Subpasso | s | vezes | % da subida |\n| --- | --- | --- | --- |\n${subida.subpassos.map((s) => `| ${s.etapa} | ${(s.ms / 1000).toFixed(1)} | ${s.vezes} | ${s.pct ?? '-'}% |`).join('\n')}\n`;
  }
  writeFileSync(join(pasta, `${base}.md`), md);
  writeFileSync(join(pasta, `${base}.json`), JSON.stringify({ ...a, subidaDesmembrada: subida }, null, 2) + '\n');
  return { gravou: true, md: join(pasta, `${base}.md`), json: join(pasta, `${base}.json`), analise: a };
}

async function main() {
  const [cmd] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
  const destino = resolve(arg('destino') ?? process.cwd());
  if (cmd === 'estado') console.log(medicaoAtiva(destino) ? 'ligada' : 'desligada');
  else if (cmd === 'ligar') { definirMedicao(destino, true); console.log('Medicao ligada: os relatorios vao para docs/ai/meter/.'); }
  else if (cmd === 'desligar') { definirMedicao(destino, false); console.log('Medicao desligada: nada mais sera gravado (o que ja foi medido fica).'); }
  else if (cmd === 'relatorio') {
    const r = await relatorio({ destino, transcrito: arg('transcrito'), sessao: arg('sessao') });
    if (!r.gravou) { console.log(r.motivo); process.exit(r.motivo.startsWith('medicao desligada') ? 0 : 1); }
    console.log(process.argv.includes('--json') ? JSON.stringify({ md: r.md, json: r.json }) : `Relatorio gravado em ${r.md}`);
  } else { console.error('uso: node medicao.mjs estado|ligar|desligar|relatorio [--destino <pasta>] [--transcrito <arquivo.jsonl>] [--sessao <id>]'); process.exit(2); }
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main().catch((e) => { console.error(e?.stack ?? String(e)); process.exit(1); });
