// P236.F8.T2: inferencia de modulo e linguagem (D11 `Custo-de:` e D12 mapa-custo.json) no consolidar.mjs e no `custo consolidar --perfil plataforma`.
// Planos de teste em tests/fixtures/custo-modulo/planos (inclusive arquivo/); os JSON de custo sao gerados no proprio teste.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { lerXlsx } from './xlsx-leitor.js';
import { main as cliMain } from '../src/cli.js';
import type { ModeloCusto } from '../src/commands/custo.js';

const SKILL = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo');
interface Mapa { linguagemPorPapel: Record<string, string>; naoCodigo: string[]; moduloNaoCodigo: string; agrupadores: string[]; prefixosDeNome: string[]; modulos: Record<string, string> }
interface Planos { tarefas: Map<string, { escreve: string; custoDe: string | null; arquivo: string }>; planos: Set<number>; avisos: string[] }
type Resolvedor = (a: { plano: number; fase: unknown; tarefa: string; papel: string }) => { linguagem: string; modulo: string; avisos: string[] };
const cons = (await import(pathToFileURL(join(SKILL, 'scripts', 'consolidar.mjs')).href)) as {
  lerCustos: (p: string[]) => { entradas: unknown[]; avisos: string[] };
  consolidar: (e: unknown[], o: { perfil?: string; produto?: string; resolver?: Resolvedor }) => ModeloCusto;
  lerMapa: (padrao: string, override?: string | null) => Mapa;
  lerPlanos: (p: string[]) => Planos;
  criarResolvedor: (a: { mapa: Mapa; planos: Planos }) => Resolvedor;
  caminhosDoEscreve: (t: string) => string[];
  moduloDoCaminho: (c: string, m: Mapa) => string | null;
};
const PADRAO = join(SKILL, 'assets', 'mapa-custo.json');
const PLANOS = resolve(process.cwd(), 'tests/fixtures/custo-modulo/planos');
const tmp = (): string => mkdtempSync(join(tmpdir(), 'sg-custo-modulo-'));
const limpar = (...d: string[]): void => { for (const x of d) rmSync(x, { recursive: true, force: true }); };

const z = { entrada: 100, saida: 50, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 };
const linha = (tarefa: string, papel: string) => ({ tarefa, fase: Number(/\.F(\d+)\./.exec(tarefa)![1]), ferramenta: 'f', papel, modelo: 'm', tokens: z, valores: { USD: 1 }, parcial: false, requisicoes: 1 });
function gravarCusto(dir: string, plano: number, linhas: ReturnType<typeof linha>[], coord = false): void {
  const total = { tokens: { ...z, entrada: z.entrada * linhas.length, saida: z.saida * linhas.length }, valores: { USD: linhas.length }, parcial: false, requisicoes: linhas.length };
  const coordenacao = coord ? { total, fases: [{ fase: 1, tokens: z, valores: { USD: 2 }, parcial: false, requisicoes: 1 }] } : undefined;
  writeFileSync(join(dir, `P${plano}-custo-2026-12-10.json`), JSON.stringify({ plano, fase: null, linhas, fases: [], porFerramenta: [], total, avisos: [], ...(coordenacao ? { coordenacao } : {}) }));
}
const mapaPadrao = (): Mapa => cons.lerMapa(PADRAO);
const resolverPadrao = (pastas = [PLANOS]): Resolvedor => cons.criarResolvedor({ mapa: mapaPadrao(), planos: cons.lerPlanos(pastas) });
const res = (r: Resolvedor, tarefa: string, papel: string) => r({ plano: Number(/^P(\d+)/.exec(tarefa)![1]), fase: 1, tarefa, papel });

test('o mapa-custo.json padrao existe, e valido e traz os papeis e prefixos da D12', () => {
  const m = mapaPadrao();
  assert.equal(m.linguagemPorPapel['extension-java'], 'Java');
  assert.equal(m.linguagemPorPapel['extension-rust'], 'Rust');
  assert.equal(m.linguagemPorPapel['front-componentes'], 'React');
  assert.equal(m.linguagemPorPapel['front-componentes-flutter'], 'Flutter');
  for (const p of ['documentador', 'revisor', 'qa', 'front-tester', 'publicador', 'arquiteto', 'ux', 'coordenacao', 'sessao-principal']) assert.equal(m.linguagemPorPapel[p], 'Transversal', p);
  for (const p of ['seedgrid-ia', 'seedgrid-ia-dev', 'seedgrid-platform-work', 'docs/ai', '.ai']) assert.ok(m.naoCodigo.includes(p), p);
  assert.equal(m.moduloNaoCodigo, 'KB/Toolkit');
});

