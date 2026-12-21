// P236.F8.T1: escritor de .xlsx sem dependencias (src/core/xlsx.ts). Le de volta com o leitor de teste (tests/xlsx-leitor.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { crc32, criarZip, gerarXlsx, validarAba, xmlEscape, colunaExcel, LIMITES, type Aba, type Linha, type Pasta } from '../src/core/xlsx.js';
import { bemFormado, lerXlsx, lerZip } from './xlsx-leitor.js';

const pasta = (): Pasta => ({
  data: '2026-12-11',
  abas: [
    { nome: 'Resumo', congelarPrimeiraLinha: true, larguras: [30, 12], linhas: [
      { c: [{ v: 'Item', e: { negrito: true } }, { v: 'Valor', e: { negrito: true } }] },
      { c: [{ v: 'Total' }, { v: { f: 'SUBTOTAL(9,B3:B4)', r: 3 }, e: { fmt: 'valor', negrito: true } }], outline: 0 },
      { c: [{ v: 'filho 1', e: { recuo: 1 } }, { v: 1.25, e: { fmt: 'valor' } }], outline: 1 },
      { c: [{ v: 'filho 2', e: { recuo: 2 } }, { v: 1.75, e: { fmt: 'valor' } }], outline: 2 },
    ] },
    { nome: 'Dados', linhas: [
      { c: [{ v: 'A' }, { v: 'B' }] },
      { c: [{ v: 'x' }, { v: 10, e: { fmt: 'inteiro' } }] },
      { c: [{ v: 'y' }, { v: null }] },
    ], tabela: { nome: 'Custos', colunas: ['A', 'B'], linhasDeDados: 2 } },
  ],
});

test('crc32 e colunaExcel: valores de referencia', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(crc32(Buffer.alloc(0)), 0);
  assert.deepEqual([1, 26, 27, 52, 53, 702, 703].map(colunaExcel), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});

test('zip valido: assinaturas, CRC de cada entrada, ordem fixa, sem diretorios, data DOS 1980-01-01 00:00', () => {
  const buf = gerarXlsx(pasta());
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const es = lerZip(buf); // confere EOCD, diretorio central, cabecalhos locais, tamanhos e CRC
  assert.deepEqual(es.map((e) => e.nome), [
    '[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'docProps/app.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/_rels/sheet2.xml.rels', 'xl/tables/table1.xml',
  ]);
  for (const e of es) {
    assert.ok(!e.nome.endsWith('/'), 'sem entrada de diretorio');
    assert.equal(e.metodo, 0, 'store');
    assert.equal(e.dados.length, buf.readUInt32LE(e.deslocamento + 18), 'tamanho comprimido = original');
    assert.equal(buf.readUInt16LE(e.deslocamento + 4), 10, 'versao necessaria 1.0');
    assert.equal(e.hora, 0);
    assert.equal(e.data, 0x21);
  }
  // o leitor de teste detecta CRC adulterado
  const ruim = Buffer.from(buf);
  const ini = es[0]!.deslocamento;
  ruim.writeUInt32LE((es[0]!.crc ^ 1) >>> 0, ini + 14);
  assert.throws(() => lerZip(ruim));
});

test('XML bem formado em todas as partes e conteudo lido de volta celula por celula', () => {
  const x = lerXlsx(gerarXlsx(pasta())); // lerXlsx ja valida o XML de cada entrada
  assert.deepEqual(x.abas.map((a) => a.nome), ['Resumo', 'Dados']);
  assert.equal(x.calcCompleto, true);
  const r = x.abas[0]!;
  assert.equal(r.summaryBelow, false);
  assert.equal(r.congelada, true);
  assert.equal(r.outlineLevelRow, 2, 'o maior nivel realmente usado');
  assert.doesNotMatch(r.xml, /collapsed/);
  assert.deepEqual(r.larguras, [30, 12]);
  assert.deepEqual(r.linha(1), ['Item', 'Valor']);
  assert.deepEqual(r.cell(2, 2), { formula: 'SUBTOTAL(9,B3:B4)', result: 3 });
  assert.equal(r.cell(3, 2), 1.25);
  assert.deepEqual([2, 3, 4].map((n) => r.outline(n)), [0, 1, 2]);
  assert.notEqual(r.estilo(2, 2), 0);
  assert.equal(r.estilo(1, 1), r.estilo(1, 2));
  const d = x.abas[1]!;
  assert.equal(d.outlineLevelRow, 0);
  assert.equal(d.cell(3, 2), undefined, 'valor nulo nao grava celula');
  assert.deepEqual(d.tabela, { nome: 'Custos', ref: 'A1:B3', autoFilter: 'A1:B3', colunas: ['A', 'B'] });
  // textos repetidos viram uma entrada so de sharedStrings
  assert.equal(new Set(x.strings).size, x.strings.length);
  // data derivada da entrada, sem relogio
  assert.match(x.arquivos.get('docProps/core.xml')!, /<dcterms:created xsi:type="dcterms:W3CDTF">2026-12-11T00:00:00Z</);
  assert.match(x.arquivos.get('xl/workbook.xml')!, /<calcPr calcId="191029" fullCalcOnLoad="1"\/>/);
});

