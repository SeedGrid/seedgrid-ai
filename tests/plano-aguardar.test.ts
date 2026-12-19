import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const DIR = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal');
const CONTROLE = join(DIR, 'scripts/controle.mjs');
type Resultado = { resultado: string; fila: { dev: { id: string }[] } | null };
const ctl = (await import(pathToFileURL(CONTROLE).href)) as {
  aguardarFila: (ler: () => string, o: { papel?: string | null; timeoutMs?: number; intervaloMs?: number; agora?: () => number; esperar?: (ms: number) => void }) => Resultado;
};

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sg-aguardar-')); dirs.push(d); return d; };

const cab = '---\nnumero: 9\naidlc: 0.10.0\nstatus: em-andamento\n---\n\n# Tarefas\n\n## Fase 1 — A\n\n';
const tarefa = (id: string, estado: string, dep: string, marcas: string[]) => `- [${estado}] **${id} Titulo** (\`depende-de\`: ${dep}; \`escreve\`: a/${id}.ts)\n  - Aceite: ok\n${marcas.map((m) => `  - ${m}\n`).join('')}`;
const ABERTAS = ['Dev: [ ]', 'Revisor: [ ]', 'QA: [ ]'];
const FEITAS = ['Dev: [x] a b', 'Revisor: [x] c d', 'QA: [x] e f'];
// T1 espera a decisao D2 ([?]): sem trabalho e plano nao fechado
const SEM_TRABALHO = cab + tarefa('P9.F1.D2', '?', 'nada', []) + tarefa('P9.F1.T1', ' ', 'P9.F1.D2', ABERTAS);
const COM_TRABALHO = cab + tarefa('P9.F1.D2', 'x', 'nada', []).replace('Aceite: ok', 'Evidencia: ok') + tarefa('P9.F1.T1', ' ', 'P9.F1.D2', ABERTAS);
const FECHADO = cab + tarefa('P9.F1.T1', 'x', 'nada', FEITAS);

test('aguardarFila: sem trabalho espera (relogio falso, sem espera real) e estoura o timeout', () => {
  let agora = 0; const esperas: number[] = [];
  const r = ctl.aguardarFila(() => SEM_TRABALHO, { timeoutMs: 1000, intervaloMs: 300, agora: () => agora, esperar: (ms) => { esperas.push(ms); agora += ms; } });
  assert.equal(r.resultado, 'timeout');
  assert.deepEqual(esperas, [300, 300, 300, 100]);
});

test('aguardarFila: retorna ao surgir trabalho (na 3a leitura) e ao fechar o plano', () => {
  let agora = 0; let leituras = 0;
  const base = { timeoutMs: 100000, intervaloMs: 10, agora: () => agora, esperar: (ms: number) => { agora += ms; } };
  const r = ctl.aguardarFila(() => (++leituras < 3 ? SEM_TRABALHO : COM_TRABALHO), base);
  assert.equal(r.resultado, 'trabalho');
  assert.equal(leituras, 3);
  assert.deepEqual(r.fila!.dev.map((i) => i.id), ['P9.F1.T1']);
  leituras = 0; agora = 0;
  const f = ctl.aguardarFila(() => (++leituras < 2 ? SEM_TRABALHO : FECHADO), base);
  assert.equal(f.resultado, 'fechado');
  assert.equal(leituras, 2);
});

test('aguardarFila: com papel so conta a fila daquele papel; leitura que falha (arquivo sendo gravado) tenta de novo', () => {
  let agora = 0; let leituras = 0;
  const base = { timeoutMs: 50, intervaloMs: 10, agora: () => agora, esperar: (ms: number) => { agora += ms; } };
  assert.equal(ctl.aguardarFila(() => COM_TRABALHO, { ...base, papel: 'qa' }).resultado, 'timeout');
  assert.equal(ctl.aguardarFila(() => COM_TRABALHO, { ...base, papel: 'dev' }).resultado, 'trabalho');
  agora = 0;
  const r = ctl.aguardarFila(() => { if (++leituras < 2) throw new Error('EBUSY'); return COM_TRABALHO; }, { ...base, papel: 'dev' });
  assert.equal(r.resultado, 'trabalho');
  assert.equal(leituras, 2);
});

const roda = (arq: string, ...a: string[]) => spawnSync(process.execPath, [CONTROLE, arq, ...a], { encoding: 'utf8' });

test('CLI fila --aguardar: sai 0 com trabalho, 3 com plano fechado, 4 no timeout (sem espera longa)', () => {
  const d = tmp();
  const c = join(d, 'c.md'); const f = join(d, 'f.md'); const s = join(d, 's.md');
  writeFileSync(c, COM_TRABALHO); writeFileSync(f, FECHADO); writeFileSync(s, SEM_TRABALHO);
  const a = roda(c, 'fila', '--aguardar', '--timeout', '5');
  assert.equal(a.status, 0); assert.match(a.stdout, /ha trabalho/);
  const b = roda(f, 'fila', '--aguardar', '--timeout', '5');
  assert.equal(b.status, 3); assert.match(b.stdout, /plano fechado/);
  const t0 = Date.now();
  const t = roda(s, 'fila', '--aguardar', '--timeout', '0.3', '--intervalo', '0.05');
  assert.equal(t.status, 4); assert.match(t.stdout, /timeout/);
  assert.ok(Date.now() - t0 < 8000, 'o timeout curto nao pode demorar');
});

const esperaSaida = (args: string[]) => new Promise<{ status: number | null; stdout: string }>((ok) => {
  const p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (b: Buffer) => { out += b.toString(); });
  p.on('close', (status) => ok({ status, stdout: out }));
});

test('CLI fila --aguardar: bloqueado, volta quando o plano ganha trabalho e quando fecha (processo real)', async () => {
  const d = tmp();
  const arq = join(d, 'p.md');
  writeFileSync(arq, SEM_TRABALHO);
  const em = esperaSaida([CONTROLE, arq, 'fila', 'dev', '--aguardar', '--timeout', '60', '--intervalo', '0.1']);
  let terminou = false; void em.then(() => { terminou = true; });
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(terminou, false, 'sem trabalho o comando continua bloqueado');
  writeFileSync(arq, COM_TRABALHO);
  const r = await em;
  assert.equal(r.status, 0);
  assert.match(r.stdout, /fila dev \(1\): P9\.F1\.T1/);

  writeFileSync(arq, SEM_TRABALHO);
  const em2 = esperaSaida([CONTROLE, arq, 'fila', '--aguardar', '--timeout', '60', '--intervalo', '0.1']);
  await new Promise((r2) => setTimeout(r2, 500));
  writeFileSync(arq, FECHADO);
  const r2 = await em2;
  assert.equal(r2.status, 3);
  assert.match(r2.stdout, /plano fechado/);
});
