#!/usr/bin/env node
// Controle de um plano de tarefas no formato da skill sg-plan-goal. So le o arquivo do plano; nao altera nada.
//
//   node controle.mjs <plano.md> status                    progresso por fase
//   node controle.mjs <plano.md> checklist <fase> [--completa]
//                                                          toda tarefa [x] da fase precisa de uma linha "Evidencia:";
//                                                          com --completa tambem falha se sobrou tarefa aberta
//                                                          com --exceto-decisoes, tarefa aberta que depende (direta ou indiretamente) de uma [?]
//                                                          nao conta como problema: esta parada esperando o dono
//   node controle.mjs <plano.md> pendencias                perguntas ao dono: cada tarefa [?] (com Pergunta/Recomendacao do corpo)
//                                                          e as tarefas que ela bloqueia; sai 0 mesmo com pendencias
//   node controle.mjs <plano.md> varredura [--completa]    confere as tabelas de varredura (uma linha por item; [x] so com
//                                                          "Quem conferiu" e "Evidencia"; --completa falha se sobrou item aberto)
//   node controle.mjs <plano.md> fechamento               conferencia final: roda tudo (fases e varreduras) com --completa --exceto-decisoes,
//                                                          imprime a tabela Item | Motivo | Quem resolve das pendencias para repassar ao
//                                                          dono e lista o que foi PULADO (aberto sem "Pendencia:"); sai 1 se houver pulado
//   node controle.mjs <plano.md> portao                    PORTAO DE DECISOES: sai 1 se sobrou decisao do dono aberta (tarefa P<n>.F<f>.D<k>
//                                                          ou qualquer [?] que nao esteja [x]/[>]), ou se uma decisao [x] esta sem "Evidencia:".
//                                                          Vale so para a Fase 0 (o que da para prever sai ANTES de a execucao comecar);
//                                                          com o portao aberto, `proximas` nao libera ninguem. [?] que surge depois (duvida
//                                                          nova) nao fecha o portao: fica para o fim, salvo se parar tudo (`proximas` avisa).
//   node controle.mjs <plano.md> proximas [--max 4] [--json] [--sem-portao]
//                                                          tarefas abertas cujo depende-de ja esta todo [x], escolhidas
//                                                          para rodar em paralelo sem dois escrevendo no mesmo caminho
//
// Formato esperado (veja assets/plano-de-tarefas.md):
//   ## Fase 1 — Nome
//   - [ ] **T1.1 Titulo** (`depende-de`: T0.1, T0.2; `escreve`: src/a.ts, tests/a.test.ts)
//     - Aceite: ...
//     - Evidencia: <comando, teste ou hash>      (so quando a tarefa vira [x])
// Estados: [ ] aberta, [~] em andamento, [x] feita, [>] adiada, [?] decisao do dono. Sai 1 se a conferencia falhar.
// Pendencia: item aberto que nao terminou tem uma linha `Pendencia: ... Quem resolve: <quem> ...` (Motivo e Desde sao opcionais mas
// recomendados). Com a pendencia completa o item aberto NAO e problema nas conferencias com --completa (e repassado ao dono no
// `fechamento`); sem ela, e item esquecido e volta ao ciclo. O texto entre < > do modelo nao conta como pendencia.
// Custo (a partir do aidlc VERSAO_CUSTO, comparacao numerica no X.Y.Z inicial; o sufixo -plt... e ignorado): no `checklist` e no
// `fechamento`, (a) tarefa [x] com id T<n> sem linha "Custo:" e problema (decisao D<n> nunca e cobrada); (b) fase fechada (toda
// tarefa [x] ou [>], com ao menos uma T<n> [x]) sem "**Custo da fase" e problema; (c) a Fase FIM fechada sem "**Custo do plano" e
// problema. Plano com aidlc anterior nao e cobrado; plano sem aidlc tambem nao (com aviso).
// Quebra por modulo (P236.F8.T3; aviso, nunca problema; o codigo de saida nao muda): com aidlc >= VERSAO_CUSTO, `checklist`, `status` e `proximas` avisam da tarefa
// aberta cujo `escreve` tem dois ou mais modulos de codigo pelo mapa do sg-custo (assets/mapa-custo.json + .ai/local/mapa-custo.json; KB/Toolkit nao conta)
// e que nao tem a linha `- Custo-de:`. Sem o mapa (ou sem a skill sg-custo), o aviso fica desligado em silencio.
// Uma sessao por plano (P236.F9.T6; D14 (e), D16; aviso, nunca problema; o codigo de saida nao muda): `status`, `checklist` e `proximas` avisam quando o mesmo id
// de sessao esta no `sessoes-coordenacao` deste plano e de outro plano aberto da mesma pasta de planos (`planos/` do work ou `docs/ai/plans/` do host, com
// subpastas, fora de arquivo/), salvo sessao "geral" (`scripts/sessoes-gerais.json` na raiz do work; so lido se existir) ou com liberacao
// (`sessoes-liberadas: [id@data]` em qualquer dos planos). Plano sem o campo nao avisa. Leitura propria do cabecalho (o sessao-plano.mjs importa este arquivo).
// Marcas de estado (D17; a partir do aidlc VERSAO_CUSTO OU em qualquer plano em que alguma tarefa ja traga uma das linhas): toda tarefa
// [x] (decisao D<n> nunca e cobrada) precisa das 3 linhas "- Dev:", "- Revisor:" e "- QA:", cada uma "[x] <agente> <evidencia>" ou
// "n/a <motivo>" ([ ] e [~] = ainda nao feita = problema no [x]); o agente do Revisor tem de ser diferente do agente do Dev (comparado
// sem maiusculas). No `checklist` e no `fechamento`. `status` e `proximas` mostram em qual das 3 a tarefa aberta esta parada.
// Plano antigo, sem aidlc >= VERSAO_CUSTO e sem nenhuma das linhas, continua passando. Migracao dos planos abertos: migrar-marcas.mjs.
//
// Fila e marcas por comando (D18 e D19; o unico comando que ESCREVE no plano e o `marcar`, e quem o roda e so o documentador):
//   node controle.mjs <plano.md> fila [dev|revisor|qa] [--json]
//                                                          o que cada papel pode pegar: dev = tarefa aberta com depende-de [x] e Dev nao
//                                                          fechado; revisor = Dev fechado e Revisor nao; qa = Dev e Revisor fechados e QA
//                                                          nao; "fechar" = as 3 fechadas e a tarefa ainda aberta. Sai 0 (e so leitura).
//   node controle.mjs <plano.md> fila [papel] --aguardar [--timeout seg] [--intervalo seg]
//                                                          bloqueia no script (sem LLM) ate algum papel ter trabalho (sai 0), o plano fechar
//                                                          (sai 3) ou estourar o timeout (padrao 1500 s; sai 4); relê o plano a cada
//                                                          --intervalo (padrao 10 s). Para o Monitor, em execucao sem supervisao.
//   node controle.mjs <plano.md> marcar <tarefa> dev|revisor|qa --agente <nome> --evidencia <texto> [--substituir] [--package <package.json>]
//   node controle.mjs <plano.md> marcar <tarefa> revisor|qa --na "<motivo>"    grava "- Revisor|QA: n/a <motivo>"; nunca para dev; motivo obrigatorio;
//                                                          so se o escreve da tarefa for documentacao (.md), o plano ou nada; mesmas recusas de ordem etc.
//   node controle.mjs <plano.md> marcar --relatorio <arquivo>    tarefa, papel, agente e evidencia vem do relatorio padrao do agente
//                                                          (assets/relatorio-de-agente.md); so Veredito "aprovado" grava.
//                                                          Grava a linha "- Dev|Revisor|QA: [x] <agente> <evidencia>" da tarefa. Recusa (sai 1,
//                                                          nada muda): tarefa aberta so; Dev antes do depende-de [x]; Revisor antes do Dev; QA antes
//                                                          do Revisor; Revisor igual ao Dev; marca ja feita com outro conteudo (sem --substituir).
//                                                          A mesma marca de novo e idempotente. Trava de arquivo (<plano>.lock): marcacoes
//                                                          simultaneas nao se perdem (token na trava; gravacao atomica por arquivo temporario e rename). Preserva CRLF/LF e BOM.
//                                                          Evidencia do QA (trava anti-esquecimento, NAO prova que rodou): TODO par "`comando` -> saida" precisa de comando
//                                                          com mais de uma palavra que exista (package.json, linha Evidencia: de outra tarefa, escreve da tarefa, `node dist/cli.js <sub>` (sub NAO conferido)
//                                                          ou `node --test <arquivo relativo em tests/ ou build-test/ que exista>`).
//                                                          --substituir nao troca marca n/a nem marca com outra posterior ja fechada.
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, linkSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Aviso de quebra por modulo (P236.F8.T3): reaproveita lerMapa, caminhosDoEscreve e moduloDoCaminho do consolidar.mjs (sg-custo). A importacao
// e opcional: sem a skill sg-custo ao lado, o aviso fica desligado em silencio e o resto do controle funciona como antes.
let CONSOLIDAR = null;
try { CONSOLIDAR = await import('../../sg-custo/scripts/consolidar.mjs'); } catch { CONSOLIDAR = null; }

const MAX_PADRAO = 4;
const ID = /^[A-Za-z][0-9A-Za-z]*\.[0-9A-Za-z.]+$/;
export const VERSAO_CUSTO = '0.10.0';

