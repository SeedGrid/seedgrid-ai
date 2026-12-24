// P236.F8.T1: consolidar (consolidar.mjs + `seedgrid-ai custo consolidar`) e o repasse do custo.mjs. Fixture em
// tests/fixtures/custo-consolidar/custos (somas conferidas a mao, abaixo); os testes reabrem o .xlsx gerado com o leitor de teste (tests/xlsx-leitor.ts).
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { lerXlsx, type AbaLida } from './xlsx-leitor.js';
import { main as cliMain } from '../src/cli.js';
import { ABA_DADOS, ABA_MATRIZ, ABA_RESUMO, escreverXlsx, TABELA_DADOS, type ModeloCusto } from '../src/commands/custo.js';

const SKILL = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts');
const cons = (await import(pathToFileURL(join(SKILL, 'consolidar.mjs')).href)) as {
  lerCustos: (p: string[]) => { entradas: unknown[]; avisos: string[] };
  consolidar: (e: unknown[], o: { perfil?: string; produto?: string; resolver?: () => unknown }) => ModeloCusto;
  escolherFontes: (e: unknown[]) => { plano: number; fase: string | null; data: string }[];
};
const custo = (await import(pathToFileURL(join(SKILL, 'custo.mjs')).href)) as {
  main: (a: string[], o: Record<string, unknown>) => number;
  repassarConsolidar: (a: string[], o: Record<string, unknown>) => number;
  acharCli: (n: string, o: { env: Record<string, string>; cwd: string; plataforma?: string }) => string | null;
};
const FIXTURE = resolve(process.cwd(), 'tests/fixtures/custo-consolidar/custos');

/*
 * Fixture (USD), contas a mao. O JSON mais recente de cada plano/fase vale:
 *   P10 F1  (P10-F1-custo-2026-12-11.json vence a F1 do P10-custo-2026-12-10.json):
 *       T1 extension-java  entrada 1100, saida 550, cache lido 2000, cache criado 300+100=400, valor 1,65
 *       coordenacao F1     entrada 300, saida 150, valor 0,30
 *   P10 F2  T1 extension-java entrada 3000, saida 1500, valor 2,00
 *   P10 coordenacao do plano (sem fase) entrada 400, saida 200, valor 0,40
 *   P20 F3 (P20-custo-2026-12-08.json, valor 99, e ignorado): T1 front-componentes entrada 5000, saida 2500, valor 3,00;
 *       T1 revisor entrada 500, saida 250, valor 0,75
 * Subtotais: P10 = 1,65+0,30+2,00+0,40 = 4,35; P20 = 3,75; total = 8,10; entrada 10300, saida 5150, cache lido 2000, cache criado 400.
 */
const TOTAL = { entrada: 10300, saida: 5150, cache_lido: 2000, cache_criado: 400, usd: 8.1 };
const perto = (a: unknown, b: number) => assert.ok(Math.abs(Number(a) - b) < 1e-9, `${String(a)} != ${b}`);