test('os cinco formatos do escreve: so o que parece caminho vira candidato, na ordem', () => {
  const c = cons.caminhosDoEscreve;
  assert.deepEqual(c('este plano'), []);
  assert.deepEqual(c('nada'), []);
  assert.deepEqual(c('relatório no work'), []);
  assert.deepEqual(c('`java/seedgrid-quarkus-ext-audit/src/main/**`, `seedgrid-ia/x.mjs`'), ['java/seedgrid-quarkus-ext-audit/src/main/**', 'seedgrid-ia/x.mjs']);
  assert.deepEqual(c('src/a.ts, tests/a.test.ts'), ['src/a.ts', 'tests/a.test.ts']);
  assert.deepEqual(c('`java/seedgrid-quarkus-lib-filemanagement/`; sessão doc'), ['java/seedgrid-quarkus-lib-filemanagement']);
  assert.deepEqual(c('KB do host e showcases React e Flutter'), []);
  assert.deepEqual(c('seedgrid-quarkus-ext-audit, package.json'), ['seedgrid-quarkus-ext-audit', 'package.json']);
  assert.deepEqual(c('.\\java\\x\\a.java'), ['java/x/a.java']);
});

test('lerPlanos: acha o plano e o arquivado, ignora cerca de codigo e placeholder de Custo-de', () => {
  const p = cons.lerPlanos([PLANOS]);
  assert.deepEqual([...p.planos].sort((a, b) => a - b), [50, 51]);
  assert.equal(p.tarefas.has('P50.F9.T9'), false, 'tarefa dentro de cerca de codigo nao conta');
  assert.equal(p.tarefas.get('P50.F1.T2')!.custoDe, 'seedgrid-quarkus-ext-audit');
  assert.equal(p.tarefas.get('P50.F1.T4')!.custoDe, null, 'Custo-de: <modulo> e placeholder');
  assert.equal(p.tarefas.get('P50.F1.T1')!.custoDe, null);
  assert.ok(p.tarefas.has('P51.F1.T1'), 'plano em arquivo/ achado pela recursao');
  assert.ok(p.tarefas.has('P50.F0.D1'));
  assert.deepEqual(p.avisos, []);
  const so = cons.lerPlanos([join(PLANOS, 'arquivo')]);
  assert.deepEqual([...so.planos], [51]);
  const faltando = cons.lerPlanos([join(PLANOS, 'nao-existe')]);
  assert.equal(faltando.planos.size, 0);
  assert.match(faltando.avisos[0]!, /pasta de planos não existe/);
});

test('aceite: extension-java com escreve na audit -> Java/audit; primeiro caminho que casa vence', () => {
  const r = resolverPadrao();
  assert.deepEqual(res(r, 'P50.F1.T1', 'extension-java'), { linguagem: 'Java', modulo: 'audit', avisos: [] });
  assert.equal(res(r, 'P50.F2.T3', 'extension-rust').modulo, 'cities');
  assert.equal(res(r, 'P50.F2.T3', 'extension-rust').linguagem, 'Rust');
  assert.equal(res(r, 'P50.F2.T6', 'extension-java').modulo, 'filemanagement');
  assert.equal(res(r, 'P51.F1.T1', 'front-componentes').modulo, 'seedgrid-fe-components', 'plano arquivado achado; agrupador front/');
  assert.equal(res(r, 'P51.F1.T1', 'front-componentes').linguagem, 'React');
});

test('aceite: Custo-de vence o escreve (cascata nas tenancies -> audit)', () => {
  const r = resolverPadrao();
  const x = res(r, 'P50.F1.T2', 'extension-java');
  assert.deepEqual(x, { linguagem: 'Java', modulo: 'audit', avisos: [] });
  // o mesmo escreve sem Custo-de cairia na login-tenancy: prova que foi a linha que decidiu
  assert.equal(cons.moduloDoCaminho('java/seedgrid-quarkus-ext-login-tenancy/pom.xml', mapaPadrao()), 'login-tenancy');
  // placeholder nao vale: cai no escreve (billing)
  assert.equal(res(r, 'P50.F1.T4', 'extension-java').modulo, 'billing');
});

