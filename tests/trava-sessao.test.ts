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
const para = (s: Saida, msg = 'esta sessão é do P9; abra outra sessão ou rode /clear', decisao = 'deny') => {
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

test('Claude e Codex: sempre deny, so a mensagem muda; nenhuma saida contem ask', () => {
  const m = mundo();
  const e = agente(S1, 'P10.F1.T1 toolkit: x', m.raiz);
  para(hook(e, m.raiz, ['--codex']), 'esta sessão é do P9; peça a liberação ao dono', 'deny');
  para(hook(e, m.raiz), 'esta sessão é do P9; abra outra sessão ou rode /clear', 'deny');
  const saidas = [
    hook(e, m.raiz), hook(e, m.raiz, ['--codex']),
    hook(escrita(S1, 'Write', m.p10, m.raiz), m.raiz), hook(bash(S1, 'node scripts/gerar-indice.mjs --proximo', m.raiz), m.raiz),
  ];
  for (const s of saidas) { assert.ok(s.out); assert.ok(!/ask/.test(s.out), s.out); }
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

// ---- P236.F9.T3c: Codex (entradas reais do Codex 0.179.0, sem caminhos pessoais) e work pela pasta irma (D24) ----
// entradas REAIS do Codex 0.179.0 (tests/fixtures/hook-log-codex.jsonl: Bash, apply_patch, collaborationspawn_agent, collaborationwait_agent; caminhos genericos)
const REAIS = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'hook-log-codex.jsonl'), 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { entrada: Record<string, unknown> }).entrada);
const real = (tool_name: string, tool_input: unknown, cwd: string, extra: Record<string, unknown> = {}) => {
  const base = REAIS.find((e) => e.tool_name === tool_name);
  assert.ok(base, `fixture sem ${tool_name}`);
  return { ...base, session_id: S1, cwd, tool_name, tool_input, ...extra };
};
const CIFRADA = String((REAIS.find((e) => e.tool_name === 'collaborationspawn_agent')?.tool_input as { message: string }).message);
const patch = (...linhas: string[]) => ['*** Begin Patch', ...linhas, '*** End Patch'].join('\n');
const MSG_CODEX = 'esta sessão é do P9; peça a liberação ao dono';

