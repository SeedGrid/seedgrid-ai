import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// Teste leve: lê só a regra de host direto do repositório (sem copiar a KB).
const TK = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const REGRA = process.env.COORDENACAO_REGRA ?? join(TK, 'rules/coordenacao.md');
const texto = readFileSync(REGRA, 'utf8').replace(/\r\n/g, '\n');

function trecho(inicio: RegExp, fim: RegExp): string {
  const i = texto.search(inicio);
  assert.ok(i >= 0, `trecho não achado: ${inicio}`);
  const resto = texto.slice(i + 1);
  const j = resto.search(fim);
  return j < 0 ? texto.slice(i) : texto.slice(i, i + 1 + j);
}
const passo8 = () => trecho(/^8\. \*\*Consolidar/m, /^###? /m);

test('passo 8: exige os comandos de custo, a planilha e a marca', () => {
  const p = passo8();
  for (const s of [
    'custo.mjs', 'tarefa', 'fase', 'resumo', '--curto', 'custo consolidar',
    'resumo-custos.xlsx', '--coordenacao', '--sessao', '--sem-gravar', 'P<plano>.F<fase>.T<tarefa>',
  ]) assert.ok(p.includes(s), `passo 8 sem "${s}"`);
  assert.match(p, /tarefa[^\n]*--curto/, 'comando de tarefa com --curto');
  assert.match(p, /fase[^\n]*--curto/, 'comando de fase com --curto');
  assert.match(p, /resumo[^\n]*--curto/, 'comando de resumo com --curto');
  assert.match(p, /fase FIM --curto[^\n]*recusad/, 'fase FIM --curto recusada');
});

test('passo 8: não cita o que foi superado', () => {
  const p = passo8();
  for (const linha of p.split('\n')) {
    if (linha.includes('--gravar')) assert.match(linha, /n[ãa]o use[^\n]*--gravar/i, `--gravar fora de "não use": ${linha.slice(0, 80)}`);
  }
  assert.ok(!p.includes('--apos'), 'passo 8 cita --apos');
  assert.ok(!texto.includes('exceljs'), 'regra cita exceljs');
});

test('todo scripts/*.mjs e references/*.md citado existe na KB', () => {
  const achados = new Set<string>();
  for (const m of texto.matchAll(/(?:\.ai\/skills\/([\w-]+)\/scripts\/[\w-]+\.mjs|\.\.\/references\/[\w-]+\.md|\.ai\/skills\/[\w-]+\/assets\/[\w-]+\.md)/g)) achados.add(m[0]);
  assert.ok(achados.size >= 4, 'esperava ao menos 4 caminhos citados');
  for (const c of achados) {
    const kb = c.startsWith('../') ? join(TK, 'rules', c) : join(TK, 'skills', c.replace('.ai/skills/', ''));
    assert.ok(existsSync(kb), `caminho citado não existe: ${c} -> ${kb}`);
  }
});