test('aceite: documentador em seedgrid-ia/seedgridKB -> Transversal/KB-Toolkit; work tambem e KB/Toolkit', () => {
  const r = resolverPadrao();
  assert.deepEqual(res(r, 'P50.F1.T3', 'documentador'), { linguagem: 'Transversal', modulo: 'KB/Toolkit', avisos: [] });
  assert.equal(res(r, 'P50.F2.T8', 'documentador').modulo, 'KB/Toolkit');
  assert.equal(res(r, 'P50.F2.T4', 'toolkit').modulo, 'KB/Toolkit', 'src/ relativo nao casa; o 2o caminho (seedgrid-ia/) casa');
});

test('escreve sem caminho que case: "(sem módulo)" com aviso, nunca chutado', () => {
  const r = resolverPadrao();
  for (const [id, trecho] of [['P50.F2.T1', /escreve sem caminho reconhecível/], ['P50.F2.T2', /escreve sem caminho reconhecível/], ['P50.F2.T7', /escreve sem caminho reconhecível/], ['P50.F2.T5', /nenhum caminho do escreve casa/]] as const) {
    const x = res(r, id, 'extension-java');
    assert.equal(x.modulo, '(sem módulo)', id);
    assert.equal(x.avisos.length, 1, id);
    assert.match(x.avisos[0]!, trecho, id);
    assert.ok(x.avisos[0]!.startsWith(id), id);
  }
  // tarefa ausente do plano que existe, e plano inexistente
  assert.match(res(r, 'P50.F7.T1', 'qa').avisos[0]!, /tarefa não encontrada no plano P50/);
  const sem = res(r, 'P52.F1.T1', 'qa');
  assert.equal(sem.modulo, '(sem módulo)');
  assert.match(sem.avisos[0]!, /plano P52 não encontrado nas pastas de planos/);
});

test('papel fora do mapa: Transversal com aviso; o modulo continua pelo escreve', () => {
  const r = resolverPadrao();
  const x = res(r, 'P50.F1.T1', 'papel-novo');
  assert.equal(x.linguagem, 'Transversal');
  assert.equal(x.modulo, 'audit');
  assert.deepEqual(x.avisos, ['papel "papel-novo" sem linguagem no mapa-custo.json: contado em Transversal']);
});

test('override local: mescla objetos entrada a entrada, substitui listas e textos; override ausente ou JSON ruim', () => {
  const dir = tmp();
  try {
    const ov = join(dir, 'mapa-custo.json');
    assert.deepEqual(cons.lerMapa(PADRAO, join(dir, 'nao-existe.json')), mapaPadrao());
    writeFileSync(ov, JSON.stringify({ linguagemPorPapel: { 'extension-java': 'Kotlin', 'papel-novo': 'Go' }, moduloNaoCodigo: 'Docs', naoCodigo: ['seedgrid-ia'], modulos: { 'java/seedgrid-quarkus-ext-audit': 'auditoria' } }));
    const m = cons.lerMapa(PADRAO, ov);
    assert.equal(m.linguagemPorPapel['extension-java'], 'Kotlin');
    assert.equal(m.linguagemPorPapel['papel-novo'], 'Go');
    assert.equal(m.linguagemPorPapel['extension-rust'], 'Rust', 'o que o override nao cita fica do padrao');
    assert.deepEqual(m.naoCodigo, ['seedgrid-ia'], 'lista substitui');
    assert.equal(m.moduloNaoCodigo, 'Docs');
    const r = cons.criarResolvedor({ mapa: m, planos: cons.lerPlanos([PLANOS]) });
    assert.deepEqual(res(r, 'P50.F1.T1', 'extension-java'), { linguagem: 'Kotlin', modulo: 'auditoria', avisos: [] });
    assert.equal(res(r, 'P50.F1.T3', 'documentador').modulo, 'Docs');
    assert.equal(res(r, 'P50.F2.T8', 'documentador').modulo, 'seedgrid-platform-work', 'work saiu da lista naoCodigo do override: vira repositorio seedgrid-*');
    writeFileSync(ov, '{ nao e json');
    assert.throws(() => cons.lerMapa(PADRAO, ov), /ilegível/);
    writeFileSync(ov, JSON.stringify({ naoCodigo: 'seedgrid-ia' }));
    assert.throws(() => cons.lerMapa(PADRAO, ov), /"naoCodigo" deve ser uma lista de textos/);
    writeFileSync(ov, JSON.stringify([]));
    assert.throws(() => cons.lerMapa(PADRAO, ov), /raiz deve ser um objeto/);
    assert.throws(() => cons.lerMapa(join(dir, 'sem-padrao.json')), /padrão não encontrado/);
  } finally { limpar(dir); }
});

