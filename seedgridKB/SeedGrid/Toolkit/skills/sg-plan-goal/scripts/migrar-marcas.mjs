#!/usr/bin/env node
// Migra os planos abertos do work para as 3 marcas de estado por tarefa (decisao P236.F0.D17): Dev, Revisor e QA.
//
//   node migrar-marcas.mjs --work <pasta do work> [--dry-run]
//
// Varre <work>/planos/**/P<n>-*.md com `status: em-andamento` ou `status: proposto` no cabecalho (ignora `arquivo/`, os concluidos e
// qualquer arquivo sem tarefas). Em cada tarefa (`- [e] **ID Titulo**` dentro de `## Fase ...`; decisao `.D<n>` e `[?]` ficam de fora)
// acrescenta as linhas que faltam entre `- Dev:`, `- Revisor:` e `- QA:`: tarefa [x] recebe `n/a (anterior a D17)`, as demais `[ ]`.
// Idempotente (a 2a rodada nao muda nada), determinístico, preserva CRLF/LF e BOM. --dry-run so imprime o relatorio. Sai 0; 2 em erro de uso.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { acharMarca, indentDoCorpo } from './controle.mjs';
import { pathToFileURL } from 'node:url';

const ROTULOS = ['Dev', 'Revisor', 'QA'];
const ANTERIOR = 'n/a (anterior à D17)';
const STATUS_ABERTOS = new Set(['em-andamento', 'proposto']);
const CABECALHO = /^\s*[-*]\s+\[([ x~>?])\]\s+\*\*(\S+?)[\s:—–-]/;

