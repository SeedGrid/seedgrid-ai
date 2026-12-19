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
// Marcas de estado (D17; a partir do aidlc VERSAO_CUSTO OU em qualquer plano em que alguma tarefa ja traga uma das linhas): toda tarefa
// [x] (decisao D<n> nunca e cobrada) precisa das 3 linhas "- Dev:", "- Revisor:" e "- QA:", cada uma "[x] <agente> <evidencia>" ou
// "n/a <motivo>" ([ ] e [~] = ainda nao feita = problema no [x]); o agente do Revisor tem de ser diferente do agente do Dev (comparado
// sem maiusculas). No `checklist` e no `fechamento`. `status` e `proximas` mostram em qual das 3 a tarefa aberta esta parada.
// Plano antigo, sem aidlc >= VERSAO_CUSTO e sem nenhuma das linhas, continua passando. Migracao dos planos abertos: migrar-marcas.mjs.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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
  return { erros, fase, avisos: avisosDeCusto(plano) };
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

function main(argv) {
  const [arquivo, cmd, ...resto] = argv;
  if (!arquivo || !cmd) {
    console.error('Uso: controle.mjs <plano.md> status | checklist <fase> [--completa [--exceto-decisoes]] | pendencias | varredura [--completa] | fechamento | portao | proximas [--max N] [--json] [--sem-portao]');
    return 2;
  }
  let texto;
  try { texto = readFileSync(arquivo, 'utf8'); } catch { console.error(`nao consegui ler ${arquivo}`); return 2; }
  const plano = lerPlano(texto);
  if (plano.todas.length === 0) { console.error('nenhuma tarefa no formato "- [ ] **ID Titulo**" dentro de "## Fase ..."'); return 2; }
  if (cmd === 'status') {
    if (!plano.aidlc) console.error('[aviso] plano sem "aidlc:" no cabecalho (copie o contentVersion de .ai/toolkit-lock.json)');
    else console.log(`AIDLC do plano: ${plano.aidlc}`);
    const aDefinir = plano.todas.filter((t) => /<definir/i.test(t.cabecalho + '\n' + t.corpo.join('\n'))).map((t) => t.id);
    if (aDefinir.length) console.error(`[aviso] ${aDefinir.length} tarefa(s) com "<definir>" ainda por preencher (leia o plano e preencha antes de apresentar): ${aDefinir.slice(0, 12).join(', ')}${aDefinir.length > 12 ? ', ...' : ''}`);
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
    if (resto.includes('--json')) { console.log(JSON.stringify(r, null, 2)); return 0; }
    if (pt.paradaTotal.length) console.log(`PARADA TOTAL: so restam tarefas esperando a duvida ${pt.paradaTotal.join(', ')}. Pergunte ao dono agora.`);
    if (r.portaoAberto) console.log(`PORTAO DE DECISOES ABERTO (${r.portaoAberto.join(', ')}): nada e liberado. Pergunte as decisoes ao dono antes de executar (--sem-portao so para consultar).`);
    console.log(`Em paralelo agora (ate ${max}): ${r.paralelo.join(', ') || 'nenhuma'}`);
    if (r.semDeclararEscreve.length) console.log(`  AVISO sem "escreve" declarado (o paralelismo nao pode ser provado): ${r.semDeclararEscreve.join(', ')}`);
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