test('consolidar perfil plataforma: F0 e coordenacao em Transversal/(plano); modulo e linguagem por tarefa; avisos deduplicados', () => {
  const custos = tmp();
  try {
    gravarCusto(custos, 50, [linha('P50.F0.D1', 'arquiteto'), linha('P50.F1.T1', 'extension-java'), linha('P50.F1.T1', 'revisor'), linha('P50.F1.T2', 'extension-java'), linha('P50.F1.T3', 'documentador'), linha('P50.F2.T1', 'extension-java'), linha('P50.F2.T2', 'papel-novo')], true);
    gravarCusto(custos, 52, [linha('P52.F1.T1', 'qa'), linha('P52.F1.T2', 'qa')]);
    const m = cons.consolidar(cons.lerCustos([custos]).entradas, { perfil: 'plataforma', resolver: resolverPadrao() });
    const de = (t: string, a: string) => m.dados.filter((r) => r.tarefa === t && r.agente === a).map((r) => `${r.linguagem}/${r.modulo}`);
    assert.deepEqual(de('P50.F0.D1', 'arquiteto'), ['Transversal/(P50)']);
    assert.deepEqual(de('(coordenação)', 'Coordenação'), ['Transversal/(P50)']);
    assert.deepEqual(de('P50.F1.T1', 'extension-java'), ['Java/audit']);
    assert.deepEqual(de('P50.F1.T1', 'revisor'), ['Transversal/audit']);
    assert.deepEqual(de('P50.F1.T2', 'extension-java'), ['Java/audit'], 'Custo-de');
    assert.deepEqual(de('P50.F1.T3', 'documentador'), ['Transversal/KB/Toolkit']);
    assert.deepEqual(de('P50.F2.T1', 'extension-java'), ['Java/(sem módulo)']);
    assert.deepEqual(de('P50.F2.T2', 'papel-novo'), ['Transversal/(sem módulo)']);
    assert.deepEqual(de('P52.F1.T1', 'qa'), ['Transversal/(sem módulo)']);
    const avisos = m.avisos.filter((a) => /^plano P52/.test(a));
    assert.equal(avisos.length, 1, 'o aviso de plano inexistente aparece uma vez so');
    assert.ok(m.avisos.some((a) => a.startsWith('P50.F2.T1:')));
    assert.ok(m.avisos.some((a) => a.startsWith('papel "papel-novo"')));
    assert.equal(m.avisos.some((a) => /sem mapa-custo/.test(a)), false, 'com resolvedor nao vale o aviso do resolvedor padrao');
    assert.deepEqual([...m.avisos], [...m.avisos].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), 'avisos em ordem estavel');
    const topos = m.resumo.filter((n) => n.nivel === 0).map((n) => n.rotulo);
    assert.deepEqual(topos, ['Java', 'Transversal']);
    // determinismo: a mesma entrada, o mesmo modelo
    const m2 = cons.consolidar(cons.lerCustos([custos]).entradas, { perfil: 'plataforma', resolver: resolverPadrao() });
    assert.deepEqual(m2, m);
  } finally { limpar(custos); }
});

