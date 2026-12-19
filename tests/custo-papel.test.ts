// P236.F1.T3: "## Por papel" (por fase e no total) e "Coordenacao" via --coordenacao; sem a opcao a saida nao muda.
// Precos: entrada 1 e saida 10 por milhao (cache 0). Somas conferidas a mao (ver comentarios).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts/custo.mjs');
const mod = (await import(pathToFileURL(SCRIPT).href)) as {
  main: (a: string[], o: { cwd: string; home?: string; saida: (s: string) => void; erro: (s: string) => void }) => number;
  lerCoordenacao: (t: string) => { plano: number; fase: number | string | null };
};

const M = 1_000_000;
function projeto(): { raiz: string; args: string[] } {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-papel-'));
  const r = (timestamp: string, entrada: number, saida: number, extra: object) => ({ modelo: 'modelo-x', timestamp, entrada, saida, ...extra });
  writeFileSync(join(raiz, 'uso.json'), JSON.stringify([
    r('2026-12-10T08:00:00Z', 1 * M, 0.1 * M, { tarefa: 'P9.F1.T1', papel: 'dev' }), // 1 + 1 = 2,00
    r('2026-12-10T08:30:00Z', 2 * M, 0, { tarefa: 'P9.F2.T1', papel: 'qa' }), // 2,00
    r('2026-12-10T09:00:00Z', 0, 0.3 * M, { tarefa: 'P9.F2.T2', papel: 'dev' }), // 3,00
    r('2026-12-10T10:00:00Z', 4 * M, 0, {}), // sessao principal na janela da F1: 4,00
    r('2026-12-10T12:00:00Z', 1 * M, 0.1 * M, {}), // sessao principal na janela do plano: 2,00
    r('2026-12-10T20:00:00Z', 0.5 * M, 0, {}), // sessao principal fora das janelas: 0,50 (coordenacao geral)
  ]));
  writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
  return { raiz, args: ['9', 'resumo', '--fonte', 'json:uso.json', '--precos', join(raiz, 'precos.json'), '--sem-gravar'] };
}
const rodar = (raiz: string, extra: string[], args: string[]) => {
  let out = '';
  const code = mod.main([...args, ...extra], { cwd: raiz, home: join(raiz, 'sem-home'), saida: (s) => { out += s; }, erro: () => {} });
  return { code, out };
};
const COORD = ['--coordenacao', 'P9.F1=2026-12-10T09:30:00Z,2026-12-10T10:30:00Z', '--coordenacao', 'P9=2026-12-10T11:30:00Z,2026-12-10T12:30:00Z'];

