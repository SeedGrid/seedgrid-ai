// P236.F1.T1: a marca aceita P<n>.F(<num>[letra]|FIM).(T|D)<n> no Claude, no Codex e no generico;
// a fase vira chave de texto ordenada (0, 1, 2, 2b, ..., FIM); `fase FIM` e `fase 3b` valem na linha de comando;
// o --janela aceita D e FIM.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts/custo.mjs');
type Tokens = Record<'entrada' | 'saida' | 'cache_lido' | 'cache_criado_5m' | 'cache_criado_1h', number>;
type Fase = number | string | null;
type Reg = { ferramenta: string; subagente: boolean; sessao: string; modelo: string; timestamp: string; tokens: Tokens; plano: number | null; fase: Fase; tarefa: string; papel: string };
type Grupo = { tokens: Tokens; valores: Record<string, number>; parcial: boolean; requisicoes: number };
type Ag = { linhas: (Grupo & { tarefa: string; fase: Fase; papel: string })[]; fases: (Grupo & { fase: Fase })[]; total: Grupo; semTarefa: { principal: Grupo; subagentes: Grupo } };
const mod = (await import(pathToFileURL(SCRIPT).href)) as {
  coletar: (p: string) => Reg[];
  coletarCodex: (d: string, projetos: string[], avisos?: string[]) => Reg[];
  coletarGenerico: (f: string, fmt?: string | null) => Reg[];
  aplicarJanelas: (r: Reg[], j: unknown[]) => Reg[];
  lerJanela: (t: string) => { tarefa: string; plano: number; fase: Fase };
  agregar: (r: Reg[], t: unknown, plano: number, fase?: Fase) => Ag;
  chaveFase: (f: unknown) => string | null;
  rotuloFase: (f: unknown) => string;
  compararFase: (a: unknown, b: unknown) => number;
  main: (a: string[], o: { cwd: string; home?: string; saida: (s: string) => void; erro: (s: string) => void }) => number;
};

const linha = (id: string, ts: string, saida: number, model = 'modelo-x') =>
  JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, model, content: [{ type: 'text', text: 'CONTEUDO-SECRETO' }], usage: { input_tokens: 1, output_tokens: saida } } });

const PRECOS = { moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] };

/** Transcritos do Claude Code: um subagente por marca (description) e a sessao principal sem marca. */
function transcritos(raiz: string): string {
  const t = join(raiz, 'transcritos');
  const sub = join(t, 'sess1', 'subagents');
  mkdirSync(sub, { recursive: true });
  const agentes: [string, string, string, number][] = [
    ['a1', 'P9.F1.T1 codigo', 'extension-java', 10],
    ['a2', 'P9.F3b.T1 subfase', 'qa', 20],
    ['a3', 'P9.FIM.T1 fechamento', 'documentador', 40],
    ['a4', 'P9.F0.D2 decisao do dono', 'arquiteto', 80],
    ['a5', 'P9.F2.T1 fase dois', 'revisor', 160],
    ['a6', 'P9.F10.T1 fase dez', 'qa', 320],
    ['a7', 'P9.FX.T1 marca invalida', 'qa', 640],
    ['a8', 'P10.FIM.T1 outro plano', 'qa', 1280],
  ];
  for (const [id, desc, papel, saida] of agentes) {
    writeFileSync(join(sub, `agent-${id}.jsonl`), linha(`m-${id}`, '2026-12-10T10:00:00Z', saida) + '\n');
    writeFileSync(join(sub, `agent-${id}.meta.json`), JSON.stringify({ agentType: papel, description: desc }));
  }
  writeFileSync(join(t, 'sess1.jsonl'), [linha('p1', '2026-12-10T09:00:00Z', 3), linha('p2', '2026-12-10T11:00:00Z', 5)].join('\n') + '\n');
  return t;
}