test('seedgrid-ai custo consolidar --perfil plataforma: usa --planos e o override de .ai/local; xlsx identico em duas execucoes', async () => {
  const proj = tmp();
  const log = console.log; const err = console.error;
  const saidas: string[] = [];
  console.log = (...a: unknown[]) => { saidas.push(a.join(' ')); }; console.error = (...a: unknown[]) => { saidas.push(a.join(' ')); };
  try {
    const custos = join(proj, 'custos'); mkdirSync(custos);
    gravarCusto(custos, 50, [linha('P50.F1.T1', 'extension-java'), linha('P50.F1.T3', 'documentador')]);
    gravarCusto(custos, 51, [linha('P51.F1.T1', 'front-componentes')]);
    cpSync(PLANOS, join(proj, 'planos'), { recursive: true });
    const base = ['custo', 'consolidar', '--project', proj, '--perfil', 'plataforma', '--custos', custos, '--planos', join(proj, 'planos')];
    const a = join(proj, 'a.xlsx'); const b = join(proj, 'b.xlsx');
    assert.equal(await cliMain([...base, '--saida', a]), 0);
    assert.match(saidas.join('\n'), /2 plano\(s\) e \d+ tarefa\(s\) lidos para inferir módulo e linguagem/);
    assert.equal(await cliMain([...base, '--saida', b]), 0);
    assert.ok(readFileSync(a).equals(readFileSync(b)), 'regeracao idempotente, byte a byte');
    const dados = lerXlsx(readFileSync(a)).abas.find((x) => x.nome === 'Dados')!;
    const lin = (n: number): unknown[] => dados.linha(n);
    const col = (n: number) => `${String(lin(n)[1])}/${String(lin(n)[0])}/${String(lin(n)[5])}`;
    assert.deepEqual([2, 3, 4].map(col).sort(), ['Java/audit/extension-java', 'React/seedgrid-fe-components/front-componentes', 'Transversal/KB/Toolkit/documentador']);
    // override local troca a linguagem de um papel
    mkdirSync(join(proj, '.ai', 'local'), { recursive: true });
    writeFileSync(join(proj, '.ai', 'local', 'mapa-custo.json'), JSON.stringify({ linguagemPorPapel: { 'extension-java': 'Kotlin' } }));
    assert.equal(await cliMain([...base, '--saida', a]), 0);
    const dados2 = lerXlsx(readFileSync(a)).abas.find((x) => x.nome === 'Dados')!;
    assert.ok([2, 3, 4].map((n) => String(dados2.linha(n)[1])).includes('Kotlin'));
    // override quebrado: erro (1), sem gravar por cima
    const antes = readFileSync(a);
    writeFileSync(join(proj, '.ai', 'local', 'mapa-custo.json'), '{ quebrado');
    assert.equal(await cliMain([...base, '--saida', a]), 1);
    assert.ok(readFileSync(a).equals(antes));
    assert.match(saidas.join('\n'), /mapa-custo\.json ilegível/);
  } finally { console.log = log; console.error = err; limpar(proj); }
});

test('perfil host nao usa a inferencia: --planos e so avisado e o mapa quebrado nao atrapalha', async () => {
  const proj = tmp();
  const log = console.log; const err = console.error;
  const saidas: string[] = [];
  console.log = (...a: unknown[]) => { saidas.push(a.join(' ')); }; console.error = () => {};
  try {
    const custos = join(proj, 'custos'); mkdirSync(custos);
    gravarCusto(custos, 50, [linha('P50.F1.T1', 'backend-java')]);
    mkdirSync(join(proj, '.ai', 'local'), { recursive: true });
    writeFileSync(join(proj, '.ai', 'local', 'mapa-custo.json'), '{ quebrado');
    assert.equal(await cliMain(['custo', 'consolidar', '--project', proj, '--custos', custos, '--planos', PLANOS, '--produto', 'p', '--saida', join(proj, 'h.xlsx')]), 0);
    assert.match(saidas.join('\n'), /perfil host agrupa por produto e não usa --planos/);
  } finally { console.log = log; console.error = err; limpar(proj); }
});

