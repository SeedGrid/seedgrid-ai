import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const DIR = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal');
const CONTROLE = join(DIR, 'scripts/controle.mjs');
type Item = { id: string; estado: string };
type Fila = { dev: Item[]; revisor: Item[]; qa: Item[]; fechar: Item[]; portaoAberto: boolean };
type Plano = { todas: { id: string }[] };
const ctl = (await import(pathToFileURL(CONTROLE).href)) as {
  lerPlano: (t: string) => Plano;
  fila: (p: Plano) => Fila;
  planoFechado: (p: Plano) => boolean;
};

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sg-fila-')); dirs.push(d); return d; };

const cab = '---\nnumero: 9\naidlc: 0.10.0\nstatus: em-andamento\n---\n\n# Tarefas\n\n';
const decisao = (estado: string) => `## Fase 0 — Decisoes\n\n- [${estado}] **P9.F0.D1 Escolha** (\`depende-de\`: nada; \`escreve\`: este plano)\n${estado === 'x' ? '  - Evidencia: dono respondeu em 2026-12-19\n' : '  - Pergunta: qual?\n'}\n## Fase 1 — A\n\n`;
const tarefa = (id: string, estado: string, dep: string, marcas: string[]) => `- [${estado}] **${id} Titulo** (\`depende-de\`: ${dep}; \`escreve\`: a/${id}.ts)\n  - Aceite: ok\n${marcas.map((m) => `  - ${m}\n`).join('')}`;
const A = '[ ]'; const F = (a: string) => `[x] ${a} feito`;
const ids = (l: Item[]) => l.map((i) => i.id);
const filaDe = (texto: string) => ctl.fila(ctl.lerPlano(texto));