test('chave da fase: normaliza, rotula e ordena 0, 1, 2, 2b, 3, 10, FIM', () => {
  assert.equal(mod.chaveFase('F3b'), '3b');
  assert.equal(mod.chaveFase('3B'), '3b');
  assert.equal(mod.chaveFase('03'), '3');
  assert.equal(mod.chaveFase(2), '2');
  assert.equal(mod.chaveFase('fim'), 'FIM');
  assert.equal(mod.chaveFase('FIM'), 'FIM');
  assert.equal(mod.chaveFase('lixo'), null);
  assert.equal(mod.rotuloFase('FIM'), 'FIM');
  assert.equal(mod.rotuloFase('3b'), 'F3b');
  assert.equal(mod.rotuloFase(0), 'F0');
  const ordem = ['FIM', '10', '2b', 0, '3', 2, '1', '2a'].sort(mod.compararFase).map(mod.rotuloFase);
  assert.deepEqual(ordem, ['F0', 'F1', 'F2', 'F2a', 'F2b', 'F3', 'F10', 'FIM']);
});

test('Claude Code: P9.FIM.T1 e P9.F0.D2 entram nas somas; P9.F3b.T1 sai na fase F3b; fases em ordem com FIM por último', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-'));
  try {
    const ag = mod.agregar(mod.coletar(transcritos(raiz)), PRECOS, 9);
    const tarefas = ag.linhas.map((l) => l.tarefa);
    assert.ok(tarefas.includes('P9.FIM.T1'), 'FIM entra');
    assert.ok(tarefas.includes('P9.F0.D2'), 'decisão D2 entra');
    assert.ok(tarefas.includes('P9.F3b.T1'), 'subfase entra');
    assert.ok(!tarefas.some((t) => t.startsWith('P10')), 'outro plano fora');
    assert.equal(ag.total.tokens.saida, 10 + 20 + 40 + 80 + 160 + 320, 'soma de todas as marcas válidas do P9');
    assert.equal(ag.semTarefa.subagentes.requisicoes, 1, 'só a marca inválida (P9.FX) fica sem tarefa');
    assert.deepEqual(ag.fases.map((f) => f.fase), [0, 1, 2, '3b', 10, 'FIM']);
    assert.equal(ag.fases.find((f) => f.fase === '3b')!.tokens.saida, 20);
    assert.equal(ag.fases.find((f) => f.fase === 'FIM')!.tokens.saida, 40);
    assert.equal(ag.linhas[ag.linhas.length - 1]!.tarefa, 'P9.FIM.T1', 'linhas em ordem de fase, FIM por último');
    // Recorte por fase com chave de texto.
    assert.equal(mod.agregar(mod.coletar(join(raiz, 'transcritos')), PRECOS, 9, 'FIM').total.tokens.saida, 40);
    assert.equal(mod.agregar(mod.coletar(join(raiz, 'transcritos')), PRECOS, 9, 'F3b').total.tokens.saida, 20);
    assert.equal(mod.agregar(mod.coletar(join(raiz, 'transcritos')), PRECOS, 9, 0).total.tokens.saida, 80);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('Codex: a marca com FIM, subfase e D<n> no título da sessão', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-cdx-'));
  try {
    const projeto = join(raiz, 'proj');
    const dia = join(raiz, '.codex', 'sessions', '2026', '12', '10');
    mkdirSync(dia, { recursive: true });
    const meta = (id: string) => JSON.stringify({ type: 'session_meta', payload: { id, cwd: projeto, timestamp: '2026-12-10T09:00:00Z' } });
    const turno = JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-a' } });
    const tc = (saida: number) => JSON.stringify({ timestamp: '2026-12-10T10:00:00Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: saida } } } });
    for (const [id, saida] of [['c1', 7], ['c2', 11], ['c3', 13]] as const) writeFileSync(join(dia, `rollout-${id}.jsonl`), [meta(id), turno, tc(saida)].join('\n') + '\n');
    writeFileSync(join(raiz, '.codex', 'session_index.jsonl'), [
      JSON.stringify({ id: 'c1', thread_name: 'fechar P9.FIM.T2 conferência' }),
      JSON.stringify({ id: 'c2', thread_name: 'P9.F3b.T4 subfase' }),
      JSON.stringify({ id: 'c3', thread_name: 'P9.F0.D1 decisão' }),
    ].join('\n') + '\n');
    const regs = mod.coletarCodex(join(raiz, '.codex', 'sessions'), [projeto]);
    const porSessao = Object.fromEntries(regs.map((r) => [r.sessao, r]));
    assert.equal(porSessao.c1!.tarefa, 'P9.FIM.T2');
    assert.equal(porSessao.c1!.fase, 'FIM');
    assert.equal(porSessao.c2!.tarefa, 'P9.F3b.T4');
    assert.equal(porSessao.c2!.fase, '3b');
    assert.equal(porSessao.c3!.tarefa, 'P9.F0.D1');
    assert.equal(porSessao.c3!.fase, 0);
    assert.equal(mod.agregar(regs, PRECOS, 9).total.tokens.saida, 7 + 11 + 13);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('genérico (JSON e CSV): coluna tarefa com FIM, subfase e D<n>', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-gen-'));
  try {
    const json = join(raiz, 'uso.json');
    writeFileSync(json, JSON.stringify([
      { modelo: 'modelo-x', timestamp: '2026-12-10T10:00:00Z', saida: 5, tarefa: 'P9.FIM.T1' },
      { modelo: 'modelo-x', timestamp: '2026-12-10T10:00:00Z', saida: 6, tarefa: 'P9.F0.D2' },
    ]));
    const csv = join(raiz, 'uso.csv');
    writeFileSync(csv, 'modelo,timestamp,saida,tarefa\nmodelo-x,2026-12-10T10:00:00Z,7,P9.F3b.T1\n');
    const regs = [...mod.coletarGenerico(json), ...mod.coletarGenerico(csv)];
    assert.deepEqual(regs.map((r) => [r.tarefa, r.fase]), [['P9.FIM.T1', 'FIM'], ['P9.F0.D2', 0], ['P9.F3b.T1', '3b']]);
    const ag = mod.agregar(regs, PRECOS, 9);
    assert.equal(ag.total.tokens.saida, 18);
    assert.deepEqual(ag.fases.map((f) => f.fase), [0, '3b', 'FIM']);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--janela aceita D e FIM (e subfase); formato inválido continua dando erro', () => {
  assert.deepEqual({ ...mod.lerJanela('P9.FIM.T1=2026-12-10T09:00:00Z,2026-12-10T09:30:00Z'), inicio: 0, fim: 0 }, { tarefa: 'P9.FIM.T1', plano: 9, fase: 'FIM', inicio: 0, fim: 0 });
  assert.equal(mod.lerJanela('P9.F0.D2=2026-12-10T09:00:00Z,2026-12-10T09:30:00Z').tarefa, 'P9.F0.D2');
  assert.equal(mod.lerJanela('P9.F3b.T1=2026-12-10T09:00:00Z,2026-12-10T09:30:00Z').fase, '3b');
  assert.throws(() => mod.lerJanela('P9.FX.T1=2026-12-10T09:00:00Z,2026-12-10T09:30:00Z'), /--janela invalida/);
  assert.throws(() => mod.lerJanela('P9.F1.X1=2026-12-10T09:00:00Z,2026-12-10T09:30:00Z'), /--janela invalida/);
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-jan-'));
  try {
    const regs = mod.aplicarJanelas(mod.coletar(transcritos(raiz)), [mod.lerJanela('P9.FIM.T1=2026-12-10T08:30:00Z,2026-12-10T09:30:00Z')]);
    const ag = mod.agregar(regs, PRECOS, 9, 'FIM');
    assert.equal(ag.total.tokens.saida, 40 + 3, 'subagente FIM + sessão principal das 09:00 na janela');
    assert.equal(mod.agregar(regs, PRECOS, 9).semTarefa.principal.requisicoes, 1, 'a das 11:00 fica fora');
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('linha de comando: `fase FIM` e `fase 3b` valem, gravam com o rótulo e o INDEX lista na ordem; fase inválida dá uso', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-cli-'));
  try {
    const t = transcritos(raiz);
    const precos = join(raiz, 'precos.json');
    writeFileSync(precos, JSON.stringify(PRECOS));
    const rodar = (args: string[]) => { let out = ''; let err = ''; const c = mod.main(args, { cwd: raiz, saida: (s) => { out += s; }, erro: (s) => { err += s; } }); return { c, out, err }; };
    const comum = ['--fonte', 'claude-code', '--transcritos', t, '--precos', precos];
    const fim = rodar(['9', 'fase', 'FIM', ...comum]);
    assert.equal(fim.c, 0, fim.err);
    assert.match(fim.out, /^# Custo do P9 — fase FIM/);
    assert.match(fim.out, /\| P9\.FIM\.T1 \|/);
    assert.match(fim.out, /\| FIM \|/);
    assert.doesNotMatch(fim.out, /P9\.F3b/);
    const sub = rodar(['9', 'fase', '3b', ...comum]);
    assert.equal(sub.c, 0, sub.err);
    assert.match(sub.out, /— fase F3b/);
    assert.match(sub.out, /\| F3b \|/);
    assert.equal(rodar(['9', 'fase', 'F3b', ...comum, '--sem-gravar']).c, 0, 'F3b com o F também vale');
    const json = rodar(['9', 'fase', 'fim', ...comum, '--sem-gravar', '--json']);
    assert.equal(JSON.parse(json.out).fase, 'FIM');
    const res = rodar(['9', 'resumo', ...comum]);
    assert.equal(res.c, 0, res.err);
    assert.match(res.out, /\| P9\.F0\.D2 \|/);
    const dir = join(raiz, 'docs', 'ai', 'custos');
    const arqs = ['P9-FIM-custo-', 'P9-F3b-custo-'].map((p) => existsSync(dir) && readFileSync(join(dir, 'INDEX.md'), 'utf8').includes(p));
    assert.deepEqual(arqs, [true, true], 'INDEX lista os arquivos com o rótulo da fase');
    const indice = readFileSync(join(dir, 'INDEX.md'), 'utf8');
    assert.ok(indice.indexOf('| FIM |') < indice.indexOf('| F3b |') && indice.indexOf('| F3b |') < indice.indexOf('| — |'), 'INDEX: FIM, F3b e depois o plano todo');
    const ruim = rodar(['9', 'fase', 'X', ...comum, '--sem-gravar']);
    assert.equal(ruim.c, 2);
    assert.match(ruim.err, /uso: custo\.mjs/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('relatório: a tabela "Por fase" sai com as linhas inteiras no formato de antes (espaço depois de cada |)', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-marca-porfase-'));
  try {
    const t = transcritos(raiz);
    const precos = join(raiz, 'precos.json');
    writeFileSync(precos, JSON.stringify(PRECOS));
    const dem = join(raiz, 'docs', 'ai', 'demands');
    mkdirSync(dem, { recursive: true });
    writeFileSync(join(dem, 'P9.F3b.DEM1-2026-12-10-x.md'), 'x');
    writeFileSync(join(dem, 'P9.FIM.DEM1-2026-12-10-y.md'), 'y');
    writeFileSync(join(dem, 'P9.FIM.DEM2-2026-12-10-z.md'), 'z');
    let out = ''; let err = '';
    const c = mod.main(['9', 'resumo', '--fonte', 'claude-code', '--transcritos', t, '--precos', precos, '--sem-gravar'], { cwd: raiz, saida: (s) => { out += s; }, erro: (s) => { err += s; } });
    assert.equal(c, 0, err);
    const L = out.split('\n');
    const i = L.indexOf('## Por fase');
    assert.ok(i > 0, 'seção Por fase');
    assert.deepEqual(L.slice(i, i + 10), [
      '## Por fase',
      '',
      '| Fase | Entrada | Saída | Cache lido | Cache criado | Valor | Consultas ao fonte |',
      '|---|---:|---:|---:|---:|---:|---:|',
      '| F0 | 1 | 80 | 0 | 0 | USD 0,00 | 0 |',
      '| F1 | 1 | 10 | 0 | 0 | USD 0,00 | 0 |',
      '| F2 | 1 | 160 | 0 | 0 | USD 0,00 | 0 |',
      '| F3b | 1 | 20 | 0 | 0 | USD 0,00 | 1 |',
      '| F10 | 1 | 320 | 0 | 0 | USD 0,00 | 0 |',
      '| FIM | 1 | 40 | 0 | 0 | USD 0,00 | 2 |',
    ]);
    assert.equal(L[i + 10], '', 'a tabela termina depois da FIM');
    assert.ok(L.includes('Subagentes sem marca P<plano>.F<fase>.T<tarefa> no description (fora das somas acima): 1 requisições, saída 640, cache lido 0.'), 'aviso de subagente sem marca com o texto de antes');
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});