/** Valor de `status:` do cabecalho (entre os dois `---` do inicio); null se nao houver cabecalho. */
export function statusDe(texto) {
  const t = String(texto).replace(/^﻿/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(t);
  if (!m) return null;
  const s = /^status:[ \t]*["']?([^\s"'#]+)/m.exec(m[1]);
  return s ? s[1].toLowerCase() : null;
}

/** Migra o texto de um plano. Devolve { texto, adicionadas: [{id, linhas}], jaTinham: n, tarefas: n }. */
export function migrarTexto(texto) {
  const cr = texto.includes('\r\n') ? '\r' : '';
  const linhas = texto.split('\n');
  const fimDe = (l) => l.replace(/\r$/, '');
  // 1) localiza as tarefas (so dentro de "## Fase ...", como o controle.mjs)
  const tarefas = [];
  let emFase = false;
  for (let i = 0; i < linhas.length; i++) {
    const l = fimDe(linhas[i]);
    if (/^##\s+Fase\s+/.test(l)) { emFase = true; continue; }
    if (/^#{1,2}\s/.test(l)) { emFase = false; continue; }
    const m = emFase ? CABECALHO.exec(l) : null;
    if (m) tarefas.push({ i, estado: m[1], id: m[2].replace(/[*:]+$/, '') });
  }
  // 2) para cada tarefa: fim do corpo (ultima linha indentada antes de linha sem indentacao, outra tarefa ou titulo)
  const insercoes = [];
  const adicionadas = [];
  let jaTinham = 0;
  for (let k = 0; k < tarefas.length; k++) {
    const t = tarefas[k];
    if (/\.D\d+$/.test(t.id) || t.estado === '?') continue;
    const limite = k + 1 < tarefas.length ? tarefas[k + 1].i : linhas.length;
    let ultimo = t.i;
    for (let j = t.i + 1; j < limite; j++) {
      const l = fimDe(linhas[j]);
      if (/^#{1,2}\s/.test(l)) break;
      if (!l.trim()) continue;
      const ind = /^(\s+)\S/.exec(l);
      if (!ind) break;
      ultimo = j;
    }
    // mesmo criterio do controle.mjs: so a linha no nivel da tarefa, rotulo exato, formato valido; o resto conta como ausente
    const corpo = linhas.slice(t.i + 1, ultimo + 1).map(fimDe);
    const indent = indentDoCorpo(corpo);
    const faltam = ROTULOS.filter((r) => !acharMarca(corpo, r, indent));
    if (!faltam.length) { jaTinham++; continue; }
    const valor = t.estado === 'x' ? ANTERIOR : '[ ]';
    const novas = faltam.map((r) => `${indent ?? '  '}- ${r}: ${valor}${cr}`);
    insercoes.push({ depois: ultimo, novas });
    adicionadas.push({ id: t.id, linhas: faltam.length });
  }
  // 3) aplica de tras para frente (os indices anteriores nao mudam)
  for (const ins of insercoes.sort((a, b) => b.depois - a.depois)) {
    // a linha ancora pode ser a ultima sem fim de linha: nesse caso ela ganha o \r antes das novas
    // (a ultima linha do arquivo, sem fim de linha: ela ganha o \r e a ultima nova fica sem, para o arquivo seguir sem fim de linha)
    if (ins.depois === linhas.length - 1 && cr) {
      if (!linhas[ins.depois].endsWith('\r')) linhas[ins.depois] += '\r';
      ins.novas[ins.novas.length - 1] = ins.novas[ins.novas.length - 1].replace(/\r$/, '');
    }
    linhas.splice(ins.depois + 1, 0, ...ins.novas);
  }
  return { texto: linhas.join('\n'), adicionadas, jaTinham, tarefas: tarefas.length };
}

/** Planos .md (P<n>-...) abertos de <work>/planos, ordenados; ignora pastas `arquivo`. */
export function planosAbertos(work) {
  const raiz = join(work, 'planos');
  const achados = [];
  const anda = (dir) => {
    for (const nome of readdirSync(dir).sort()) {
      const p = join(dir, nome);
      const st = statSync(p);
      if (st.isDirectory()) { if (nome.toLowerCase() !== 'arquivo') anda(p); continue; }
      if (/^P\d+-.*\.md$/i.test(nome) && STATUS_ABERTOS.has(statusDe(readFileSync(p, 'utf8')) ?? '')) achados.push(p);
    }
  };
  anda(raiz);
  return achados;
}

function main(argv) {
  const i = argv.indexOf('--work');
  const work = i >= 0 ? argv[i + 1] : null;
  const dry = argv.includes('--dry-run');
  if (!work || work.startsWith('--')) { console.error('Uso: migrar-marcas.mjs --work <pasta do work> [--dry-run]'); return 2; }
  let planos;
  try { planos = planosAbertos(resolve(work)); } catch { console.error(`nao consegui ler ${join(work, 'planos')}`); return 2; }
  let mudados = 0; let linhasTotal = 0;
  for (const p of planos) {
    const original = readFileSync(p, 'utf8');
    const bom = original.startsWith('﻿');
    const r = migrarTexto(bom ? original.slice(1) : original);
    const rel = relative(resolve(work), p).replace(/\\/g, '/');
    if (!r.tarefas) { console.log(`${rel}: sem tarefas (intocado)`); continue; }
    if (!r.adicionadas.length) { console.log(`${rel}: ${r.jaTinham} tarefa(s) ja com as 3 marcas (sem mudanca)`); continue; }
    const linhas = r.adicionadas.reduce((s, a) => s + a.linhas, 0);
    mudados++; linhasTotal += linhas;
    console.log(`${rel}: ${r.adicionadas.length} tarefa(s) migrada(s), +${linhas} linha(s), ${r.jaTinham} ja com as 3 marcas${dry ? ' [dry-run]' : ''}`);
    if (!dry) writeFileSync(p, (bom ? '﻿' : '') + r.texto);
  }
  console.log(`[migrar-marcas] ${planos.length} plano(s) aberto(s); ${mudados} ${dry ? 'a mudar' : 'mudado(s)'}; +${linhasTotal} linha(s)${dry ? ' (dry-run: nada gravado)' : ''}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
