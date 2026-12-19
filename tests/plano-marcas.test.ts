import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const DIR = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal');
const CONTROLE = join(DIR, 'scripts/controle.mjs');
const MIGRAR = join(DIR, 'scripts/migrar-marcas.mjs');
type Plano = { fases: { chave: string }[]; todas: { id: string }[]; cobraMarcas: boolean };
const ctl = (await import(pathToFileURL(CONTROLE).href)) as {
  lerPlano: (t: string) => Plano;
  checklist: (p: Plano, fase: string, completa: boolean) => { erros: string[] };
  fechamento: (p: Plano, t: string) => { erros: string[] };
  proximas: (p: Plano) => { etapas: { id: string; etapa: string }[] };
  lerMarca: (v: string) => { tipo: string; agente: string | null; texto: string } | null;
};
const mig = (await import(pathToFileURL(MIGRAR).href)) as {
  migrarTexto: (t: string) => { texto: string; adicionadas: { id: string; linhas: number }[]; jaTinham: number; tarefas: number };
  statusDe: (t: string) => string | null;
};

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sg-marcas-')); dirs.push(d); return d; };

const cab = (aidlc: string | null) => `---\nnumero: 9\n${aidlc ? `aidlc: ${aidlc}\n` : ''}status: em-andamento\n---\n\n# Tarefas\n\n`;
const tarefa = (id: string, marcas: string[], estado = 'x') => `- [${estado}] **${id} Titulo** (\`depende-de\`: nada; \`escreve\`: a/)\n  - Aceite: ok\n${marcas.map((m) => `  - ${m}\n`).join('')}  - Evidencia: abc\n  - Custo: sem uso marcado\n`;
const fase = (corpo: string) => `## Fase 1 — A\n\n${corpo}\n**Custo da fase F1:** US$ 0,10\n`;
const OK = ['Dev: [x] agente `toolkit` (2026-12-19) codigo e teste', 'Revisor: [x] agente `revisor` aprovado', 'QA: [x] agente `qa` 27/27'];

const erros = (texto: string, f = '1') => ctl.checklist(ctl.lerPlano(texto), f, false).erros;

test('plano antigo sem as linhas (aidlc anterior ou ausente) continua passando', () => {
  assert.deepEqual(erros(cab('0.9.2-plt.0.6.0') + fase(tarefa('P9.F1.T1', []))), []);
  assert.deepEqual(erros(cab(null) + fase(tarefa('P9.F1.T1', []))), []);
  assert.equal(ctl.lerPlano(cab('0.9.2') + fase(tarefa('P9.F1.T1', []))).cobraMarcas, false);
});

test('plano novo com as 3 marcas passa; n/a com motivo e a forma "[x] agente `nome`" valem', () => {
  assert.deepEqual(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', OK))), []);
  assert.deepEqual(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', ['Dev: [x] toolkit fez', 'Revisor: n/a (so documentacao)', 'QA: n/a so documentacao']))), []);
});

test('[x] sem uma das marcas, com marca aberta ou invalida reprova', () => {
  const sem = erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', OK.slice(0, 2))));
  assert.equal(sem.length, 1);
  assert.match(sem[0]!, /P9\.F1\.T1: tarefa \[x\] sem a linha "- QA:"/);
  assert.match(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [])))[0]!, /sem a linha "- Dev:"/);
  assert.equal(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [])))[1] !== undefined, true);
  assert.match(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [OK[0]!, OK[1]!, 'QA: [ ]'])))[0]!, /"QA:" ainda \[ \]/);
  assert.match(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [OK[0]!, OK[1]!, 'QA: [~]'])))[0]!, /"QA:" ainda \[~\]/);
  assert.match(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [OK[0]!, OK[1]!, 'QA: n/a'])))[0]!, /sem a linha "- QA:"/);
  assert.match(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', [OK[0]!, OK[1]!, 'QA: [x]'])))[0]!, /sem a linha "- QA:"/);
});

test('plano de aidlc antigo que ja traz alguma das linhas passa a ser cobrado (todas as tarefas [x])', () => {
  const t = cab('0.9.2') + fase(tarefa('P9.F1.T1', OK) + tarefa('P9.F1.T2', []));
  assert.equal(ctl.lerPlano(t).cobraMarcas, true);
  assert.match(erros(t)[0]!, /P9\.F1\.T2: tarefa \[x\] sem a linha "- Dev:"/);
});