test('agrupador so da modulo se o proximo segmento for seedgrid-*; prefixo de nome sozinho nao e modulo', () => {
  const m = mapaPadrao();
  for (const c of ['rust/src/x.rs', 'rust/Cargo.toml', 'java/examples/a', 'java', 'front/next-projects/x', 'java/seedgrid-quarkus-ext-', 'seedgrid-quarkus-ext-', 'seedgrid-quarkus-lib-']) assert.equal(cons.moduloDoCaminho(c, m), null, c);
  assert.equal(cons.moduloDoCaminho('rust/seedgrid-rust-crate-cities/src', m), 'cities');
  assert.equal(cons.moduloDoCaminho('java/seedgrid-quarkus-ext-a', m), 'a');
  assert.equal(cons.moduloDoCaminho('seedgrid-products/seedgrid-cities/x', m), 'seedgrid-cities');
  // `modulos` ainda alcanca o que o agrupador recusa
  assert.equal(cons.moduloDoCaminho('rust/src/x', { ...m, modulos: { 'rust/src': 'nucleo' } }), 'nucleo');
});

test('Custo-de invalido (so o prefixo) ou escreve em rust/src: "(sem módulo)" com aviso', () => {
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'P60-2026-12-01-x.md'), [
      '## Fase 1 X', '',
      '- [ ] **P60.F1.T1 A** (`depende-de`: nada; `escreve`: java/seedgrid-quarkus-ext-audit/pom.xml)', '  - Custo-de: seedgrid-quarkus-ext-',
      '- [ ] **P60.F1.T2 B** (`depende-de`: nada; `escreve`: `rust/src/x.rs`)',
      '- [ ] **P60.F1.T3 C** (`depende-de`: nada; `escreve`: java/seedgrid-quarkus-ext-audit/pom.xml)', '  - Custo-de: audit', ''].join('\n'));
    const r = resolverPadrao([dir]);
    const a = res(r, 'P60.F1.T1', 'extension-java');
    assert.equal(a.modulo, '(sem módulo)');
    assert.match(a.avisos[0]!, /Custo-de "seedgrid-quarkus-ext-" não é um módulo válido/);
    const b = res(r, 'P60.F1.T2', 'extension-java');
    assert.equal(b.modulo, '(sem módulo)');
    assert.match(b.avisos[0]!, /nenhum caminho do escreve casa/);
    assert.equal(res(r, 'P60.F1.T3', 'extension-java').modulo, 'audit', 'Custo-de simples vale como esta');
  } finally { limpar(dir); }
});

test('caminho absoluto Windows: vale a partir do primeiro segmento seedgrid-*; sem ele, nao casa', () => {
  const m = mapaPadrao();
  assert.equal(cons.moduloDoCaminho('D:\\x\\seedgrid-ia\\a.md', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('D:/x/seedgrid-ia/a.md', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('d:/x/y/java/seedgrid-quarkus-ext-audit/pom.xml', m), 'audit', 'o primeiro segmento seedgrid-* e o repositorio; java/ antes dele e ignorado');
  assert.equal(cons.moduloDoCaminho('D:/x/seedgrid-quarkus-ext-audit/pom.xml', m), 'audit');
  assert.equal(cons.moduloDoCaminho('/home/u/seedgrid-platform-work/a.md', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('D:/tmp/wt-papel-toolkit', m), null);
  assert.equal(cons.moduloDoCaminho('D:\\tmp\\sem-repo\\a.md', m), null);
  assert.deepEqual(cons.caminhosDoEscreve('`D:\\x\\seedgrid-ia\\a.md`'), ['D:/x/seedgrid-ia/a.md']);
});

test('override de lista SUBSTITUI a lista inteira (documentado no mapa)', () => {
  const dir = tmp();
  try {
    const ov = join(dir, 'o.json');
    writeFileSync(ov, JSON.stringify({ agrupadores: ['java'] }));
    const m = cons.lerMapa(PADRAO, ov);
    assert.deepEqual(m.agrupadores, ['java']);
    assert.equal(cons.moduloDoCaminho('rust/seedgrid-rust-crate-cities/src', m), null, 'rust saiu da lista');
    assert.match(readFileSync(PADRAO, 'utf8'), /SUBSTITUEM/);
    assert.match(readFileSync(join(SKILL, 'scripts', 'consolidar.mjs'), 'utf8'), /SUBSTITUEM a lista inteira/);
  } finally { limpar(dir); }
});

test('repositorio seedgrid-* seguido de agrupador: a regra do agrupador manda (absoluto e relativo, / e \\)', () => {
  const m = mapaPadrao();
  for (const sep of ['/', '\\']) {
    const j = (...x: string[]) => x.join(sep);
    assert.equal(cons.moduloDoCaminho(`D:${sep}x${sep}` + j('seedgrid-platform', 'java', 'seedgrid-quarkus-ext-audit', 'pom.xml'), m), 'audit', `absoluto ${sep}`);
    assert.equal(cons.moduloDoCaminho(`D:${sep}x${sep}` + j('seedgrid-platform', 'java', 'examples', 'a.md'), m), null, `absoluto sem repositorio ${sep}`);
    assert.equal(cons.moduloDoCaminho(`D:${sep}x${sep}` + j('seedgrid-platform', 'README.md'), m), 'seedgrid-platform', `absoluto sem agrupador ${sep}`);
    assert.equal(cons.moduloDoCaminho(j('seedgrid-platform', 'java', 'seedgrid-quarkus-ext-audit', 'pom.xml'), m), 'audit', `relativo ${sep}`);
  }
  assert.equal(cons.moduloDoCaminho('seedgrid-platform/rust/seedgrid-rust-crate-cities/src', m), 'cities');
  assert.equal(cons.moduloDoCaminho('seedgrid-platform/java/examples/a', m), null);
  assert.equal(cons.moduloDoCaminho('seedgrid-products/seedgrid-cities/x', m), 'seedgrid-cities', 'o proprio agrupador nao e repositorio');
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'P61-2026-12-01-x.md'), '## Fase 1 X\n\n- [ ] **P61.F1.T1 A** (`depende-de`: nada; `escreve`: `D:/x/seedgrid-platform/java/examples/a.md`)\n');
    const x = res(resolverPadrao([dir]), 'P61.F1.T1', 'extension-java');
    assert.equal(x.modulo, '(sem módulo)');
    assert.match(x.avisos[0]!, /nenhum caminho do escreve casa/);
  } finally { limpar(dir); }
});

