#!/usr/bin/env node
// sessao-plano.mjs - o campo `sessoes-coordenacao` do cabecalho do plano (P236.F9.T1; decisoes D14, D15, D16).
//
// Uma sessao de coordenacao por plano: o id da sessao entra em `sessoes-coordenacao: [<id>, ...]` (acumulado entre sessoes e dias) e o
// `sg-custo` atribui o uso dessas sessoes a coordenacao do plano. O dono pode liberar uma sessao para outro plano: fica em
// `sessoes-liberadas: [<id>@AAAA-MM-DD, ...]` (a sessao sai "mista" no custo). A sessao "geral" (perguntas transversais, planos novos) fica
// numa lista pequena, `scripts/sessoes-gerais.json`, na raiz do work.
//
// E a UNICA escrita no plano fora do documentador (excecao da D15, so para esses dois campos). Nao toca no resto do arquivo: so a linha do
// campo muda (ou entra, logo depois de `numero:`); preserva CRLF/LF por linha e o BOM; grava de forma atomica (temporario + rename) sob trava.
// Sem dependencia de pacote.
//
// Uso:
//   node sessao-plano.mjs ler <plano.md>                       mostra os dois campos (JSON)
//   node sessao-plano.mjs registrar <plano.md> --sessao <id>   acrescenta o id (idempotente; recusa plano arquivado)
//   node sessao-plano.mjs liberar <plano.md> --sessao <id> [--data AAAA-MM-DD]
//   node sessao-plano.mjs achar --sessao <id> [--raiz <pasta>] [--gerais <json>]   planos abertos que tem a sessao (work: planos/; host: docs/ai/plans/)
//   node sessao-plano.mjs geral --sessao <id> [--raiz <pasta>] [--gerais <json>]    diz se a sessao e "geral"
// Saida: JSON em uma linha; codigo 0 = ok, 1 = recusa (erro no JSON), 2 = uso errado.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { comTrava, gravarAtomico } from './controle.mjs';

export const CAMPO = 'sessoes-coordenacao';
export const CAMPO_LIBERADAS = 'sessoes-liberadas';
const ID = /^[\w.-]+$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const FECHADOS = ['concluido', 'abandonado']; // status do work que so existem em arquivo/ (gerar-indice.mjs)

/** Quebra o texto em linhas guardando o fim de cada uma ('\r\n', '\n' ou ''), para devolver o arquivo byte a byte. */
function linhas(texto) {
  const out = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let m;
  while ((m = re.exec(texto)) !== null) {
    if (m[0] === '' && m.index >= texto.length) break;
    out.push({ t: m[1], eol: m[2] });
    if (m[2] === '') break;
  }
  return out;
}

/** Acha o cabecalho: indices (em `ls`) da primeira e da segunda linha `---`. BOM so na primeira linha. */
function achaCabecalho(ls) {
  if (!ls.length || ls[0].t.replace(/^﻿/, '') !== '---') return null;
  for (let i = 1; i < ls.length; i++) if (ls[i].t === '---') return { ini: 0, fim: i };
  return null;
}