test('determinismo byte a byte: a mesma entrada gera o mesmo Buffer, mesmo com o tempo passando', async () => {
  const a = gerarXlsx(pasta());
  await new Promise((r) => setTimeout(r, 1100));
  const b = gerarXlsx(pasta());
  assert.ok(a.equals(b));
  const c = gerarXlsx({ ...pasta(), data: '2026-12-12' });
  assert.ok(!a.equals(c), 'a data de entrada muda so os docProps');
  assert.equal(lerXlsx(c).abas.length, 2);
});

test('escape de XML: texto, formula, nome de aba e coluna da tabela; controles removidos', () => {
  assert.equal(xmlEscape('a<b>&"c\'\u0001\u0008d\te\nf'), 'a&lt;b&gt;&amp;&quot;c&apos;d\te\nf');
  const p: Pasta = { data: '2026-01-01', abas: [{ nome: 'R&D <1>', linhas: [
    { c: [{ v: 'Tab<1>' }, { v: 'Col & 2' }] },
    { c: [{ v: 'T<&>"\'' }, { v: 'x\u0001y\u000Bz' }, { v: { f: 'IF(1<2,"a&b",0)', r: 0 } }] },
  ], tabela: { nome: 'T', colunas: ['Tab<1>', 'Col & 2'], linhasDeDados: 1 } }] };
  const x = lerXlsx(gerarXlsx(p));
  const a = x.abas[0]!;
  assert.equal(a.nome, 'R&D <1>');
  assert.equal(a.cell(2, 1), 'T<&>"\'');
  assert.equal(a.cell(2, 2), 'xyz');
  assert.deepEqual(a.cell(2, 3), { formula: 'IF(1<2,"a&b",0)', result: 0 });
  assert.deepEqual(a.tabela!.colunas, ['Tab<1>', 'Col & 2']);
  assert.doesNotMatch(a.xml, /<f>[^<]*<2/);
  assert.throws(() => bemFormado('<a>x & y</a>'));
  assert.throws(() => bemFormado('<a><b></a>'));
});

test('tabela: colunas iguais ao cabecalho; cabecalho divergente, repetido, aba repetida ou data invalida sao recusados', () => {
  const p = pasta();
  assert.throws(() => gerarXlsx({ ...p, abas: [{ ...p.abas[1]!, tabela: { nome: 'Custos', colunas: ['A', 'Z'], linhasDeDados: 2 } }] }), /cabeçalho da tabela/);
  assert.throws(() => gerarXlsx({ ...p, abas: [{ nome: 'D', linhas: [{ c: [{ v: 'A' }, { v: 'A' }] }], tabela: { nome: 'T', colunas: ['A', 'A'], linhasDeDados: 0 } }] }), /cabeçalho da tabela/);
  assert.throws(() => gerarXlsx({ ...p, abas: [p.abas[0]!, { ...p.abas[0]! }] }), /repetido/);
  assert.throws(() => gerarXlsx({ ...p, abas: [{ nome: 'a/b', linhas: [] }] }), /inválido/);
  assert.throws(() => gerarXlsx({ ...p, data: 'ontem' }), /data inválida/);
  assert.throws(() => gerarXlsx({ ...p, abas: [{ nome: 'N', linhas: [{ c: [{ v: Number.NaN }] }] }] }), /número inválido/);
});

test('criarZip sozinho: entradas vazias e nomes com acento voltam intactos', () => {
  const es = lerZip(criarZip([{ nome: 'a.txt', dados: Buffer.alloc(0) }, { nome: 'ç/ã.txt', dados: Buffer.from('olá mundo '.repeat(50)) }]));
  assert.deepEqual(es.map((e) => [e.nome, e.dados.length]), [['a.txt', 0], ['ç/ã.txt', 0]].map(([n, l]) => [n, n === 'a.txt' ? 0 : Buffer.byteLength('olá mundo '.repeat(50))]));
});

