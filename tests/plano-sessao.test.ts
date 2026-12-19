import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/sessao-plano.mjs');
type Res = { ok: boolean; texto?: string; ja?: boolean; erro?: string };
type Lido = { ok: boolean; coordenacao: string[]; liberadas: string[]; status: string; erro?: string };
const sp = (await import(pathToFileURL(SCRIPT).href)) as {
  lerSessoes: (t: string) => Lido;
  registrarSessaoTexto: (t: string, s: string) => Res;
  liberarSessaoTexto: (t: string, s: string, d: string) => Res;
  liberacoesDaSessao: (t: string, s: string) => string[];
  registrarSessao: (a: string, s: string) => { ok: boolean; ja?: boolean; erro?: string };
  liberarSessao: (a: string, s: string, d: string) => { ok: boolean; ja?: boolean; erro?: string };
  acharPlanosDaSessao: (raiz: string, s: string) => { arquivo: string; numero: number | null; liberada: string[] }[];
  ehSessaoGeral: (s: string, j: string) => boolean;
  lerSessoesGerais: (j: string) => string[];
};

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sg-sessao-')); dirs.push(d); return d; };
const ok = (r: Res) => { assert.equal(r.ok, true, r.erro); return r.texto!; };

const S1 = '11111111-aaaa-bbbb-cccc-000000000001';
const S2 = '22222222-aaaa-bbbb-cccc-000000000002';
const S3 = 'rollout-2026-12-19T10-00-00-0199-ffff';
const cab = (extra = '', status = 'em-andamento', eol = '\n') =>
  ['---', 'numero: 9', 'aidlc: 0.10.0', `status: ${status}`, 'titulo: "Um plano: com dois pontos"', ...(extra ? [extra] : []), 'goal: |', '  /goal x', '---', '# Corpo', '', '- [ ] **P9.F1.T1 A**', ''].join(eol);

test('plano sem o campo: cria depois do numero', () => {
  const t = ok(sp.registrarSessaoTexto(cab(), S1));
  const ls = t.split('\n');
  assert.equal(ls[1], 'numero: 9');
  assert.equal(ls[2], `sessoes-coordenacao: [${S1}]`);
  assert.equal(ls[3], 'aidlc: 0.10.0');
  assert.deepEqual(sp.lerSessoes(t).coordenacao, [S1]);
});

test('plano com o campo: acrescenta sem duplicar (idempotente, texto igual)', () => {
  const a = ok(sp.registrarSessaoTexto(cab(), S1));
  const b = sp.registrarSessaoTexto(a, S1);
  assert.equal(b.ja, true);
  assert.equal(b.texto, a);
  const c = ok(sp.registrarSessaoTexto(a, S2));
  assert.deepEqual(sp.lerSessoes(c).coordenacao, [S1, S2]);
  assert.equal(c.split('sessoes-coordenacao').length, 2, 'uma linha so');
});

test('dois dias: acumula e mantem os ids anteriores', () => {
  const dia1 = ok(sp.registrarSessaoTexto(cab(`sessoes-coordenacao: [${S1}]`), S2));
  const dia2 = ok(sp.registrarSessaoTexto(dia1, S3));
  assert.deepEqual(sp.lerSessoes(dia2).coordenacao, [S1, S2, S3]);
  const vazio = ok(sp.registrarSessaoTexto(cab('sessoes-coordenacao: []'), S1));
  assert.deepEqual(sp.lerSessoes(vazio).coordenacao, [S1]);
});

test('preserva byte a byte fora do campo: LF, CRLF, BOM e cabecalho sem numero', () => {
  for (const [eol, bom] of [['\n', ''], ['\r\n', ''], ['\r\n', '﻿'], ['\n', '﻿']] as const) {
    const orig = bom + cab('', 'em-andamento', eol);
    const novo = ok(sp.registrarSessaoTexto(orig, S1));
    assert.equal(novo.replace(`sessoes-coordenacao: [${S1}]${eol}`, ''), orig, `eol ${JSON.stringify(eol)} bom ${bom ? 'sim' : 'nao'}`);
    assert.equal(novo.startsWith(bom), true);
  }
  // linha final sem quebra e cabecalho sem numero
  const sem = '---\nstatus: proposto\n---\ncorpo sem quebra final';
  const t = ok(sp.registrarSessaoTexto(sem, S1));
  assert.equal(t, `---\nsessoes-coordenacao: [${S1}]\nstatus: proposto\n---\ncorpo sem quebra final`);
  // so a linha do campo muda ao acrescentar
  const a = ok(sp.registrarSessaoTexto(cab(`sessoes-coordenacao: [${S1}]`, 'em-andamento', '\r\n'), S2));
  assert.equal(a.replace(`[${S1}, ${S2}]`, `[${S1}]`), cab(`sessoes-coordenacao: [${S1}]`, 'em-andamento', '\r\n'));
});

