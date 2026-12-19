import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/trava-sessao.mjs');

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const S1 = '11111111-aaaa-bbbb-cccc-000000000001';
const S2 = '22222222-aaaa-bbbb-cccc-000000000002';
const plano = (n: number, extra = '', status = 'em-andamento') =>
  ['---', `numero: ${n}`, 'aidlc: 0.10.0', `status: ${status}`, ...(extra ? [extra] : []), '---', `# Plano ${n}`, ''].join('\n');

type Mundo = { raiz: string; p9: string; p10: string; arq: string; host: string };
/** Work em `raiz/planos` (P9 com a S1, P10 sem sessao, P8 arquivado) e host em `host/docs/ai/plans` (P20 sem sessao, P9 com a S1). */
function mundo(): Mundo {
  const base = mkdtempSync(join(tmpdir(), 'sg-trava-'));
  dirs.push(base);
  const raiz = join(base, 'work');
  mkdirSync(join(raiz, 'scripts'), { recursive: true });
  writeFileSync(join(raiz, 'scripts', 'gerar-indice.mjs'), '// marca da estrutura do work\n');
  const host = join(base, 'host');
  mkdirSync(join(raiz, 'planos', 'arquivo'), { recursive: true });
  mkdirSync(join(host, 'docs', 'ai', 'plans'), { recursive: true });
  const p9 = join(raiz, 'planos', 'P9-2026-12-01-nove.md');
  const p10 = join(raiz, 'planos', 'P10-2026-12-02-dez.md');
  const arq = join(raiz, 'planos', 'arquivo', 'P8-2026-11-01-oito.md');
  writeFileSync(p9, plano(9, `sessoes-coordenacao: [${S1}]`));
  writeFileSync(p10, plano(10));
  writeFileSync(arq, plano(8, '', 'concluido'));
  writeFileSync(join(host, 'docs', 'ai', 'plans', 'P9-2026-12-01-nove-host.md'), plano(9, `sessoes-coordenacao: [${S1}]`));
  writeFileSync(join(host, 'docs', 'ai', 'plans', 'P20-2026-12-03-vinte.md'), plano(20));
  return { raiz, p9, p10, arq, host };
}

type Saida = { rc: number; out: string; err: string; json: { hookSpecificOutput?: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string } } | null };
function hook(entrada: unknown, cwd: string, args: string[] = [], env: Record<string, string> = {}, bruto?: string): Saida {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { input: bruto ?? JSON.stringify(entrada), encoding: 'utf8', cwd, env: { ...process.env, SEEDGRID_WORK: '', SEEDGRID_LIBERAR_SESSAO: '', ...env } });
  const out = r.stdout.trim();
  return { rc: r.status ?? -1, out, err: r.stderr, json: out ? JSON.parse(out) : null };
}
const agente = (sessao: string, descricao: string, cwd: string) => ({ session_id: sessao, cwd, tool_name: 'Agent', tool_input: { description: descricao, subagent_type: 'toolkit', prompt: 'x' } });
const escrita = (sessao: string, ferramenta: string, arquivo: string, cwd: string) => ({ session_id: sessao, cwd, tool_name: ferramenta, tool_input: { file_path: arquivo } });
const bash = (sessao: string, comando: string, cwd: string) => ({ session_id: sessao, cwd, tool_name: 'Bash', tool_input: { command: comando } });
const para = (s: Saida, msg = 'esta sessão é do P9; abra outra sessão ou rode /clear', decisao = 'ask') => {
  assert.equal(s.rc, 0);
  assert.equal(s.json?.hookSpecificOutput?.hookEventName, 'PreToolUse');
  assert.equal(s.json?.hookSpecificOutput?.permissionDecision, decisao);
  assert.equal(s.json?.hookSpecificOutput?.permissionDecisionReason, msg);
};
const passa = (s: Saida) => { assert.equal(s.rc, 0); assert.equal(s.out, '', s.err); };
const campo = (arq: string, chave: string) => new RegExp(`^${chave}: \\[(.*)\\]$`, 'm').exec(readFileSync(arq, 'utf8'))?.[1];

test('bloqueia Agent com marca de outro plano', () => {
  const m = mundo();
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz));
});

test('bloqueia Write e Edit no arquivo de outro plano (work)', () => {
  const m = mundo();
  para(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz));
  para(hook(escrita(S1, 'Edit', m.p10, m.raiz), m.raiz));
  para(hook(escrita(S1, 'MultiEdit', m.p10, m.raiz), m.raiz));
});

test('bloqueia Write e Edit no arquivo de outro plano (host, docs/ai/plans)', () => {
  const m = mundo();
  const alvo = join(m.host, 'docs', 'ai', 'plans', 'P20-2026-12-03-vinte.md');
  para(hook(escrita(S1, 'Write', alvo, m.host), m.host));
  para(hook(escrita(S1, 'Edit', 'docs/ai/plans/P20-2026-12-03-vinte.md', m.host), m.host), 'esta sessão é do P9; abra outra sessão ou rode /clear');
});