test('sem --coordenacao: Por papel sempre presente, coordenacao nao medida e o total so tem as tarefas', () => {
  const { raiz, args } = projeto();
  try {
    const r = rodar(raiz, [], args);
    assert.equal(r.code, 0);
    assert.match(r.out, /## Por papel/);
    assert.match(r.out, /\| Total \| Coordenação \| 0 \| 0 \| 0 \| 0 \| Coordenação: não medida \|/);
    assert.match(r.out, /Tarefas: USD 7,00 \+ coordenação: não medida\./);
    assert.doesNotMatch(r.out, /Coordenação geral/);
    assert.match(r.out, /valor USD 7,00\n/); // 2 + 2 + 3
    assert.match(r.out, /Uso sem tarefa atribuída, fora de subagente .*: 3 requisições/);
    const j = JSON.parse(rodar(raiz, ['--json'], args).out);
    assert.deepEqual(j.porPapel.map((p: { papel: string; valores: Record<string, number> }) => [p.papel, p.valores.USD]), [['dev', 5], ['qa', 2]]);
    assert.equal(j.coordenacao.total.requisicoes, 0);
    assert.equal(j.total.valores.USD, 7);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--coordenacao: Por papel por fase e no total, coordenacao como parcela separada dentro do total', () => {
  const { raiz, args } = projeto();
  try {
    const r = rodar(raiz, COORD, args);
    assert.equal(r.code, 0);
    const linhas = r.out.split('\n');
    const achar = (re: RegExp) => linhas.find((l) => re.test(l)) || '';
    // por fase: F1 dev 2,00 e coordenacao 4,00; F2 dev 3,00 e qa 2,00
    assert.match(achar(/^\| F1 \| dev \|/), /USD 2,00 \|$/);
    assert.match(achar(/^\| F1 \| Coordenação \|/), /USD 4,00 \|$/);
    assert.match(achar(/^\| F2 \| dev \|/), /USD 3,00 \|$/);
    assert.match(achar(/^\| F2 \| qa \|/), /USD 2,00 \|$/);
    // no total: dev 5,00 (2 + 3), qa 2,00; coordenacao: plano 2,00 e total 6,00 (4 + 2)
    assert.match(achar(/^\| Total \| dev \|/), /USD 5,00 \|$/);
    assert.match(achar(/^\| Total \| qa \|/), /USD 2,00 \|$/);
    assert.match(achar(/^\| Plano \| Coordenação \|/), /USD 2,00 \|$/);
    assert.match(achar(/^\| Total \| Coordenação \|/), /USD 6,00 \|$/);
    // total do plano = tarefas 7,00 + coordenacao 6,00 = 13,00; a sobra (0,50) fica fora
    assert.match(r.out, /\*\*Total do plano:\*\* .*valor USD 13,00/);
    assert.match(r.out, /Tarefas: USD 7,00 \+ coordenação: USD 6,00 = USD 13,00\./);
    assert.match(r.out, /Coordenação geral \(fora do total\): 1 requisições, entrada 500 mil, saída 0, valor USD 0,50\./);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--coordenacao com --json traz porPapel, coordenacao e totalTarefas; fase filtra a coordenacao', () => {
  const { raiz, args } = projeto();
  try {
    const j = JSON.parse(rodar(raiz, [...COORD, '--json'], args).out);
    assert.deepEqual(j.porPapel.map((p: { papel: string; valores: Record<string, number> }) => [p.papel, p.valores.USD]), [['dev', 5], ['qa', 2]]);
    assert.equal(j.totalTarefas.valores.USD, 7);
    assert.equal(j.coordenacao.total.valores.USD, 6);
    assert.equal(j.coordenacao.geral.valores.USD, 0.5);
    assert.equal(j.total.valores.USD, 13);
    // so a F1: tarefas 2,00 + coordenacao da F1 4,00 (a do plano todo e a geral ficam fora)
    const f1 = JSON.parse(rodar(raiz, ['--json', ...COORD], ['9', 'fase', '1', ...args.slice(2)]).out);
    assert.equal(f1.totalTarefas.valores.USD, 2);
    assert.equal(f1.coordenacao.total.valores.USD, 4);
    assert.equal(f1.total.valores.USD, 6);
    assert.equal(f1.coordenacao.geral, null);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--coordenacao nao toca no uso de subagente nem no que ja tem tarefa (--janela vence)', () => {
  const { raiz, args } = projeto();
  try {
    const janela = ['--janela', 'P9.F1.T9=2026-12-10T09:30:00Z,2026-12-10T10:30:00Z'];
    const j = JSON.parse(rodar(raiz, [...janela, ...COORD, '--json'], args).out);
    assert.equal(j.coordenacao.fases.length, 1); // so a do plano todo (a janela de tarefa levou os 4,00 da F1)
    assert.equal(j.coordenacao.total.valores.USD, 2);
    assert.equal(j.totalTarefas.valores.USD, 11);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('lerCoordenacao valida o formato', () => {
  assert.equal(mod.lerCoordenacao('P9=2026-12-10T00:00:00Z,2026-12-11T00:00:00Z').fase, null);
  assert.equal(mod.lerCoordenacao('P9.F2b=2026-12-10T00:00:00Z,2026-12-11T00:00:00Z').plano, 9);
  assert.throws(() => mod.lerCoordenacao('P9.T1=a,b'), /--coordenacao invalida/);
  assert.throws(() => mod.lerCoordenacao('P9=x,y'), /data invalida/);
});
