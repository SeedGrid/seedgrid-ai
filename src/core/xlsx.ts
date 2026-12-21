// Escritor mínimo de .xlsx (OOXML) sem dependências: só node:zlib e node:buffer. Gera o que a planilha de custos precisa:
// abas com texto (sharedStrings), números, fórmulas com resultado, agrupamento de linhas (outlineLevel), painel congelado,
// larguras, estilos simples (negrito, inteiro, valor, recuo) e uma Tabela nomeada por aba.
// Determinístico: mesma entrada, mesmo Buffer, em qualquer versão do Node (as entradas do zip são `store`, sem compressão,
// então não dependem da versão do zlib). O zip tem data DOS fixa (1980-01-01 00:00), ordem fixa das entradas, sem entradas
// de diretório e sem relógio (as datas dos docProps vêm da entrada). Nada de dados pessoais: o autor é fixo.
import { Buffer } from 'node:buffer';

export type Valor = string | number | { f: string; r: number } | null;
export interface Estilo {
  negrito?: boolean;
  fmt?: 'inteiro' | 'valor';
  recuo?: number;
}
export interface Celula {
  v: Valor;
  e?: Estilo;
}
export interface Linha {
  /** Índice 0 = coluna A. */
  c: (Celula | null | undefined)[];
  /** Nível de agrupamento (0 = nenhum). */
  outline?: number;
}
export interface TabelaX {
  nome: string;
  /** Linha 1 da aba, a partir da coluna A; os nomes têm de ser iguais ao texto das células do cabeçalho. */
  colunas: string[];
  /** Quantidade de linhas de dados, abaixo do cabeçalho. */
  linhasDeDados: number;
}
export interface Aba {
  nome: string;
  /** Índice 0 = linha 1; null = linha vazia. */
  linhas: (Linha | null)[];
  larguras?: number[];
  congelarPrimeiraLinha?: boolean;
  tabela?: TabelaX;
}
export interface Pasta {
  abas: Aba[];
  /** AAAA-MM-DD (da maior data das fontes); entra em docProps. */
  data: string;
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CABECALHO = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Escapa texto/atributo de XML e remove os caracteres de controle que o XML 1.0 não admite. */
export function xmlEscape(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Letra(s) da coluna: 1 = A, 27 = AA. */
export function colunaExcel(n: number): string {
  let s = '';
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (o do zip). */
export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = (TABELA_CRC[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Zip com entradas `store` (método 0, sem compressão), data DOS 1980-01-01 00:00, na ordem recebida, sem diretórios. */
export function criarZip(entradas: { nome: string; dados: Buffer }[]): Buffer {
  const DATA_DOS = 0x0021; // 1980-01-01
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const comprimido = e.dados; // store: tamanho comprimido = tamanho original
    const crc = crc32(e.dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(10, 4); // versão necessária (1.0: store)
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(0, 8); // método 0: store
    local.writeUInt16LE(0, 10); // hora
    local.writeUInt16LE(DATA_DOS, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(e.dados.length, 22);
    local.writeUInt16LE(nome.length, 26);
    local.writeUInt16LE(0, 28);
    locais.push(local, nome, comprimido);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // versão de criação (MS-DOS)
    central.writeUInt16LE(10, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DATA_DOS, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(e.dados.length, 24);
    central.writeUInt16LE(nome.length, 28);
    // extra, comentário, disco, atributos internos e externos: zeros
    central.writeUInt32LE(deslocamento, 42);
    centrais.push(central, nome);
    deslocamento += 30 + nome.length + comprimido.length;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8);
  fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(dir.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, dir, fim]);
}

/** Registro de estilos: o índice de cada combinação é dado pela ordem do primeiro uso (determinístico). */
class Estilos {
  private lista: { negrito: boolean; fmt: string; recuo: number }[] = [];
  private mapa = new Map<string, number>();
  indice(e: Estilo | undefined): number {
    const n = { negrito: Boolean(e?.negrito), fmt: e?.fmt ?? '', recuo: e?.recuo ?? 0 };
    if (!n.negrito && !n.fmt && n.recuo === 0) return 0;
    const k = `${n.negrito}|${n.fmt}|${n.recuo}`;
    let i = this.mapa.get(k);
    if (i === undefined) {
      this.lista.push(n);
      i = this.lista.length; // 0 é o estilo padrão
      this.mapa.set(k, i);
    }
    return i;
  }
  xml(): string {
    const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    for (const e of this.lista) {
      const numFmt = e.fmt === 'inteiro' ? 3 : e.fmt === 'valor' ? 4 : 0; // formatos embutidos: #,##0 e #,##0.00
      const atr = `numFmtId="${numFmt}" fontId="${e.negrito ? 1 : 0}" fillId="0" borderId="0" xfId="0"${numFmt ? ' applyNumberFormat="1"' : ''}${e.negrito ? ' applyFont="1"' : ''}`;
      xfs.push(e.recuo > 0 ? `<xf ${atr} applyAlignment="1"><alignment indent="${e.recuo}"/></xf>` : `<xf ${atr}/>`);
    }
    return `${CABECALHO}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>`;
  }
}

function numero(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`número inválido na planilha: ${n}`);
  return String(n);
}

function xmlDaAba(aba: Aba, estilos: Estilos, strings: Map<string, number>, refs: { n: number }, selecionada: boolean, temTabela: boolean): string {
  let maxCol = 1;
  let maxLinha = 1;
  let maxOutline = 0;
  const linhasXml: string[] = [];
  aba.linhas.forEach((linha, i) => {
    if (!linha) return;
    const r = i + 1;
    const cels: string[] = [];
    linha.c.forEach((cel, j) => {
      if (!cel || cel.v === null || cel.v === undefined) return;
      const ref = `${colunaExcel(j + 1)}${r}`;
      const s = estilos.indice(cel.e);
      const sAttr = s ? ` s="${s}"` : '';
      maxCol = Math.max(maxCol, j + 1);
      maxLinha = Math.max(maxLinha, r);
      if (typeof cel.v === 'string') {
        refs.n++;
        let idx = strings.get(cel.v);
        if (idx === undefined) { idx = strings.size; strings.set(cel.v, idx); }
        cels.push(`<c r="${ref}"${sAttr} t="s"><v>${idx}</v></c>`);
      } else if (typeof cel.v === 'number') {
        cels.push(`<c r="${ref}"${sAttr}><v>${numero(cel.v)}</v></c>`);
      } else {
        cels.push(`<c r="${ref}"${sAttr}><f>${xmlEscape(cel.v.f)}</f><v>${numero(cel.v.r)}</v></c>`);
      }
    });
    const nivel = linha.outline ?? 0;
    if (cels.length === 0 && nivel === 0) return;
    maxOutline = Math.max(maxOutline, nivel);
    maxLinha = Math.max(maxLinha, r);
    linhasXml.push(`<row r="${r}"${nivel > 0 ? ` outlineLevel="${nivel}"` : ''}>${cels.join('')}</row>`);
  });
  const cols = (aba.larguras ?? []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${numero(w)}" customWidth="1"/>`).join('');
  const painel = aba.congelarPrimeiraLinha ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : '';
  return `${CABECALHO}<worksheet xmlns="${NS}" xmlns:r="${NS_R}"><sheetPr><outlinePr summaryBelow="0" summaryRight="1"/></sheetPr><dimension ref="A1:${colunaExcel(maxCol)}${maxLinha}"/><sheetViews><sheetView${selecionada ? ' tabSelected="1"' : ''} workbookViewId="0">${painel}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"${maxOutline > 0 ? ` outlineLevelRow="${maxOutline}"` : ''}/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${linhasXml.join('')}</sheetData>${temTabela ? '<tableParts count="1"><tablePart r:id="rId1"/></tableParts>' : ''}</worksheet>`;
}

function xmlDaTabela(t: TabelaX, id: number): string {
  const ref = `A1:${colunaExcel(t.colunas.length)}${t.linhasDeDados + 1}`;
  const cols = t.colunas.map((c, i) => `<tableColumn id="${i + 1}" name="${xmlEscape(c)}"/>`).join('');
  return `${CABECALHO}<table xmlns="${NS}" id="${id}" name="${xmlEscape(t.nome)}" displayName="${xmlEscape(t.nome)}" ref="${ref}" headerRowCount="1" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${t.colunas.length}">${cols}</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
}

export const LIMITES = { textoCelula: 32767, linhas: 1048576, colunas: 16384 } as const;

/** Confere os limites do Excel numa aba; a mensagem diz aba, linha e coluna. Confere o número de linhas antes de varrer. */
export function validarAba(aba: Aba): void {
  const nome = aba.nome;
  if (nome.length === 0 || nome.length > 31 || /[\\/?*[\]:]/.test(nome)) throw new Error(`nome de aba inválido: "${nome}" (1 a 31 caracteres, sem \\ / ? * [ ] :)`);
  if (nome.startsWith("'") || nome.endsWith("'")) throw new Error(`nome de aba inválido: "${nome}" (não pode começar nem terminar com apóstrofo)`);
  if (aba.linhas.length > LIMITES.linhas) throw new Error(`aba "${nome}": ${aba.linhas.length} linhas passam do limite de ${LIMITES.linhas} do Excel`);
  aba.linhas.forEach((linha, i) => {
    if (!linha) return;
    if (linha.c.length > LIMITES.colunas) throw new Error(`aba "${nome}", linha ${i + 1}: ${linha.c.length} colunas passam do limite de ${LIMITES.colunas} do Excel`);
    linha.c.forEach((cel, j) => {
      if (typeof cel?.v === 'string' && cel.v.length > LIMITES.textoCelula) throw new Error(`aba "${nome}", linha ${i + 1}, coluna ${colunaExcel(j + 1)}: texto de ${cel.v.length} caracteres passa do limite de ${LIMITES.textoCelula} por célula do Excel`);
    });
  });
}

/** Monta o .xlsx (Buffer). */
export function gerarXlsx(pasta: Pasta): Buffer {
  if (pasta.abas.length === 0) throw new Error('planilha sem abas');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pasta.data)) throw new Error(`data inválida: ${pasta.data}`);
  const nomes = new Set<string>();
  for (const a of pasta.abas) {
    validarAba(a);
    if (nomes.has(a.nome.toLowerCase())) throw new Error(`nome de aba repetido: ${a.nome}`);
    nomes.add(a.nome.toLowerCase());
    if (a.tabela) {
      const cab = a.linhas[0]?.c.map((c) => (typeof c?.v === 'string' ? c.v : undefined));
      if (!cab || a.tabela.colunas.some((n, i) => cab[i] !== n) || new Set(a.tabela.colunas).size !== a.tabela.colunas.length) throw new Error(`cabeçalho da tabela ${a.tabela.nome} não bate com as células da linha 1`);
    }
  }
  const estilos = new Estilos();
  const strings = new Map<string, number>();
  const refs = { n: 0 }; // total de referências a textos (atributo count do sharedStrings)
  const sheets: string[] = [];
  const entradasTabela: { nome: string; dados: string }[] = [];
  const relsAba: { nome: string; dados: string }[] = [];
  pasta.abas.forEach((aba, i) => {
    sheets.push(xmlDaAba(aba, estilos, strings, refs, i === 0, Boolean(aba.tabela)));
    if (aba.tabela) {
      const id = entradasTabela.length + 1;
      entradasTabela.push({ nome: `xl/tables/table${id}.xml`, dados: xmlDaTabela(aba.tabela, id) });
      relsAba.push({ nome: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, dados: `${CABECALHO}<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="${REL}/table" Target="../tables/table${id}.xml"/></Relationships>` });
    }
  });
  const ordem = [...strings.keys()];
  const sst = `${CABECALHO}<sst xmlns="${NS}" count="${refs.n}" uniqueCount="${ordem.length}">${ordem.map((s) => `<si><t xml:space="preserve">${xmlEscape(s)}</t></si>`).join('')}</sst>`;
  const tipos = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    ...pasta.abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`),
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>',
    ...entradasTabela.map((t) => `<Override PartName="/${t.nome}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`),
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
  ];
  const instante = `${pasta.data}T00:00:00Z`;
  const arquivos: { nome: string; dados: string }[] = [
    { nome: '[Content_Types].xml', dados: `${CABECALHO}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${tipos.join('')}</Types>` },
    { nome: '_rels/.rels', dados: `${CABECALHO}<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { nome: 'docProps/core.xml', dados: `${CABECALHO}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>seedgrid-ai</dc:creator><cp:lastModifiedBy>seedgrid-ai</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${instante}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${instante}</dcterms:modified></cp:coreProperties>` },
    { nome: 'docProps/app.xml', dados: `${CABECALHO}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>seedgrid-ai</Application></Properties>` },
    { nome: 'xl/workbook.xml', dados: `${CABECALHO}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><workbookPr/><bookViews><workbookView/></bookViews><sheets>${pasta.abas.map((a, i) => `<sheet name="${xmlEscape(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', dados: `${CABECALHO}<Relationships xmlns="${NS_REL}">${pasta.abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${pasta.abas.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${pasta.abas.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>` },
    { nome: 'xl/styles.xml', dados: estilos.xml() },
    { nome: 'xl/sharedStrings.xml', dados: sst },
    ...sheets.map((x, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dados: x })),
    ...relsAba,
    ...entradasTabela,
  ];
  return criarZip(arquivos.map((a) => ({ nome: a.nome, dados: Buffer.from(a.dados, 'utf8') })));
}