test('bloqueia gerar-indice.mjs --proximo em sessao ja presa', () => {
  const m = mundo();
  para(hook(bash(S1, 'node scripts/gerar-indice.mjs --proximo', m.raiz), m.raiz));
});

test('libera leitura e analise de outro plano', () => {
  const m = mundo();
  for (const e of [
    { session_id: S1, cwd: m.raiz, tool_name: 'Read', tool_input: { file_path: m.p10 } },
    { session_id: S1, cwd: m.raiz, tool_name: 'Grep', tool_input: { pattern: 'x', path: m.p10 } },
    { session_id: S1, cwd: m.raiz, tool_name: 'Glob', tool_input: { pattern: 'planos/*.md' } },
    bash(S1, `cat ${m.p10}`, m.raiz),
    bash(S1, 'node scripts/gerar-indice.mjs --check', m.raiz),
  ]) passa(hook(e, m.raiz));
});

test('libera a sessao geral', () => {
  const m = mundo();
  mkdirSync(join(m.raiz, 'scripts'), { recursive: true });
  writeFileSync(join(m.raiz, 'scripts', 'sessoes-gerais.json'), JSON.stringify({ sessoes: [S1] }));
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz));
  passa(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz));
  passa(hook(bash(S1, 'node scripts/gerar-indice.mjs --proximo', m.raiz), m.raiz));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), undefined, 'sessao geral nao se registra');
});

test('libera com a liberacao do dono e grava o registro em sessoes-liberadas', () => {
  const m = mundo();
  const antes = readFileSync(m.p10, 'utf8');
  passa(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz, ['--liberar']));
  assert.match(campo(m.p10, 'sessoes-liberadas') ?? '', new RegExp(`^${S1}@\\d{4}-\\d{2}-\\d{2}$`));
  assert.equal(readFileSync(m.p10, 'utf8').replace(/^sessoes-liberadas: .*\n/m, ''), antes, 'so a linha do campo entra');
  // registrada: as proximas passam sem a flag; e vale tambem para um Agent do mesmo plano
  passa(hook(escrita(S1, 'Edit', m.p10, m.raiz), m.raiz));
  passa(hook(agente(S1, 'P10.F1.T2 toolkit: y', m.raiz), m.raiz));
  // a variavel de ambiente faz o mesmo
  const m2 = mundo();
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', m2.raiz), m2.raiz, [], { SEEDGRID_LIBERAR_SESSAO: '1' }));
  assert.ok(campo(m2.p10, 'sessoes-liberadas')?.startsWith(`${S1}@`));
});

test('--apos (PostToolUse): a ferramenta rodou onde a trava pararia, entao grava a liberacao e nunca bloqueia', () => {
  const m = mundo();
  passa(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz, ['--apos']));
  assert.ok(campo(m.p10, 'sessoes-liberadas')?.startsWith(`${S1}@`));
  const m2 = mundo();
  passa(hook(escrita(S1, 'Write', m2.p9, m2.raiz), m2.raiz, ['--apos']));
  assert.equal(campo(m2.p9, 'sessoes-liberadas'), undefined, 'no proprio plano nao ha liberacao');
});

test('registra o primeiro plano da sessao (Agent com marca e escrita no arquivo do plano)', () => {
  const m = mundo();
  passa(hook(agente(S2, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), S2);
  // preza pelo plano: agora a S2 e do P10 e o P9 para
  para(hook(escrita(S2, 'Write', m.p9, m.raiz), m.raiz), 'esta sessão é do P10; abra outra sessão ou rode /clear');
  const m2 = mundo();
  passa(hook(escrita(S2, 'Write', m2.p10, m2.raiz), m2.raiz));
  assert.equal(campo(m2.p10, 'sessoes-coordenacao'), S2);
  passa(hook(escrita(S2, 'Edit', m2.p10, m2.raiz), m2.raiz));
  assert.equal(readFileSync(m2.p10, 'utf8').split('sessoes-coordenacao').length, 2, 'registra uma vez so');
});

test('Agent sem marca e escrita fora de planos passam sem registro', () => {
  const m = mundo();
  const antes = [m.p9, m.p10].map((f) => readFileSync(f, 'utf8'));
  passa(hook(agente(S2, 'reconhecimento do repositorio', m.raiz), m.raiz));
  passa(hook(agente(S2, 'sem marca P10.F1.T1 no meio', m.raiz), m.raiz));
  passa(hook(escrita(S2, 'Write', join(m.raiz, 'scripts', 'x.mjs'), m.raiz), m.raiz));
  passa(hook(escrita(S2, 'Write', join(m.raiz, 'planos', 'notas.txt'), m.raiz), m.raiz));
  passa(hook(escrita(S2, 'Write', m.arq, m.raiz), m.raiz)); // plano arquivado: fora da trava
  passa(hook(bash(S2, 'node scripts/gerar-indice.mjs --proximo', m.raiz), m.raiz)); // sessao ainda sem plano
  assert.deepEqual([m.p9, m.p10].map((f) => readFileSync(f, 'utf8')), antes);
  assert.equal(campo(m.arq, 'sessoes-coordenacao'), undefined);
});

test('o mesmo plano da sessao passa (Agent e Write)', () => {
  const m = mundo();
  passa(hook(agente(S1, 'P9.F1.T3 toolkit: x', m.raiz), m.raiz));
  passa(hook(escrita(S1, 'Write', m.p9, m.raiz), m.raiz));
});

test('Codex: so deny, com a mensagem de pedir a liberacao ao dono; --deny forca deny no Claude', () => {
  const m = mundo();
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz, ['--codex']), 'esta sessão é do P9; peça a liberação ao dono', 'deny');
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz, ['--deny']), 'esta sessão é do P9; abra outra sessão ou rode /clear', 'deny');
});

