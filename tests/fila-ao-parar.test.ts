import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/fila-ao-parar.mjs');
const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const S1 = '11111111-aaaa-bbbb-cccc-000000000001';
const S2 = '22222222-aaaa-bbbb-cccc-000000000002';
const plano = (extra: string) => [
  '---', 'numero: 9', 'aidlc: 0.10.0', 'status: em-andamento', ...(extra ? [extra] : []), '---', '# P9', '', '## Fase 1 - x', '',
  '- [ ] **P9.F1.T1 Primeira** (`depende-de`: nada; `escreve`: x)',
  '  - Dev: [ ]', '  - Revisor: [ ]', '  - QA: [ ]', '',
].join('\n');

function mundo(extra: string) {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-fila-'));
  dirs.push(raiz);
  mkdirSync(join(raiz, 'planos'), { recursive: true });
  writeFileSync(join(raiz, 'planos', 'P9-2026-12-01-nove.md'), plano(extra));
  return raiz;
}
function hook(entrada: unknown, cwd: string, bruto?: string) {
  const r = spawnSync(process.execPath, [SCRIPT], { input: bruto ?? JSON.stringify(entrada), encoding: 'utf8', cwd, env: { ...process.env, SEEDGRID_WORK: '' } });
  const out = r.stdout.trim();
  return { rc: r.status, out, err: r.stderr, json: out ? JSON.parse(out) : null };
}

test('com plano associado imprime a fila no contexto do coordenador', () => {
  const raiz = mundo(`sessoes-coordenacao: [${S1}]`);
  const r = hook({ session_id: S1, cwd: raiz, hook_event_name: 'SubagentStop' }, raiz);
  assert.equal(r.rc, 0);
  assert.equal(r.json.hookSpecificOutput.hookEventName, 'SubagentStop');
  const ctx: string = r.json.hookSpecificOutput.additionalContext;
  assert.match(ctx, /Fila do plano P9/);
  assert.match(ctx, /fila dev \(1\): P9\.F1\.T1/);
  assert.match(ctx, /fila revisor \(0\)/);
  assert.equal(r.json.systemMessage, ctx);
});

test('sem plano associado nao faz nada', () => {
  const raiz = mundo(`sessoes-coordenacao: [${S1}]`);
  const r = hook({ session_id: S2, cwd: raiz }, raiz);
  assert.equal(r.rc, 0);
  assert.equal(r.out, '');
  assert.equal(r.err, '');
});

test('sem session_id, entrada invalida e plano sem campo: nao faz nada e nunca falha', () => {
  const raiz = mundo('');
  assert.equal(hook({ cwd: raiz }, raiz).out, '');
  assert.equal(hook({ session_id: S1, cwd: raiz }, raiz).out, '');
  const ruim = hook(null, raiz, '{nao-json');
  assert.equal(ruim.rc, 0);
  assert.equal(ruim.out, '');
  assert.match(ruim.err, /\[fila-ao-parar\] aviso/);
});