test('modulos aninhados: vence o prefixo mais longo; docsX/a nao casa o prefixo docs', () => {
  const m = { ...mapaPadrao(), modulos: { a: 'A', 'a/docs': 'ADocs', docs: 'D' } };
  assert.equal(cons.moduloDoCaminho('a/docs/x.md', m), 'ADocs');
  assert.equal(cons.moduloDoCaminho('a/docs', m), 'ADocs');
  assert.equal(cons.moduloDoCaminho('a/x.md', m), 'A');
  assert.equal(cons.moduloDoCaminho('a/docsX/y', m), 'A', 'a/docsX nao casa a/docs; cai em a');
  assert.equal(cons.moduloDoCaminho('docsX/a', m), null, 'docsX/a nao casa docs');
  assert.equal(cons.moduloDoCaminho('docs/a', m), 'D');
});

test('escreve relativo seedgridKB/ e seedgridKB-dev/ (sem seedgrid-ia/ na frente) e KB/Toolkit com o mapa padrao', () => {
  const m = mapaPadrao();
  assert.equal(cons.moduloDoCaminho('seedgridKB/SeedGrid/Toolkit/skills/sg-custo/SKILL.md', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('seedgridKB-dev/SeedGrid/Dev/Visao-geral.md', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('seedgridKB/SeedGrid', m), 'KB/Toolkit');
  assert.equal(cons.moduloDoCaminho('seedgridKBx/SeedGrid/a.md', m), null, 'prefixo parecido nao casa');
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'P62-2026-12-01-x.md'), '## Fase 1 X\n\n- [ ] **P62.F1.T1 A** (`depende-de`: nada; `escreve`: `seedgridKB/SeedGrid/Toolkit/a.md`)\n- [ ] **P62.F1.T2 B** (`depende-de`: nada; `escreve`: `seedgridKB-dev/SeedGrid/Dev/b.md`)\n');
    const r = resolverPadrao([dir]);
    assert.deepEqual(res(r, 'P62.F1.T1', 'documentador'), { linguagem: 'Transversal', modulo: 'KB/Toolkit', avisos: [] });
    assert.deepEqual(res(r, 'P62.F1.T2', 'documentador'), { linguagem: 'Transversal', modulo: 'KB/Toolkit', avisos: [] });
  } finally { limpar(dir); }
});
