// P236.F9.T2: o custo.mjs le o campo `sessoes-coordenacao` (e `sessoes-liberadas`) do plano e atribui o uso das sessoes a coordenacao do plano;
// sessao mista usa o recurso (--coordenacao por horario e atribuicao por resposta); o que sobra e a "Coordenacao geral" (relatorio, --json, planilha).
// Precos: modelo-x, entrada 1 e saida 10 por milhao (cache 0). Todas as somas abaixo foram conferidas a mao (ver a tabela no comeco de montar()).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPTS = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts');
type Grupo = { requisicoes: number; valores: Record<string, number>; tokens: Record<string, number> };
type Json = {
  total: Grupo; totalTarefas: Grupo;
  linhas: { tarefa: string; papel: string; valores: Record<string, number> }[];
  coordenacao: { total: Grupo; geral: Grupo | null; fases: { fase: number | null; valores: Record<string, number> }[]; sessoes?: { campo: string[]; mistas: string[] } };
  avisos: string[];
};
const custo = (await import(pathToFileURL(join(SCRIPTS, 'custo.mjs')).href)) as {
  main: (a: string[], o: { cwd: string; home?: string; saida: (s: string) => void; erro: (s: string) => void }) => number;
  lerCamposDeSessao: (t: string) => { coordenacao: string[]; liberadas: string[] };
  respostasComMarca: (arquivo: string) => Map<string, number>;
  chaveResposta: (ts: string, tokens: Record<string, number>) => string;
};
const cons = (await import(pathToFileURL(join(SCRIPTS, 'consolidar.mjs')).href)) as {
  lerCustos: (p: string[]) => { entradas: unknown[]; avisos: string[] };
  consolidar: (e: unknown[], o: { perfil: string; produto?: string }) => {
    dados: { modulo: string; linguagem: string; plano: number | null; fase: string; tarefa: string; agente: string; saida: number; entrada: number; valor: number | null }[];
    resumo: { nivel: number; tipo: string; rotulo: string; valores: Record<string, number> }[];
    total: { valores: Record<string, number> }; avisos: string[]; geral: { linhas: Dado[]; plano: number; data: string } | null;
  };
};

type Dado = { modulo: string; linguagem: string; plano: number | null; fase: string; tarefa: string; agente: string; saida: number; entrada: number; valor: number | null };
const M = 1_000_000;
const sessao = (id: string) => `${id}-0000-4000-8000-000000000000`;
const SA = sessao('aaaaaaaa'); const SB = sessao('bbbbbbbb'); const SM = sessao('mmmmmmmm'); const SC = sessao('cccccccc'); const SO = sessao('oooooooo'); const SG = sessao('gggggggg');

type Msg = { id: string; ts: string; ent: number; sai?: number; agente?: string; mais?: string[] };
/** Linhas JSONL de uma resposta: uma por bloco (o `mais` traz instantes extras do mesmo message.id, como no transcrito real). */
function linhas(m: Msg): string[] {
  const usage = { input_tokens: m.ent * M, output_tokens: (m.sai ?? 0) * M, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const content = m.agente ? [{ type: 'tool_use', name: 'Agent', input: { description: m.agente, prompt: 'x' } }] : [{ type: 'text', text: 'x' }];
  const um = (ts: string, c: unknown[]) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: m.id, model: 'modelo-x', usage, content: c } });
  return [um(m.ts, content), ...(m.mais ?? []).map((t) => um(t, [{ type: 'text', text: 'y' }]))];
}
function escreveSessao(pasta: string, id: string, msgs: Msg[], subs: { nome: string; descricao: string; tipo: string; msgs: Msg[] }[] = []): void {
  writeFileSync(join(pasta, `${id}.jsonl`), msgs.flatMap(linhas).join('\n') + '\n');
  for (const s of subs) {
    const d = join(pasta, id, 'subagents'); mkdirSync(d, { recursive: true });
    writeFileSync(join(d, `${s.nome}.jsonl`), s.msgs.flatMap(linhas).join('\n') + '\n');
    writeFileSync(join(d, `${s.nome}.meta.json`), JSON.stringify({ description: s.descricao, agentType: s.tipo }));
  }
}
const cabecalho = (n: number, extra: string[]) => ['---', `numero: ${n}`, 'status: em-andamento', ...extra, '---', '', '# Plano', '', 'sessoes-coordenacao: [corpo-nao-conta]', ''].join('\n');

/**
 * Cenario (todas as datas de 2026-12; valores = entrada*1 + saida*10, em USD):
 *  P9  campo [A, B, M]; liberadas [M@12-11].   P10 campo [C, M].
 *  A (campo P9): mA1 12-10 08:00 = 2,00 (1M + 0,1M); mA2 08:10 = 2,00; subagente marcado P9.F1.T1 (dev) 08:05 = 3,00; subagente SEM marca 08:20 = 0,50.
 *  B (campo P9): mB1 08:30 = 3,00; mB2 08:25 = 1,00 (gravada DEPOIS da mB1 no arquivo: instante fora de ordem); copia de mA1 (mesmo id) e do
 *     subagente marcado (mesmo id) = contam uma vez so.
 *  M (mista: liberada e listada em P9 e P10): mM1 12-11 08:00 = 2,00, aciona Agent "P9.F1.T2" (duas linhas, 08:00:00.100 e .900);
 *     mM2 09:45 = 4,00 (cai na janela P9.F1 09:30-10:30); mM4 11:00 = 1,00 aciona Agent "P10.F1.T1"; mM3 12:00 = 5,00 (sobra).
 *  C (campo P10): mC1 12-10 08:00 = 6,00.
 *  O (antiga, sem campo): mO3 12-10 15:00 = 1,50 (gravada primeiro; sobra); mO1 09:00 = 1,00 (janela do P9 09:00-10:00, borda inclusiva);
 *     mO2 11:00 = 2,50 (0,5M + 0,2M saida), aciona Agent "P9.F2.T1" (so com --por-resposta).
 *  G (sem plano): mG1 12-10 07:00 = 7,00.
 */