test('revisor igual ao dev reprova (sem diferenciar maiusculas); dev n/a nao compara; decisao D nunca e cobrada', () => {
  const igual = erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', ['Dev: [x] agente `Toolkit` fez', 'Revisor: [x] agente `toolkit` aprovou', 'QA: [x] qa ok'])));
  assert.equal(igual.length, 1);
  assert.match(igual[0]!, /Revisor igual ao Dev \(toolkit\)/);
  assert.deepEqual(erros(cab('0.10.0') + fase(tarefa('P9.F1.T1', ['Dev: n/a sem codigo', 'Revisor: [x] toolkit leu', 'QA: n/a sem codigo']))), []);
  assert.deepEqual(erros(cab('0.10.0') + fase(tarefa('P9.F1.D1', [], 'x') + tarefa('P9.F1.T1', OK))), []);
});

test('fechamento tambem cobra; tarefa aberta nao e cobrada', () => {
  const t = cab('0.10.0') + fase(tarefa('P9.F1.T1', OK.slice(0, 1)));
  assert.ok(ctl.fechamento(ctl.lerPlano(t), t).erros.some((e) => /"- Revisor:"/.test(e)));
  assert.deepEqual(erros(cab('0.10.0') + '## Fase 1 — A\n\n' + tarefa('P9.F1.T1', ['Dev: [ ]', 'Revisor: [ ]', 'QA: [ ]'], ' ')), []);
});

test('lerMarca: formas aceitas e placeholder', () => {
  assert.equal(ctl.lerMarca('<preencha>'), null);
  assert.equal(ctl.lerMarca('[ ]   <ao concluir...>')?.tipo, 'aberta');
  assert.deepEqual(ctl.lerMarca('[x] agente `toolkit` (2026-12-19): feito'), { tipo: 'feita', agente: 'toolkit', texto: '(2026-12-19): feito' });
  assert.equal(ctl.lerMarca('n/a (anterior à D17)')?.tipo, 'na');
});

test('status e proximas mostram em qual das 3 a tarefa esta parada', () => {
  const t = cab('0.10.0') + '## Fase 1 — A\n\n'
    + tarefa('P9.F1.T1', ['Dev: [x] toolkit fez', 'Revisor: [ ]', 'QA: [ ]'], ' ')
    + tarefa('P9.F1.T2', ['Dev: [~]', 'Revisor: [ ]', 'QA: [ ]'], '~')
    + tarefa('P9.F1.T3', ['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [ ]'], ' ')
    + tarefa('P9.F1.T4', ['Dev: [ ]', 'Revisor: [ ]', 'QA: [ ]'], ' ');
  const e = ctl.proximas(ctl.lerPlano(t)).etapas;
  assert.deepEqual(e, [{ id: 'P9.F1.T1', etapa: 'Revisor' }, { id: 'P9.F1.T2', etapa: 'Dev' }, { id: 'P9.F1.T3', etapa: 'QA' }]);
  const f = join(tmp(), 'p.md');
  writeFileSync(f, t);
  const s = spawnSync(process.execPath, [CONTROLE, f, 'status'], { encoding: 'utf8' });
  assert.match(s.stdout, /P9\.F1\.T1: parada em Revisor/);
  assert.match(s.stdout, /P9\.F1\.T3: parada em QA/);
  assert.doesNotMatch(s.stdout, /P9\.F1\.T4/);
  assert.match(spawnSync(process.execPath, [CONTROLE, f, 'proximas'], { encoding: 'utf8' }).stdout, /etapa P9\.F1\.T1: parada em Revisor/);
});

// ---- migrar-marcas ----
const PLANO_ABERTO = `---\nnumero: 7\nstatus: em-andamento\n---\n\n# Plano\n\n## Fase 0 — Decisoes\n\n- [x] **P7.F0.D1 Escolha** (\`depende-de\`: nada; \`escreve\`: este plano)\n  - Evidencia: ok\n\n## Fase 1 — A\n\n- [x] **P7.F1.T1 Feita** (\`depende-de\`: nada; \`escreve\`: a/)\n  - Aceite: x\n  - Evidencia: abc\n- [ ] **P7.F1.T2 Aberta** (\`depende-de\`: P7.F1.T1; \`escreve\`: b/)\n  - Aceite: y\n  - Dev: [ ]\n\n- [>] **P7.F1.T3 Adiada** (\`depende-de\`: nada; \`escreve\`: c/)\n\n**Custo da fase F1:** x\n`;