/** "[a, b]" -> ['a','b']; null se nao for lista em linha (ex.: lista em bloco). */
function lerLista(valor) {
  const m = /^\[\s*(.*?)\s*\](?:\s+#.*)?$/.exec(valor.trim());
  if (!m) return null;
  if (m[1] === '') return [];
  return m[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
}

function campo(ls, cab, chave) {
  const re = new RegExp(`^${chave}:\\s*(.*)$`);
  const achados = [];
  for (let i = cab.ini + 1; i < cab.fim; i++) { const m = re.exec(ls[i].t); if (m) achados.push({ i, valor: m[1] }); }
  return achados;
}

/** Le os dois campos do texto de um plano. Devolve { ok, coordenacao, liberadas, status, erro }. */
export function lerSessoes(texto) {
  const ls = linhas(texto);
  const cab = achaCabecalho(ls);
  if (!cab) return { ok: false, erro: 'plano sem cabecalho (--- ... ---)' };
  const status = (campo(ls, cab, 'status')[0]?.valor ?? '').replace(/^"(.*)"$/, '$1').replace(/\s+#.*$/, '').trim();
  const out = { ok: true, coordenacao: [], liberadas: [], status };
  for (const [chave, dest] of [[CAMPO, 'coordenacao'], [CAMPO_LIBERADAS, 'liberadas']]) {
    const c = campo(ls, cab, chave);
    if (c.length > 1) return { ok: false, erro: `campo ${chave} repetido no cabecalho` };
    if (c.length === 1) {
      const lista = lerLista(c[0].valor);
      if (!lista) return { ok: false, erro: `campo ${chave} nao e uma lista em linha (use [a, b])` };
      out[dest] = lista;
    }
  }
  return out;
}

/** Poe o campo `chave` com `itens` no cabecalho: troca a linha se existir; senao entra logo depois de `depois` (ou de `numero:`, ou no inicio). */
function gravaCampo(texto, chave, itens, depois = ['numero']) {
  const ls = linhas(texto);
  const cab = achaCabecalho(ls);
  const nova = `${chave}: [${itens.join(', ')}]`;
  const c = campo(ls, cab, chave);
  if (c.length) { ls[c[0].i] = { ...ls[c[0].i], t: nova }; return ls.map((l) => l.t + l.eol).join(''); }
  let pos = cab.ini + 1; // inicio do cabecalho
  for (const k of depois) { const a = campo(ls, cab, k); if (a.length) { pos = a[0].i + 1; break; } }
  const ref = ls[pos - 1];
  const eol = ref.eol || ls[cab.ini].eol || '\n';
  if (!ref.eol) ref.eol = eol; // linha anterior era a ultima do arquivo (nao deveria): garante a quebra
  ls.splice(pos, 0, { t: nova, eol });
  return ls.map((l) => l.t + l.eol).join('');
}

/** `numero:` lido so no cabecalho (nunca no corpo); null se ausente. */
function numeroDoCabecalho(texto) {
  const ls = linhas(texto);
  const cab = achaCabecalho(ls);
  if (!cab) return null;
  const c = campo(ls, cab, 'numero')[0];
  return c && /^\d+$/.test(c.valor.trim()) ? Number(c.valor.trim()) : null;
}

/** Registra `sessao` em `sessoes-coordenacao` do TEXTO. Puro. Devolve { ok, texto, ja } ou { ok:false, erro }. Recusa plano fechado. */
export function registrarSessaoTexto(texto, sessao) {
  if (!ID.test(String(sessao ?? ''))) return { ok: false, erro: 'id de sessao invalido (letras, numeros, ponto, hifen ou sublinhado)' };
  const s = lerSessoes(texto);
  if (!s.ok) return s;
  if (FECHADOS.includes(s.status)) return { ok: false, erro: `plano com status ${s.status}: nao registra sessao em plano fechado` };
  if (s.coordenacao.includes(sessao)) return { ok: true, texto, ja: true };
  return { ok: true, texto: gravaCampo(texto, CAMPO, [...s.coordenacao, sessao]), ja: false };
}

/** Registra a liberacao do dono (`id@data`) em `sessoes-liberadas` do TEXTO. Puro; idempotente. */
export function liberarSessaoTexto(texto, sessao, data) {
  if (!ID.test(String(sessao ?? ''))) return { ok: false, erro: 'id de sessao invalido' };
  if (!DATA.test(String(data ?? ''))) return { ok: false, erro: 'data invalida (use AAAA-MM-DD)' };
  const s = lerSessoes(texto);
  if (!s.ok) return s;
  if (FECHADOS.includes(s.status)) return { ok: false, erro: `plano com status ${s.status}: nao registra liberacao em plano fechado` };
  const item = `${sessao}@${data}`;
  if (s.liberadas.includes(item)) return { ok: true, texto, ja: true };
  return { ok: true, texto: gravaCampo(texto, CAMPO_LIBERADAS, [...s.liberadas, item], [CAMPO, 'numero']), ja: false };
}

/** Datas de liberacao de uma sessao num plano: ['2026-12-19', ...] (vazio = sem liberacao). */
export function liberacoesDaSessao(texto, sessao) {
  const s = lerSessoes(texto);
  if (!s.ok) return [];
  return s.liberadas.filter((x) => x.startsWith(`${sessao}@`)).map((x) => x.slice(sessao.length + 1));
}

function aplica(arquivo, fn) {
  if (!existsSync(arquivo)) return { ok: false, erro: `plano nao encontrado: ${arquivo}` };
  return comTrava(arquivo, () => {
    const r = fn(readFileSync(arquivo, 'utf8'));
    if (r.ok && !r.ja) gravarAtomico(arquivo, r.texto);
    return { ok: r.ok, ja: r.ja, erro: r.erro };
  });
}

/** Registra a sessao no plano (arquivo). Plano em `arquivo/` ou com status fechado: recusa. */
export function registrarSessao(arquivo, sessao) {
  if (/(?:^|\/)(?:planos|docs\/ai\/plans)\/arquivo\//.test(resolve(arquivo).replace(/\\/g, '/'))) return { ok: false, erro: 'plano em arquivo/: nao registra sessao em plano arquivado' };
  return aplica(arquivo, (t) => registrarSessaoTexto(t, sessao));
}

/** Grava a liberacao do dono no plano (arquivo). */
export function liberarSessao(arquivo, sessao, data) {
  return aplica(arquivo, (t) => liberarSessaoTexto(t, sessao, data));
}

function percorre(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== 'arquivo') percorre(join(dir, e.name), out); }
    else if (e.name.endsWith('.md')) out.push(join(dir, e.name));
  }
  return out;
}

/** Pastas de plano de uma raiz: work (`planos/`) e host (`docs/ai/plans/`). */
export function pastasDePlanos(raiz) {
  return [join(raiz, 'planos'), join(raiz, 'docs', 'ai', 'plans')].filter((d) => existsSync(d) && statSync(d).isDirectory());
}

/** Planos ABERTOS (fora de arquivo/, status nao fechado) que tem a sessao em `sessoes-coordenacao`. [{ arquivo, numero, liberada }] */
export function acharPlanosDaSessao(raiz, sessao) {
  const out = [];
  for (const dir of pastasDePlanos(raiz)) {
    for (const arquivo of percorre(dir)) {
      let texto; try { texto = readFileSync(arquivo, 'utf8'); } catch { continue; }
      const s = lerSessoes(texto);
      if (!s.ok || FECHADOS.includes(s.status) || !s.coordenacao.includes(sessao)) continue;
      const num = numeroDoCabecalho(texto);
      out.push({ arquivo, numero: num, liberada: liberacoesDaSessao(texto, sessao) });
    }
  }
  return out;
}

/** A lista `sessoes-gerais.json` (array de ids, ou { sessoes: [...] }). Arquivo ausente ou ilegivel = lista vazia. */
export function lerSessoesGerais(arquivo) {
  try {
    const j = JSON.parse(readFileSync(arquivo, 'utf8').replace(/^﻿/, ''));
    const l = Array.isArray(j) ? j : Array.isArray(j?.sessoes) ? j.sessoes : [];
    return l.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
  } catch { return []; }
}

export const caminhoGerais = (raiz) => join(raiz, 'scripts', 'sessoes-gerais.json');
export const ehSessaoGeral = (sessao, arquivoJson) => lerSessoesGerais(arquivoJson).includes(sessao);

function opcoes(args) {
  const o = { pos: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) { o[a.slice(2)] = args[++i]; } else o.pos.push(a);
  }
  return o;
}