function montar(opts: { semCampo?: boolean } = {}): { raiz: string; base: string[]; destino: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-sess-'));
  const tr = join(raiz, 'transc'); mkdirSync(tr);
  const planos = join(raiz, 'docs', 'ai', 'plans'); mkdirSync(planos, { recursive: true });
  const marcado = { nome: 'agentx', descricao: 'P9.F1.T1 implementar', tipo: 'dev', msgs: [{ id: 'mS1', ts: '2026-12-10T08:05:00.000Z', ent: 1, sai: 0.2 }] };
  const livre = { nome: 'agentu', descricao: 'explorar o repositorio', tipo: 'Explore', msgs: [{ id: 'mU1', ts: '2026-12-10T08:20:00.000Z', ent: 0.5 }] };
  escreveSessao(tr, SA, [{ id: 'mA1', ts: '2026-12-10T08:00:00.000Z', ent: 1, sai: 0.1 }, { id: 'mA2', ts: '2026-12-10T08:10:00.000Z', ent: 2 }], [marcado, livre]);
  escreveSessao(tr, SB, [
    { id: 'mB1', ts: '2026-12-10T08:30:00.000Z', ent: 3 }, { id: 'mB2', ts: '2026-12-10T08:25:00.000Z', ent: 1 },
    { id: 'mA1', ts: '2026-12-10T08:00:00.000Z', ent: 1, sai: 0.1 },
  ], [marcado]);
  escreveSessao(tr, SM, [
    { id: 'mM1', ts: '2026-12-11T08:00:00.900Z', ent: 1, sai: 0.1, agente: 'P9.F1.T2 revisar', mais: ['2026-12-11T08:00:00.100Z'] },
    { id: 'mM2', ts: '2026-12-11T09:45:00.000Z', ent: 4 },
    { id: 'mM4', ts: '2026-12-11T11:00:00.000Z', ent: 1, agente: 'P10.F1.T1 outro plano' },
    { id: 'mM3', ts: '2026-12-11T12:00:00.000Z', ent: 5 },
  ]);
  escreveSessao(tr, SC, [{ id: 'mC1', ts: '2026-12-10T08:00:00.000Z', ent: 6 }]);
  escreveSessao(tr, SO, [
    { id: 'mO3', ts: '2026-12-10T15:00:00.000Z', ent: 1.5 },
    { id: 'mO1', ts: '2026-12-10T09:00:00.000Z', ent: 1 },
    { id: 'mO2', ts: '2026-12-10T11:00:00.000Z', ent: 0.5, sai: 0.2, agente: 'P9.F2.T1 testar' },
  ]);
  escreveSessao(tr, SG, [{ id: 'mG1', ts: '2026-12-10T07:00:00.000Z', ent: 7 }]);
  writeFileSync(join(planos, 'P9-2026-12-10-plano.md'), cabecalho(9, opts.semCampo ? [] : [`sessoes-coordenacao: [${SA}, ${SB}, ${SM}]`, `sessoes-liberadas: [${SM}@2026-12-11]`]));
  writeFileSync(join(planos, 'P10-2026-12-10-plano.md'), cabecalho(10, opts.semCampo ? [] : [`sessoes-coordenacao: [${SC}, ${SM}]`]));
  writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
  const destino = join(raiz, 'custos');
  return { raiz, destino, base: ['resumo', '--fonte', 'claude-code', '--transcritos', tr, '--precos', join(raiz, 'precos.json'), '--sem-gravar'] };
}
const RECURSO = ['--coordenacao', 'P9.F1=2026-12-11T09:30:00Z,2026-12-11T10:30:00Z', '--coordenacao', 'P9=2026-12-10T09:00:00Z,2026-12-10T10:00:00Z', '--por-resposta'];
function rodar(raiz: string, plano: string, base: string[], extra: string[] = []): { code: number; out: string; err: string } {
  let out = ''; let err = '';
  const code = custo.main([plano, ...base, ...extra], { cwd: raiz, home: join(raiz, 'sem-home'), saida: (s) => { out += s; }, erro: (s) => { err += s; } });
  return { code, out, err };
}
const usd = (g: Grupo | null | undefined) => Math.round(((g?.valores.USD) ?? 0) * 1e6) / 1e6;
const json = (raiz: string, plano: string, base: string[], extra: string[] = []) => JSON.parse(rodar(raiz, plano, base, [...extra, '--json']).out) as Json;