test('migrarTexto: [x] ganha n/a (anterior à D17), aberta ganha [ ], completa so as que faltam, decisao fica de fora', () => {
  const r = mig.migrarTexto(PLANO_ABERTO);
  assert.equal(r.tarefas, 4);
  assert.deepEqual(r.adicionadas, [{ id: 'P7.F1.T1', linhas: 3 }, { id: 'P7.F1.T2', linhas: 2 }, { id: 'P7.F1.T3', linhas: 3 }]);
  assert.match(r.texto, /- Evidencia: abc\n  - Dev: n\/a \(anterior à D17\)\n  - Revisor: n\/a \(anterior à D17\)\n  - QA: n\/a \(anterior à D17\)\n- \[ \] \*\*P7\.F1\.T2/);
  assert.match(r.texto, /  - Dev: \[ \]\n  - Revisor: \[ \]\n  - QA: \[ \]\n\n- \[>\] \*\*P7\.F1\.T3 Adiada[^\n]*\n  - Dev: \[ \]\n  - Revisor: \[ \]\n  - QA: \[ \]\n\n\*\*Custo da fase F1/);
  assert.doesNotMatch(r.texto, /P7\.F0\.D1[^\n]*\n  - Evidencia: ok\n  - Dev/);
  // idempotente
  const r2 = mig.migrarTexto(r.texto);
  assert.equal(r2.texto, r.texto);
  assert.deepEqual(r2.adicionadas, []);
  // depois de migrado o controle aceita o plano (aidlc novo) com os [x] anteriores
  const novo = r.texto.replace('numero: 7', 'numero: 7\naidlc: 0.10.0');
  assert.deepEqual(ctl.checklist(ctl.lerPlano(novo), '1', false).erros.filter((e) => !/Custo/.test(e)), []);
});

test('migrarTexto preserva CRLF e plano sem tarefas nao muda', () => {
  const crlf = PLANO_ABERTO.replace(/\n/g, '\r\n');
  const r = mig.migrarTexto(crlf);
  assert.ok(!/[^\r]\n/.test(r.texto), 'nenhum LF solto');
  assert.equal(r.texto.replace(/\r\n/g, '\n'), mig.migrarTexto(PLANO_ABERTO).texto);
  const sem = '---\nstatus: proposto\n---\n\n# so texto\n';
  assert.deepEqual(mig.migrarTexto(sem), { texto: sem, adicionadas: [], jaTinham: 0, tarefas: 0 });
  assert.equal(mig.statusDe('\uFEFF---\r\nstatus: "proposto"  # x\r\n---\r\n'), 'proposto');
});

const arvore = (arquivos: Record<string, string>) => {
  const work = tmp();
  for (const [rel, txt] of Object.entries(arquivos)) { const p = join(work, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, txt); }
  return work;
};
const lista = (d: string, acc: string[] = []): string[] => { for (const n of readdirSync(d, { withFileTypes: true })) { const p = join(d, n.name); if (n.isDirectory()) lista(p, acc); else acc.push(p); } return acc.sort(); };
const snapshot = (d: string) => lista(d).map((p) => `${p}\n${readFileSync(p, 'utf8')}`).join('\n=====\n');
const rodaMig = (...a: string[]) => spawnSync(process.execPath, [MIGRAR, ...a], { encoding: 'utf8' });