test('Codex apply_patch: nega Add/Update/Delete/Move para o plano de outro plano e deixa passar arquivo comum', () => {
  const m = mundo();
  const alvo = 'planos/P10-2026-12-02-dez.md';
  para(hook(real('apply_patch', { command: patch(`*** Add File: ${alvo}`, '+oi') }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  para(hook(real('apply_patch', { command: patch(`*** Update File: ${alvo}`, '@@', '-a', '+b') }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  para(hook(real('apply_patch', { command: patch(`*** Delete File: ${alvo}`) }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  para(hook(real('apply_patch', { command: patch('*** Update File: planos/P9-2026-12-01-nove.md', `*** Move to: ${alvo}`, '@@', '-a', '+b') }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  // entrada real: Add File de arquivo comum
  passa(hook(real('apply_patch', REAIS.find((e) => e.tool_name === 'apply_patch')?.tool_input, m.raiz), m.raiz, ['--codex']));
  // plano da propria sessao e plano arquivado passam; sem Move/File nao ha o que ler
  passa(hook(real('apply_patch', { command: patch('*** Update File: planos/P9-2026-12-01-nove.md', '@@', '-a', '+b') }, m.raiz), m.raiz, ['--codex']));
  passa(hook(real('apply_patch', { command: patch('*** Update File: planos/arquivo/P8-2026-11-01-oito.md') }, m.raiz), m.raiz, ['--codex']));
  passa(hook(real('apply_patch', { command: '' }, m.raiz), m.raiz, ['--codex']));
  passa(hook(real('apply_patch', {}, m.raiz), m.raiz, ['--codex']));
});

test('Codex apply_patch: um patch com varios arquivos para se algum for de outro plano; caminho absoluto tambem', () => {
  const m = mundo();
  para(hook(real('apply_patch', { command: patch('*** Add File: hello.txt', '+oi', '*** Update File: planos/P10-2026-12-02-dez.md', '@@') }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  para(hook(real('apply_patch', { command: patch(`*** Update File: ${m.p10.replace(/\\/g, '/')}`, '@@') }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
});

test('Codex apply_patch: a primeira escrita de plano registra a sessao (e depois ela fica presa)', () => {
  const m = mundo();
  passa(hook(real('apply_patch', { command: patch('*** Update File: planos/P10-2026-12-02-dez.md', '@@') }, m.raiz, { session_id: S2 }), m.raiz, ['--codex']));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), S2);
  para(hook(real('apply_patch', { command: patch('*** Update File: planos/P9-2026-12-01-nove.md', '@@') }, m.raiz, { session_id: S2 }), m.raiz, ['--codex']), 'esta sessão é do P10; peça a liberação ao dono');
});

test('Codex collaborationspawn_agent: le a marca do task_name (a message cifrada nao conta)', () => {
  const m = mundo();
  para(hook(real('collaborationspawn_agent', { task_name: 'P10.F1.T1 toolkit', message: CIFRADA }, m.raiz), m.raiz, ['--codex']), MSG_CODEX);
  passa(hook(real('collaborationspawn_agent', { task_name: 'P9.F1.T1 toolkit', message: CIFRADA }, m.raiz), m.raiz, ['--codex'])); // plano da sessao
  passa(hook(real('collaborationspawn_agent', REAIS.find((e) => e.tool_name === 'collaborationspawn_agent')?.tool_input, m.raiz), m.raiz, ['--codex'])); // entrada real, sem marca (task_name 'sub')
  passa(hook(real('collaborationspawn_agent', { message: 'P10.F1.T1 x' }, m.raiz), m.raiz, ['--codex'])); // so a message: nao le
  passa(hook(real('collaborationwait_agent', { timeout_ms: 30000 }, m.raiz), m.raiz, ['--codex']));
  // o subagente (mesmo session_id do pai, agent_id proprio) segue a regra do pai
  para(hook(real('apply_patch', { command: patch('*** Add File: planos/P10-2026-12-02-dez.md') }, m.raiz, { agent_id: 'a1', agent_type: 'default' }), m.raiz, ['--codex']), MSG_CODEX);
  passa(hook(real('Bash', { command: 'echo sub' }, m.raiz, { agent_id: 'a1', agent_type: 'default' }), m.raiz, ['--codex']));
  // o registro: a sessao sem plano que cria subagente de um plano fica presa a ele
  passa(hook(real('collaborationspawn_agent', { task_name: 'P10.F1.T1 toolkit', message: CIFRADA }, m.raiz, { session_id: S2 }), m.raiz, ['--codex']));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), S2);
});

/** base/{seedgrid-platform-work (work), repo (com .git e uma subpasta)}; a S1 esta presa ao P9 do work. */
function irmaos(comWork: boolean) {
  const base = mkdtempSync(join(tmpdir(), 'sg-irma-'));
  dirs.push(base);
  const repo = join(base, 'seedgrid-ia');
  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(repo, 'src', 'x'), { recursive: true });
  const work = join(base, 'seedgrid-platform-work');
  mkdirSync(join(work, 'planos'), { recursive: true });
  mkdirSync(join(work, 'scripts'), { recursive: true });
  if (comWork) writeFileSync(join(work, 'scripts', 'gerar-indice.mjs'), '// marca\n');
  const p9 = join(work, 'planos', 'P9-2026-12-01-nove.md');
  const p10 = join(work, 'planos', 'P10-2026-12-02-dez.md');
  writeFileSync(p9, plano(9, `sessoes-coordenacao: [${S1}]`));
  writeFileSync(p10, plano(10));
  return { base, repo, sub: join(repo, 'src', 'x'), work, p9, p10 };
}

test('D24: acha o work pela pasta irma seedgrid-platform-work, a partir do repo ou de uma subpasta (sem SEEDGRID_WORK)', () => {
  const w = irmaos(true);
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', w.repo), w.repo));
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', w.sub), w.sub));
  para(hook(real('collaborationspawn_agent', { task_name: 'P10.F1.T1', message: CIFRADA }, w.sub), w.sub, ['--codex']), MSG_CODEX);
  para(hook(escrita(S1, 'Write', w.p10, w.repo), w.repo));
  passa(hook(agente(S1, 'P9.F1.T1 toolkit: x', w.sub), w.sub));
  // a irma sem scripts/gerar-indice.mjs nao e o work: tratado como produto (sem sessao encontrada, passa)
  const v = irmaos(false);
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', v.repo), v.repo));
});

test('D24: sem a pasta irma e produto: os planos ficam em docs/ai/plans do proprio repositorio', () => {
  const base = mkdtempSync(join(tmpdir(), 'sg-produto-'));
  dirs.push(base);
  const repo = join(base, 'meu-produto');
  const plans = join(repo, 'docs', 'ai', 'plans');
  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(plans, { recursive: true });
  writeFileSync(join(plans, 'P9-2026-12-01-nove.md'), plano(9, `sessoes-coordenacao: [${S1}]`));
  const p10 = join(plans, 'P10-2026-12-02-dez.md');
  writeFileSync(p10, plano(10));
  const sub = join(repo, 'src');
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', sub), sub));
  para(hook(escrita(S1, 'Edit', p10, sub), sub));
  para(hook(real('apply_patch', { command: patch('*** Update File: ../docs/ai/plans/P10-2026-12-02-dez.md') }, sub), sub, ['--codex']), MSG_CODEX);
  passa(hook(agente(S1, 'P9.F1.T1 toolkit: x', sub), sub));
});

test('D24: SEEDGRID_WORK vale por cima (sem a pasta irma) e o palpite <cwd>-work saiu', () => {
  const base = mkdtempSync(join(tmpdir(), 'sg-env-'));
  dirs.push(base);
  const repo = join(base, 'proj');
  mkdirSync(join(repo, '.git'), { recursive: true });
  const work = join(base, 'qualquer-nome');
  mkdirSync(join(work, 'scripts'), { recursive: true });
  mkdirSync(join(work, 'planos'), { recursive: true });
  writeFileSync(join(work, 'scripts', 'gerar-indice.mjs'), '// marca\n');
  writeFileSync(join(work, 'planos', 'P9-2026-12-01-nove.md'), plano(9, `sessoes-coordenacao: [${S1}]`));
  writeFileSync(join(work, 'planos', 'P10-2026-12-02-dez.md'), plano(10));
  para(hook(agente(S1, 'P10.F1.T1 toolkit: x', repo), repo, [], { SEEDGRID_WORK: work }));
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', repo), repo)); // sem a variavel e sem irma: nao acha
  // o palpite antigo <cwd>-work: uma pasta `proj-work` ao lado NAO e mais procurada
  const palpite = join(base, 'proj-work');
  mkdirSync(join(palpite, 'scripts'), { recursive: true });
  mkdirSync(join(palpite, 'planos'), { recursive: true });
  writeFileSync(join(palpite, 'scripts', 'gerar-indice.mjs'), '// marca\n');
  writeFileSync(join(palpite, 'planos', 'P9-2026-12-01-nove.md'), plano(9, `sessoes-coordenacao: [${S1}]`));
  writeFileSync(join(palpite, 'planos', 'P10-2026-12-02-dez.md'), plano(10));
  passa(hook(agente(S1, 'P10.F1.T1 toolkit: x', repo), repo));
});

test('fixture real do Codex: as 4 entradas gravadas passam inteiras (sem plano alvo) e o formato nao mudou', () => {
  const m = mundo();
  assert.deepEqual(REAIS.map((e) => e.tool_name), ['Bash', 'apply_patch', 'collaborationspawn_agent', 'collaborationwait_agent']);
  for (const e of REAIS) passa(hook({ ...e, cwd: m.raiz }, m.raiz, ['--codex']));
  assert.match(String((REAIS[1]?.tool_input as { command: string }).command), /\*\*\* Add File: hello\.txt/);
  assert.equal((REAIS[2]?.tool_input as { task_name: string }).task_name, 'sub');
  assert.match(CIFRADA, /^gAAAA/);
});

test('subagente do Codex (agent_id): apply_patch de plano em sessao sem plano NAO registra sessao nova; o pai registra', () => {
  const m = mundo();
  const antes = readFileSync(m.p10, 'utf8');
  const patchP10 = { command: patch('*** Update File: planos/P10-2026-12-02-dez.md', '@@') };
  passa(hook(real('apply_patch', patchP10, m.raiz, { session_id: S2, agent_id: 'ag-1', agent_type: 'default' }), m.raiz, ['--codex']));
  assert.equal(readFileSync(m.p10, 'utf8'), antes, 'o plano nao foi tocado pelo registro');
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), undefined);
  // o spawn do subagente com marca tambem nao registra; a sessao do pai (sem agent_id) registra normalmente
  passa(hook(real('collaborationspawn_agent', { task_name: 'P10.F1.T1 x', message: CIFRADA }, m.raiz, { session_id: S2, agent_id: 'ag-1', agent_type: 'default' }), m.raiz, ['--codex']));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), undefined);
  passa(hook(real('apply_patch', patchP10, m.raiz, { session_id: S2 }), m.raiz, ['--codex']));
  assert.equal(campo(m.p10, 'sessoes-coordenacao'), S2);
});