test('campo + recurso no P9: coordenacao por sessao, por horario e por resposta; somas conferidas a mao', () => {
  const { raiz, base } = montar();
  try {
    const j = json(raiz, '9', base, RECURSO);
    // tarefa: so o subagente marcado (contado uma vez, apesar da copia na sessao B): 1M + 0,2M*10 = 3,00
    assert.deepEqual(j.linhas.map((l) => [l.tarefa, l.papel, l.valores.USD]), [['P9.F1.T1', 'dev', 3]]);
    // coordenacao do plano todo: A 2,00 + 2,00 + subagente sem marca 0,50 + B 3,00 + 1,00 (campo) = 8,50; O por horario 1,00; M por resposta 2,00; O por resposta 2,50
    const plano = j.coordenacao.fases.find((f) => f.fase === null);
    assert.equal(usd({ valores: plano?.valores ?? {} } as Grupo), 14);
    // coordenacao da F1: a mM2 da sessao mista, pela janela = 4,00
    assert.equal(usd({ valores: j.coordenacao.fases.find((f) => f.fase === 1)?.valores ?? {} } as Grupo), 4);
    assert.equal(usd(j.coordenacao.total), 18);
    assert.equal(j.coordenacao.total.requisicoes, 9); // plano todo: A 3 (2 + subagente sem marca), B 2, O 2, M 1 = 8; F1: mM2 = 1
    assert.equal(usd(j.totalTarefas), 3);
    assert.equal(usd(j.total), 21); // tarefas 3,00 + coordenacao 18,00
    // sobra = Coordenacao geral: mM3 5,00 + mO3 1,50 + mG1 7,00; NAO entram C (coordenacao do P10), mM4 (resposta do P10), nem o que ja foi atribuido
    assert.equal(usd(j.coordenacao.geral), 13.5);
    assert.deepEqual(j.coordenacao.sessoes, { campo: [SA, SB], mistas: [SM] });
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('relatorio e bloco curto: sessoes do campo, mistas e Coordenacao geral visiveis', () => {
  const { raiz, base } = montar();
  try {
    const r = rodar(raiz, '9', base, RECURSO);
    assert.equal(r.code, 0);
    assert.match(r.out, /\| Plano \| Coordenação \|.* USD 14,00 \|/);
    assert.match(r.out, /\| F1 \| Coordenação \|.* USD 4,00 \|/);
    assert.match(r.out, /\*\*Total do plano:\*\* .*valor USD 21,00/);
    assert.match(r.out, /Tarefas: USD 3,00 \+ coordenação: USD 18,00 = USD 21,00\./);
    assert.match(r.out, /Sessões de coordenação do plano \(campo sessoes-coordenacao\): aaaaaaaa-.*, bbbbbbbb-.*\./);
    assert.match(r.out, /Sessões mistas \(liberação do dono; coordenação só por horário e por resposta\): mmmmmmmm-/);
    assert.match(r.out, /Coordenação geral \(fora do total\): 3 requisições, entrada 13,5 M, saída 0, valor USD 13,50\./);
    const curto = rodar(raiz, '9', base, [...RECURSO, '--curto']).out;
    assert.match(curto, /^\*\*Custo do plano:\*\* US\$ 21,00 \(tarefas US\$ 3,00 · coordenação US\$ 18,00\)/);
    assert.match(curto, /- Coordenação: US\$ 18,00 \(sessão principal; sessões aaaaaaaa, bbbbbbbb; janela /);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('P10: coordenacao so da sessao C e da resposta da mista; o uso do P9 nao vira Coordenacao geral do P10', () => {
  const { raiz, base } = montar();
  try {
    const j = json(raiz, '10', base, RECURSO);
    assert.equal(j.linhas.length, 0);
    // C 6,00 (campo do P10) + mM4 1,00 (resposta: mista, sem --por-resposta tambem valeria) = 7,00
    assert.equal(usd(j.coordenacao.total), 7);
    assert.equal(usd(j.total), 7);
    assert.equal(usd(j.coordenacao.geral), 13.5); // a mesma sobra do P9: nada do P9 (sessoes A, B, respostas, janelas) entra
    assert.deepEqual(j.coordenacao.sessoes, { campo: [SC], mistas: [SM] });
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('mista sem recurso nenhum: so a resposta (automatica nas mistas); o resto da mista e do campo-alheio nao some nem vira do plano', () => {
  const { raiz, base } = montar();
  try {
    const j = json(raiz, '9', base); // sem --coordenacao e sem --por-resposta
    // campo: A 4,50 + B 4,00 = 8,50; mista M por resposta mM1 = 2,00 -> 10,50. mO2 (antiga) so com --por-resposta
    assert.equal(usd(j.coordenacao.total), 10.5);
    // geral: mM2 4,00 + mM3 5,00 + mO1 1,00 + mO2 2,50 + mO3 1,50 + mG1 7,00 = 21,00 (C e mM4 sao do P10)
    assert.equal(usd(j.coordenacao.geral), 21);
    assert.equal(usd(j.total), 13.5);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('sem o campo e sem recurso: saida igual a de antes (coordenacao nao medida, sem sessoes, sem chaves novas)', () => {
  const sem = montar({ semCampo: true });
  const nada = montar({ semCampo: true });
  try {
    rmSync(join(nada.raiz, 'docs'), { recursive: true, force: true }); // sem nenhuma pasta de planos
    const a = rodar(sem.raiz, '9', sem.base); const b = rodar(nada.raiz, '9', nada.base);
    assert.equal(a.code, 0);
    assert.equal(a.out, b.out);
    assert.match(a.out, /Coordenação: não medida/);
    assert.match(a.out, /Tarefas: USD 3,00 \+ coordenação: não medida\./);
    assert.doesNotMatch(a.out, /Sessões de coordenação|Sessões mistas|Coordenação geral/);
    const j = json(sem.raiz, '9', sem.base);
    assert.equal(j.coordenacao.sessoes, undefined);
    assert.equal(j.coordenacao.total.requisicoes, 0);
    assert.equal(usd(j.total), 3);
    // o uso sem tarefa segue como antes: tudo que nao e de subagente marcado e sem coordenacao (A 2, B 3, C 1, M 4, O 3, G 1 = ... conta de requisicoes)
    assert.match(a.out, /Uso sem tarefa atribuída, fora de subagente .*: \d+ requisições/);
  } finally { rmSync(sem.raiz, { recursive: true, force: true }); rmSync(nada.raiz, { recursive: true, force: true }); }
});

test('janela por horario corta pelo timestamp de cada registro, nao pela ordem das linhas (mO1 vem depois da mO3 no arquivo)', () => {
  const { raiz, base } = montar();
  try {
    const j = json(raiz, '9', base, ['--coordenacao', 'P9=2026-12-10T09:00:00Z,2026-12-10T10:00:00Z']);
    // sem o campo lido para esta conta (planos de outro lugar): so a janela atribui mO1 = 1,00
    const semPlanos = json(raiz, '9', base, ['--coordenacao', 'P9=2026-12-10T09:00:00Z,2026-12-10T10:00:00Z', '--planos', join(raiz, 'nao-existe')]);
    assert.equal(usd(semPlanos.coordenacao.total), 1);
    assert.ok(semPlanos.avisos.some((a) => a.startsWith('pasta de --planos nao existe')));
    assert.equal(usd(j.coordenacao.total), 8.5 + 1 + 2); // + a resposta automatica da mista
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('liberacao deixa a sessao mista; listada em dois planos sem liberacao tambem (nao entra inteira em nenhum)', () => {
  const { raiz, base } = montar();
  try {
    // tira a liberacao: M continua em P9 e P10 -> mista por ter dois donos
    const p9 = join(raiz, 'docs', 'ai', 'plans', 'P9-2026-12-10-plano.md');
    writeFileSync(p9, readFileSync(p9, 'utf8').replace(/sessoes-liberadas:.*\n/, ''));
    const j = json(raiz, '9', base);
    assert.deepEqual(j.coordenacao.sessoes, { campo: [SA, SB], mistas: [SM] });
    assert.equal(usd(j.coordenacao.total), 10.5);
    // M so em P9 e sem liberacao: entra inteira (mM1 2,00 + mM2 4,00 + mM4 1,00 + mM3 5,00 = 12,00 a mais)
    const p10 = join(raiz, 'docs', 'ai', 'plans', 'P10-2026-12-10-plano.md');
    writeFileSync(p10, readFileSync(p10, 'utf8').replace(`, ${SM}]`, ']'));
    const k = json(raiz, '9', base);
    assert.deepEqual(k.coordenacao.sessoes, { campo: [SA, SB, SM], mistas: [] });
    assert.equal(usd(k.coordenacao.total), 8.5 + 12);
    assert.equal(usd(k.coordenacao.geral), 12); // mO1 1,00 + mO2 2,50 + mO3 1,50 + mG1 7,00 (C e do P10), sem recurso nenhum
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('so a liberacao do dono (um unico plano na lista) ja deixa a sessao mista: nao entra inteira', () => {
  const { raiz, base } = montar();
  try {
    const p10 = join(raiz, 'docs', 'ai', 'plans', 'P10-2026-12-10-plano.md');
    writeFileSync(p10, readFileSync(p10, 'utf8').replace(`, ${SM}]`, ']')); // M so no P9, com liberacao
    const j = json(raiz, '9', base);
    assert.deepEqual(j.coordenacao.sessoes, { campo: [SA, SB], mistas: [SM] });
    assert.equal(usd(j.coordenacao.total), 10.5); // A 4,50 + B 4,00 + a resposta mM1 2,00; mM2, mM3 e mM4 nao entram
    assert.equal(usd(j.coordenacao.geral), 21); // igual ao teste sem recurso: mM2 4 + mM3 5 + mO1 1 + mO2 2,50 + mO3 1,50 + mG1 7; a mM4 e do P10 (resposta) e a C tambem
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('plano arquivado (arquivo/) e cabecalho com CRLF e BOM tambem valem; o campo no corpo nao conta', () => {
  const { raiz, base } = montar();
  try {
    const dir = join(raiz, 'docs', 'ai', 'plans'); mkdirSync(join(dir, 'arquivo'));
    const p9 = join(dir, 'P9-2026-12-10-plano.md');
    const texto = readFileSync(p9, 'utf8');
    rmSync(p9); writeFileSync(join(dir, 'arquivo', 'P9-2026-12-10-plano.md'), '\uFEFF' + texto.replace(/\n/g, '\r\n'));
    const j = json(raiz, '9', base);
    assert.deepEqual(j.coordenacao.sessoes, { campo: [SA, SB], mistas: [SM] });
    assert.equal(usd(j.coordenacao.total), 10.5);
    assert.deepEqual(custo.lerCamposDeSessao(`---\nnumero: 1\n---\nsessoes-coordenacao: [x]\n`), { coordenacao: [], liberadas: [] });
    assert.deepEqual(custo.lerCamposDeSessao('---\nsessoes-coordenacao: ["a", b]\nsessoes-liberadas: [b@2026-12-11]\n---\n'), { coordenacao: ['a', 'b'], liberadas: ['b'] });
    assert.deepEqual(custo.lerCamposDeSessao('---\nsessoes-coordenacao: []\n---\n'), { coordenacao: [], liberadas: [] });
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('respostasComMarca: cobre todos os instantes do mesmo message.id e so o primeiro agente marcado', () => {
  const { raiz } = montar();
  try {
    const m = custo.respostasComMarca(join(raiz, 'transc', `${SM}.jsonl`));
    const tk = (entrada: number, saida = 0) => ({ entrada: entrada * M, saida: saida * M, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 });
    assert.equal(m.get(custo.chaveResposta('2026-12-11T08:00:00.900Z', tk(1, 0.1))), 9);
    assert.equal(m.get(custo.chaveResposta('2026-12-11T08:00:00.100Z', tk(1, 0.1))), 9);
    assert.equal(m.get(custo.chaveResposta('2026-12-11T11:00:00.000Z', tk(1))), 10);
    assert.equal(m.size, 3);
    assert.equal(custo.respostasComMarca(join(raiz, 'nao-existe.jsonl')).size, 0);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('por resposta: respostas no MESMO instante nao se sobrescrevem; a ambigua (mesmo instante e mesmos tokens, marcas diferentes) nao e atribuida a ninguem', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-inst-'));
  try {
    const tr = join(raiz, 'transc'); mkdirSync(tr);
    const T = '2026-12-10T10:00:00.000Z';
    escreveSessao(tr, SG, [
      { id: 'z1', ts: T, ent: 1, agente: 'P9.F1.T1 a' }, // 1,00 do P9
      { id: 'z2', ts: T, ent: 2 }, // sem marca: sobra
      { id: 'z3', ts: T, ent: 3, agente: 'P10.F1.T1 b' }, // 3,00 do P10
      { id: 'z4', ts: T, ent: 4, agente: 'P9.F1.T2 c' }, // ambigua com z5 (mesmos tokens, uma sem marca)
      { id: 'z5', ts: T, ent: 4 },
    ]);
    writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
    const base = ['resumo', '--fonte', 'claude-code', '--transcritos', tr, '--precos', join(raiz, 'precos.json'), '--sem-gravar', '--por-resposta'];
    const p9 = json(raiz, '9', base);
    assert.equal(usd(p9.coordenacao.total), 1);
    assert.equal(usd(p9.coordenacao.geral), 2 + 4 + 4); // z2, z4 e z5 (ambiguas ficam na sobra); z3 e do P10
    const p10 = json(raiz, '10', base);
    assert.equal(usd(p10.coordenacao.total), 3);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('mudanca INTENCIONAL: --coordenacao de OUTRO plano tira esse uso da Coordenacao geral (antes contava; o total do plano nao muda)', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-alheia-'));
  try {
    writeFileSync(join(raiz, 'uso.json'), JSON.stringify([
      { modelo: 'modelo-x', timestamp: '2026-12-10T12:30:00Z', entrada: 300, saida: 90, papel: 'sessao-principal' },
      { modelo: 'modelo-x', timestamp: '2026-12-10T14:30:00Z', entrada: 60, saida: 20, papel: 'sessao-principal' },
      { modelo: 'modelo-x', timestamp: '2026-12-10T10:00:00Z', entrada: 1000, saida: 400, tarefa: 'P9.F1.T1 x', papel: 'backend' },
    ]));
    writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
    const base = ['resumo', '--fonte', 'json:uso.json', '--precos', join(raiz, 'precos.json'), '--sem-gravar'];
    const proprio = ['--coordenacao', 'P9=2026-12-10T12:00:00Z,2026-12-10T13:00:00Z'];
    // saida antiga (F1.T3) com a janela do P9: geral = o uso das 14:30 (60 + 20 saida)
    const a = json(raiz, '9', base, proprio);
    assert.equal(a.coordenacao.geral?.requisicoes, 1);
    assert.equal(a.coordenacao.geral?.tokens.entrada, 60);
    // janela de OUTRO plano (P8) cobrindo as 14:30: ANTES a geral do P9 ficava com 2 requisicoes (entrada 360, saida 110); AGORA so 1 (as 12:30)
    const b = json(raiz, '9', base, ['--coordenacao', 'P8=2026-12-10T14:00:00Z,2026-12-10T15:00:00Z']);
    assert.equal(b.coordenacao.geral?.requisicoes, 1);
    assert.equal(b.coordenacao.geral?.tokens.entrada, 300);
    assert.equal(b.coordenacao.total.requisicoes, 0); // o total do P9 nao muda: nao e dele
    assert.equal(usd(b.total), usd(a.totalTarefas));
    // sem nenhuma janela: tudo na sobra (2 requisicoes), igual a antes
    const c = rodar(raiz, '9', base, ['--json']).out;
    assert.equal((JSON.parse(c) as Json).coordenacao.geral?.requisicoes, 2);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('consolidar: Coordenacao geral sai uma vez so em `geral` (Transversal na plataforma, sob o produto no host), FORA do total e da arvore; JSON antigo nao ganha linha', () => {
  const { raiz, base, destino } = montar();
  try {
    for (const p of ['9', '10']) assert.equal(rodar(raiz, p, base.filter((a) => a !== '--sem-gravar'), [...RECURSO, '--destino', destino]).code, 0);
    const { entradas, avisos } = cons.lerCustos([destino]);
    assert.equal(entradas.length, 2); assert.deepEqual(avisos, []);
    assert.equal(cons.consolidar(entradas, { perfil: 'plataforma' }).avisos.some((a) => a.includes('trazem valor diferente')), false);
    const m = cons.consolidar(entradas, { perfil: 'plataforma' });
    const geral = (m.geral?.linhas ?? []) as [Dado];
    assert.equal(geral.length, 1); // dois JSON (P9 e P10) trazem a mesma sobra: uma linha
    assert.equal(m.geral?.plano, 10); // o JSON mais recente (empate de data: o ultimo pelo caminho)
    assert.equal(m.dados.some((d) => d.tarefa === '(coordenação geral)'), false); // fora de Dados e do Resumo
    assert.deepEqual([geral[0].linguagem, geral[0].modulo, geral[0].plano, geral[0].agente, geral[0].valor], ['Transversal', 'Coordenação geral', null, 'Coordenação', 13.5]);
    assert.equal(geral[0].saida, 0); assert.equal(geral[0].entrada, 13_500_000);
    // total da planilha = P9 (21,00) + P10 (7,00); a geral (13,50) NAO entra (o total bate com a soma dos resumo)
    assert.equal(Math.round((m.total.valores.USD ?? 0) * 100) / 100, 28);
    assert.equal(m.resumo.some((r) => r.rotulo === 'Coordenação geral'), false);
    const h = cons.consolidar(entradas, { perfil: 'host', produto: 'meu-produto' });
    const gh = (h.geral?.linhas ?? []) as [Dado];
    assert.deepEqual([gh.length, gh[0].modulo, gh[0].agente], [1, 'meu-produto', 'Coordenação']);
    // JSON sem coordenacao medida (sem campo, sem recurso): nenhuma linha de geral
    const velho = montar({ semCampo: true });
    try {
      assert.equal(rodar(velho.raiz, '9', velho.base.filter((a) => a !== '--sem-gravar'), ['--destino', velho.destino]).code, 0);
      const v = cons.consolidar(cons.lerCustos([velho.destino]).entradas, { perfil: 'plataforma' });
      assert.equal(v.geral, null);
    } finally { rmSync(velho.raiz, { recursive: true, force: true }); }
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

// ───────────── Planilha: bloco "Coordenação geral" (D3; decisao do dono 2026-12-22) ─────────────
test('planilha: Coordenacao geral em bloco SEPARADO depois da arvore, valor fixo, fora do SUBTOTAL do Total geral, com aviso de origem', async () => {
  const { escreverXlsx } = (await import('../src/commands/custo.js')) as { escreverXlsx: (m: unknown, arq: string) => Promise<void> };
  const { lerXlsx } = await import('./xlsx-leitor.js');
  const { raiz, base, destino } = montar();
  try {
    for (const p of ['9', '10']) assert.equal(rodar(raiz, p, base.filter((a) => a !== '--sem-gravar'), [...RECURSO, '--destino', destino]).code, 0);
    const m = cons.consolidar(cons.lerCustos([destino]).entradas, { perfil: 'plataforma' });
    const arq = join(raiz, 'resumo-custos.xlsx');
    await escreverXlsx(m, arq);
    const resumo = lerXlsx(readFileSync(arq)).abas.find((a) => a.nome === 'Resumo')!;
    const linhasR: unknown[][] = [];
    for (let n = 1; n <= resumo.rowCount; n++) linhasR.push(resumo.hasRow(n) ? resumo.linha(n) : []);
    const num = (v: unknown): number => Number(v && typeof v === 'object' && 'result' in v ? (v as { result: number }).result : v);
    const iTotal = linhasR.findIndex((l) => l[0] === 'Total geral');
    const iGeral = linhasR.findIndex((l) => l[0] === 'Coordenação geral (fora do total)');
    assert.equal(iTotal, 1); assert.ok(iGeral > iTotal + 1);
    // Total geral = P9 21,00 + P10 7,00 = 28,00 (coluna G = Valor USD), SUBTOTAL so ate a ultima linha da arvore
    assert.equal(num(linhasR[iTotal]![6]), 28);
    const f = (resumo.cell(iTotal + 1, 7) as { formula: string }).formula;
    const ate = Number(/G3:G(\d+)\)/.exec(f)![1]);
    assert.ok(ate < iGeral + 1, 'o intervalo do total termina antes do bloco');
    // o bloco: Entrada 13.500.000, Saida 0, valor 13,50 como NUMERO fixo (nao formula)
    const g = linhasR[iGeral]!;
    assert.equal(g[1], 'Não somada');
    assert.equal(num(g[2]), 13_500_000); assert.equal(num(g[6]), 13.5);
    assert.equal(typeof resumo.cell(iGeral + 1, 7), 'number');
    assert.match(String(linhasR[iGeral + 1]![0]), /Origem da Coordenação geral: .*JSON de custo do P10 \(\d{4}-\d{2}-\d{2}\); não é somado ao Total geral nem a nenhum plano\./);
    // sem coordenacao geral (JSON antigo): nenhum bloco
    const velho = montar({ semCampo: true });
    try {
      assert.equal(rodar(velho.raiz, '9', velho.base.filter((a) => a !== '--sem-gravar'), ['--destino', velho.destino]).code, 0);
      const v = cons.consolidar(cons.lerCustos([velho.destino]).entradas, { perfil: 'plataforma' });
      const arq2 = join(velho.raiz, 'x.xlsx'); await escreverXlsx(v, arq2);
      const r2 = lerXlsx(readFileSync(arq2)).abas.find((a) => a.nome === 'Resumo')!;
      for (let n = 1; n <= r2.rowCount; n++) if (r2.hasRow(n)) assert.notEqual(r2.linha(n)[0], 'Coordenação geral (fora do total)');
    } finally { rmSync(velho.raiz, { recursive: true, force: true }); }
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

// ───────────── Desempate deterministico da mensagem copiada entre sessoes ─────────────
type Reg = { sessao: string; plano: number | null; tarefa: string; copias?: string[]; subagente: boolean };
const coleta = (await import(pathToFileURL(join(SCRIPTS, 'leitores.mjs')).href)) as { coletarClaude: (p: string | string[]) => Reg[] };
const custoExtra = custo as unknown as {
  lerSessoesDosPlanos: (p: string[]) => { planos: Map<number, unknown> };
  classificarSessoes: (p: Map<number, unknown>) => unknown;
  escolherSessaoDona: (r: Reg[], i: unknown) => Reg[];
};

/** Mesma mensagem `mX` (e o mesmo subagente marcado P9) copiada nas sessoes `a` e `b`; as sessoes sao criadas na ordem dada. */
function cenarioCopia(a: string, b: string, ordemDeCriacao: string[], campo: { [sessao: string]: number }): { raiz: string; tr: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-copia-'));
  const tr = join(raiz, 'transc'); mkdirSync(tr);
  const planos = join(raiz, 'docs', 'ai', 'plans'); mkdirSync(planos, { recursive: true });
  for (const s of ordemDeCriacao) {
    escreveSessao(tr, s, [{ id: 'mX', ts: '2026-12-10T08:00:00.000Z', ent: 5 }, { id: `proprio-${s}`, ts: '2026-12-10T08:10:00.000Z', ent: 1 }], [
      { nome: 'agentm', descricao: 'P9.F1.T1 marcado', tipo: 'dev', msgs: [{ id: 'mSub', ts: '2026-12-10T08:05:00.000Z', ent: 2 }] }]);
  }
  for (const n of [9, 10]) {
    const ids = Object.entries(campo).filter(([, p]) => p === n).map(([s]) => s);
    writeFileSync(join(planos, `P${n}-2026-12-10-plano.md`), cabecalho(n, ids.length ? [`sessoes-coordenacao: [${ids.join(', ')}]`] : []));
  }
  writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
  void a; void b;
  return { raiz, tr };
}
const resolverDona = (raiz: string, tr: string): Reg[] => {
  const info = custoExtra.classificarSessoes(custoExtra.lerSessoesDosPlanos([join(raiz, 'docs', 'ai', 'plans')]).planos);
  return custoExtra.escolherSessaoDona(coleta.coletarClaude(tr), info);
};

test('desempate: a copia entre sessoes fica com a sessao DONA do plano da marca; sem marca, a primeira dona; sem dona, a de menor id; mesma resposta nas duas ordens de criacao', () => {
  const baixa = sessao('11111111'); const alta = sessao('99999999');
  // A) dona do P9 e a de id ALTO; a de id baixo nao e dona de nada: a mensagem sem marca fica com a dona; o subagente marcado P9 tambem
  const resultados: string[] = [];
  for (const ordem of [[baixa, alta], [alta, baixa]]) {
    const { raiz, tr } = cenarioCopia(baixa, alta, ordem, { [alta]: 9 });
    try {
      const regs = resolverDona(raiz, tr);
      const mx = regs.filter((r) => !r.subagente && r.copias); // mX: 1 registro com copias
      assert.equal(mx.length, 1);
      assert.deepEqual(mx[0]!.copias, [baixa, alta]);
      assert.equal(mx[0]!.sessao, alta);
      const sub = regs.find((r) => r.subagente && r.copias)!;
      assert.equal(sub.sessao, alta);
      const j = json(raiz, '9', ['resumo', '--fonte', 'claude-code', '--transcritos', tr, '--precos', join(raiz, 'precos.json'), '--sem-gravar']);
      resultados.push(`${usd(j.coordenacao.total)}|${usd(j.coordenacao.geral)}|${usd(j.total)}`);
    } finally { rmSync(raiz, { recursive: true, force: true }); }
  }
  // dona (alta): mX 5,00 + proprio-alta 1,00 = 6,00 de coordenacao; geral = proprio-baixa 1,00; tarefa P9.F1.T1 (mSub 2,00 uma vez); total 8,00
  assert.deepEqual(resultados, ['6|1|8', '6|1|8']);
  // B) as duas sao donas de planos diferentes: vale a de MENOR id (determinismo), seja qual for a ordem de criacao
  const dono: string[] = [];
  for (const ordem of [[baixa, alta], [alta, baixa]]) {
    const { raiz, tr } = cenarioCopia(baixa, alta, ordem, { [baixa]: 10, [alta]: 9 });
    try { dono.push(resolverDona(raiz, tr).find((r) => !r.subagente && r.copias)!.sessao); } finally { rmSync(raiz, { recursive: true, force: true }); }
  }
  assert.deepEqual(dono, [baixa, baixa]);
  // C) o subagente marcado P9 vai para a sessao dona do P9 mesmo que a de id menor seja dona do P10
  const { raiz, tr } = cenarioCopia(baixa, alta, [alta, baixa], { [baixa]: 10, [alta]: 9 });
  try { assert.equal(resolverDona(raiz, tr).find((r) => r.subagente && r.copias)!.sessao, alta); } finally { rmSync(raiz, { recursive: true, force: true }); }
  // D) sem nenhuma dona: fica com a de menor id
  const d = cenarioCopia(baixa, alta, [alta, baixa], {});
  try { assert.equal(resolverDona(d.raiz, d.tr).find((r) => !r.subagente && r.copias)!.sessao, baixa); } finally { rmSync(d.raiz, { recursive: true, force: true }); }
});

test('leitor: sessoes e subagentes lidos em ordem de nome; copias so quando a mensagem aparece em mais de uma sessao', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-ord-'));
  try {
    const tr = join(raiz, 'transc'); mkdirSync(tr);
    for (const s of [sessao('cccccccc'), sessao('aaaaaaaa'), sessao('bbbbbbbb')]) escreveSessao(tr, s, [{ id: 'mY', ts: '2026-12-10T08:00:00.000Z', ent: 1 }, { id: `u-${s}`, ts: '2026-12-10T09:00:00.000Z', ent: 1 }]);
    const regs = coleta.coletarClaude(tr);
    assert.equal(regs.length, 4); // mY uma vez + 3 proprias
    const y = regs.find((r) => r.copias)!;
    assert.equal(y.sessao, sessao('aaaaaaaa')); // a de menor id ganha
    assert.deepEqual(y.copias, [sessao('aaaaaaaa'), sessao('bbbbbbbb'), sessao('cccccccc')]);
    assert.equal(regs.filter((r) => r.copias).length, 1);
    assert.equal('id' in (regs[0] as object), false);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

// ───────────── Mutantes sobreviventes da rodada de QA (P236.F9.T2) ─────────────
const baseCopia = (raiz: string, tr: string, extra: string[] = []): string[] => ['resumo', '--fonte', 'claude-code', '--transcritos', tr, '--precos', join(raiz, 'precos.json'), '--sem-gravar', ...extra];
const planoP9 = (raiz: string, linhasCampo: string[]): void => writeFileSync(join(raiz, 'docs', 'ai', 'plans', 'P9-2026-12-10-plano.md'), cabecalho(9, linhasCampo));

test('desempate sem marca: a copia nao fica com a sessao MISTA de id menor; vai para a dona nao mista (mataria o mutante sem `!mistas.has`)', () => {
  const baixa = sessao('11111111'); const alta = sessao('99999999');
  const { raiz, tr } = cenarioCopia(baixa, alta, [baixa, alta], {});
  try {
    planoP9(raiz, [`sessoes-coordenacao: [${baixa}, ${alta}]`, `sessoes-liberadas: [${baixa}@2026-12-10]`]); // baixa = mista; alta = dona
    // mX 5,00 sem marca: copia em baixa (mista) e alta (dona) -> alta; + proprio-alta 1,00 = 6,00; proprio-baixa (mista, sem recurso) 1,00 = geral
    const j = json(raiz, '9', baseCopia(raiz, tr));
    assert.equal(usd(j.coordenacao.total), 6);
    assert.equal(usd(j.coordenacao.geral), 1);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('horario vence o campo: o uso de sessao dona do P9 dentro de --coordenacao do P10 fica no P10 (mataria o mutante que ignora a coordenacao previa)', () => {
  const baixa = sessao('11111111'); const alta = sessao('99999999');
  const { raiz, tr } = cenarioCopia(baixa, alta, [baixa, alta], { [alta]: 9 });
  try {
    // proprio-alta (08:10, 1,00) cai na janela do P10; mX (08:00, 5,00) fica com a dona P9
    const extra = ['--coordenacao', 'P10=2026-12-10T08:09:00Z,2026-12-10T08:11:00Z'];
    assert.equal(usd(json(raiz, '10', baseCopia(raiz, tr, extra)).coordenacao.total), 2); // proprio-alta e proprio-baixa (a janela nao filtra sessao)
    const p9 = json(raiz, '9', baseCopia(raiz, tr, extra));
    assert.equal(usd(p9.coordenacao.total), 5);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('por resposta: duas respostas no mesmo instante e com os mesmos tokens, de planos diferentes, nao sao atribuidas a nenhum; subagente sem marca nao e atribuido pela resposta', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-amb-'));
  try {
    const tr = join(raiz, 'transc'); mkdirSync(tr);
    const T = '2026-12-10T10:00:00.000Z'; const T2 = '2026-12-10T11:00:00.000Z';
    escreveSessao(tr, SG, [
      { id: 'y1', ts: T, ent: 4, agente: 'P9.F1.T1 a' }, { id: 'y2', ts: T, ent: 4, agente: 'P10.F1.T1 b' }, // ambiguas entre planos: ficam na sobra
      { id: 'y3', ts: T2, ent: 8, agente: 'P9.F1.T2 c' }, // atribuida ao P9 (8,00); o subagente sem marca de mesmo instante e tokens (8,00) NAO
    ], [{ nome: 'agentu', descricao: 'explorar', tipo: 'Explore', msgs: [{ id: 'y4', ts: T2, ent: 8 }] }]);
    writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
    const base = ['resumo', '--fonte', 'claude-code', '--transcritos', tr, '--precos', join(raiz, 'precos.json'), '--sem-gravar', '--por-resposta'];
    assert.equal(usd(json(raiz, '9', base).coordenacao.total), 8);
    assert.equal(usd(json(raiz, '10', base).coordenacao.total), 0);
    // o subagente sem marca continua sem tarefa e sem coordenacao (a resposta nao o atribui): aparece como subagente sem marca no P10
    assert.match(rodar(raiz, '10', base).out, /Subagentes sem marca .*1 requisições/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--sessao filtra ANTES do desempate: a copia que o desempate daria a dona so aparece com --sessao da sessao que o leitor manteve (comportamento fixado)', () => {
  const baixa = sessao('11111111'); const alta = sessao('99999999');
  const { raiz, tr } = cenarioCopia(baixa, alta, [baixa, alta], { [alta]: 9 });
  try {
    const sem = json(raiz, '9', baseCopia(raiz, tr));
    assert.equal(usd(sem.coordenacao.total), 6); // mX (desempate -> alta) 5,00 + proprio-alta 1,00
    const comAlta = json(raiz, '9', baseCopia(raiz, tr, ['--sessao', '99999999']));
    assert.equal(usd(comAlta.coordenacao.total), 1); // o leitor manteve a copia na sessao baixa: o filtro ja a tirou antes do desempate
    const comBaixa = json(raiz, '9', baseCopia(raiz, tr, ['--sessao', '11111111']));
    assert.equal(usd(comBaixa.coordenacao.total), 5); // o filtro mantem a copia (sessao baixa); o desempate a passa a alta, dona do P9
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});