/** Zip de uma entrada montado a mao, com o metodo e os bytes dados (para provar o leitor de teste). */
function zipAMao(nome: string, original: Buffer, metodo: number, bytes: Buffer, tamanhoOriginal = original.length): Buffer {
  const n = Buffer.from(nome);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(metodo, 8); local.writeUInt16LE(0x0021, 12);
  local.writeUInt32LE(crc32(original), 14); local.writeUInt32LE(bytes.length, 18); local.writeUInt32LE(tamanhoOriginal, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(metodo, 10); central.writeUInt16LE(0x0021, 14);
  central.writeUInt32LE(crc32(original), 16); central.writeUInt32LE(bytes.length, 20); central.writeUInt32LE(tamanhoOriginal, 24); central.writeUInt16LE(n.length, 28);
  const fim = Buffer.alloc(22); fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(1, 8); fim.writeUInt16LE(1, 10); fim.writeUInt32LE(46 + n.length, 12); fim.writeUInt32LE(30 + n.length + bytes.length, 16);
  return Buffer.concat([local, n, bytes, central, n, fim]);
}

test('leitor de teste le store (0) e deflate (8) e recusa outros metodos; metodo que nao bate com os dados falha', () => {
  const texto = Buffer.from('seedgrid custo '.repeat(40));
  assert.deepEqual(lerZip(zipAMao('s.txt', texto, 0, texto)).map((e) => [e.nome, e.metodo, e.dados.equals(texto)]), [['s.txt', 0, true]]);
  assert.deepEqual(lerZip(zipAMao('d.txt', texto, 8, deflateRawSync(texto))).map((e) => [e.nome, e.metodo, e.dados.equals(texto)]), [['d.txt', 8, true]]);
  assert.throws(() => lerZip(zipAMao('x.txt', texto, 12, texto)), /não suportado/);
  // marcado 8 com bytes store, e marcado 0 com bytes deflate
  assert.throws(() => lerZip(zipAMao('a.txt', texto, 8, texto)));
  assert.throws(() => lerZip(zipAMao('b.txt', texto, 0, deflateRawSync(texto))));
});

const umaCelula = (v: string): Pasta => ({ data: '2026-01-01', abas: [{ nome: 'A', linhas: [null, { c: [null, { v }] }] }] });

test('limites do Excel: texto de celula (32767 passa, 32768 falha com aba, linha e coluna)', () => {
  assert.equal(LIMITES.textoCelula, 32767);
  assert.equal(lerXlsx(gerarXlsx(umaCelula('x'.repeat(32767)))).abas[0]!.cell(2, 2), 'x'.repeat(32767));
  assert.throws(() => gerarXlsx(umaCelula('x'.repeat(32768))), /aba "A", linha 2, coluna B: texto de 32768 caracteres passa do limite de 32767/);
});

test('limites do Excel: nome de aba com apostrofo no comeco ou no fim falha; no meio passa', () => {
  const com = (nome: string): Pasta => ({ data: '2026-01-01', abas: [{ nome, linhas: [] }] });
  assert.throws(() => gerarXlsx(com("'x")), /apóstrofo/);
  assert.throws(() => gerarXlsx(com("x'")), /apóstrofo/);
  assert.equal(lerXlsx(gerarXlsx(com("x'y"))).abas[0]!.nome, "x'y");
});

test('limites do Excel: linhas e colunas validados sem alocar um milhao de celulas', () => {
  // objeto simulado: so o tamanho conta; validarAba confere o numero de linhas antes de varrer
  const simulada = (n: number): Aba => ({ nome: 'S', linhas: { length: n, forEach: () => { throw new Error('nao deveria varrer'); } } as unknown as Aba['linhas'] });
  assert.equal(LIMITES.linhas, 1048576);
  assert.throws(() => validarAba(simulada(1048577)), /aba "S": 1048577 linhas passam do limite de 1048576/);
  assert.throws(() => validarAba(simulada(1048576)), /nao deveria varrer/); // no limite, passa da checagem de tamanho e segue para a varredura
  const largura = (n: number): Aba => ({ nome: 'L', linhas: [{ c: { length: n, forEach: () => {} } as unknown as Linha['c'] }] });
  assert.equal(LIMITES.colunas, 16384);
  assert.doesNotThrow(() => validarAba(largura(16384)));
  assert.throws(() => validarAba(largura(16385)), /aba "L", linha 1: 16385 colunas passam do limite de 16384/);
});

test('sharedStrings: count e o total de referencias; uniqueCount e o numero de <si>', () => {
  const p: Pasta = { data: '2026-01-01', abas: [
    { nome: 'A', linhas: [{ c: [{ v: 'x' }, { v: 'y' }, { v: 'x' }] }, { c: [{ v: 'x' }, { v: 1 }] }] },
    { nome: 'B', linhas: [{ c: [{ v: 'y' }, { v: 'z' }] }] },
  ] };
  const sst = lerXlsx(gerarXlsx(p)).arquivos.get('xl/sharedStrings.xml')!;
  assert.match(sst, /<sst [^>]*count="6" uniqueCount="3"/); // referencias: x,y,x,x,y,z = 6; unicos: x,y,z = 3
  assert.equal((sst.match(/<si>/g) ?? []).length, 3);
});
