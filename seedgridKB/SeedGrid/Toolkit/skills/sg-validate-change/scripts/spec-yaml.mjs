// Leitor e escritor do subconjunto de YAML usado no cabecalho da spec de dominio (references/spec-de-dominio.md).
// Sem dependencias (o produto nao tem o pacote "yaml"). Aceita: mapas (recuo de 2 espacos), listas "- ", listas curtas
// [a, b], textos entre aspas, numeros inteiros e decimais, true/false/null e comentarios em linha propria.
// Recusa (com a linha): tabulacao, chave repetida, texto sem aspas com ": " ou comecando por [ { * & ! | > % @ `.
// O que ele le, o pacote "yaml" le igual (o teste do toolkit confere).

export class ErroYaml extends Error {
  constructor(msg, linha) { super(linha ? `linha ${linha}: ${msg}` : msg); this.linha = linha; }
}

export function cabecalho(texto) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(texto);
  if (!m) return null;
  return { yaml: m[1], inicioCorpo: m[0].length, linhasAntes: 1 };
}

const ESPECIAL = /^[\[{*&!|>%@`]/;
const NUM = /^-?\d+(\.\d+)?$/;

function scalar(bruto, n) {
  let s = bruto.trim();
  if (s === '') return null;
  if (s.startsWith('"')) {
    const fim = fechaAspas(s);
    if (fim !== s.length - 1) { // permite comentario depois
      const resto = s.slice(fim + 1).trim();
      if (!(fim > 0 && resto.startsWith('#'))) throw new ErroYaml(`texto entre aspas mal fechado: ${s}`, n);
    }
    try { return JSON.parse(s.slice(0, fim + 1)); } catch { throw new ErroYaml(`texto entre aspas invalido: ${s}`, n); }
  }
  if (s.startsWith("'")) {
    const m = /^'((?:[^']|'')*)'\s*(#.*)?$/.exec(s);
    if (!m) throw new ErroYaml(`texto entre aspas simples mal fechado: ${s}`, n);
    return m[1].replace(/''/g, "'");
  }
  if (s.startsWith('[')) {
    const m = /^\[(.*)\]\s*(#.*)?$/.exec(s);
    if (!m) throw new ErroYaml(`lista curta mal fechada: ${s}`, n);
    return partes(m[1], n).map((p) => scalar(p, n));
  }
  if (ESPECIAL.test(s)) throw new ErroYaml(`texto que comeca com "${s[0]}" precisa de aspas: ${s}`, n);
  s = s.replace(/\s+#.*$/, '');
  if (/:\s/.test(s) || s.endsWith(':')) throw new ErroYaml(`texto com ": " precisa de aspas: ${s}`, n);
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (NUM.test(s)) return Number(s);
  return s;
}

function fechaAspas(s) {
  for (let i = 1; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '"') return i;
  }
  return -1;
}

function partes(s, n) {
  const out = [];
  let atual = '';
  let aspas = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (aspas) {
      atual += c;
      if (c === '\\' && aspas === '"') { atual += s[++i] ?? ''; continue; }
      if (c === aspas) aspas = null;
    } else if (c === '"' || c === "'") { aspas = c; atual += c; }
    else if (c === '[') throw new ErroYaml('lista dentro de lista curta nao e aceita', n);
    else if (c === ',') { out.push(atual); atual = ''; }
    else atual += c;
  }
  if (aspas) throw new ErroYaml('aspas sem fechar em lista curta', n);
  const todos = [...out, atual];
  return todos.filter((p, i) => !(p.trim() === '' && i === todos.length - 1));
}

export function lerYaml(texto) {
  const linhas = [];
  texto.split(/\r?\n/).forEach((l, i) => {
    if (/\t/.test(l.match(/^\s*/)[0])) throw new ErroYaml('tabulacao no recuo (use 2 espacos)', i + 1);
    if (l.trim() === '' || l.trim().startsWith('#')) return;
    const recuo = l.match(/^ */)[0].length;
    linhas.push({ recuo, texto: l.slice(recuo).replace(/\s+$/, ''), n: i + 1 });
  });
  if (!linhas.length) return {};
  let pos = 0;

  const bloco = (recuo) => {
    const l = linhas[pos];
    if (l.texto === '-' || l.texto.startsWith('- ')) return lista(recuo);
    return mapa(recuo);
  };
  const lista = (recuo) => {
    const out = [];
    while (pos < linhas.length && linhas[pos].recuo === recuo && (linhas[pos].texto === '-' || linhas[pos].texto.startsWith('- '))) {
      const l = linhas[pos];
      const resto = l.texto === '-' ? '' : l.texto.slice(2);
      if (resto.trim() === '') {
        pos++;
        if (pos < linhas.length && linhas[pos].recuo > recuo) out.push(bloco(linhas[pos].recuo));
        else out.push(null);
      } else if (/^[A-Za-z0-9_-]+:(\s|$)/.test(resto) && !resto.startsWith('"')) {
        // item que e um mapa: as chaves seguintes alinham com o texto depois de "- "
        const novo = recuo + (l.texto.length - resto.replace(/^\s+/, '').length);
        linhas[pos] = { recuo: novo, texto: resto.replace(/^\s+/, ''), n: l.n };
        out.push(mapa(novo));
      } else {
        out.push(scalar(resto, l.n));
        pos++;
      }
    }
    return out;
  };
  const mapa = (recuo) => {
    const out = {};
    while (pos < linhas.length && linhas[pos].recuo === recuo) {
      const l = linhas[pos];
      if (l.texto.startsWith('- ')) throw new ErroYaml('item de lista onde se esperava chave', l.n);
      const m = /^([A-Za-z0-9_-]+):(?:\s+(.*))?$/.exec(l.texto);
      if (!m) throw new ErroYaml(`esperava "chave: valor", achei: ${l.texto}`, l.n);
      const [, chave, resto] = m;
      if (Object.prototype.hasOwnProperty.call(out, chave)) throw new ErroYaml(`chave repetida: ${chave}`, l.n);
      pos++;
      if (resto === undefined || resto.trim() === '' || resto.trim().startsWith('#')) {
        const prox = linhas[pos];
        if (prox && prox.recuo > recuo) out[chave] = bloco(prox.recuo);
        else if (prox && prox.recuo === recuo && (prox.texto === '-' || prox.texto.startsWith('- '))) out[chave] = lista(recuo);
        else out[chave] = null;
      } else out[chave] = scalar(resto, l.n);
    }
    if (pos < linhas.length && linhas[pos].recuo > recuo) throw new ErroYaml('recuo inesperado', linhas[pos].n);
    return out;
  };
  const r = bloco(linhas[0].recuo);
  if (pos < linhas.length) throw new ErroYaml('recuo inconsistente', linhas[pos].n);
  return r;
}

// ---------- escrita ----------
const SIMPLES = /^[A-Za-z0-9_./{}][A-Za-z0-9_./{}-]*$/;
function esc(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  if (SIMPLES.test(s) && !NUM.test(s) && !/^(true|false|null)$/.test(s)) return s;
  return JSON.stringify(s);
}
const curta = (a) => a.length > 0 && a.every((x) => x === null || typeof x !== 'object');

export function escreverYaml(obj, recuo = 0) {
  const pad = ' '.repeat(recuo);
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v)) {
      if (v.length === 0) out.push(`${pad}${k}: []`);
      else if (curta(v) && v.map(esc).join(', ').length < 70) out.push(`${pad}${k}: [${v.map(esc).join(', ')}]`);
      else {
        out.push(`${pad}${k}:`);
        for (const item of v) {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const sub = escreverYaml(item, recuo + 4).split('\n');
            out.push(`${pad}  - ${sub[0].slice(recuo + 4)}`, ...sub.slice(1));
          } else out.push(`${pad}  - ${esc(item)}`);
        }
      }
    } else if (v && typeof v === 'object') {
      out.push(`${pad}${k}:`, escreverYaml(v, recuo + 2));
    } else out.push(`${pad}${k}: ${esc(v)}`);
  }
  return out.join('\n');
}