test('erro interno nunca bloqueia: entrada invalida e sem session_id passam (so avisa)', () => {
  const m = mundo();
  const ruim = hook(null, m.raiz, [], {}, 'isto nao e json');
  passa(ruim);
  assert.match(ruim.err, /\[trava-sessao\] aviso/);
  passa(hook({ cwd: m.raiz, tool_name: 'Write', tool_input: { file_path: m.p10 } }, m.raiz));
  passa(hook({ session_id: S1, cwd: m.raiz, tool_name: 'Write', tool_input: {} }, m.raiz));
  // plano com cabecalho quebrado: nao derruba o hook
  writeFileSync(m.p10, 'sem cabecalho nenhum');
  assert.equal(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz).rc, 0);
});

test('liberacao para plano novo (--proximo) fica no plano da propria sessao e vale nas proximas', () => {
  const m = mundo();
  const cmd = bash(S1, 'node scripts/gerar-indice.mjs --proximo', m.raiz);
  passa(hook(cmd, m.raiz, ['--liberar']));
  assert.ok(campo(m.p9, 'sessoes-liberadas')?.startsWith(`${S1}@`));
  passa(hook(cmd, m.raiz));
});

test('.md em src/planos e docs/planos de um produto NAO e plano: passa sem trava nem registro', () => {
  const m = mundo();
  const produto = join(m.host, 'src', 'planos');
  mkdirSync(produto, { recursive: true });
  mkdirSync(join(m.host, 'docs', 'planos'), { recursive: true });
  const a = join(produto, 'x.md');
  const b = join(m.host, 'docs', 'planos', 'x.md');
  writeFileSync(a, plano(30)); writeFileSync(b, plano(31));
  for (const [sessao, arq] of [[S1, a], [S1, b], [S2, a], [S2, b]] as [string, string][]) passa(hook(escrita(sessao, 'Write', arq, m.host), m.host));
  assert.equal(campo(a, 'sessoes-coordenacao'), undefined);
  assert.equal(campo(b, 'sessoes-coordenacao'), undefined);
  // sem a estrutura do work, planos/ na raiz tambem nao vale
  rmSync(join(m.raiz, 'scripts', 'gerar-indice.mjs'));
  passa(hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz));
});

test('--proximo so conta no comando real: grep e git commit -m nao param; node e PowerShell param', () => {
  const m = mundo();
  for (const c of ['grep -rn "gerar-indice.mjs --proximo" scripts', 'git commit -m "docs: node scripts/gerar-indice.mjs --proximo"', 'echo gerar-indice.mjs --proximo']) passa(hook(bash(S1, c, m.raiz), m.raiz));
  para(hook(bash(S1, 'cd work && node scripts/gerar-indice.mjs --proximo', m.raiz), m.raiz));
  para(hook(bash(S1, 'node "C:/x/gerar-indice.mjs" --proximo', m.raiz), m.raiz));
  para(hook({ session_id: S1, cwd: m.raiz, tool_name: 'PowerShell', tool_input: { command: 'node scripts/gerar-indice.mjs --proximo' } }, m.raiz));
  passa(hook({ session_id: S1, cwd: m.raiz, tool_name: 'PowerShell', tool_input: { command: 'Get-Content planos/x.md' } }, m.raiz));
});

test('arquivo/ fica fora da trava (work e host)', () => {
  const m = mundo();
  const hostArq = join(m.host, 'docs', 'ai', 'plans', 'arquivo');
  mkdirSync(hostArq, { recursive: true });
  const h = join(hostArq, 'P7-2026-10-01-sete.md');
  writeFileSync(h, plano(7, '', 'concluido'));
  passa(hook(escrita(S1, 'Write', m.arq, m.raiz), m.raiz));
  passa(hook(escrita(S1, 'Edit', h, m.host), m.host));
  assert.equal(campo(h, 'sessoes-coordenacao'), undefined);
});

test('--apos com Agent: grava a liberacao no plano da marca e nao bloqueia', () => {
  const m = mundo();
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', m.raiz), m.raiz, ['--apos']));
  assert.ok(campo(m.p10, 'sessoes-liberadas')?.startsWith(`${S1}@`));
  const m2 = mundo();
  passa(hook(agente(S1, 'P9.F1.T1 toolkit: x', m2.raiz), m2.raiz, ['--apos']));
  assert.equal(campo(m2.p9, 'sessoes-liberadas'), undefined);
});