test('plano arquivado ou fechado: nao registra', () => {
  for (const st of ['concluido', 'abandonado']) {
    const r = sp.registrarSessaoTexto(cab('', st), S1);
    assert.equal(r.ok, false);
    assert.match(r.erro!, /fechado/);
  }
  const d = tmp();
  mkdirSync(join(d, 'planos', 'arquivo'), { recursive: true });
  const arq = join(d, 'planos', 'arquivo', 'P9-x.md');
  writeFileSync(arq, cab());
  const r = sp.registrarSessao(arq, S1);
  assert.equal(r.ok, false);
  assert.match(r.erro!, /arquivo\//);
  assert.equal(readFileSync(arq, 'utf8'), cab(), 'nada gravado');
});

test('entradas invalidas: id, cabecalho ausente, campo repetido ou em bloco', () => {
  assert.equal(sp.registrarSessaoTexto(cab(), 'a b').ok, false);
  assert.equal(sp.registrarSessaoTexto(cab(), '').ok, false);
  assert.equal(sp.registrarSessaoTexto('# sem cabecalho', S1).ok, false);
  assert.equal(sp.registrarSessaoTexto(cab(`sessoes-coordenacao: [${S1}]\nsessoes-coordenacao: [${S2}]`), S3).ok, false);
  assert.equal(sp.registrarSessaoTexto(cab('sessoes-coordenacao:'), S3).ok, false);
});

test('liberacao do dono: id@data depois do sessoes-coordenacao, idempotente e acumulativa', () => {
  const a = ok(sp.registrarSessaoTexto(cab(), S1));
  const b = ok(sp.liberarSessaoTexto(a, S2, '2026-12-19'));
  const ls = b.split('\n');
  assert.equal(ls[2], `sessoes-coordenacao: [${S1}]`);
  assert.equal(ls[3], `sessoes-liberadas: [${S2}@2026-12-19]`);
  assert.equal(sp.liberarSessaoTexto(b, S2, '2026-12-19').ja, true);
  const c = ok(sp.liberarSessaoTexto(b, S2, '2026-12-20'));
  assert.deepEqual(sp.lerSessoes(c).liberadas, [`${S2}@2026-12-19`, `${S2}@2026-12-20`]);
  assert.deepEqual(sp.liberacoesDaSessao(c, S2), ['2026-12-19', '2026-12-20']);
  assert.deepEqual(sp.liberacoesDaSessao(c, S1), []);
  assert.equal(sp.liberarSessaoTexto(a, S2, '19/12/2026').ok, false);
  // sem o campo de coordenacao, a liberacao entra depois do numero
  assert.equal(ok(sp.liberarSessaoTexto(cab(), S2, '2026-12-19')).split('\n')[2], `sessoes-liberadas: [${S2}@2026-12-19]`);
});

test('arquivo: grava atomico, sem sobras .tmp, e achar acha work e host, ignorando arquivo/ e fechados', () => {
  const raiz = tmp();
  mkdirSync(join(raiz, 'planos', 'transversal'), { recursive: true });
  mkdirSync(join(raiz, 'planos', 'arquivo'), { recursive: true });
  mkdirSync(join(raiz, 'docs', 'ai', 'plans'), { recursive: true });
  const work = join(raiz, 'planos', 'transversal', 'P9-a.md');
  const outro = join(raiz, 'planos', 'P10-b.md');
  const host = join(raiz, 'docs', 'ai', 'plans', 'P11-c.md');
  const velho = join(raiz, 'planos', 'arquivo', 'P1-velho.md');
  writeFileSync(work, cab());
  writeFileSync(outro, cab().replace('numero: 9', 'numero: 10'));
  writeFileSync(host, cab().replace('numero: 9', 'numero: 11'));
  writeFileSync(velho, cab(`sessoes-coordenacao: [${S1}]`, 'concluido').replace('numero: 9', 'numero: 1'));
  writeFileSync(join(raiz, 'planos', 'arquivo', 'P2-aberto-por-engano.md'), cab(`sessoes-coordenacao: [${S1}]`).replace('numero: 9', 'numero: 2'));
  assert.equal(sp.registrarSessao(work, S1).ok, true);
  assert.equal(sp.registrarSessao(work, S1).ja, true);
  assert.equal(sp.registrarSessao(host, S1).ok, true);
  assert.equal(sp.registrarSessao(host, S2).ok, true);
  assert.equal(sp.liberarSessao(outro, S1, '2026-12-19').ok, true);
  assert.equal(sp.registrarSessao(join(raiz, 'nao-existe.md'), S1).ok, false);
  const achados = sp.acharPlanosDaSessao(raiz, S1);
  assert.deepEqual(achados.map((a) => a.numero).sort((a, b) => a! - b!), [9, 11], 'o de arquivo/ e o so liberado nao entram');
  assert.deepEqual(sp.acharPlanosDaSessao(raiz, S2).map((a) => a.numero), [11]);
  assert.deepEqual(sp.acharPlanosDaSessao(raiz, 'ninguem'), []);
  const sobras = [join(raiz, 'planos'), join(raiz, 'planos', 'transversal'), join(raiz, 'docs', 'ai', 'plans')].flatMap((d) => readdirSync(d)).filter((n) => /\.(tmp|lock)$/.test(n));
  assert.deepEqual(sobras, []);
});

test('sessao geral: lista em scripts/sessoes-gerais.json (array ou { sessoes })', () => {
  const raiz = tmp();
  const j = join(raiz, 'sessoes-gerais.json');
  assert.equal(sp.ehSessaoGeral(S1, j), false, 'arquivo ausente = vazia');
  writeFileSync(j, JSON.stringify({ sessoes: [S1, { id: S2 }] }));
  assert.equal(sp.ehSessaoGeral(S1, j), true);
  assert.equal(sp.ehSessaoGeral(S2, j), true);
  assert.equal(sp.ehSessaoGeral(S3, j), false);
  writeFileSync(j, JSON.stringify([S3]));
  assert.deepEqual(sp.lerSessoesGerais(j), [S3]);
  writeFileSync(j, '{ nao e json');
  assert.deepEqual(sp.lerSessoesGerais(j), []);
});

test('linha de comando: registrar, ler, liberar, achar e geral', () => {
  const raiz = tmp();
  mkdirSync(join(raiz, 'planos'), { recursive: true });
  mkdirSync(join(raiz, 'scripts'), { recursive: true });
  const plano = join(raiz, 'planos', 'P9-a.md');
  writeFileSync(plano, cab());
  writeFileSync(join(raiz, 'scripts', 'sessoes-gerais.json'), JSON.stringify({ sessoes: [S2] }));
  const run = (...a: string[]) => { const r = spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' }); return { code: r.status, out: JSON.parse(r.stdout) }; };
  assert.equal(run('registrar', plano, '--sessao', S1).out.ja, false);
  assert.equal(run('registrar', plano, '--sessao', S1).out.ja, true);
  assert.equal(run('liberar', plano, '--sessao', S3, '--data', '2026-12-19').code, 0);
  assert.deepEqual(run('ler', plano).out.coordenacao, [S1]);
  assert.deepEqual(run('ler', plano).out.liberadas, [`${S3}@2026-12-19`]);
  const ach = run('achar', '--sessao', S1, '--raiz', raiz);
  assert.equal(ach.out.planos.length, 1);
  assert.equal(ach.out.geral, false);
  assert.equal(run('geral', '--sessao', S2, '--raiz', raiz).out.geral, true);
  assert.equal(run('registrar', plano).code, 2);
  assert.equal(run('xpto').code, 2);
  assert.equal(run('registrar', plano, '--sessao', 'a b').code, 1);
});

test('6 processos simultaneos registram ids diferentes sem perder nenhum', async () => {
  const raiz = tmp();
  const plano = join(raiz, 'P9-a.md');
  writeFileSync(plano, cab());
  const ids = Array.from({ length: 6 }, (_, i) => `sess-${i}`);
  const filhos = ids.map((id) => new Promise<void>((res, rej) => {
    const p = spawn(process.execPath, [SCRIPT, 'registrar', plano, '--sessao', id], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(out))));
  }));
  await Promise.all(filhos); // todos lancados antes de qualquer um terminar
  assert.deepEqual(sp.lerSessoes(readFileSync(plano, 'utf8')).coordenacao.sort(), ids);
});

test('arquivo/ e relativo a planos/ (work) ou docs/ai/plans/ (host), nao qualquer caminho com essa palavra', () => {
  const raiz = tmp();
  const casos: [string, boolean][] = [
    ['planos/arquivo/P1-a.md', false],
    ['docs/ai/plans/arquivo/P1-a.md', false],
    ['planos/transversal/P1-a.md', true],
    ['arquivo/projeto/planos/P1-a.md', true],
    ['docs/ai/plans/P1-a.md', true],
  ];
  for (const [rel, deve] of casos) {
    const arq = join(raiz, rel);
    mkdirSync(dirname(arq), { recursive: true });
    writeFileSync(arq, cab());
    assert.equal(sp.registrarSessao(arq, S1).ok, deve, rel);
  }
});

test('numero vem so do cabecalho, nunca do corpo', () => {
  const raiz = tmp();
  mkdirSync(join(raiz, 'planos'), { recursive: true });
  const sem = '---\nstatus: em-andamento\nsessoes-coordenacao: [x1]\n---\nnumero: 77\n';
  writeFileSync(join(raiz, 'planos', 'P1-a.md'), sem);
  assert.equal(sp.acharPlanosDaSessao(raiz, 'x1')[0]?.numero, null);
});