function main(args) {
  const [cmd, ...resto] = args;
  const o = opcoes(resto);
  const say = (obj, cod) => { console.log(JSON.stringify(obj)); return cod; };
  const uso = (m) => say({ ok: false, erro: m }, 2);
  const raiz = resolve(o.raiz ?? process.cwd());
  if (cmd === 'ler') {
    if (!o.pos[0]) return uso('informe o plano');
    const r = lerSessoes(readFileSync(o.pos[0], 'utf8'));
    return say(r, r.ok ? 0 : 1);
  }
  if (cmd === 'registrar' || cmd === 'liberar') {
    if (!o.pos[0] || !o.sessao) return uso(`uso: ${cmd} <plano.md> --sessao <id>`);
    const r = cmd === 'registrar' ? registrarSessao(o.pos[0], o.sessao) : liberarSessao(o.pos[0], o.sessao, o.data ?? new Date().toISOString().slice(0, 10));
    return say(r, r.ok ? 0 : 1);
  }
  if (cmd === 'achar' || cmd === 'geral') {
    if (!o.sessao) return uso(`uso: ${cmd} --sessao <id>`);
    const geral = ehSessaoGeral(o.sessao, o.gerais ? resolve(o.gerais) : caminhoGerais(raiz));
    if (cmd === 'geral') return say({ ok: true, geral }, 0);
    return say({ ok: true, geral, planos: acharPlanosDaSessao(raiz, o.sessao) }, 0);
  }
  return uso('comandos: ler, registrar, liberar, achar, geral');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