test('fila dev: tarefa aberta com depende-de [x] e Dev nao fechado; fora decisao, [x], [>], dependencia aberta e Dev fechado', () => {
  const t = cab + decisao('x')
    + tarefa('P9.F1.T1', ' ', 'P9.F0.D1', [`Dev: ${A}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T2', '~', 'nada', ['Dev: [~]', `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T3', ' ', 'P9.F1.T1', [`Dev: ${A}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T4', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T5', '>', 'nada', [`Dev: ${A}`])
    + tarefa('P9.F1.T6', 'x', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${F('revisor')}`, `QA: ${F('qa')}`]);
  const f = filaDe(t);
  assert.deepEqual(ids(f.dev), ['P9.F1.T1', 'P9.F1.T2']);
  assert.equal(f.dev[1]!.estado, '~');
  assert.deepEqual(ids(f.revisor), ['P9.F1.T4']);
  assert.deepEqual([f.qa, f.fechar], [[], []]);
  assert.equal(f.portaoAberto, false);
});

test('fila revisor: Dev [x] ou n/a e Revisor nao fechado; fila qa: Dev e Revisor fechados e QA nao; fechar: as 3 fechadas e a tarefa aberta', () => {
  const t = cab + decisao('x')
    + tarefa('P9.F1.T1', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T2', ' ', 'nada', ['Dev: n/a so documentacao', `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T3', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${F('revisor')}`, `QA: ${A}`])
    + tarefa('P9.F1.T4', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${F('revisor')}`, 'QA: [~]'])
    + tarefa('P9.F1.T5', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${F('revisor')}`, `QA: ${F('qa')}`])
    + tarefa('P9.F1.T6', ' ', 'nada', [`Dev: ${A}`, `Revisor: ${F('revisor')}`, `QA: ${F('qa')}`]);
  const f = filaDe(t);
  assert.deepEqual(ids(f.revisor), ['P9.F1.T1', 'P9.F1.T2']);
  assert.deepEqual(ids(f.qa), ['P9.F1.T3', 'P9.F1.T4']);
  assert.deepEqual(ids(f.fechar), ['P9.F1.T5']);
  assert.deepEqual(ids(f.dev), ['P9.F1.T6']);
});

test('fila: com o portao de decisoes aberto a fila do dev fica vazia; as outras seguem', () => {
  const t = cab + decisao(' ')
    + tarefa('P9.F1.T1', ' ', 'nada', [`Dev: ${A}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T2', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${A}`, `QA: ${A}`]);
  const f = filaDe(t);
  assert.equal(f.portaoAberto, true);
  assert.deepEqual(ids(f.dev), []);
  assert.deepEqual(ids(f.revisor), ['P9.F1.T2']);
});

test('fila: plano sem as linhas de marca lista as abertas no dev (nao quebra plano antigo)', () => {
  const t = '---\nnumero: 9\nstatus: em-andamento\n---\n\n## Fase 1 — A\n\n' + tarefa('P9.F1.T1', ' ', 'nada', []) + tarefa('P9.F1.T2', 'x', 'nada', []);
  assert.deepEqual(ids(filaDe(t).dev), ['P9.F1.T1']);
});

test('planoFechado: so com todas [x] ou [>]', () => {
  const m = ['Dev: [x] a b', 'Revisor: [x] c d', 'QA: [x] e f'];
  assert.equal(ctl.planoFechado(ctl.lerPlano(cab + '## Fase 1 — A\n\n' + tarefa('P9.F1.T1', 'x', 'nada', m) + tarefa('P9.F1.T2', '>', 'nada', []))), true);
  assert.equal(ctl.planoFechado(ctl.lerPlano(cab + '## Fase 1 — A\n\n' + tarefa('P9.F1.T1', 'x', 'nada', m) + tarefa('P9.F1.T2', '?', 'nada', []))), false);
  assert.equal(ctl.planoFechado(ctl.lerPlano(cab + '## Fase 1 — A\n\n' + tarefa('P9.F1.T1', '~', 'nada', []))), false);
});

const roda = (arq: string, ...a: string[]) => spawnSync(process.execPath, [CONTROLE, arq, ...a], { encoding: 'utf8' });

test('CLI fila: uma linha por papel, --json, papel unico, papel invalido sai 2', () => {
  const arq = join(tmp(), 'p.md');
  writeFileSync(arq, cab + decisao('x')
    + tarefa('P9.F1.T1', ' ', 'nada', [`Dev: ${A}`, `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T2', '~', 'nada', ['Dev: [~]', `Revisor: ${A}`, `QA: ${A}`])
    + tarefa('P9.F1.T3', ' ', 'nada', [`Dev: ${F('toolkit')}`, `Revisor: ${A}`, `QA: ${A}`]));
  const todas = roda(arq, 'fila');
  assert.equal(todas.status, 0);
  assert.match(todas.stdout, /^fila dev \(2\): P9\.F1\.T1, P9\.F1\.T2 \(em andamento\)$/m);
  assert.match(todas.stdout, /^fila revisor \(1\): P9\.F1\.T3$/m);
  assert.match(todas.stdout, /^fila qa \(0\): -$/m);
  assert.match(todas.stdout, /^fila fechar \[x\][^\n]*\(0\): -$/m);
  const um = roda(arq, 'fila', 'revisor');
  assert.equal(um.status, 0);
  assert.equal(um.stdout.trim(), 'fila revisor (1): P9.F1.T3');
  const j = JSON.parse(roda(arq, 'fila', '--json').stdout) as Fila;
  assert.deepEqual([ids(j.dev), ids(j.revisor), ids(j.qa)], [['P9.F1.T1', 'P9.F1.T2'], ['P9.F1.T3'], []]);
  assert.equal(roda(arq, 'fila', 'tester').status, 2);
  assert.equal(roda(arq, 'fila', '--naoexiste').status, 2);
});

test('CLI fila: nao altera o plano (so leitura)', () => {
  const arq = join(tmp(), 'p.md');
  const t = cab + decisao('x') + tarefa('P9.F1.T1', ' ', 'nada', [`Dev: ${A}`, `Revisor: ${A}`, `QA: ${A}`]);
  writeFileSync(arq, t);
  roda(arq, 'fila');
  assert.equal(spawnSync(process.execPath, ['-e', `process.stdout.write(require('node:fs').readFileSync(${JSON.stringify(arq)},'utf8'))`], { encoding: 'utf8' }).stdout, t);
});
