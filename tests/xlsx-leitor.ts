// Leitor de .xlsx SÓ para testes (P236.F8.T1): lê o zip com node:zlib (inflateRaw), confere assinaturas e CRC de cada entrada,
// confere que o XML é bem formado e expõe as células por aba. Independe do escritor de src/core/xlsx.ts.
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';

const TABELA = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); }
  return t;
})();
export const crcDe = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = (TABELA[(c ^ x) & 0xff] as number) ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export interface EntradaZip { nome: string; dados: Buffer; crc: number; metodo: number; hora: number; data: number; deslocamento: number }

/** Lê pelo diretório central; confere assinaturas, cabeçalho local e CRC. Devolve as entradas na ordem do diretório. */
export function lerZip(buf: Buffer): EntradaZip[] {
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50, 'fim de diretório');
  assert.equal(buf.readUInt16LE(eocd + 20), 0, 'sem comentário');
  const n = buf.readUInt16LE(eocd + 10);
  assert.equal(buf.readUInt16LE(eocd + 8), n);
  const tam = buf.readUInt32LE(eocd + 12);
  const ini = buf.readUInt32LE(eocd + 16);
  assert.equal(ini + tam, eocd, 'o diretório central termina onde começa o fim de diretório');
  const out: EntradaZip[] = [];
  let p = ini;
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, `diretório central, entrada ${i}`);
    const metodo = buf.readUInt16LE(p + 10); const hora = buf.readUInt16LE(p + 12); const data = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16); const comp = buf.readUInt32LE(p + 20); const real = buf.readUInt32LE(p + 24);
    const ln = buf.readUInt16LE(p + 28); const le = buf.readUInt16LE(p + 30); const lc = buf.readUInt16LE(p + 32);
    const desl = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + ln).toString('utf8');
    assert.equal(buf.readUInt32LE(desl), 0x04034b50, `cabeçalho local de ${nome}`);
    assert.equal(buf.readUInt32LE(desl + 14), crc);
    assert.equal(buf.subarray(desl + 30, desl + 30 + buf.readUInt16LE(desl + 26)).toString('utf8'), nome);
    const dadosIni = desl + 30 + buf.readUInt16LE(desl + 26) + buf.readUInt16LE(desl + 28);
    const bruto = buf.subarray(dadosIni, dadosIni + comp);
    assert.ok(metodo === 0 || metodo === 8, `método de compressão ${metodo} não suportado (só 0 store e 8 deflate)`);
    assert.equal(buf.readUInt16LE(desl + 8), metodo, `método do cabeçalho local de ${nome}`);
    if (metodo === 0) assert.equal(comp, real, `store: tamanho comprimido igual ao original em ${nome}`);
    const dados = metodo === 8 ? inflateRawSync(bruto) : Buffer.from(bruto);
    assert.equal(dados.length, real, `tamanho de ${nome}`);
    assert.equal(crcDe(dados), crc, `CRC de ${nome}`);
    out.push({ nome, dados, crc, metodo, hora, data, deslocamento: desl });
    p += 46 + ln + le + lc;
  }
  assert.equal(p, eocd);
  return out;
}

/** Verificação simples de XML bem formado: tags balanceadas, atributos entre aspas, sem "<" nem "&" soltos. */
export function bemFormado(xml: string): void {
  const sem = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const pilha: string[] = [];
  let i = 0;
  while (i < sem.length) {
    if (sem[i] === '<') {
      const f = sem.indexOf('>', i);
      assert.ok(f > i, 'tag sem fechamento');
      const tag = sem.slice(i + 1, f);
      if (tag.startsWith('/')) assert.equal(pilha.pop(), tag.slice(1).trim(), `fechamento ${tag}`);
      else {
        const m = /^([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)$/.exec(tag);
        assert.ok(m, `tag malformada: <${tag.slice(0, 60)}>`);
        if (!m![3]) pilha.push(m![1]!);
      }
      i = f + 1;
    } else {
      const j = sem.indexOf('<', i);
      const texto = sem.slice(i, j < 0 ? sem.length : j);
      assert.doesNotMatch(texto.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, ''), /&/, 'ampersand sem escape');
      assert.doesNotMatch(texto, /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, 'caractere de controle');
      i = j < 0 ? sem.length : j;
    }
  }
  assert.deepEqual(pilha, [], 'tags abertas no fim');
}

const desescapa = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const colNum = (l: string): number => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

