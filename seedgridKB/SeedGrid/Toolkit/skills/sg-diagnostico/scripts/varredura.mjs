#!/usr/bin/env node
// P206.F2.T1/T2: varredura de um produto contra as regras do AIDLC que têm check, lida de data/regras-por-versao.json.
// So le o produto; nao altera nada.
//
//   node varredura.mjs [--dir <produto>] [--de <versao>] [--ate <versao>] [--regra FE-43,FE-46] [--json] [--listar] [--explicar <id>]
//     --de/--ate   roda so as regras com de < versao <= ate (o `update` passa o contentVersion do lock e o da versao instalada);
//                  sem --de, todas as regras ate --ate (ou todas, sem --ate)
//     --regra      filtra por id do registro (FE-43, BE-70, ...), separados por virgula
//     --json       { dir, de, ate, regras: [{ id, titulo, versao, tema, tipo: "check"|"a-mao"|"coberta", quantidade, aceitas, violacoes, ... }], totalViolacoes, aMao }
//     --listar     so o registro (id, versao, check ou a mao), sem varrer
//     --explicar   significado, exemplo, correcao e nota da KB de uma regra (so leitura)
//   Violacao ja aceita: `.ai/local/auditoria-baseline.json` do produto, { "aceitas": ["<id>|<arquivo>"] }; conta como `aceitas`, nao como violacao.
//   Sai 0 sem violacao, 1 com violacao, 2 em erro de uso.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const REGISTRO_PADRAO = path.join(AQUI, '..', 'data', 'regras-por-versao.json');
const IGNORAR_NO_PRODUTO = ['.ai', '.claude', '.agents', '.codex'];

export function carregarRegistro(arquivo = REGISTRO_PADRAO) {
  const j = JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, ''));
  if (!Array.isArray(j.regras)) throw new Error(`registro sem "regras": ${arquivo}`);
  return j;
}