const tmp = (): string => mkdtempSync(join(tmpdir(), 'sg-custo-consolidar-'));
// Leitura celula a celula pelo leitor de teste (tests/xlsx-leitor.ts: zip + CRC + XML bem formado), com uma casca de nomes
// parecidos com os de uma API de planilha para manter os testes legiveis.
const COL = (c: number | string): number => (typeof c === 'number' ? c : [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0));
function aba(a: AbaLida) {
  const getRow = (n: number) => ({
    outlineLevel: a.outline(n),
    values: [undefined, ...a.linha(n)] as unknown[],
    getCell: (c: number | string) => ({ value: a.cell(n, COL(c)) as unknown }),
  });
  return {
    name: a.nome,
    rowCount: a.rowCount,
    properties: { outlineProperties: { summaryBelow: a.summaryBelow }, outlineLevelRow: a.outlineLevelRow },
    getRow,
    getRows: (ini: number, n: number) => Array.from({ length: n }, (_, i) => getRow(ini + i)),
    eachRow: (cb: (row: ReturnType<typeof getRow>, n: number) => void) => { for (let r = 1; r <= a.rowCount; r++) if (a.hasRow(r)) cb(getRow(r), r); },
    getTable: (nome: string) => (a.tabela?.nome === nome ? { table: { tableRef: a.tabela.ref, columns: a.tabela.colunas.map((name) => ({ name })) } } : undefined),
    cru: a,
  };
}
type Aba3 = ReturnType<typeof aba>;
interface Pasta3 { worksheets: Aba3[]; getWorksheet: (n: string) => Aba3 | undefined }
function abrir(arq: string): { wb: Pasta3; bytes: Buffer } {
  const bytes = readFileSync(arq);
  const x = lerXlsx(bytes);
  const worksheets = x.abas.map(aba);
  return { bytes, wb: { worksheets, getWorksheet: (n) => worksheets.find((w) => w.name === n) } };
}
async function gerar(m: ModeloCusto): Promise<{ dir: string; arq: string; wb: Pasta3; bytes: Buffer }> {
  const dir = tmp();
  const arq = join(dir, 'resumo-custos.xlsx');
  await escreverXlsx(m, arq);
  return { dir, arq, ...abrir(arq) };
}
const modeloHost = (): ModeloCusto => cons.consolidar(cons.lerCustos([FIXTURE]).entradas, { perfil: 'host', produto: 'demo' });
const celula = (v: unknown): unknown => (v && typeof v === 'object' && 'result' in v ? (v as { result: unknown }).result : v);
function confereTabela(bytes: Buffer): void {
  const t = lerXlsx(bytes).arquivos.get('xl/tables/table1.xml')!;
  assert.match(t, / name="Custos" /);
  assert.match(t, / displayName="Custos" /);
  assert.equal(lerXlsx(bytes).abas.find((a) => a.nome === 'Dados')!.tabela!.nome, 'Custos');
}

function conteudo(wb: Pasta3): unknown {
  return wb.worksheets.map((ws) => {
    const linhas: unknown[] = [];
    ws.eachRow((row, n) => linhas.push([n, row.outlineLevel, row.values.slice(1)]));
    return [ws.name, linhas];
  });
}

test('escolhe o JSON mais recente de cada plano e fase, sem contar em dobro', () => {
  const { entradas, avisos } = cons.lerCustos([FIXTURE]);
  assert.deepEqual(avisos, []);
  assert.equal(entradas.length, 4);
  const f = cons.escolherFontes(entradas).map((x) => `P${x.plano}/${x.fase}/${x.data}`);
  assert.deepEqual(f, ['P10/1/2026-12-11', 'P10/2/2026-12-10', 'P10/null/2026-12-10', 'P20/3/2026-12-10']);
  const m = modeloHost();
  assert.equal(m.dados.length, 6);
  perto(m.total.valores.USD, TOTAL.usd);
  assert.equal(m.total.tokens.entrada, TOTAL.entrada);
  assert.equal(m.total.tokens.saida, TOTAL.saida);
  assert.equal(m.total.tokens.cache_lido, TOTAL.cache_lido);
  assert.equal(m.total.tokens.cache_criado, TOTAL.cache_criado);
  assert.equal(m.dados.some((r) => r.valor === 99), false);
});