/** Valor do campo `aidlc:` do cabecalho (primeiros 600 caracteres), sem aspas; null se ausente. */
export function aidlcDe(texto) {
  const m = /^aidlc:[ \t]*["']?([^\s"'#]+)/m.exec(String(texto).replace(/^﻿/, '').slice(0, 600));
  return m ? m[1] : null;
}

/** Compara o X.Y.Z inicial de duas versoes, numericamente (0.10.0 > 0.9.9; 0.10.0-plt.0.7.0 == 0.10.0). null se nao der para ler. */
export function compararVersao(a, b) {
  const p = (v) => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? '').trim()); return m ? m.slice(1, 4).map(Number) : null; };
  const x = p(a); const y = p(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** O plano e cobrado pelo custo? So com aidlc >= VERSAO_CUSTO. Ausente ou ilegivel: nao (o chamador avisa). */
export function cobraCusto(aidlc) {
  const c = aidlc ? compararVersao(aidlc, VERSAO_CUSTO) : null;
  return c !== null && c >= 0;
}

export const ROTULOS_MARCA = ['Dev', 'Revisor', 'QA'];

/** Valor de uma marca: { tipo: 'aberta'|'andamento'|'feita'|'na'|'invalida', agente, texto } ou null (linha ausente ou placeholder <...>). */
export function lerMarca(valor) {
  const v = String(valor ?? '').trim();
  if (!v || v.startsWith('<')) return null;
  const x = /^\[([ ~xX])\]\s*(.*)$/.exec(v);
  if (x) {
    if (x[1] === ' ') return { tipo: 'aberta', agente: null, texto: x[2] };
    if (x[1] === '~') return { tipo: 'andamento', agente: null, texto: x[2] };
    // aceita "[x] toolkit evidencia" e a forma corrente dos planos "[x] agente `toolkit` (...)": a palavra "agente" e as crases saem
    const partes = x[2].trim().replace(/^agente\s+/i, '').split(/\s+/).filter(Boolean);
    const agente = (partes[0] ?? '').replace(/^[`"'*]+|[`"'*:,;.]+$/g, '');
    const texto = partes.slice(1).join(' ');
    return agente && texto ? { tipo: 'feita', agente, texto } : { tipo: 'invalida', agente: agente || null, texto, motivo: 'precisa de "[x] <agente> <evidencia>"' };
  }
  const n = /^n\/a\b[\s:(—–-]*(.*?)\)?\s*$/i.exec(v);
  if (n) return n[1].trim() ? { tipo: 'na', agente: null, texto: n[1].trim() } : { tipo: 'invalida', agente: null, texto: '', motivo: '"n/a" precisa de motivo' };
  return { tipo: 'invalida', agente: null, texto: v, motivo: 'use [ ], [~], "[x] <agente> <evidencia>" ou "n/a <motivo>"' };
}

/** Indentacao do nivel da tarefa: a da primeira linha de lista indentada do corpo (a de "Aceite:", "Evidencia:"...); null se nao ha. */
export function indentDoCorpo(corpo) {
  for (const l of corpo) { const m = /^([ \t]+)[-*]\s/.exec(l); if (m) return m[1]; }
  return null;
}

/**
 * Valor da marca `rot` (Dev, Revisor ou QA, exatos, com maiusculas) no corpo da tarefa: so a linha no nivel da tarefa (mesma
 * indentacao de "Evidencia:"); subitem livre mais fundo ("    - revisor: aprovado") nao e marca. A primeira linha que segue o formato
 * (lerMarca valido) vale; linha fora do formato ou placeholder conta como ausente (null).
 */
export function acharMarca(corpo, rot, indent = indentDoCorpo(corpo)) {
  if (indent === null) return null;
  const re = new RegExp(`^${indent}[-*]\\s+${rot}[ \\t]*:[ \\t]*(.*)$`);
  for (const l of corpo) {
    const m = re.exec(l);
    const v = m ? lerMarca(m[1]) : null;
    if (v && v.tipo !== 'invalida') return v;
  }
  return null;
}

/** As 3 marcas do corpo da tarefa: { Dev, Revisor, QA }, cada uma lerMarca ou null (linha ausente ou fora do formato). */
export function lerMarcas(corpo) {
  const indent = indentDoCorpo(corpo);
  const r = {};
  for (const rot of ROTULOS_MARCA) r[rot] = acharMarca(corpo, rot, indent);
  return r;
}
const temAlgumaMarca = (t) => ROTULOS_MARCA.some((r) => t.marcas[r]);
const fechada = (m) => m && (m.tipo === 'feita' || m.tipo === 'na');
/** Em qual das 3 a tarefa esta parada: 'Dev' | 'Revisor' | 'QA' | 'completa' (as 3 fechadas); null se a tarefa nao tem nenhuma das linhas. */
export function etapaDe(t) {
  if (!temAlgumaMarca(t)) return null;
  for (const r of ROTULOS_MARCA) if (!fechada(t.marcas[r])) return r;
  return 'completa';
}
/** O plano e cobrado pelas marcas? aidlc >= VERSAO_CUSTO ou alguma tarefa ja traz uma das linhas. */
const cobraMarcas = (todas, aidlc) => cobraCusto(aidlc) || todas.some(temAlgumaMarca);
const norm = (a) => String(a ?? '').toLowerCase();

/** Problemas das marcas de uma fase: tarefa [x] (nao decisao) sem as 3 marcas fechadas, ou com o revisor igual ao dev. Vazio se o plano nao e cobrado. */
export function problemasDeMarcas(plano, fase) {
  if (!plano.cobraMarcas) return [];
  const erros = [];
  for (const t of fase.tarefas) {
    if (t.estado !== 'x' || ehDecisao(t)) continue;
    for (const r of ROTULOS_MARCA) {
      const m = t.marcas[r];
      if (!m) erros.push(`${t.id}: tarefa [x] sem a linha "- ${r}:" (use "[x] <agente> <evidencia>" ou "n/a <motivo>")`);
      else if (m.tipo === 'aberta' || m.tipo === 'andamento') erros.push(`${t.id}: tarefa [x] com "${r}:" ainda ${m.tipo === 'aberta' ? '[ ]' : '[~]'} (a marca ${r} nao foi feita)`);
      else if (m.tipo === 'invalida') erros.push(`${t.id}: "${r}:" invalida (${m.motivo ?? 'formato'})`);
    }
    const d = t.marcas.Dev; const v = t.marcas.Revisor;
    if (d && v && d.tipo === 'feita' && v.tipo === 'feita' && norm(d.agente) === norm(v.agente)) erros.push(`${t.id}: Revisor igual ao Dev (${v.agente}); o revisor tem de ser outro agente`);
  }
  return erros;
}

/** Tarefas abertas com marcas que ja saíram do Dev ou estao em andamento: { id, etapa } (para status e proximas). */
export function etapasParadas(plano) {
  return plano.todas
    .filter((t) => (t.estado === ' ' || t.estado === '~') && !ehDecisao(t))
    .map((t) => ({ id: t.id, etapa: etapaDe(t) }))
    .filter((e) => e.etapa && (e.etapa !== 'Dev' || plano.todas.find((t) => t.id === e.id).estado === '~'));
}

const ehTarefaT = (t) => /\.T\d+$/.test(t.id);
/** Linha "- Custo: <valor>" no corpo da tarefa (vazia ou placeholder `<...>` nao conta; "Custo-de:" nao e esta linha). */
const temCusto = (corpo) => /^\s*[-*]\s+Custo\s*:[ \t]*[^\s<]/im.test(corpo.join('\n'));
/**
 * Linha de resumo "**Custo da fase F2:** US$ 1,20" (ou "**Custo do plano:** ...") com valor preenchido, fora de bloco de codigo
 * (``` ou ~~~). O rotulo e exato: "Custo da fase F2" nao aceita o resumo da F1 nem o da F20.
 */
const temResumo = (linhas, rotulo) => {
  const re = new RegExp(`^\\s*\\*\\*${rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^*]*\\*\\*\\s*:?\\s*(.*)$`, 'i');
  let cerca = null;
  for (const l of linhas) {
    const c = /^\s*(`{3,}|~{3,})/.exec(l);
    if (c) {
      if (cerca === null) cerca = c[1];
      else if (c[1][0] === cerca[0] && c[1].length >= cerca.length) cerca = null;
      continue;
    }
    if (cerca !== null) continue;
    const m = re.exec(l);
    if (m && /^[^\s<]/.test(m[1].trim())) return true;
  }
  return false;
};
/** Rotulo da fase no resumo: F1, F3b (a chave numerica ganha o F); FIM e outras chaves ficam como estao. */
const rotuloDaFase = (f) => (/^\d/.test(f.chave) ? `F${f.chave}` : f.chave);
const ehFaseFim = (f) => /^FIM$/i.test(f.chave);
/** Fase fechada para a cobranca: nenhuma tarefa aberta, [~] ou [?] (so [x] e [>]) e ao menos uma T<n> [x]. */
const faseFechada = (f) => f.tarefas.length > 0 && f.tarefas.every((t) => t.estado === 'x' || t.estado === '>') && f.tarefas.some((t) => t.estado === 'x' && ehTarefaT(t));
const numeroDoPlano = (plano) => { for (const t of plano.todas) { const m = /^P(\d+)\./.exec(t.id); if (m) return m[1]; } return '<plano>'; };
const CUSTO = 'node .ai/skills/sg-custo/scripts/custo.mjs';

/** Problemas de custo de uma fase (D4: (a) tarefa, (b) resumo da fase, (c) resumo do plano na FIM). Vazio se o plano nao e cobrado. */
export function problemasDeCusto(plano, fase) {
  if (!plano.cobraCusto) return [];
  const n = numeroDoPlano(plano);
  const erros = [];
  for (const t of fase.tarefas) {
    if (t.estado === 'x' && ehTarefaT(t) && !temCusto(t.corpo)) erros.push(`${t.id}: tarefa [x] sem linha "Custo:" (aidlc ${plano.aidlc} >= ${VERSAO_CUSTO}; rode \`${CUSTO} ${n} tarefa ${t.id} --curto\`, ou "Custo: sem uso marcado")`);
  }
  if (faseFechada(fase)) {
    if (ehFaseFim(fase)) {
      if (!temResumo(fase.linhas, 'Custo do plano')) erros.push(`fase ${fase.chave}: fechada sem "**Custo do plano:**" (rode \`${CUSTO} ${n} resumo --curto\` e cole o bloco no fim da fase)`);
    } else if (!temResumo(fase.linhas, `Custo da fase ${rotuloDaFase(fase)}`)) {
      erros.push(`fase ${fase.chave}: fechada sem "**Custo da fase ${rotuloDaFase(fase)}:**" (rode \`${CUSTO} ${n} fase ${fase.chave} --curto\` e cole o bloco depois da ultima tarefa)`);
    }
  }
  return erros;
}

/** Aviso (nao problema) quando o plano nao tem aidlc: a cobranca de custo fica desligada. */
export function avisosDeCusto(plano) {
  return plano.aidlc ? [] : [`plano sem "aidlc:" no cabecalho: cobranca de custo desligada (vale a partir do aidlc ${VERSAO_CUSTO})`];
}

/** "- Custo-de: <modulo>" no corpo da tarefa, com valor (mesma leitura do consolidar.mjs: primeiro token, sem crases; vazio ou `<...>` nao conta). */
const temCustoDe = (corpo) => corpo.some((l) => {
  const m = /^\s*[-*]\s+Custo-de:\s*(.+?)\s*$/.exec(l);
  const v = m ? m[1].replace(/`/g, '').trim().split(/\s+/)[0] : '';
  return Boolean(v) && !/[<>]/.test(v);
});

/**
 * Mapa de modulos do sg-custo: assets/mapa-custo.json (padrao, ao lado desta skill) e .ai/local/mapa-custo.json (override do projeto).
 * Devolve { mapa } ou { mapa: null } quando nao ha como ler (skill sg-custo ausente ou mapa padrao ausente: desligado em silencio) ou
 * { mapa: null, erro } quando o JSON esta quebrado (o aviso diz isso; nunca vira problema).
 */
export function lerMapaDeModulos(aqui = import.meta.url) {
  if (!CONSOLIDAR) return { mapa: null };
  const padrao = fileURLToPath(new URL('../../sg-custo/assets/mapa-custo.json', aqui));
  const override = fileURLToPath(new URL('../../../local/mapa-custo.json', aqui));
  if (!existsSync(padrao)) return { mapa: null };
  try { return { mapa: CONSOLIDAR.lerMapa(padrao, override) }; } catch (e) { return { mapa: null, erro: e.message }; }
}

/** Modulos de codigo do `escreve` da tarefa pelo mapa (sem repetir; fora o modulo de KB/Toolkit e o que nao casa). */
export function modulosDeCodigo(tarefa, mapa) {
  const cru = /`?escreve`?\s*:\s*([^)]*)\)/i.exec(tarefa.cabecalho);
  const achados = new Set();
  for (const c of CONSOLIDAR.caminhosDoEscreve(cru ? cru[1] : '')) {
    const m = CONSOLIDAR.moduloDoCaminho(c, mapa);
    if (m && m !== mapa.moduloNaoCodigo) achados.add(m);
  }
  return [...achados].sort();
}

/**
 * Avisos (nunca problemas) de tarefa que escreve em dois ou mais modulos de codigo sem `Custo-de:`. So para plano cobrado pelo custo
 * (aidlc >= VERSAO_CUSTO), tarefa T<n> aberta ([ ], [~] ou [?]). `mapa` injetavel (teste); o padrao e lerMapaDeModulos().
 * `ids` restringe as tarefas (checklist: as da fase; proximas: as prontas).
 */
export function avisosDeModulos(plano, { ids = null, leitura = null } = {}) {
  if (!plano.cobraCusto) return [];
  const l = leitura ?? lerMapaDeModulos();
  if (!l.mapa) return l.erro ? [`aviso de quebra por modulo desligado: ${l.erro}`] : [];
  const avisos = [];
  for (const t of plano.todas) {
    if (!ehTarefaT(t) || (t.estado !== ' ' && t.estado !== '~' && t.estado !== '?')) continue;
    if (ids && !ids.has(t.id)) continue;
    if (temCustoDe(t.corpo)) continue;
    const mods = modulosDeCodigo(t, l.mapa);
    if (mods.length >= 2) avisos.push(`${t.id}: escreve em ${mods.length} modulos de codigo (${mods.join(', ')}); quebre em uma tarefa por modulo, ou, se for bump em cascata, acrescente "- Custo-de: <modulo de origem>"`);
  }
  return avisos;
}

/** Lista em linha do cabecalho do plano (`chave: [a, b]`); [] se ausente ou fora do formato em linha. Cabecalho = entre os dois `---` iniciais. */
export function listaDoCabecalho(texto, chave) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return { itens: [], status: '', numero: null };
  const cab = m[1];
  const campo = (k) => new RegExp('^' + k + ':[ \\t]*(.*?)[ \\t]*$', 'm').exec(cab)?.[1] ?? null;
  const l = campo(chave);
  const lm = l === null ? null : /^\[\s*(.*?)\s*\](?:\s+#.*)?$/.exec(l);
  const itens = lm && lm[1] !== '' ? lm[1].split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : [];
  const status = (campo('status') ?? '').replace(/^"(.*)"$/, '$1').replace(/\s+#.*$/, '').trim();
  const n = campo('numero');
  return { itens, status, numero: n && /^\d+$/.test(n) ? Number(n) : null };
}

/** Pasta de planos do arquivo (ancestral `planos` ou `plans`) e a raiz do work/host (onde fica scripts/sessoes-gerais.json). Sem ancestral: a pasta do plano. */
function pastaDePlanos(arquivo) {
  let d = dirname(resolve(arquivo));
  for (let atual = d; ; atual = dirname(atual)) {
    const nome = basename(atual);
    if (nome === 'planos' || nome === 'plans') {
      const pai = dirname(atual);
      const raiz = nome === 'plans' && basename(pai) === 'ai' && basename(dirname(pai)) === 'docs' ? dirname(dirname(pai)) : pai;
      return { pasta: atual, raiz, recursivo: true };
    }
    if (dirname(atual) === atual) return { pasta: d, raiz: null, recursivo: false };
  }
}

function planosDaPasta(dir, recursivo, out = []) {
  let es; try { es = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  es.sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)); // ordem estavel em qualquer sistema de arquivos
  for (const e of es) {
    if (e.isDirectory()) { if (recursivo && e.name !== 'arquivo') planosDaPasta(join(dir, e.name), true, out); }
    else if (e.name.endsWith('.md')) out.push(join(dir, e.name));
  }
  return out;
}

const rotuloDePlano = (arq, numero) => (numero !== null ? `P${numero} (${basename(arq)})` : basename(arq));

/**
 * Avisos (nunca problemas) de sessao de coordenacao em dois planos abertos da mesma pasta (regra: uma sessao de coordenacao por plano).
 * `gerais` injetavel (teste: lista de ids); o padrao le `scripts/sessoes-gerais.json` da raiz so se o arquivo existir ({"sessoes":["<id>"]} ou lista).
 */
export function avisosDeSessoes(arquivo, texto, { gerais = null } = {}) {
  const eu = listaDoCabecalho(texto, 'sessoes-coordenacao');
  if (!eu.itens.length) return [];
  const { pasta, raiz, recursivo } = pastaDePlanos(arquivo);
  const meu = resolve(arquivo);
  let ids = gerais;
  if (!ids) {
    ids = [];
    const g = raiz ? join(raiz, 'scripts', 'sessoes-gerais.json') : null;
    if (g && existsSync(g)) {
      try {
        const j = JSON.parse(readFileSync(g, 'utf8').replace(/^﻿/, ''));
        const l = Array.isArray(j) ? j : Array.isArray(j?.sessoes) ? j.sessoes : [];
        ids = l.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
      } catch { ids = []; }
    }
  }
  const meusLib = listaDoCabecalho(texto, 'sessoes-liberadas').itens;
  const outros = [];
  for (const a of planosDaPasta(pasta, recursivo)) {
    if (resolve(a) === meu) continue;
    let t; try { t = readFileSync(a, 'utf8'); } catch { continue; }
    const c = listaDoCabecalho(t, 'sessoes-coordenacao');
    if (!c.itens.length || ['concluido', 'abandonado'].includes(c.status)) continue;
    outros.push({ arq: a, numero: c.numero, coord: c.itens, lib: listaDoCabecalho(t, 'sessoes-liberadas').itens });
  }
  const liberada = (id, lib) => lib.some((x) => x.startsWith(id + '@'));
  const avisos = [];
  for (const id of eu.itens) {
    if (ids.includes(id)) continue;
    const com = outros.filter((o) => o.coord.includes(id));
    if (!com.length) continue;
    if (liberada(id, meusLib) || com.some((o) => liberada(id, o.lib))) continue;
    avisos.push(`sessao ${id} esta no sessoes-coordenacao de dois planos: ${rotuloDePlano(arquivo, eu.numero)} e ${com.map((o) => rotuloDePlano(o.arq, o.numero)).join(', ')}; vale uma sessao de coordenacao por plano (abra outra sessao, ou peca ao dono a liberacao com \`trava-sessao.mjs --liberar\` / marque a sessao como geral em scripts/sessoes-gerais.json)`);
  }
  return avisos;
}

/** Linha `Pendencia: ...` do corpo da tarefa: { texto, motivo, quem, desde } ou null (ausente ou placeholder `<...>` do modelo). */
export function lerPendencia(corpo) {
  const m = /^\s*[-*]\s+Pend[eê]ncia\s*:\s*(.+)$/im.exec(corpo.join('\n'));
  if (!m) return null;
  const texto = m[1].trim();
  if (/^</.test(texto)) return null;
  const quem = /Quem resolve\s*:\s*([^;.]+)/i.exec(texto);
  const motivoRotulado = /Motivo\s*:\s*([^;]+?)\s*(?:;|Quem resolve|$)/i.exec(texto);
  const motivo = motivoRotulado ? motivoRotulado[1].trim() : texto.split(/Quem resolve/i)[0].trim().replace(/[.;\s]+$/, '');
  const desde = /Desde\s*:\s*([0-9-]+)/i.exec(texto);
  return { texto, motivo, quem: quem ? quem[1].trim() : null, desde: desde ? desde[1] : null };
}

export function lerPlano(texto) {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const fases = [];
  let fase = null;
  let tarefa = null;
  for (const linha of linhas) {
    const f = /^##\s+Fase\s+(.+?)\s*$/.exec(linha);
    if (f) {
      fase = { titulo: f[1], chave: f[1].split(/[\s—–:-]+/)[0], tarefas: [], linhas: [] };
      fases.push(fase);
      tarefa = null;
      continue;
    }
    if (/^#{1,2}\s/.test(linha)) { fase = null; tarefa = null; continue; } // outro titulo: fecha a fase atual
    if (fase) fase.linhas.push(linha); // texto da fase (inclui o resumo de custo depois da ultima tarefa)
    const t = /^\s*[-*]\s+\[([ x~>?])\]\s+\*\*(\S+?)[\s:—–-]/.exec(linha);
    if (t && fase) {
      tarefa = { id: t[2].replace(/[*:]+$/, ''), estado: t[1], cabecalho: linha, corpo: [], fase: fase.chave };
      fase.tarefas.push(tarefa);
      continue;
    }
    if (tarefa) tarefa.corpo.push(linha);
  }
  const todas = fases.flatMap((x) => x.tarefas);
  for (const t of todas) {
    const cab = t.cabecalho;
    const dep = /`?depende-de`?\s*:\s*([^;)]*)/i.exec(cab);
    t.dependeDe = dep ? dep[1].split(/[,\s]+/).map((s) => s.replace(/[`.;]+$/g, '')).filter((s) => ID.test(s)) : [];
    const esc = /`?escreve`?\s*:\s*([^)]*)\)/i.exec(cab);
    t.escreve = esc ? esc[1].split(',').map((s) => s.replace(/[`]/g, '').trim()).filter(Boolean) : [];
    t.pendencia = lerPendencia(t.corpo);
    t.marcas = lerMarcas(t.corpo);
    t.temEvidencia = /Evid[eê]ncia\s*(\([^)]*\))?\s*:\s*\S/i.test(t.corpo.join('\n')) || /Evid[eê]ncia\s*(\([^)]*\))?\s*:\s*\S/i.test(cab);
  }
  const aidlc = aidlcDe(texto);
  return { fases, todas, aidlc, cobraCusto: cobraCusto(aidlc), cobraMarcas: cobraMarcas(todas, aidlc) };
}

const mesmoCaminho = (a, b) => {
  const n = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '');
  const x = n(a), y = n(b);
  return x === y || x.startsWith(y + '/') || y.startsWith(x + '/');
};

/** Tarefas abertas prontas (todo depende-de feito) que podem ir juntas: ate `max`, sem caminhos de escrita em comum. */
export function proximas(plano, max = MAX_PADRAO) {
  const feitas = new Set(plano.todas.filter((t) => t.estado === 'x').map((t) => t.id));
  const emAndamento = plano.todas.filter((t) => t.estado === '~');
  const prontas = plano.todas.filter((t) => t.estado === ' ' && t.dependeDe.every((d) => feitas.has(d)));
  const bloqueadas = plano.todas.filter((t) => t.estado === ' ' && !t.dependeDe.every((d) => feitas.has(d)));
  const escolhidas = [];
  const espera = [];
  const ocupados = emAndamento.flatMap((t) => t.escreve.map((p) => ({ p, id: t.id })));
  for (const t of prontas) {
    const sem = t.escreve.length === 0;
    const conflito = sem ? null : [...ocupados, ...escolhidas.flatMap((c) => c.escreve.map((p) => ({ p, id: c.id })))].find((o) => t.escreve.some((p) => mesmoCaminho(p, o.p)));
    if (conflito) espera.push({ id: t.id, motivo: `escreve em caminho comum com ${conflito.id}` });
    else if (escolhidas.length >= max) espera.push({ id: t.id, motivo: `acima do limite de ${max} agentes (so em worktree, plano da fase define o teto)` });
    else escolhidas.push(t);
  }
  return {
    paralelo: escolhidas.map((t) => t.id),
    semDeclararEscreve: escolhidas.filter((t) => t.escreve.length === 0).map((t) => t.id),
    espera,
    bloqueadas: bloqueadas.map((t) => ({ id: t.id, falta: t.dependeDe.filter((d) => !feitas.has(d)) })),
    emAndamento: emAndamento.map((t) => t.id),
    etapas: etapasParadas(plano),
  };
}

const ehDecisao = (t) => /\.D\d+$/.test(t.id);
const naFase0 = (t) => /\.F0\./.test(t.id) || t.fase === '0' || t.fase === 'F0';

/** Parada total: ha duvida [?] aberta, nada esta em andamento, nada pode rodar e o que resta esta esperando por ela. */
export function paradaTotal(plano) {
  const duvidas = plano.todas.filter((t) => t.estado === '?').map((t) => t.id);
  if (!duvidas.length) return [];
  const r = proximas(plano);
  const esperando = bloqueadasPorDecisao(plano);
  return r.paralelo.length === 0 && r.emAndamento.length === 0 && esperando.size > 0 ? duvidas : [];
}

/**
 * Portao de decisoes: toda decisao do dono se fecha na Fase 0, antes de qualquer execucao.
 * abertas = decisao (id .D<n>) ou tarefa [?] que ainda nao esta [x] (nem [>], adiada para outro plano);
 * surgidas = duvida nova aberta fora da Fase 0 (nao previsivel): nao fecha o portao, vai ao dono no fim; se parar tudo, na hora.
 */
export function portao(plano) {
  const decisoes = plano.todas.filter((t) => ehDecisao(t) || t.estado === '?');
  const abertas = decisoes.filter((t) => naFase0(t) && t.estado !== 'x' && t.estado !== '>').map((t) => t.id);
  const surgidas = decisoes.filter((t) => !naFase0(t) && t.estado !== 'x' && t.estado !== '>').map((t) => t.id);
  const semEvidencia = decisoes.filter((t) => t.estado === 'x' && !t.temEvidencia).map((t) => t.id);
  const parada = paradaTotal(plano);
  return { aberto: abertas.length > 0 || semEvidencia.length > 0, abertas, surgidas, semEvidencia, paradaTotal: parada };
}

/** Tarefas abertas que dependem, direta ou indiretamente, de uma tarefa [?] (decisao do dono). */
export function bloqueadasPorDecisao(plano) {
  const porId = new Map(plano.todas.map((t) => [t.id, t]));
  const memo = new Map();
  const depende = (t, visitados = new Set()) => {
    if (memo.has(t.id)) return memo.get(t.id);
    if (visitados.has(t.id)) return false;
    visitados.add(t.id);
    const r = t.dependeDe.some((d) => { const x = porId.get(d); return x && (x.estado === '?' || depende(x, visitados)); });
    memo.set(t.id, r);
    return r;
  };
  return new Set(plano.todas.filter((t) => (t.estado === ' ' || t.estado === '~') && depende(t)).map((t) => t.id));
}

/** Perguntas ao dono: cada tarefa [?], com as linhas do corpo, e as tarefas que ficam esperando por ela. */
export function pendencias(plano) {
  const porId = new Map(plano.todas.map((t) => [t.id, t]));
  const esperaPor = (alvo) => plano.todas.filter((t) => {
    const vistos = new Set();
    const alcanca = (x) => x.dependeDe.some((d) => { if (d === alvo) return true; if (vistos.has(d)) return false; vistos.add(d); const y = porId.get(d); return y ? alcanca(y) : false; });
    return alcanca(t);
  }).map((t) => t.id);
  return plano.todas.filter((t) => t.estado === '?').map((t) => ({
    id: t.id,
    titulo: t.cabecalho.replace(/^\s*[-*]\s+\[\?\]\s+/, '').replace(/\*\*/g, '').replace(/\s*\(`?depende-de.*$/, '').trim(),
    detalhe: t.corpo.map((l) => l.trim()).filter(Boolean).slice(0, 8),
    bloqueia: esperaPor(t.id),
  }));
}

/**
 * Conferencia final: o que foi PULADO (aberto sem Pendencia completa, ou [x] sem Evidencia) e a tabela de pendencias para o dono.
 * Item bloqueado por decisao do dono ([?], direta ou indiretamente) entra como pendencia do dono, nao como pulado.
 */
export function fechamento(plano, texto) {
  const paradas = bloqueadasPorDecisao(plano);
  const pulados = [];
  const pendentes = [];
  for (const t of plano.todas) {
    const aberta = t.estado === ' ' || t.estado === '~';
    if (t.estado === 'x' && !t.temEvidencia) pulados.push(`${t.id}: [x] sem "Evidencia:"`);
    if (t.estado === '?') pendentes.push({ item: t.id, motivo: 'decisao do dono (veja Pergunta/Recomendacao)', quem: 'dono', desde: '' });
    else if (aberta && t.pendencia) {
      if (t.pendencia.quem) pendentes.push({ item: t.id, motivo: t.pendencia.motivo, quem: t.pendencia.quem, desde: t.pendencia.desde || '' });
      else pulados.push(`${t.id}: "Pendencia:" sem "Quem resolve:"`);
    } else if (aberta && paradas.has(t.id)) pendentes.push({ item: t.id, motivo: 'espera uma decisao do dono', quem: 'dono', desde: '' });
    else if (aberta) pulados.push(`${t.id}: aberta sem "Pendencia:" (foi pulada; volta ao ciclo)`);
  }
  let erros = [];
  if (/<!--\s*varredura:/.test(texto)) {
    const v = varredura(texto, false);
    erros = v.erros.filter((e) => !/ainda nao esta \[x\]/.test(e));
    for (const b of v.blocos) {
      for (const x of b.pendentes) pendentes.push({ item: `${b.nome}/${x.item}`, motivo: x.texto, quem: (/quem resolve\s*:?\s*([^;.]+)/i.exec(x.texto) || [, 'ver texto'])[1].trim(), desde: '' });
      for (const x of b.abertos) pulados.push(`${b.nome}/${x}: item da varredura aberto sem "Pendencia" (foi pulado; volta ao ciclo)`);
    }
  }
  for (const f of plano.fases) erros.push(...problemasDeCusto(plano, f), ...problemasDeMarcas(plano, f));
  return { pulados, pendentes, erros, avisos: avisosDeCusto(plano) };
}

export function checklist(plano, chave, completa, exetoDecisoes = false) {
  const fase = plano.fases.find((f) => f.chave === chave || f.titulo === chave);
  if (!fase) return { erros: [`fase "${chave}" nao encontrada`], fase: null };
  const erros = [];
  const paradas = exetoDecisoes ? bloqueadasPorDecisao(plano) : new Set();
  for (const t of fase.tarefas) {
    if (t.estado === 'x' && !t.temEvidencia) erros.push(`${t.id}: tarefa [x] sem linha "Evidencia:"`);
    const aberta = t.estado === ' ' || t.estado === '~';
    if (aberta && t.pendencia && !t.pendencia.quem) erros.push(`${t.id}: "Pendencia:" sem "Quem resolve:"`);
    if (completa && aberta && !paradas.has(t.id) && !(t.pendencia && t.pendencia.quem)) erros.push(`${t.id}: tarefa ainda aberta (sem "Pendencia:" com "Quem resolve:", foi esquecida)`);
  }
  erros.push(...problemasDeCusto(plano, fase), ...problemasDeMarcas(plano, fase));
  return { erros, fase, avisos: [...avisosDeCusto(plano), ...avisosDeModulos(plano, { ids: new Set(fase.tarefas.map((t) => t.id)) })] };
}

// Tabela de varredura (plano que percorre todos os componentes, extensions, telas...): um bloco entre
// `<!-- varredura:<nome>:inicio -->` e `<!-- varredura:<nome>:fim -->` com uma linha por item. A primeira coluna e `Item`;
// tem de haver as colunas `Feito` (`[ ]`, `[~]` ou `[x]`), `Quem conferiu` e `Evidencia`. O que vira `[x]` precisa de quem
// conferiu e da evidencia; com `completa`, qualquer item que nao esteja `[x]` e problema. O verificador do caso (script que
// compara a fonte com o resultado) e quem manda: o `[x]` so vale se ele concordou.
const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
export function varredura(texto, completa = false) {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const erros = [];
  const blocos = [];
  for (let i = 0; i < linhas.length; i++) {
    const ini = /^<!--\s*varredura:([^:\s]+):inicio\s*-->\s*$/.exec(linhas[i]);
    if (!ini) continue;
    const nome = ini[1];
    let fim = -1;
    for (let j = i + 1; j < linhas.length; j++) if (new RegExp(`^<!--\\s*varredura:${nome}:fim\\s*-->\\s*$`).test(linhas[j])) { fim = j; break; }
    if (fim < 0) { erros.push(`varredura ${nome}: falta o marcador de fim`); continue; }
    const tabela = linhas.slice(i + 1, fim).filter((l) => l.trim().startsWith('|'));
    if (tabela.length < 3) { erros.push(`varredura ${nome}: tabela sem linhas de item`); continue; }
    const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const cab = celulas(tabela[0]).map(semAcento);
    // Colunas de "feito": todas as que comecam por "Feito" (ex.: "Feito", ou "Feito React" e "Feito Flutter" quando o item e
    // checado por plataforma). Cada uma vale [ ], [~], [x] ou n/a (a plataforma nao tem o item).
    const feitoCols = cab.map((h, i) => (h === 'feito' || h.startsWith('feito ') ? i : -1)).filter((i) => i >= 0);
    const col = { item: 0, quem: cab.indexOf('quem conferiu'), evid: cab.indexOf('evidencia'), pend: cab.findIndex((h) => h.startsWith('pendencia')) };
    if (!['item', 'componente'].includes(cab[0]) || !feitoCols.length || col.quem < 0 || col.evid < 0) { erros.push(`varredura ${nome}: o cabecalho precisa de "Item" ou "Componente" (primeira coluna), uma ou mais colunas "Feito", "Quem conferiu" e "Evidencia"`); continue; }
    const vistos = new Set();
    let total = 0;
    let feitos = 0;
    const pendentes = [];
    const abertos = [];
    for (const l of tabela.slice(2)) {
      const c = celulas(l);
      const item = c[col.item];
      if (!item) continue;
      total++;
      if (vistos.has(item)) erros.push(`varredura ${nome}: item repetido "${item}"`);
      vistos.add(item);
      const estados = feitoCols.map((i) => { const v = (c[i] ?? '').trim(); return v.toLowerCase() === 'n/a' ? 'n/a' : (/^\[([ ~x])\]$/.exec(v) || [])[1]; });
      if (estados.some((e) => e === undefined)) { erros.push(`varredura ${nome}: "${item}" com "Feito" invalido (use [ ], [~], [x] ou n/a)`); continue; }
      const algumX = estados.includes('x');
      const aberto = estados.some((e) => e === ' ' || e === '~');
      if (algumX) {
        if (!c[col.quem]) erros.push(`varredura ${nome}: "${item}" esta [x] sem "Quem conferiu"`);
        if (!c[col.evid]) erros.push(`varredura ${nome}: "${item}" esta [x] sem "Evidencia"`);
      }
      const pend = col.pend >= 0 ? (c[col.pend] ?? '').trim() : '';
      const pendTratada = aberto && pend && /resolve/i.test(pend) && !pend.startsWith('<');
      if (!aberto) feitos++;
      else if (pendTratada) pendentes.push({ item, texto: pend });
      else { abertos.push(item); if (completa) erros.push(`varredura ${nome}: "${item}" ainda nao esta [x] (e sem "Pendencia" com "quem resolve", foi esquecido)`); }
    }
    blocos.push({ nome, total, feitos, pendentes, abertos });
  }
  if (!blocos.length && !erros.length) erros.push('nenhum bloco "<!-- varredura:<nome>:inicio -->" no plano');
  return { blocos, erros };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fila por papel e gravacao das marcas (D18 e D19). Sem LLM, determinístico.
// ---------------------------------------------------------------------------------------------------------------------
export const PAPEIS = ['dev', 'revisor', 'qa'];
const ROTULO_DO_PAPEL = { dev: 'Dev', revisor: 'Revisor', qa: 'QA' };
const CABECALHO_TAREFA = /^\s*[-*]\s+\[([ x~>?])\]\s+\*\*(\S+?)[\s:—–-]/;
const emAberto = (t) => (t.estado === ' ' || t.estado === '~') && !ehDecisao(t);

/**
 * O que cada papel pode pegar agora. dev: tarefa aberta com depende-de [x] e Dev ainda nao fechado (e portao fechado); revisor: Dev
 * fechado ([x] ou n/a) e Revisor nao; qa: Dev e Revisor fechados e QA nao; fechar: as 3 fechadas e a tarefa ainda aberta (falta o [x]).
 * Decisao D<n>, [?], [>] e [x] nunca entram.
 */
export function fila(plano) {
  const feitas = new Set(plano.todas.filter((t) => t.estado === 'x').map((t) => t.id));
  const pt = portao(plano);
  const r = { dev: [], revisor: [], qa: [], fechar: [], portaoAberto: pt.aberto };
  for (const t of plano.todas) {
    if (!emAberto(t)) continue;
    const item = { id: t.id, estado: t.estado, escreve: t.escreve };
    const m = t.marcas;
    if (!fechada(m.Dev)) { if (!pt.aberto && t.dependeDe.every((d) => feitas.has(d))) r.dev.push(item); }
    else if (!fechada(m.Revisor)) r.revisor.push(item);
    else if (!fechada(m.QA)) r.qa.push(item);
    else r.fechar.push(item);
  }
  return r;
}

/** O plano fechou: ha tarefa e todas estao [x] ou [>]. */
export const planoFechado = (plano) => plano.todas.length > 0 && plano.todas.every((t) => t.estado === 'x' || t.estado === '>');

/** Espera sincrona (sem LLM, sem polling de agente): bloqueia o processo por `ms`. */
export function dormir(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(1, ms)); }

/**
 * Bloqueia ate algum papel (ou o `papel` pedido) ter trabalho, o plano fechar ou estourar o timeout.
 * Devolve { resultado: 'trabalho' | 'fechado' | 'timeout', fila }. `ler()` devolve o texto atual do plano (a cada volta).
 */
export function aguardarFila(ler, { papel = null, timeoutMs = 1500000, intervaloMs = 10000, agora = Date.now, esperar = dormir } = {}) {
  const t0 = agora();
  for (;;) {
    let plano = null;
    try { plano = lerPlano(ler()); } catch { plano = null; } // arquivo sendo gravado: tenta na proxima volta
    if (plano && plano.todas.length) {
      if (planoFechado(plano)) return { resultado: 'fechado', fila: fila(plano) };
      const f = fila(plano);
      const alvo = papel ? f[papel] : [...f.dev, ...f.revisor, ...f.qa, ...f.fechar];
      if (alvo.length) return { resultado: 'trabalho', fila: f };
    }
    if (agora() - t0 >= timeoutMs) return { resultado: 'timeout', fila: plano ? fila(plano) : null };
    esperar(Math.min(intervaloMs, Math.max(1, timeoutMs - (agora() - t0))));
  }
}

// ---- relatorio padrao de agente (assets/relatorio-de-agente.md) -------------------------------------------------------

/**
 * Le o relatorio padrao: linhas "- Tarefa:", "- Papel:", "- Agente:", "- Veredito:" e as linhas de comando "- `cmd` -> saida".
 * Devolve { tarefa, papel, agente, veredito, comandos: [{comando, saida}], erros }.
 */
export function lerRelatorio(texto) {
  const r = { tarefa: null, papel: null, agente: null, veredito: null, comandos: [], erros: [] };
  for (const l of String(texto).replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*[-*]\s+(Tarefa|Papel|Agente|Veredito)\s*:\s*(.*)$/i.exec(l);
    if (m) {
      const k = m[1].toLowerCase();
      const v = m[2].trim().replace(/^`|`$/g, '');
      if (v && !/<[^>]*>/.test(v) && !v.includes(' | ') && r[k] === null) r[k] = v; // placeholder do modelo (<...> ou "a | b") nao conta
    }
    const c = /^\s*[-*]\s+(`[^`]+`\s*(?:->|=>|→|:|=)\s*\S.*)$/.exec(l);
    if (c) r.comandos.push(...comandosDaEvidencia(c[1]));
  }
  for (const k of ['tarefa', 'papel', 'agente', 'veredito']) if (!r[k]) r.erros.push(`relatorio sem a linha "- ${k[0].toUpperCase()}${k.slice(1)}:"`);
  if (r.papel && !PAPEIS.includes(r.papel.toLowerCase())) r.erros.push(`relatorio com Papel "${r.papel}" (use dev, revisor ou qa)`);
  if (r.veredito && !/^aprovad[oa]$/i.test(r.veredito)) r.erros.push(`relatorio com Veredito "${r.veredito}": so "aprovado" (exato) grava a marca (reprovado ou com ressalva volta ao dev)`);
  return r;
}

// ---- evidencia conferivel do QA (D19) ---------------------------------------------------------------------------------

/** Pares comando + saida da evidencia: "`comando` -> saida" (separador ->, =>, → , : ou =; a saida vai ate a proxima crase). */
export function comandosDaEvidencia(evidencia) {
  const pares = [];
  const re = /`([^`]+)`\s*(?:->|=>|→|:|=)\s*(\S[^`]*)/g;
  for (let m = re.exec(String(evidencia)); m; m = re.exec(String(evidencia))) pares.push({ comando: m[1].trim().replace(/\s+/g, ' '), saida: m[2].trim() });
  return pares;
}

const semExt = (p) => p.replace(/\.[A-Za-z0-9]+$/, '');
/**
 * O comando existe? Trava anti-esquecimento, NAO prova de que rodou. Vale se (a) aparece, como palavra inteira, em `textoPlano` (o que o
 * chamador passa: as linhas "Evidencia:" das OUTRAS tarefas do plano, nunca o texto livre); (b) `npm run X`, `npm test`, `pnpm X`, `yarn X`:
 * X e script do package.json; (c) algum caminho do comando e (ou esta em) um caminho do `escreve` da tarefa (a extensao e ignorada, para
 * `build-test/.../x.test.js` casar com `tests/x.test.ts`); (d) `node dist/cli.js <subcomando>`; (e) `node --test <arquivos>` que existem em `raiz`;
 * (f) caminho compilado `build-test/X.js` / `dist/X.js` cujo fonte `X.ts` / `src/X.ts` esta no `escreve`.
 */
export function comandoExiste(comando, { textoPlano = '', scripts = {}, escreve = [], raiz = process.cwd() } = {}) {
  const c = String(comando).trim().replace(/\s+/g, ' ');
  if (!c) return false;
  // (d) `node dist/cli.js <subcomando>` (a CLI compilada do repo; o subcomando e obrigatorio, mas NAO e conferido: trava anti-esquecimento)
  if (/^node (?:\.\/)?dist\/cli\.js [a-z][a-z-]*(?: |$)/.test(c)) return true;
  const norm = (a) => a.replace(/\\/g, '/').replace(/^['"]|['"]$/g, '');
  const nd = /^node (?:--(?!test )[\w-]+(?:=\S+)? )*(--test )?(.+)$/.exec(c);
  const alvos = nd ? nd[2].split(' ').filter((a) => !a.startsWith('-')).map(norm) : [];
  // (e) `node --test <arquivo ...>`: cada argumento nao-opcao e arquivo de teste RELATIVO, sem "..", dentro de `raiz`, dentro de tests/ ou build-test/
  //     (ou casando com o escreve da tarefa), e que EXISTE; ha ao menos um
  if (nd && nd[1]) {
    const dentro = (a) => {
      if (!/\.(?:test\.)?[cm]?[jt]s$/.test(a) || a.includes('*') || /^(?:[A-Za-z]:|\/)/.test(a) || a.split('/').includes('..')) return false;
      const rel = a.replace(/^\.\//, '');
      const abs = resolve(raiz, rel);
      if (relative(resolve(raiz), abs).startsWith('..')) return false;
      if (!(/^(?:tests|build-test)\//.test(rel) || escreve.some((p) => mesmoCaminho(rel, p.replace(/[`*]/g, '')))) ) return false;
      return existsSync(abs);
    };
    if (alvos.length && alvos.every(dentro)) return true;
  }
  // (f) caminho compilado que e o PROPRIO alvo do node (o script, ou um arquivo de `--test`; argumento extra nao vale), com o fonte no escreve:
  //     build-test/X.js <-> X.ts, dist/X.js <-> src/X.ts
  for (const alvo of nd ? (nd[1] ? alvos : alvos.slice(0, 1)) : []) {
    const m = /^(build-test|dist)\/(.+)\.[cm]?js$/.exec(alvo.replace(/^\.\//, ''));
    if (!m) continue;
    const base = m[1] === 'dist' ? `src/${m[2]}` : m[2];
    for (const p of escreve) {
      const e = p.replace(/[`*]/g, '').replace(/\\/g, '/').replace(/\.[cm]?[jt]s$/, '');
      if (e === base) return true;
    }
  }
  if (new RegExp(`(^|[^\\w-])${escReg(c)}($|[^\\w-])`).test(String(textoPlano).replace(/[ \t]+/g, ' '))) return true;
  const s = /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?([\w:.-]+)/.exec(c);
  if (s && Object.hasOwn(scripts, s[1]) && (/^(?:pnpm|yarn|bun)\s/.test(c) || /^npm\s+run\s/.test(c) || ['test', 'start', 'stop', 'restart'].includes(s[1]))) return true;
  if (/^npm\s+t\b/.test(c) && Object.hasOwn(scripts, 'test')) return true;
  for (const tok of c.split(' ')) {
    if (tok.startsWith('-') || !(tok.includes('/') || /\.[A-Za-z0-9]+$/.test(tok))) continue;
    const t = tok.replace(/\\/g, '/').replace(/^['"]|['"]$/g, '');
    for (const p of escreve) {
      const e = p.replace(/\\/g, '/');
      if (mesmoCaminho(t, e) || semExt(t.split('/').pop()) === semExt(e.split('/').pop()) && semExt(e.split('/').pop())) return true;
    }
  }
  return false;
}

/**
 * Regra de evidencia do `marcar qa` (trava anti-esquecimento, nao prova que rodou): ha ao menos um par comando + saida colados, TODOS os
 * comandos existem e nenhum e de uma palavra so. Devolve a lista de erros.
 */
export function problemasDaEvidenciaQA(evidencia, contexto) {
  const pares = comandosDaEvidencia(evidencia);
  if (!pares.length) return ['evidencia do QA sem comando e saida colados (use "`comando` -> saida", ex.: "`npm test` -> 27/27")'];
  const uma = pares.filter((p) => !/\s/.test(p.comando));
  if (uma.length) return [`comando de uma palavra so nao vale como evidencia do QA: ${uma.map((p) => '`' + p.comando + '`').join(', ')} (use o comando completo, com argumento)`];
  const faltam = pares.filter((p) => !comandoExiste(p.comando, contexto));
  if (faltam.length) return [`comando(s) da evidencia do QA que nao existem (conferi o package.json, as linhas Evidencia: de outras tarefas e o escreve da tarefa): ${faltam.map((p) => '`' + p.comando + '`').join(', ')}`];
  return [];
}

// ---- gravar a marca ---------------------------------------------------------------------------------------------------

const semCr = (l) => l.replace(/\r$/, '');
const escReg = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Grava a marca `papel` da tarefa `tarefa` no TEXTO do plano. Puro (nao le nem grava arquivo).
 * Devolve { ok: true, texto, ja } ou { ok: false, erro }. `ja` = a mesma marca ja estava gravada (nada mudou).
 * Recusa: papel/agente/evidencia invalidos, tarefa ausente/repetida/decisao/nao aberta, ordem errada (Dev -> Revisor -> QA), Revisor igual ao
 * Dev, Dev com depende-de aberto, marca ja feita com outro conteudo (sem `substituir`) e evidencia de QA sem comando e saida conferiveis.
 * Preserva CRLF/LF por linha e o BOM; so a linha da marca muda (ou entra).
 */
/**
 * O `escreve` e so documentacao? Cada item: "nada", "este plano" / "o plano" / "plano" (so isso), ou caminho .md que NAO seja regra, papel ou skill:
 * SKILL.md, qualquer .md sob um diretorio `rules` ou `agents` (.ai/rules, .ai/agents, .claude/agents, .codex/agents...) nao contam, porque
 * mudam o comportamento dos agentes e passam por revisor e qa. Vazio (nao declarado) ou qualquer outra coisa = nao e so documentacao.
 */
export function escreveSoDocumentacao(escreve) {
  const itens = (escreve ?? []).map((e) => String(e).replace(/[`*]/g, '').trim().replace(/\\/g, '/')).filter(Boolean);
  if (!itens.length) return false;
  const docOk = (e) => {
    if (/^nada$/i.test(e) || /^(?:este plano|o plano|plano)$/i.test(e)) return true;
    if (!/\.md$/i.test(e)) return false;
    const partes = e.split('/');
    if (/^SKILL\.md$/i.test(partes[partes.length - 1])) return false;
    return !partes.slice(0, -1).some((p) => /^(?:rules|agents)$/i.test(p));
  };
  return itens.every(docOk);
}

export function marcarTexto(texto, { tarefa, papel, agente, evidencia, substituir = false, scripts = {}, na, raiz } = {}) {
  const recusa = (erro) => ({ ok: false, erro });
  const p = String(papel ?? '').toLowerCase();
  if (!PAPEIS.includes(p)) return recusa(`papel "${papel}" invalido (use dev, revisor ou qa)`);
  if (!tarefa) return recusa('informe a tarefa (ex.: P9.F1.T1)');
  const ehNa = na !== undefined;
  if (ehNa) {
    if (p === 'dev') return recusa('--na vale so para revisor e qa, nunca para dev');
    if (!String(na ?? '').replace(/\s+/g, ' ').trim()) return recusa('--na exige o motivo (texto nao vazio)');
  } else {
    if (!agente || !/^[\w.-]+$/.test(agente)) return recusa('informe --agente <nome> (uma palavra: letras, numeros, ponto, hifen ou sublinhado)');
    if (!String(evidencia ?? '').replace(/\s+/g, ' ').trim()) return recusa('informe --evidencia <texto>');
  }
  const ev = ehNa ? String(na).replace(/\s+/g, ' ').trim() : String(evidencia).replace(/\s+/g, ' ').trim();
  const rot = ROTULO_DO_PAPEL[p];

  const plano = lerPlano(texto);
  const alvo = plano.todas.filter((t) => t.id === tarefa);
  if (alvo.length === 0) return recusa(`tarefa ${tarefa} nao encontrada`);
  if (alvo.length > 1) return recusa(`tarefa ${tarefa} repetida no plano (${alvo.length} vezes)`);
  const t = alvo[0];
  if (ehDecisao(t) || t.estado === '?') return recusa(`${tarefa} e decisao do dono: nao tem marcas`);

  // ja gravada? (antes de olhar o estado: repetir a mesma marca e idempotente)
  const atual = t.marcas[rot];
  const novoTexto = ev;
  if (ehNa) { if (atual && atual.tipo === 'na' && atual.texto.replace(/\s+/g, ' ') === novoTexto) return { ok: true, texto, ja: true }; }
  else if (atual && atual.tipo === 'feita' && norm(atual.agente) === norm(agente) && atual.texto.replace(/\s+/g, ' ') === novoTexto) return { ok: true, texto, ja: true };
  if (t.estado !== ' ' && t.estado !== '~') return recusa(`${tarefa} esta [${t.estado}]: so tarefa aberta ([ ] ou [~]) recebe marca`);
  if (ehNa && atual && (atual.tipo === 'feita' || atual.tipo === 'na')) return recusa(`${tarefa}: ${rot} ja esta ${atual.tipo === 'feita' ? `[x] por ${atual.agente}` : 'n/a com outro motivo'}; --na nao troca marca fechada`);
  if (ehNa && !escreveSoDocumentacao(t.escreve)) return recusa(`${tarefa}: --na so vale para tarefa cujo escreve e documentacao (.md), o plano ou nada; o escreve desta tem outro tipo ou nao foi declarado (${t.escreve.join(', ') || 'vazio'})`);
  if (atual && atual.tipo === 'na') return recusa(`${tarefa}: ${rot} esta n/a (${atual.texto}); marca n/a nunca e trocada pelo comando`);
  if (atual && atual.tipo === 'feita' && !substituir) return recusa(`${tarefa}: ${rot} ja esta [x] por ${atual.agente} com outro conteudo (use --substituir para uma nova rodada)`);
  if (atual && atual.tipo === 'feita' && substituir) {
    // trocar uma marca ja feita so e seguro enquanto nada depois dela esta fechado (senao a ordem e o revisor-diferente-do-dev ficariam sem conferencia)
    const depois = ROTULOS_MARCA.slice(ROTULOS_MARCA.indexOf(rot) + 1).filter((r) => fechada(t.marcas[r]));
    if (depois.length) return recusa(`${tarefa}: nao troco ${rot} com ${depois.join(' e ')} ja fechad${depois.length > 1 ? 'os' : 'o'} (reabra ${depois.join(' e ')} antes)`);
  }

  // ordem: Dev -> Revisor -> QA
  const feitas = new Set(plano.todas.filter((x) => x.estado === 'x').map((x) => x.id));
  const m = t.marcas;
  if (p === 'dev') {
    const falta = t.dependeDe.filter((d) => !feitas.has(d));
    if (falta.length) return recusa(`${tarefa}: Dev antes do depende-de ficar [x] (falta ${falta.join(', ')})`);
  }
  if (p === 'revisor' || p === 'qa') {
    if (!fechada(m.Dev)) return recusa(`${tarefa}: ordem errada, ${rot} antes do Dev (a ordem e Dev -> Revisor -> QA)`);
  }
  if (!ehNa && p === 'revisor' && m.Dev.tipo === 'feita' && norm(m.Dev.agente) === norm(agente)) return recusa(`${tarefa}: Revisor igual ao Dev (${agente}); o revisor tem de ser outro agente`);
  if (p === 'qa' && !fechada(m.Revisor)) return recusa(`${tarefa}: ordem errada, QA antes do Revisor (a ordem e Dev -> Revisor -> QA)`);

  const linhas = texto.split('\n');
  // localiza a tarefa (so dentro de "## Fase ...", como o lerPlano) e o fim do corpo
  const cabs = [];
  let emFase = false;
  for (let i = 0; i < linhas.length; i++) {
    const l = semCr(linhas[i]);
    if (/^##\s+Fase\s+/.test(l)) { emFase = true; continue; }
    if (/^#{1,2}\s/.test(l)) { emFase = false; continue; }
    const c = emFase ? CABECALHO_TAREFA.exec(l) : null;
    if (c) cabs.push({ i, id: c[2].replace(/[*:]+$/, '') });
  }
  const k = cabs.findIndex((c) => c.id === tarefa);
  if (k < 0) return recusa(`tarefa ${tarefa} nao encontrada no texto`);
  const ini = cabs[k].i;
  const limite = k + 1 < cabs.length ? cabs[k + 1].i : linhas.length;
  let ultimo = ini;
  for (let j = ini + 1; j < limite; j++) {
    const l = semCr(linhas[j]);
    if (/^#{1,2}\s/.test(l)) break;
    if (!l.trim()) continue;
    if (!/^\s+\S/.test(l)) break;
    ultimo = j;
  }
  const corpoIdx = []; for (let j = ini + 1; j <= ultimo; j++) corpoIdx.push(j);
  const corpo = corpoIdx.map((j) => semCr(linhas[j]));
  const indent = indentDoCorpo(corpo) ?? '  ';

  // evidencia conferivel do QA: so valem as linhas "Evidencia:" das outras tarefas (nao o texto livre do plano), o package.json e o escreve
  if (p === 'qa' && !ehNa) {
    const textoPlano = plano.todas.filter((x) => x.id !== tarefa).flatMap((x) => x.corpo.filter((l) => /^\s*[-*]\s+Evid[eê]ncia\b/i.test(l))).join('\n');
    const erros = problemasDaEvidenciaQA(ev, { textoPlano, scripts, escreve: t.escreve, ...(raiz ? { raiz } : {}) });
    if (erros.length) return recusa(`${tarefa}: ${erros[0]}`);
  }

  const reLinha = (r) => new RegExp(`^${escReg(indent)}[-*]\\s+${r}[ \\t]*:`);
  const achar = (r) => {
    const re = reLinha(r);
    const idx = corpoIdx.filter((j) => re.test(semCr(linhas[j])));
    return idx.find((j) => { const v = lerMarca(semCr(linhas[j]).replace(/^[^:]*:[ \t]*/, '')); return v && v.tipo !== 'invalida'; }) ?? idx[0] ?? null;
  };
  const cr = linhas[ini].endsWith('\r') ? '\r' : '';
  const novaLinha = ehNa ? `${indent}- ${rot}: n/a ${ev}` : `${indent}- ${rot}: [x] ${agente} ${ev}`;
  const existente = achar(rot);
  if (existente !== null) {
    linhas[existente] = novaLinha + (linhas[existente].endsWith('\r') ? '\r' : '');
  } else {
    const ordem = ROTULOS_MARCA;
    const pos = ordem.indexOf(rot);
    const antes = ordem.slice(0, pos).map(achar).filter((x) => x !== null);
    const depois = ordem.slice(pos + 1).map(achar).filter((x) => x !== null);
    let onde;
    if (antes.length) onde = Math.max(...antes) + 1;
    else if (depois.length) onde = Math.min(...depois);
    else {
      const reEv = new RegExp(`^${escReg(indent)}[-*]\\s+Evid[eê]ncia\\b`, 'i');
      const ev0 = corpoIdx.find((j) => reEv.test(semCr(linhas[j])));
      onde = ev0 !== undefined ? ev0 : ultimo + 1;
    }
    // ultima linha do arquivo sem fim de linha: ela ganha o \r antes da nova (a nova fica sem, o arquivo segue sem fim de linha)
    if (onde === linhas.length && cr) { if (!linhas[onde - 1].endsWith('\r')) linhas[onde - 1] += '\r'; linhas.splice(onde, 0, novaLinha); }
    else linhas.splice(onde, 0, novaLinha + cr);
  }
  const novo = linhas.join('\n');
  // conferencia: o plano regravado tem de ler a marca do jeito que foi pedida
  const depoisDe = lerPlano(novo).todas.find((x) => x.id === tarefa);
  const lida = depoisDe && depoisDe.marcas[rot];
  if (!lida || lida.tipo !== (ehNa ? 'na' : 'feita') || (!ehNa && norm(lida.agente) !== norm(agente))) return recusa(`${tarefa}: nao consegui gravar a marca ${rot} no formato esperado (nada foi alterado)`);
  return { ok: true, texto: novo, ja: false };
}

/** Quebra a trava velha (mtime > velhaMs) com rename atomico; se o que foi renomeado nao era a trava vista como velha (outro a refez), devolve-a. */
function quebrarTravaVelha(lock, velhaMs) {
  let visto;
  try { if (Date.now() - statSync(lock).mtimeMs <= velhaMs) return; visto = readFileSync(lock, 'utf8'); } catch { return; }
  const aparte = `${lock}.velha-${process.pid}-${randomBytes(4).toString('hex')}`;
  try { renameSync(lock, aparte); } catch { return; } // outro quebrou antes de mim
  let lido = null;
  try { lido = readFileSync(aparte, 'utf8'); } catch { /* sumiu */ }
  if (lido !== visto) { try { linkSync(aparte, lock); } catch { /* o lugar ja foi retomado */ } } // peguei a trava nova de outro: devolvo
  try { unlinkSync(aparte); } catch { /* ja removida */ }
}

/**
 * Executa `fn({ minha })` com a trava de arquivo `<arquivo>.lock`: criada com `wx` e com um token (pid + aleatorio) dentro; so quem a criou a
 * remove (o `finally` confere o token); trava velha (> velhaMs, padrao 30 s) e quebrada por rename atomico, sem apagar a nova de outro.
 * `minha()` diz se a trava ainda e desta execucao.
 */
export function comTrava(arquivo, fn, { esperaMs = 15000, velhaMs = 30000 } = {}) {
  const lock = `${arquivo}.lock`;
  const token = `${process.pid}-${randomBytes(8).toString('hex')}`;
  const t0 = Date.now();
  for (;;) {
    try { const fd = openSync(lock, 'wx'); try { writeSync(fd, token); } finally { closeSync(fd); } break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      quebrarTravaVelha(lock, velhaMs);
      if (Date.now() - t0 > esperaMs) throw new Error(`plano travado por outra marcacao (${lock})`);
      dormir(20 + Math.floor(Math.random() * 30));
    }
  }
  const minha = () => { try { return readFileSync(lock, 'utf8') === token; } catch { return false; } };
  try { return fn({ minha }); } finally { if (minha()) { try { unlinkSync(lock); } catch { /* ja removida */ } } }
}

/** Grava o texto de forma atomica: arquivo temporario na mesma pasta e rename (tenta de novo se o Windows segurar o destino por um instante). */
export function gravarAtomico(arquivo, texto) {
  const tmp = `${arquivo}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(tmp, texto, 'utf8');
    for (let i = 0; ; i++) {
      try { renameSync(tmp, arquivo); return; } catch (e) { if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; dormir(25); }
    }
  } catch (e) { try { unlinkSync(tmp); } catch { /* nada a limpar */ } throw e; }
}

/** Opcoes de linha de comando: `comValor` consomem o proximo argumento, `booleanas` nao; o resto e posicional. */
function lerOpcoes(args, comValor, booleanas) {
  const o = { pos: [], invalidas: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (comValor.includes(a)) { if (i + 1 >= args.length) o.invalidas.push(`${a} sem valor`); else o[a] = args[++i]; }
    else if (booleanas.includes(a)) o[a] = true;
    else if (a.startsWith('--')) o.invalidas.push(`opcao desconhecida ${a}`);
    else o.pos.push(a);
  }
  return o;
}

function lerScripts(caminho) {
  try { const s = JSON.parse(readFileSync(caminho, 'utf8')).scripts; return s && typeof s === 'object' ? s : {}; } catch { return {}; }
}

function comandoMarcar(arquivo, resto) {
  const o = lerOpcoes(resto, ['--agente', '--evidencia', '--relatorio', '--package', '--na'], ['--substituir']);
  if (o.invalidas.length) { console.error(`[marcar] ${o.invalidas.join('; ')}`); return 2; }
  if (o['--na'] !== undefined && (o['--relatorio'] || o['--agente'] || o['--evidencia'])) { console.error('[marcar] --na nao se combina com --relatorio, --agente nem --evidencia'); return 2; }
  let tarefa = o.pos[0]; let papel = o.pos[1]; let agente = o['--agente']; let evidencia = o['--evidencia'];
  if (o['--relatorio']) {
    let rel;
    try { rel = lerRelatorio(readFileSync(o['--relatorio'], 'utf8')); } catch { console.error(`[marcar] nao consegui ler o relatorio ${o['--relatorio']}`); return 2; }
    if (rel.erros.length) { for (const e of rel.erros) console.error(`[marcar] recusado: ${e}`); return 1; }
    if (tarefa && tarefa !== rel.tarefa) { console.error(`[marcar] recusado: o relatorio e da tarefa ${rel.tarefa}, nao de ${tarefa}`); return 1; }
    if (papel && papel.toLowerCase() !== rel.papel.toLowerCase()) { console.error(`[marcar] recusado: o relatorio e do papel ${rel.papel}, nao de ${papel}`); return 1; }
    tarefa = rel.tarefa; papel = rel.papel;
    agente = agente ?? rel.agente;
    evidencia = evidencia ?? [`${rel.veredito}`, ...rel.comandos.map((c) => `\`${c.comando}\` -> ${c.saida}`)].join('; ');
  }
  const scripts = lerScripts(o['--package'] ?? 'package.json');
  let r;
  try {
    r = comTrava(arquivo, ({ minha }) => {
      const texto = readFileSync(arquivo, 'utf8');
      const atraso = Number(process.env.SG_CONTROLE_ATRASO_MS) || 0; // gancho de teste: alarga a janela da corrida
      if (atraso) dormir(atraso);
      const res = marcarTexto(texto, { tarefa, papel, agente, evidencia, substituir: o['--substituir'] === true, scripts, na: o['--na'], raiz: resolve(o['--package'] ?? 'package.json', '..') });
      if (res.ok && !res.ja) { if (!minha()) throw new Error('a trava do plano foi perdida; nada foi gravado, tente de novo'); gravarAtomico(arquivo, res.texto); }
      return res;
    });
  } catch (e) { console.error(`[marcar] ${e.message}`); return 1; }
  if (!r.ok) { console.error(`[marcar] recusado: ${r.erro}`); return 1; }
  console.log(`[marcar] ${tarefa} ${ROTULO_DO_PAPEL[papel.toLowerCase()]}: ${r.ja ? 'ja estava gravada (nada mudou)' : o['--na'] !== undefined ? 'gravada (n/a)' : `gravada (${agente})`}`);
  return 0;
}

function imprimirFila(f, papel) {
  const dizer = (nome, itens) => console.log(`fila ${nome} (${itens.length}): ${itens.map((i) => i.id + (i.estado === '~' ? ' (em andamento)' : '')).join(', ') || '-'}`);
  if (f.portaoAberto && (!papel || papel === 'dev')) console.log('[aviso] portao de decisoes aberto: a fila do dev fica vazia ate o portao fechar');
  for (const p of papel ? [papel] : PAPEIS) dizer(p, f[p]);
  if (!papel) dizer('fechar [x] (as 3 marcas fechadas; falta o [x] da tarefa, do documentador)', f.fechar);
}

function comandoFila(arquivo, resto, texto) {
  const o = lerOpcoes(resto, ['--timeout', '--intervalo'], ['--aguardar', '--json']);
  if (o.invalidas.length) { console.error(`[fila] ${o.invalidas.join('; ')}`); return 2; }
  const papel = o.pos[0] ? o.pos[0].toLowerCase() : null;
  if (o.pos.length > 1 || (papel && !PAPEIS.includes(papel))) { console.error('[fila] uso: fila [dev|revisor|qa] [--aguardar [--timeout seg] [--intervalo seg]] [--json]'); return 2; }
  if (!o['--aguardar']) {
    const f = fila(lerPlano(texto));
    if (o['--json']) console.log(JSON.stringify(papel ? { [papel]: f[papel], portaoAberto: f.portaoAberto } : f, null, 2));
    else imprimirFila(f, papel);
    return 0;
  }
  const seg = (v, padrao) => { const n = Number(v); return v === undefined || !Number.isFinite(n) || n < 0 ? padrao : n; };
  const r = aguardarFila(() => readFileSync(arquivo, 'utf8'), { papel, timeoutMs: seg(o['--timeout'], 1500) * 1000, intervaloMs: Math.max(50, seg(o['--intervalo'], 10) * 1000) });
  if (o['--json']) console.log(JSON.stringify(r, null, 2));
  else {
    if (r.fila) imprimirFila(r.fila, papel);
    console.log(`[fila] aguardar: ${{ trabalho: 'ha trabalho', fechado: 'plano fechado', timeout: 'timeout, sem trabalho novo' }[r.resultado]}`);
  }
  return { trabalho: 0, fechado: 3, timeout: 4 }[r.resultado];
}

function main(argv) {
  const [arquivo, cmd, ...resto] = argv;
  if (!arquivo || !cmd) {
    console.error('Uso: controle.mjs <plano.md> status | checklist <fase> [--completa [--exceto-decisoes]] | pendencias | varredura [--completa] | fechamento | portao | proximas [--max N] [--json] [--sem-portao] | fila [dev|revisor|qa] [--aguardar] | marcar <tarefa> dev|revisor|qa --agente <nome> --evidencia <texto>');
    return 2;
  }
  let texto;
  try { texto = readFileSync(arquivo, 'utf8'); } catch { console.error(`nao consegui ler ${arquivo}`); return 2; }
  const plano = lerPlano(texto);
  if (plano.todas.length === 0) { console.error('nenhuma tarefa no formato "- [ ] **ID Titulo**" dentro de "## Fase ..."'); return 2; }
  if (cmd === 'fila') return comandoFila(arquivo, resto, texto);
  if (cmd === 'marcar') return comandoMarcar(arquivo, resto);
  if (cmd === 'status') {
    if (!plano.aidlc) console.error('[aviso] plano sem "aidlc:" no cabecalho (copie o contentVersion de .ai/toolkit-lock.json)');
    else console.log(`AIDLC do plano: ${plano.aidlc}`);
    const aDefinir = plano.todas.filter((t) => /<definir/i.test(t.cabecalho + '\n' + t.corpo.join('\n'))).map((t) => t.id);
    if (aDefinir.length) console.error(`[aviso] ${aDefinir.length} tarefa(s) com "<definir>" ainda por preencher (leia o plano e preencha antes de apresentar): ${aDefinir.slice(0, 12).join(', ')}${aDefinir.length > 12 ? ', ...' : ''}`);
    for (const a of avisosDeModulos(plano)) console.error('[aviso] ' + a);
    for (const a of avisosDeSessoes(arquivo, texto)) console.error('[aviso] ' + a);
    const pt = portao(plano);
    if (pt.abertas.length) console.error(`[aviso] PORTAO DE DECISOES ABERTO: ${pt.abertas.length} decisao(oes) do dono sem resposta (${pt.abertas.slice(0, 12).join(', ')}). A execucao nao pode comecar: pergunte tudo ao dono agora.`);
    if (pt.surgidas.length) console.error(`[aviso] duvida nova fora da Fase 0 (${pt.surgidas.join(', ')}): siga com o que nao depende dela e pergunte no fim.`);
    if (pt.paradaTotal.length) console.error(`[aviso] PARADA TOTAL: nada mais avanca sem resposta (${pt.paradaTotal.join(', ')}). Pergunte ao dono agora.`);
    for (const e of etapasParadas(plano)) console.log(`  ${e.id}: parada em ${e.etapa === 'completa' ? 'nenhuma etapa (as 3 marcas fechadas; falta marcar [x])' : e.etapa}`);
    for (const f of plano.fases) {
      const c = (e) => f.tarefas.filter((t) => t.estado === e).length;
      console.log(`Fase ${f.chave}: ${c('x')}/${f.tarefas.length} feitas, ${c('~')} em andamento, ${c(' ')} abertas, ${c('?')} decisao do dono, ${c('>')} adiadas`);
    }
    return 0;
  }
  if (cmd === 'checklist') {
    const chave = resto.find((a) => !a.startsWith('--'));
    if (!chave) { console.error('informe a fase'); return 2; }
    const r = checklist(plano, chave, resto.includes('--completa'), resto.includes('--exceto-decisoes'));
    for (const a of r.avisos || []) console.error('[aviso] ' + a);
    for (const a of avisosDeSessoes(arquivo, texto)) console.error('[aviso] ' + a);
    for (const e of r.erros) console.error('  ' + e);
    console.log(`[controle] fase ${chave}: ${r.erros.length} problema(s).`);
    return r.erros.length ? 1 : 0;
  }
  if (cmd === 'pendencias') {
    const p = pendencias(plano);
    if (!p.length) { console.log('[controle] pendencias: 0 pergunta(s) ao dono.'); return 0; }
    for (const x of p) {
      console.log(`${x.id}: ${x.titulo}`);
      for (const l of x.detalhe) console.log('    ' + l);
      console.log(`    bloqueia: ${x.bloqueia.join(', ') || 'nenhuma tarefa'}`);
    }
    console.log(`[controle] pendencias: ${p.length} pergunta(s) ao dono.`);
    return 0;
  }
  if (cmd === 'varredura') {
    const r = varredura(texto, resto.includes('--completa'));
    for (const e of r.erros) console.error('  ' + e);
    for (const b of r.blocos) console.log(`varredura ${b.nome}: ${b.feitos}/${b.total} itens conferidos`);
    console.log(`[controle] varredura: ${r.erros.length} problema(s).`);
    return r.erros.length ? 1 : 0;
  }
  if (cmd === 'fechamento') {
    const f = fechamento(plano, texto);
    for (const a of f.avisos) console.error('[aviso] ' + a);
    for (const e of f.erros) console.error('  ' + e);
    for (const x of f.pulados) console.error('  PULADO ' + x);
    const sem = (x) => x || '-';
    console.log('| Item | Motivo da pendencia | Quem resolve | Desde |');
    console.log('|---|---|---|---|');
    for (const x of f.pendentes) console.log(`| ${x.item} | ${x.motivo} | ${x.quem} | ${sem(x.desde)} |`);
    const problemas = f.erros.length + f.pulados.length;
    console.log(`[controle] fechamento: ${problemas} problema(s); ${f.pendentes.length} pendencia(s) para o dono.`);
    return problemas ? 1 : 0;
  }
  if (cmd === 'portao') {
    const p = portao(plano);
    for (const id of p.abertas) console.error('  decisao aberta ' + id + '');
    for (const id of p.semEvidencia) console.error('  decisao [x] sem "Evidencia:" (a resposta do dono e a data) ' + id);
    for (const id of p.surgidas) console.log('  duvida nova (vai no fim): ' + id);
    if (p.paradaTotal.length) console.error('  PARADA TOTAL: nada mais avanca sem resposta (' + p.paradaTotal.join(', ') + '); pergunte ao dono agora');
    console.log(`[portao] ${p.aberto ? 'ABERTO' : 'fechado'}: ${p.abertas.length + p.semEvidencia.length} problema(s).`);
    return p.aberto ? 1 : 0;
  }
  if (cmd === 'proximas') {
    const i = resto.indexOf('--max');
    const max = i >= 0 ? Math.max(1, Number(resto[i + 1]) || MAX_PADRAO) : MAX_PADRAO;
    const r = proximas(plano, max);
    const pt = portao(plano);
    if (pt.aberto && !resto.includes('--sem-portao')) {
      r.portaoAberto = [...pt.abertas, ...pt.semEvidencia];
      r.espera = [...r.paralelo.map((id) => ({ id, motivo: 'portao de decisoes aberto' })), ...r.espera];
      r.paralelo = [];
    }
    r.avisos = avisosDeModulos(plano, { ids: new Set([...r.paralelo, ...r.espera.map((e) => e.id)]) });
    r.avisos.push(...avisosDeSessoes(arquivo, texto));
    if (resto.includes('--json')) { console.log(JSON.stringify(r, null, 2)); return 0; }
    if (pt.paradaTotal.length) console.log(`PARADA TOTAL: so restam tarefas esperando a duvida ${pt.paradaTotal.join(', ')}. Pergunte ao dono agora.`);
    if (r.portaoAberto) console.log(`PORTAO DE DECISOES ABERTO (${r.portaoAberto.join(', ')}): nada e liberado. Pergunte as decisoes ao dono antes de executar (--sem-portao so para consultar).`);
    console.log(`Em paralelo agora (ate ${max}): ${r.paralelo.join(', ') || 'nenhuma'}`);
    if (r.semDeclararEscreve.length) console.log(`  AVISO sem "escreve" declarado (o paralelismo nao pode ser provado): ${r.semDeclararEscreve.join(', ')}`);
    for (const a of r.avisos) console.log(`  AVISO ${a}`);
    for (const e of r.espera) console.log(`  espera ${e.id}: ${e.motivo}`);
    for (const b of r.bloqueadas) console.log(`  bloqueada ${b.id}: falta ${b.falta.join(', ')}`);
    if (r.emAndamento.length) console.log(`Em andamento: ${r.emAndamento.join(', ')}`);
    for (const e of r.etapas) console.log(`  etapa ${e.id}: parada em ${e.etapa === 'completa' ? 'nenhuma (as 3 marcas fechadas; falta marcar [x])' : e.etapa}`);
    return 0;
  }
  console.error(`comando desconhecido: ${cmd}`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