/** -1, 0, 1 para versoes x.y.z (partes nao numericas viram 0). */
export function compararVersao(a, b) {
  const p = (v) => String(v).split('.').map((x) => Number.parseInt(x, 10) || 0);
  const x = p(a); const y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function regrasDoIntervalo(registro, { de, ate, ids } = {}) {
  return registro.regras.filter((r) => {
    if (ids?.length && !ids.includes(r.id)) return false;
    if (de && compararVersao(r.versao, de) <= 0) return false;
    if (ate && compararVersao(r.versao, ate) > 0) return false;
    return true;
  });
}

function lerAceitas(dir) {
  const f = path.join(dir, '.ai', 'local', 'auditoria-baseline.json');
  try { return new Set(JSON.parse(fs.readFileSync(f, 'utf8')).aceitas ?? []); } catch { return new Set(); }
}

function rodarCheck(script, dir, regras) {
  const arq = path.join(AQUI, 'checks', `${script}.mjs`);
  const args = [arq, '--dir', dir, '--json', '--regra', regras.join(',')];
  if (script === 'check-padroes-tela') args.push('--no-baseline');
  for (const i of IGNORAR_NO_PRODUTO) args.push('--ignore', i);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  try { return JSON.parse(r.stdout); } catch { throw new Error(`${script} nao devolveu JSON (codigo ${r.status}): ${(r.stderr || r.stdout).slice(0, 300)}`); }
}

/** Roda as regras do intervalo no produto `dir`. Nao altera o produto. */
export function varrer(dir, { de, ate, ids, registro = carregarRegistro() } = {}) {
  const raiz = path.resolve(dir);
  const regras = regrasDoIntervalo(registro, { de, ate, ids });
  const aceitas = lerAceitas(raiz);
  // um spawn por script, com todas as regras dele que estao no intervalo
  const porScript = new Map();
  for (const r of regras) if (r.check) porScript.set(r.check.script, [...(porScript.get(r.check.script) ?? []), ...r.check.regras]);
  const achados = new Map(); // script -> violacoes
  for (const [script, rs] of porScript) achados.set(script, rodarCheck(script, raiz, rs).violacoes ?? []);

  const resultado = regras.map((r) => {
    const base = { id: r.id, titulo: r.titulo, versao: r.versao, tema: r.tema, significado: r.significado, exemplo: r.exemplo, correcao: r.correcao, nota: r.nota };
    if (r.check) {
      const todas = (achados.get(r.check.script) ?? []).filter((v) => r.check.regras.includes(v.regra));
      const violacoes = todas.filter((v) => !aceitas.has(`${r.id}|${v.file}`));
      return { ...base, tipo: 'check', quantidade: violacoes.length, aceitas: todas.length - violacoes.length, arquivos: [...new Set(violacoes.map((v) => v.file))], violacoes };
    }
    if (r.verificadoPor) return { ...base, tipo: 'coberta', verificadoPor: r.verificadoPor, quantidade: 0, aceitas: 0, arquivos: [], violacoes: [] };
    return { ...base, tipo: 'a-mao', conferirAMao: r.conferirAMao, quantidade: 0, aceitas: 0, arquivos: [], violacoes: [] };
  });
  return {
    dir: raiz, de: de ?? null, ate: ate ?? null,
    regras: resultado,
    totalViolacoes: resultado.reduce((n, r) => n + r.quantidade, 0),
    aMao: resultado.filter((r) => r.tipo === 'a-mao').map((r) => ({ id: r.id, titulo: r.titulo, conferirAMao: r.conferirAMao })),
  };
}

const resumoArquivos = (arqs) => (arqs.length <= 3 ? arqs.join(', ') : `${arqs.slice(0, 3).join(', ')} e mais ${arqs.length - 3}`);

/** Tabela em texto: regra, o que significa, quantidade, arquivos. */
export function renderTabela(res) {
  const L = [];
  const comAchado = res.regras.filter((r) => r.tipo === 'check' && (r.quantidade > 0 || r.aceitas > 0));
  const faixa = res.de || res.ate ? ` (regras novas entre ${res.de ?? 'o início'} e ${res.ate ?? 'a versão atual'})` : '';
  if (res.regras.length === 0) {
    L.push(`Varredura${faixa}: nenhuma regra nova no intervalo; 0 violações.`);
    return L;
  }
  const checadas = res.regras.filter((r) => r.tipo !== 'a-mao').length;
  L.push(`Varredura${faixa}: ${checadas} regra(s) com check, ${res.totalViolacoes} violação(ões).`);
  if (res.totalViolacoes === 0) L.push('  0 violações nas regras com check.');
  for (const r of comAchado) {
    L.push(`  ${r.id.padEnd(8)} ${String(r.quantidade).padStart(3)}x  ${r.titulo}`);
    L.push(`           significa: ${r.significado}`);
    if (r.arquivos.length) L.push(`           arquivos: ${resumoArquivos(r.arquivos)}`);
    if (r.aceitas) L.push(`           (${r.aceitas} já aceita(s) em .ai/local/auditoria-baseline.json)`);
  }
  if (res.aMao.length) {
    L.push(`  Conferir à mão (sem check): ${res.aMao.map((m) => m.id).join(', ')}`);
  }
  return L;
}

function main(argv) {
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const registro = carregarRegistro(opt('--registro') ?? REGISTRO_PADRAO);
  if (argv.includes('--listar')) {
    for (const r of registro.regras) console.log(`${r.id.padEnd(18)} ${r.versao.padEnd(6)} ${r.check ? `check ${r.check.script}: ${r.check.regras.join(', ')}` : r.verificadoPor ? `coberta por ${r.verificadoPor}` : 'conferir à mão'}`);
    return 0;
  }
  const ex = opt('--explicar');
  if (ex) {
    const r = registro.regras.find((x) => x.id.toLowerCase() === ex.toLowerCase());
    if (!r) { console.error(`regra desconhecida: ${ex} (use --listar)`); return 2; }
    console.log([`${r.id} — ${r.titulo} (entra na ${r.versao})`, `Significado: ${r.significado}`, `Exemplo do erro: ${r.exemplo}`, `Como corrigir: ${r.correcao}`, `Nota da KB: ${r.nota}`, r.check ? `Check: ${r.check.script} (${r.check.regras.join(', ')})` : r.verificadoPor ? `Coberta pelo check de ${r.verificadoPor}` : `Sem check, conferir à mão: ${r.conferirAMao}`].join('\n'));
    return 0;
  }
  const dir = opt('--dir') ?? process.cwd();
  if (!fs.existsSync(dir)) { console.error(`pasta inexistente: ${dir}`); return 2; }
  const ids = (opt('--regra') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const id of ids) if (!registro.regras.some((r) => r.id === id)) { console.error(`regra desconhecida: ${id} (use --listar)`); return 2; }
  const res = varrer(dir, { de: opt('--de'), ate: opt('--ate'), ids, registro });
  if (argv.includes('--json')) console.log(JSON.stringify(res));
  else for (const l of renderTabela(res)) console.log(l);
  return res.totalViolacoes > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