test('migrar-marcas CLI: varre so em-andamento e proposto, ignora arquivo/ e concluidos; --dry-run nao grava; 2a rodada sem diff', () => {
  const work = arvore({
    'planos/a/P7-2026-01-01-aberto.md': PLANO_ABERTO,
    'planos/a/P8-2026-01-01-proposto.md': PLANO_ABERTO.replace('em-andamento', 'proposto'),
    'planos/a/P9-2026-01-01-concluido.md': PLANO_ABERTO.replace('em-andamento', 'concluido'),
    'planos/a/arquivo/P5-2026-01-01-velho.md': PLANO_ABERTO,
    'planos/a/P6-2026-01-01-sem-tarefas.md': '---\nstatus: em-andamento\n---\n\n# nada\n',
    'planos/a/anexos/nota.md': PLANO_ABERTO,
  });
  const antes = snapshot(work);
  const dry = rodaMig('--work', work, '--dry-run');
  assert.equal(dry.status, 0);
  assert.match(dry.stdout, /P7-2026-01-01-aberto\.md: 3 tarefa\(s\) migrada\(s\), \+8 linha\(s\)/);
  assert.match(dry.stdout, /P6-2026-01-01-sem-tarefas\.md: sem tarefas \(intocado\)/);
  assert.doesNotMatch(dry.stdout, /concluido|velho|nota\.md/);
  assert.match(dry.stdout, /3 plano\(s\) aberto\(s\); 2 a mudar; \+16 linha\(s\) \(dry-run/);
  assert.equal(snapshot(work), antes, 'dry-run nao grava');
  const real = rodaMig('--work', work);
  assert.match(real.stdout, /2 mudado\(s\)/);
  const depois = snapshot(work);
  assert.notEqual(depois, antes);
  assert.equal(readFileSync(join(work, 'planos/a/P9-2026-01-01-concluido.md'), 'utf8'), PLANO_ABERTO.replace('em-andamento', 'concluido'), 'concluido fica intacto');
  const de2 = rodaMig('--work', work);
  assert.match(de2.stdout, /0 mudado\(s\); \+0 linha\(s\)/);
  assert.equal(snapshot(work), depois, '2a rodada sem diff');
  assert.equal(rodaMig().status, 2);
  assert.equal(rodaMig('--work', join(work, 'nao-existe')).status, 2);
});

// ---- regressao: subitem livre "- revisor:" / "- qa:" sob Evidencia nao e marca (P243 do work) ----
const LIVRE = `---\nnumero: 7\naidlc: 0.10.0\nstatus: em-andamento\n---\n\n## Fase 1 — A\n\n- [x] **P7.F1.T1 Feita** (\`depende-de\`: nada; \`escreve\`: a/)\n  - Aceite: x\n  - Evidencia: abc\n    - revisor: APROVADO com 3 sugestoes\n    - qa: 12/12 ok\n    - Dev: [x] toolkit fez\n  - Custo: sem uso marcado\n\n**Custo da fase F1:** US$ 0\n`;

test('subitem livre sob Evidencia (revisor:, qa:, ate "Dev:" mais fundo) nao e marca: o controle o ignora e a migracao insere as 3 no nivel da tarefa', () => {
  const p = ctl.lerPlano(LIVRE);
  const e = ctl.checklist(p, '1', false).erros;
  assert.equal(e.length, 3, e.join('\n'));
  assert.ok(e.every((x) => /sem a linha "- (Dev|Revisor|QA):"/.test(x)));
  const r = mig.migrarTexto(LIVRE);
  assert.deepEqual(r.adicionadas, [{ id: 'P7.F1.T1', linhas: 3 }]);
  assert.match(r.texto, /    - Dev: \[x\] toolkit fez\n    - Dev: n\/a|    - qa: 12\/12 ok\n    - Dev: \[x\] toolkit fez\n  - Custo: sem uso marcado\n  - Dev: n\/a \(anterior à D17\)\n  - Revisor: n\/a \(anterior à D17\)\n  - QA: n\/a \(anterior à D17\)\n/);
  assert.deepEqual(ctl.checklist(ctl.lerPlano(r.texto), '1', false).erros, []);
  assert.equal(mig.migrarTexto(r.texto).texto, r.texto, 'idempotente');
});

test('rotulo exato: "- dev:" em minusculas e linha fora do formato no nivel da tarefa contam como ausentes', () => {
  const t = cab('0.10.0') + fase(tarefa('P9.F1.T1', ['dev: [x] toolkit fez', 'Revisor: aprovado sem formato', 'QA: [x] qa ok']));
  const e = erros(t);
  assert.equal(e.length, 2, e.join('\n'));
  assert.match(e[0]!, /sem a linha "- Dev:"/);
  assert.match(e[1]!, /sem a linha "- Revisor:"/);
  assert.deepEqual(mig.migrarTexto(t.replace('status: em-andamento', 'status: em-andamento')).adicionadas.map((a) => a.linhas), [2]);
});

test('migrarTexto com CRLF e sem LF final: a ultima linha ganha o CR e o texto nao termina em linha vazia', () => {
  const base = '## Fase 1 — A\r\n\r\n- [x] **P7.F1.T1 Feita** (`depende-de`: nada; `escreve`: a/)\r\n  - Evidencia: abc';
  const r = mig.migrarTexto(base);
  assert.equal(r.texto, base + '\r\n  - Dev: n/a (anterior à D17)\r\n  - Revisor: n/a (anterior à D17)\r\n  - QA: n/a (anterior à D17)');
  assert.ok(!/[^\r]\n/.test(r.texto), 'nenhum LF solto');
  assert.equal(mig.migrarTexto(r.texto).texto, r.texto);
});