test('aba Resumo: outlineLevel de cada linha, SUBTOTAL igual a soma das filhas e total geral', async () => {
  const m = modeloHost();
  const { dir, wb } = await gerar(m);
  try {
    assert.deepEqual(wb.worksheets.map((w) => w.name), [ABA_RESUMO, ABA_DADOS, ABA_MATRIZ]);
    const ws = wb.getWorksheet(ABA_RESUMO)!;
    assert.deepEqual((ws.getRow(1).values as unknown[]).slice(1), ['Item', 'Nível', 'Entrada', 'Saída', 'Cache lido', 'Cache criado', 'Valor USD', 'Observação']);
    assert.equal(ws.properties.outlineProperties.summaryBelow, false);
    assert.equal(ws.properties.outlineLevelRow, 4, 'so o maior nivel realmente usado');
    assert.doesNotMatch(ws.cru.xml, /collapsed/);
    assert.equal(ws.cru.congelada, true);
    // 1 linha de total + a arvore: demo; P10 (4 filhos de fase: (plano), F1, F2); P20 (F3)
    assert.equal(ws.rowCount, 2 + m.resumo.length);
    assert.equal(m.resumo.length, 18);
    const nivelEsperado = ['Produto', 'Plano', 'Fase', 'Tarefa', 'Agente'];
    const linhas: { r: number; nivel: number; tipo: string; rotulo: string; v: Record<string, unknown> }[] = [];
    for (let r = 3; r < 3 + m.resumo.length; r++) {
      const row = ws.getRow(r);
      linhas.push({ r, nivel: row.outlineLevel ?? 0, tipo: String(row.getCell(2).value), rotulo: String(row.getCell(1).value), v: { entrada: row.getCell(3).value, saida: row.getCell(4).value, cl: row.getCell(5).value, cc: row.getCell(6).value, usd: row.getCell(7).value } });
    }
    for (const l of linhas) assert.equal(l.tipo, nivelEsperado[l.nivel], `linha ${l.r}`);
    assert.equal(linhas[0]!.rotulo, 'demo');
    assert.deepEqual(linhas.filter((l) => l.nivel === 1).map((l) => l.rotulo), ['P10', 'P20']);
    assert.deepEqual(linhas.filter((l) => l.nivel === 2).map((l) => l.rotulo), ['(plano)', 'F1', 'F2', 'F3']);
    // cada grupo: formula SUBTOTAL(9, <coluna><linha+1>:<coluna><ultima descendente>) e resultado = soma das folhas dentro do intervalo
    for (const [i, l] of linhas.entries()) {
      let ate = l.r;
      for (let j = i + 1; j < linhas.length && linhas[j]!.nivel > l.nivel; j++) ate = linhas[j]!.r;
      const folhas = linhas.filter((x) => x.r > l.r && x.r <= ate && x.nivel === 4);
      const colunas: [string, string, 'entrada' | 'saida' | 'cl' | 'cc' | 'usd'][] = [['C', 'entrada', 'entrada'], ['D', 'saida', 'saida'], ['E', 'cache_lido', 'cl'], ['F', 'cache_criado', 'cc'], ['G', 'usd', 'usd']];
      for (const [col, , chave] of colunas) {
        const cell = ws.getRow(l.r).getCell(col);
        if (l.nivel === 4) { assert.equal(typeof cell.value === 'object' && cell.value !== null && 'formula' in cell.value, false); continue; }
        const v = cell.value as { formula: string; result: number };
        assert.equal(v.formula, `SUBTOTAL(9,${col}${l.r + 1}:${col}${ate})`, `linha ${l.r} coluna ${col}`);
        perto(v.result ?? 0, folhas.reduce((s, f) => s + Number(f.v[chave] ?? 0), 0));
      }
    }
    // valores a mao
    const por = (rot: string, nivel: number) => linhas.find((l) => l.rotulo === rot && l.nivel === nivel)!;
    perto(celula(por('P10', 1).v.usd), 4.35);
    perto(celula(por('P20', 1).v.usd), 3.75);
    perto(celula(por('demo', 0).v.usd), 8.1);
    perto(celula(por('F1', 2).v.usd), 1.95);
    perto(celula(por('F2', 2).v.usd), 2.0);
    perto(celula(por('(plano)', 2).v.usd), 0.4);
    perto(celula(por('front-componentes', 4).v.usd), 3.0);
    assert.equal(celula(por('F1', 2).v.cc), 400);
    // total geral: linha 2, nivel 0, SUBTOTAL sobre toda a arvore
    const t = ws.getRow(2);
    assert.equal(t.getCell(1).value, 'Total geral');
    assert.equal(t.outlineLevel, 0);
    const ult = 2 + m.resumo.length;
    assert.equal((t.getCell(7).value as { formula: string }).formula, `SUBTOTAL(9,G3:G${ult})`);
    perto(celula(t.getCell(7).value), TOTAL.usd);
    assert.equal(celula(t.getCell(3).value), TOTAL.entrada);
    assert.equal(celula(t.getCell(4).value), TOTAL.saida);
    assert.equal(celula(t.getCell(5).value), TOTAL.cache_lido);
    assert.equal(celula(t.getCell(6).value), TOTAL.cache_criado);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('aba Dados: colunas, 6 linhas, tabela nomeada Custos e somas', async () => {
  const m = modeloHost();
  const { dir, wb, bytes } = await gerar(m);
  confereTabela(bytes);
  try {
    const ws = wb.getWorksheet(ABA_DADOS)!;
    const cab = ['Módulo ou produto', 'Linguagem', 'Plano', 'Fase', 'Tarefa', 'Agente', 'Modelo', 'Ferramenta', 'Entrada', 'Saída', 'Cache lido', 'Cache criado', 'Valor', 'Moeda', 'Data'];
    assert.deepEqual((ws.getRow(1).values as unknown[]).slice(1), cab);
    assert.equal(ws.rowCount, 1 + 6);
    const tab = ws.getTable(TABELA_DADOS) as unknown as { table: unknown } | undefined;
    assert.ok(tab, 'tabela Custos');
    const modelo = (tab as unknown as { table: unknown }).table as unknown as { tableRef: string; columns: { name: string }[] };
    assert.equal(modelo.tableRef, 'A1:O7');
    assert.deepEqual(modelo.columns.map((c) => c.name), cab);
    let usd = 0; let saida = 0;
    ws.eachRow((row, n) => { if (n > 1) { usd += Number(row.getCell(13).value); saida += Number(row.getCell(10).value); assert.equal(row.getCell(1).value, 'demo'); assert.equal(row.getCell(14).value, 'USD'); } });
    perto(usd, TOTAL.usd);
    assert.equal(saida, TOTAL.saida);
    const linhaCoord = ws.getRows(2, 6)!.map((r) => r.values as unknown[]).find((v) => v[5] === '(coordenação)' && v[4] === 'F1')!;
    assert.deepEqual([linhaCoord[3], linhaCoord[6], linhaCoord[9], linhaCoord[10], linhaCoord[15]], ['P10', 'Coordenação', 300, 150, '2026-12-11']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('matriz agente x modulo (solucao da D9: o escritor sem biblioteca nao grava tabela dinamica)', async () => {
  const m = modeloHost();
  const { dir, wb } = await gerar(m);
  try {
    const ws = wb.getWorksheet(ABA_MATRIZ)!;
    const lin = (n: number) => (ws.getRow(n).values as unknown[]).slice(1).map(celula);
    assert.deepEqual(lin(1).slice(0, 1), ['Valor (USD)']);
    assert.deepEqual(lin(2), ['Agente', 'demo', 'Total']);
    // agentes em ordem: Coordenação, documentador nao existe nesta fixture (F1 vem do JSON novo), extension-java, front-componentes, revisor
    assert.deepEqual(m.matriz.agentes, ['Coordenação', 'extension-java', 'front-componentes', 'revisor']);
    const valores = Object.fromEntries([3, 4, 5, 6].map((n) => [lin(n)[0], lin(n)[1]]));
    perto(valores['Coordenação'], 0.7); perto(valores['extension-java'], 3.65); perto(valores['front-componentes'], 3.0); perto(valores['revisor'], 0.75);
    assert.equal(lin(7)[0], 'Total');
    perto(lin(7)[1], TOTAL.usd); perto(lin(7)[2], TOTAL.usd);
    assert.deepEqual(lin(9).slice(0, 1), ['Saída (tokens)']);
    assert.deepEqual([lin(11)[1], lin(12)[1], lin(13)[1], lin(14)[1]], [350, 2050, 2500, 250]);
    assert.equal(lin(15)[1], TOTAL.saida);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('regeracao idempotente: duas execucoes geram o mesmo conteudo de celulas', async () => {
  const m = modeloHost();
  const a = await gerar(m);
  const b = await gerar(cons.consolidar(cons.lerCustos([FIXTURE]).entradas, { perfil: 'host', produto: 'demo' }));
  try {
    assert.deepEqual(conteudo(a.wb), conteudo(b.wb));
    assert.ok(a.bytes.equals(b.bytes), 'mesmo conteudo, byte a byte');
  } finally { rmSync(a.dir, { recursive: true, force: true }); rmSync(b.dir, { recursive: true, force: true }); }
});

test('perfil plataforma: Linguagem > Modulo > Plano...; F0 e coordenacao em Transversal > (plano); aviso sem mapa', async () => {
  const m = cons.consolidar(cons.lerCustos([FIXTURE]).entradas, { perfil: 'plataforma' });
  assert.deepEqual(m.niveis, ['Linguagem', 'Módulo', 'Plano', 'Fase', 'Tarefa', 'Agente']);
  const topos = m.resumo.filter((n) => n.nivel === 0).map((n) => n.rotulo);
  assert.deepEqual(topos, ['(sem linguagem)', 'Transversal']);
  const transv = m.dados.filter((r) => r.linguagem === 'Transversal');
  assert.deepEqual(transv.map((r) => `${r.modulo}/${r.agente}/${r.fase}`).sort(), ['(P10)/Coordenação/(plano)', '(P10)/Coordenação/F1']);
  assert.ok(m.avisos.some((a) => /sem mapa-custo/.test(a)));
  const { dir, wb, bytes } = await gerar(m);
  confereTabela(bytes);
  try {
    const ws = wb.getWorksheet(ABA_RESUMO)!;
    assert.equal(ws.getRow(3).outlineLevel, 0);
    assert.equal(m.resumo.reduce((mx, n) => Math.max(mx, n.nivel), 0), 5);
    perto(celula(ws.getRow(2).getCell(7).value), TOTAL.usd);
    const dados = wb.getWorksheet(ABA_DADOS)!;
    assert.equal(dados.rowCount, 7);
    assert.deepEqual((wb.getWorksheet(ABA_MATRIZ)!.getRow(2).values as unknown[]).slice(1), ['Agente', '(sem módulo)', 'Transversal', 'Total']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('moeda sem preco entra como parcial, sem inventar valor', () => {
  const dir = tmp();
  try {
    const z = { entrada: 10, saida: 5, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 };
    const doc = { plano: 5, fase: null, linhas: [{ tarefa: 'P5.F1.T1', fase: 1, ferramenta: 'x', papel: 'qa', modelo: 'm', tokens: z, valores: {}, parcial: true, requisicoes: 1 }], total: { tokens: z, valores: {}, parcial: true, requisicoes: 1 }, avisos: ['sem preço para m em 2026-12-10'] };
    writeFileSync(join(dir, 'P5-custo-2026-12-10.json'), JSON.stringify(doc));
    const m = cons.consolidar(cons.lerCustos([dir]).entradas, { perfil: 'host', produto: 'p' });
    assert.equal(m.dados[0]!.valor, null);
    assert.equal(m.total.parcial, true);
    assert.deepEqual(m.moedas, []);
    assert.deepEqual(m.avisos, ['sem preço para m em 2026-12-10']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('JSON ilegivel, sem a forma esperada ou pasta ausente viram aviso, nunca erro', () => {
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'P1-custo-2026-12-10.json'), '{ nao e json');
    writeFileSync(join(dir, 'P2-custo-2026-12-10.json'), JSON.stringify({ x: 1 }));
    writeFileSync(join(dir, 'leia-me.json'), '{}');
    const r = cons.lerCustos([dir, join(dir, 'nao-existe')]);
    assert.equal(r.entradas.length, 0);
    assert.equal(r.avisos.length, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('seedgrid-ai custo consolidar: grava o .xlsx; sem JSON ou perfil invalido sai com erro', async () => {
  const proj = tmp();
  const log = console.log; const err = console.error;
  const saidas: string[] = [];
  console.log = (...a: unknown[]) => { saidas.push(a.join(' ')); }; console.error = () => {};
  try {
    const saida = join(proj, 'out', 'resumo-custos.xlsx');
    const code = await cliMain(['custo', 'consolidar', '--project', proj, '--custos', FIXTURE, '--produto', 'demo', '--saida', saida, '--planos', join(proj, 'planos')]);
    assert.equal(code, 0);
    assert.ok(existsSync(saida));
    assert.match(saidas.join('\n'), /Planilha gravada/);
    assert.match(saidas.join('\n'), /USD 8\.10/);
    const { wb } = abrir(saida);
    perto(celula(wb.getWorksheet(ABA_RESUMO)!.getRow(2).getCell(7).value), TOTAL.usd);
    // padroes do host: sem opcoes procura docs/ai/custos e nao acha nada -> erro (1), sem gravar
    assert.equal(await cliMain(['custo', 'consolidar', '--project', proj]), 1);
    assert.equal(existsSync(join(proj, 'docs', 'ai', 'custos', 'resumo-custos.xlsx')), false);
    assert.equal(await cliMain(['custo', 'consolidar', '--project', proj, '--custos', FIXTURE, '--perfil', 'xyz']), 1);
    assert.equal(await cliMain(['custo', 'outra', '--project', proj]), 1);
    assert.equal(await cliMain(['status', '--project', proj, '--perfil', 'host', '--no-update-check']), 1); // opcao so vale no custo
  } finally { console.log = log; console.error = err; rmSync(proj, { recursive: true, force: true }); }
});

test('padroes do host: custo.mjs grava o JSON, o consolidar sem opcoes le docs/ai/custos e o total bate com o resumo do custo.mjs', async () => {
  const proj = tmp();
  const log = console.log; const err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    writeFileSync(join(proj, 'package.json'), JSON.stringify({ name: 'meu-produto' }));
    const base = { ferramenta: 'ferramenta-x', modelo: 'modelo-x' };
    const linhas = [
      { ...base, timestamp: '2026-12-10T10:00:00Z', entrada: 1000, saida: 400, tarefa: 'P9.F1.T1 x', papel: 'backend' },
      { ...base, timestamp: '2026-12-10T10:30:00Z', entrada: 200, saida: 100, tarefa: 'P9.F1.T1 x', papel: 'qa' },
      { ...base, timestamp: '2026-12-10T11:00:00Z', entrada: 500, saida: 250, tarefa: 'P9.F2.T1 x', papel: 'frontend' },
      { ...base, timestamp: '2026-12-10T12:30:00Z', entrada: 300, saida: 90, papel: 'sessao-principal' },
      { ...base, timestamp: '2026-12-10T14:30:00Z', entrada: 60, saida: 20, papel: 'sessao-principal' },
      { ...base, timestamp: '2026-12-10T10:00:00Z', entrada: 2000, saida: 800, tarefa: 'P8.F1.T1 x', papel: 'backend' },
    ];
    writeFileSync(join(proj, 'uso.json'), JSON.stringify(linhas));
    writeFileSync(join(proj, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
    const comum = ['--fonte', 'json:uso.json', '--precos', join(proj, 'precos.json')];
    let soma = 0; let somaSaida = 0;
    for (const plano of ['9', '8']) {
      let out = '';
      const rc = custo.main([plano, 'resumo', ...comum, '--coordenacao', `P${plano}=${plano === '9' ? '2026-12-10T12:00:00Z,2026-12-10T13:00:00Z' : '2026-12-10T14:00:00Z,2026-12-10T15:00:00Z'}`, '--json'], { cwd: proj, home: join(proj, 'sem-home'), saida: (s: string) => { out += s; }, erro: () => {} });
      assert.equal(rc, 0);
      const j = JSON.parse(out) as { total: { valores: { USD: number }; tokens: { saida: number } } };
      soma += j.total.valores.USD; somaSaida += j.total.tokens.saida;
    }
    const dir = join(proj, 'docs', 'ai', 'custos');
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.json')).length, 2);
    assert.equal(await cliMain(['custo', 'consolidar', '--project', proj]), 0);
    const { wb } = abrir(join(dir, 'resumo-custos.xlsx'));
    const ws = wb.getWorksheet(ABA_RESUMO)!;
    perto(celula(ws.getRow(2).getCell(7).value), soma);
    assert.equal(celula(ws.getRow(2).getCell(4).value), somaSaida);
    // a mao (entrada US$ 1/M, saida US$ 10/M): P9 = (1000+200+500+300)/1e6 + (400+100+250+90)*10/1e6; P8 = (2000+60)/1e6 + (800+20)*10/1e6
    perto(soma, (1000 + 200 + 500 + 300) / 1e6 + (400 + 100 + 250 + 90) * 10 / 1e6 + (2000 + 60) / 1e6 + (800 + 20) * 10 / 1e6);
    assert.equal(celula(ws.getRow(3).getCell(1).value), 'meu-produto');
  } finally { console.log = log; console.error = err; rmSync(proj, { recursive: true, force: true }); }
});

test('custo.mjs consolidar: repassa para o CLI quando ele tem o comando; senao imprime o comando e sai com 2', () => {
  const chamadas: string[][] = [];
  const cli = (ajuda: string, status = 0) => (args: string[]) => { chamadas.push(args); return args[0] === '--help' ? { status, stdout: ajuda } : { status: 0, stdout: '' }; };
  const erros: string[] = [];
  const erro = (s: string) => { erros.push(s); };
  assert.equal(custo.repassarConsolidar(['--perfil', 'host'], { localizar: () => '/x/seedgrid-ai', executar: cli('  custo     Consolida\n'), erro }), 0);
  assert.deepEqual(chamadas.at(-1), ['custo', 'consolidar', '--perfil', 'host']);
  // CLI antigo (sem o comando custo na ajuda)
  assert.equal(custo.repassarConsolidar(['--saida', 'a b.xlsx'], { localizar: () => '/x/seedgrid-ai', executar: cli('  init  Instala\n'), erro }), 2);
  assert.match(erros.at(-1)!, /Rode: seedgrid-ai custo consolidar --saida "a b\.xlsx"/);
  // CLI ausente
  assert.equal(custo.repassarConsolidar([], { localizar: () => '/x/seedgrid-ai', executar: cli('', 1), erro }), 2);
  assert.match(erros.at(-1)!, /Rode: seedgrid-ai custo consolidar\n/);
  // argumento com caractere de shell: nao repassa
  const antes = chamadas.length;
  assert.equal(custo.repassarConsolidar(['--saida', 'x; rm -rf y'], { localizar: () => '/x/seedgrid-ai', executar: cli('custo'), erro }), 2);
  assert.equal(chamadas.length, antes + 1); // so a sonda de --help
  // pelo main: so repassa, sem exigir plano
  assert.equal(custo.main(['consolidar', '--perfil', 'host'], { localizar: () => '/x/seedgrid-ai', executar: cli('custo'), erro }), 0);
  assert.deepEqual(chamadas.at(-1), ['custo', 'consolidar', '--perfil', 'host']);
});

// P236.F8.T1 (seguranca): o executavel e achado so pelo PATH, nunca na pasta atual (no Windows o cmd.exe procuraria no cwd primeiro).
const WIN = process.platform === 'win32';
const NOME_FALSO = WIN ? 'seedgrid-ai.cmd' : 'seedgrid-ai';
/** Cria um seedgrid-ai falso: responde "custo" ao --help e, nas demais chamadas, grava os argumentos em `marca`. */
function falso(dir: string, marca: string): string {
  mkdirSync(dir, { recursive: true });
  const arq = join(dir, NOME_FALSO);
  if (WIN) writeFileSync(arq, `@echo off\r\nif "%1"=="--help" (\r\n  echo custo\r\n  exit /b 0\r\n)\r\necho %* > "${marca}"\r\nexit /b 0\r\n`);
  else writeFileSync(arq, `#!/bin/sh\nif [ "$1" = "--help" ]; then echo custo; exit 0; fi\necho "$@" > "${marca}"\n`, { mode: 0o755 });
  return arq;
}
const semPath = (): Record<string, string | undefined> => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|pathext)$/i.test(k)));
const pathCom = (...ds: string[]) => ({ [WIN ? 'Path' : 'PATH']: ds.join(WIN ? ';' : ':'), PATHEXT: '.COM;.EXE;.BAT;.CMD' });

test('acharCli ignora o cwd, entrada vazia e "." do PATH e devolve caminho absoluto de fora do cwd', () => {
  const raiz = tmp();
  try {
    const cwd = join(raiz, 'produto'); const fora = join(raiz, 'bin');
    falso(cwd, join(raiz, 'm1'));
    const env = pathCom('.', '', cwd, WIN ? cwd.toUpperCase() : cwd + '/', '../produto');
    assert.equal(custo.acharCli('seedgrid-ai', { env, cwd }), null);
    const alvo = falso(fora, join(raiz, 'm2'));
    const achado = custo.acharCli('seedgrid-ai', { env: pathCom('.', '', cwd, fora), cwd });
    assert.equal(achado, alvo);
    assert.ok(resolve(achado!) === achado);
    assert.equal(custo.acharCli('seedgrid-ai', { env: {}, cwd }), null);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('repasse real: o falso do cwd NAO executa; o falso de fora, no PATH, executa; sem nenhum, rc=2 com o comando exato', () => {
  const raiz = tmp();
  try {
    const cwd = join(raiz, 'produto'); const fora = join(raiz, 'bin');
    const plantado = join(raiz, 'plantado.txt'); const real = join(raiz, 'real.txt');
    falso(cwd, plantado);
    const erros: string[] = [];
    const erro = (s: string) => { erros.push(s); };
    assert.equal(custo.repassarConsolidar(['--perfil', 'host'], { cwd, env: { ...semPath(), ...pathCom('.', '') }, erro }), 2);
    assert.equal(existsSync(plantado), false);
    assert.match(erros.at(-1)!, /Rode: seedgrid-ai custo consolidar --perfil host\n/);
    falso(fora, real);
    assert.equal(custo.repassarConsolidar(['--perfil', 'host'], { cwd, env: { ...semPath(), ...pathCom('.', '', fora) }, erro }), 0);
    assert.equal(existsSync(plantado), false);
    assert.match(readFileSync(real, 'utf8'), /custo consolidar --perfil host/);
    assert.equal(custo.repassarConsolidar([], { cwd, env: { ...semPath(), ...pathCom(join(raiz, 'vazio')) }, erro }), 2);
    assert.match(erros.at(-1)!, /Rode: seedgrid-ai custo consolidar\n/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('consolidar regrava o INDEX.md quando a planilha fica na pasta de custos (F8.T8): dentro, fora, sem relatorios e idempotencia', async () => {
  const log = console.log; const err = console.error;
  console.log = () => {}; console.error = () => {};
  const proj = tmp();
  try {
    const montar = (nome: string): string => {
      const d = join(proj, nome); mkdirSync(d, { recursive: true });
      for (const f of readdirSync(FIXTURE)) copyFileSync(join(FIXTURE, f), join(d, f));
      writeFileSync(join(d, 'P10-F1-custo-2026-12-11.md'), '# relatorio\n');
      return d;
    };
    const rodar = (custos: string, extra: string[] = []) => cliMain(['custo', 'consolidar', '--project', proj, '--custos', custos, '--produto', 'demo', ...extra]);
    // dentro: --saida default de --custos explicito aqui e a propria pasta
    const dentro = montar('dentro');
    assert.equal(await rodar(dentro, ['--saida', join(dentro, 'resumo-custos.xlsx')]), 0);
    const idx = readFileSync(join(dentro, 'INDEX.md'), 'utf8');
    assert.match(idx, /\[P10-F1-custo-2026-12-11\.md\]/);
    assert.match(idx, /## Planilha\n\n- \[resumo-custos\.xlsx\]\(\.\/resumo-custos\.xlsx\)\n$/);
    // byte a byte igual ao do custo.mjs
    const ref = join(proj, 'ref'); mkdirSync(ref); copyFileSync(join(dentro, 'P10-F1-custo-2026-12-11.md'), join(ref, 'P10-F1-custo-2026-12-11.md')); copyFileSync(join(dentro, 'resumo-custos.xlsx'), join(ref, 'resumo-custos.xlsx'));
    const mjs = (await import(pathToFileURL(join(SKILL, 'custo.mjs')).href)) as { regenerarIndiceCustos: (d: string) => void };
    mjs.regenerarIndiceCustos(ref);
    assert.deepEqual(readFileSync(join(ref, 'INDEX.md')), readFileSync(join(dentro, 'INDEX.md')));
    // idempotente
    assert.equal(await rodar(dentro, ['--saida', join(dentro, 'resumo-custos.xlsx')]), 0);
    assert.deepEqual(readFileSync(join(dentro, 'INDEX.md')), readFileSync(join(ref, 'INDEX.md')));
    // fora: --saida em outra pasta nao cria nem altera o indice
    const fora = montar('fora');
    assert.equal(await rodar(fora, ['--saida', join(proj, 'saida', 'resumo-custos.xlsx')]), 0);
    assert.equal(existsSync(join(fora, 'INDEX.md')), false);
    mjs.regenerarIndiceCustos(fora);
    const antes = readFileSync(join(fora, 'INDEX.md'));
    assert.equal(await rodar(fora, ['--saida', join(proj, 'saida', 'resumo-custos.xlsx')]), 0);
    assert.deepEqual(readFileSync(join(fora, 'INDEX.md')), antes);
    assert.doesNotMatch(antes.toString('utf8'), /Planilha/);
    // sem relatorios (sem JSON): erro, nada gravado
    const vazia = join(proj, 'vazia'); mkdirSync(vazia);
    assert.equal(await rodar(vazia, ['--saida', join(vazia, 'resumo-custos.xlsx')]), 1);
    assert.equal(existsSync(join(vazia, 'INDEX.md')), false);
    assert.equal(existsSync(join(vazia, 'resumo-custos.xlsx')), false);
  } finally { console.log = log; console.error = err; rmSync(proj, { recursive: true, force: true }); }
});