export type ValorCelula = string | number | { formula: string; result: number } | undefined;
export interface AbaLida {
  nome: string;
  xml: string;
  outlineLevelRow: number;
  summaryBelow: boolean;
  congelada: boolean;
  larguras: number[];
  rowCount: number;
  tabela?: { nome: string; ref: string; colunas: string[]; autoFilter: string };
  cell(r: number, c: number): ValorCelula;
  estilo(r: number, c: number): number;
  outline(r: number): number;
  hasRow(r: number): boolean;
  /** Valores da linha da coluna A até a última preenchida (índice 0 = coluna A). */
  linha(r: number): ValorCelula[];
}
export interface XlsxLido { entradas: EntradaZip[]; nomes: string[]; arquivos: Map<string, string>; abas: AbaLida[]; calcCompleto: boolean; strings: string[] }

export function lerXlsx(buf: Buffer): XlsxLido {
  const entradas = lerZip(buf);
  const arquivos = new Map(entradas.map((e) => [e.nome, e.dados.toString('utf8')]));
  for (const [nome, xml] of arquivos) { try { bemFormado(xml); } catch (e) { throw new Error(`${nome}: ${(e as Error).message}`); } }
  const strings = [...(arquivos.get('xl/sharedStrings.xml') as string).matchAll(/<si><t xml:space="preserve">([\s\S]*?)<\/t><\/si>/g)].map((m) => desescapa(m[1]!));
  const wb = arquivos.get('xl/workbook.xml') as string;
  const abas: AbaLida[] = [...wb.matchAll(/<sheet name="([^"]*)" sheetId="(\d+)" r:id="rId(\d+)"\/>/g)].map((m) => {
    const xml = arquivos.get(`xl/worksheets/sheet${m[3]}.xml`) as string;
    const rows = new Map<number, { outline: number; cels: Map<number, { v: ValorCelula; s: number }> }>();
    for (const r of xml.matchAll(/<row r="(\d+)"((?: [\w:]+="[^"]*")*)>([\s\S]*?)<\/row>/g)) {
      const ol = /outlineLevel="(\d+)"/.exec(r[2]!);
      const cels = new Map<number, { v: ValorCelula; s: number }>();
      for (const c of r[3]!.matchAll(/<c r="([A-Z]+)(\d+)"((?: [\w:]+="[^"]*")*)>([\s\S]*?)<\/c>/g)) {
        assert.equal(Number(c[2]), Number(r[1]), 'célula na linha certa');
        const t = /t="(\w+)"/.exec(c[3]!)?.[1]; const s = Number(/ s="(\d+)"/.exec(c[3]!)?.[1] ?? 0);
        const f = /<f>([\s\S]*?)<\/f>/.exec(c[4]!)?.[1]; const v = /<v>([\s\S]*?)<\/v>/.exec(c[4]!)?.[1];
        let valor: ValorCelula;
        if (f !== undefined) valor = { formula: desescapa(f), result: Number(v) };
        else if (t === 's') valor = strings[Number(v)];
        else valor = Number(v);
        cels.set(colNum(c[1]!), { v: valor, s });
      }
      rows.set(Number(r[1]), { outline: ol ? Number(ol[1]) : 0, cels });
    }
    let tabela: AbaLida['tabela'];
    const rels = arquivos.get(`xl/worksheets/_rels/sheet${m[3]}.xml.rels`);
    if (rels) {
      const alvo = /Target="\.\.\/(tables\/table\d+\.xml)"/.exec(rels)![1]!;
      const t = arquivos.get(`xl/${alvo}`)!;
      tabela = { nome: /name="([^"]*)"/.exec(t)![1]!, ref: /ref="([^"]*)"/.exec(t)![1]!, autoFilter: /<autoFilter ref="([^"]*)"/.exec(t)![1]!, colunas: [...t.matchAll(/<tableColumn id="\d+" name="([^"]*)"\/>/g)].map((x) => desescapa(x[1]!)) };
    }
    const maxLinha = Math.max(0, ...rows.keys());
    return {
      nome: desescapa(m[1]!), xml,
      outlineLevelRow: Number(/outlineLevelRow="(\d+)"/.exec(xml)?.[1] ?? 0),
      summaryBelow: !/summaryBelow="0"/.test(xml),
      congelada: /state="frozen"/.test(xml),
      larguras: [...xml.matchAll(/<col min="\d+" max="\d+" width="([\d.]+)"/g)].map((x) => Number(x[1])),
      rowCount: maxLinha, tabela,
      cell: (r, c) => rows.get(r)?.cels.get(c)?.v,
      estilo: (r, c) => rows.get(r)?.cels.get(c)?.s ?? 0,
      outline: (r) => rows.get(r)?.outline ?? 0,
      hasRow: (r) => rows.has(r),
      linha: (r) => { const cs = rows.get(r)?.cels; if (!cs) return []; const mx = Math.max(...cs.keys()); return Array.from({ length: mx }, (_, i) => cs.get(i + 1)?.v); },
    };
  });
  return { entradas, nomes: entradas.map((e) => e.nome), arquivos, abas, calcCompleto: /fullCalcOnLoad="1"/.test(wb), strings };
}
