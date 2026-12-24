import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundledContentDir, resolveProject } from '../core/env.js';
import { colunaExcel, gerarXlsx, type Aba, type Celula, type Estilo, type Linha, type Pasta, type Valor } from '../core/xlsx.js';
import { ToolkitError } from '../core/types.js';
import { EXIT_OK, type CommandOptions, type CommandResult } from './common.js';

/** Opções do `custo consolidar` (o subcomando vem em `scope`, como no `review`). */
export interface CustoOptions extends CommandOptions {
  custos?: string[];
  planos?: string[];
  perfil?: string;
  produto?: string;
  saida?: string;
}

interface Grupo {
  tokens: { entrada: number; saida: number; cache_lido: number; cache_criado: number };
  valores: Record<string, number>;
  parcial: boolean;
}
interface NoResumo extends Grupo {
  nivel: number;
  tipo: string;
  rotulo: string;
  folha: boolean;
}
interface LinhaDados {
  modulo: string;
  linguagem: string;
  plano: number | null;
  fase: string;
  tarefa: string;
  agente: string;
  modelo: string;
  ferramenta: string;
  entrada: number;
  saida: number;
  cache_lido: number;
  cache_criado: number;
  valor: number | null;
  moeda: string;
  data: string;
}
/** Modelo devolvido por `consolidar()` de consolidar.mjs (a planilha só o desenha). */
export interface ModeloCusto {
  perfil: string;
  produto: string;
  niveis: string[];
  moedas: string[];
  colunasDados: string[];
  dados: LinhaDados[];
  resumo: NoResumo[];
  total: Grupo;
  /** Coordenação geral (D3): fora do total e da árvore; a planilha a mostra à parte. */
  geral?: { linhas: LinhaDados[]; grupo: Grupo; plano: number; data: string } | null;
  matriz: { agentes: string[]; colunas: string[]; valor: Record<string, Record<string, Record<string, number>>>; saida: Record<string, Record<string, number>> };
  fontes: { plano: number; fase: string | null; data: string; arquivo: string }[];
  avisos: string[];
}
interface PlanosLidos {
  tarefas: Map<string, unknown>;
  planos: Set<number>;
  avisos: string[];
}
interface ModuloConsolidar {
  PERFIS: string[];
  lerCustos(pastas: string[]): { entradas: unknown[]; avisos: string[] };
  lerMapa(padrao: string, override?: string | null): unknown;
  lerPlanos(pastas: string[]): PlanosLidos;
  criarResolvedor(a: { mapa: unknown; planos: PlanosLidos }): unknown;
  consolidar(entradas: unknown[], opcoes: { perfil: string; produto: string; resolver?: unknown }): ModeloCusto;
}

export const ABA_RESUMO = 'Resumo';
export const ABA_DADOS = 'Dados';
export const ABA_MATRIZ = 'Agente x Módulo';
export const TABELA_DADOS = 'Custos';

async function carregarConsolidar(): Promise<ModuloConsolidar> {
  const arquivo = path.join(bundledContentDir(), 'SeedGrid', 'Toolkit', 'skills', 'sg-custo', 'scripts', 'consolidar.mjs');
  return (await import(pathToFileURL(arquivo).href)) as ModuloConsolidar;
}

const negrito = (v: Valor, e: Estilo = {}): Celula => ({ v, e: { ...e, negrito: true } });

function abaResumo(m: ModeloCusto): Aba {
  const moedas = m.moedas;
  const linhas: (Linha | null)[] = [];
  linhas.push({ c: ['Item', 'Nível', 'Entrada', 'Saída', 'Cache lido', 'Cache criado', ...moedas.map((x) => `Valor ${x}`), 'Observação'].map((t) => negrito(t)) });
  const colObs = 6 + moedas.length; // índice 0-based da Observação
  const primeira = 3;
  const ultima = 2 + m.resumo.length;
  const nNumeros = 4 + moedas.length; // Entrada, Saída, Cache lido, Cache criado e uma coluna por moeda
  const valorDe = (g: Grupo, k: number): number | undefined => (k < 4 ? [g.tokens.entrada, g.tokens.saida, g.tokens.cache_lido, g.tokens.cache_criado][k] : g.valores[moedas[k - 4] as string]);
  const fmt = (k: number): 'inteiro' | 'valor' => (k < 4 ? 'inteiro' : 'valor');
  // Total geral no topo, nível 0: SUBTOTAL ignora os subtotais de dentro e soma só as folhas.
  const total: Celula[] = [negrito('Total geral'), negrito('Total')];
  for (let k = 0; k < nNumeros; k++) {
    const col = colunaExcel(3 + k);
    total.push(negrito(ultima >= primeira ? { f: `SUBTOTAL(9,${col}${primeira}:${col}${ultima})`, r: valorDe(m.total, k) ?? 0 } : 0, { fmt: fmt(k) }));
  }
  if (m.total.parcial) total[colObs] = negrito('parcial: faltou preço');
  linhas.push({ c: total, outline: 0 });
  m.resumo.forEach((no, i) => {
    const linha = primeira + i;
    let ate = linha;
    for (let j = i + 1; j < m.resumo.length && (m.resumo[j] as NoResumo).nivel > no.nivel; j++) ate = primeira + j;
    const grupo = !no.folha;
    const mk = (v: Valor, e: Estilo = {}): Celula => ({ v, e: { ...e, negrito: grupo || no.nivel === 0 } });
    const c: Celula[] = [mk(no.rotulo, { recuo: no.nivel }), mk(no.tipo)];
    for (let k = 0; k < nNumeros; k++) {
      const v = valorDe(no, k);
      const col = colunaExcel(3 + k);
      if (grupo) c.push(mk({ f: `SUBTOTAL(9,${col}${linha + 1}:${col}${ate})`, r: v ?? 0 }, { fmt: fmt(k) }));
      else c.push(v === undefined ? { v: null } : mk(v, { fmt: fmt(k) }));
    }
    if (no.parcial) c[colObs] = mk('parcial: faltou preço');
    linhas.push({ c, outline: no.nivel });
  });
  linhas.push(null);
  if (m.geral) {
    // Bloco SEPARADO, depois da árvore e do total: valores fixos (sem SUBTOTAL), fora do intervalo que o Total geral soma.
    const g = m.geral.grupo;
    const c: Celula[] = [negrito('Coordenação geral (fora do total)'), negrito('Não somada')];
    for (let k = 0; k < nNumeros; k++) { const v = valorDe(g, k); c.push(v === undefined ? { v: null } : { v, e: { fmt: fmt(k) } }); }
    if (g.parcial) c[colObs] = { v: 'parcial: faltou preço' };
    linhas.push({ c });
    linhas.push({ c: [{ v: `Origem da Coordenação geral: uso da sessão principal sem plano e sem tarefa, lido do JSON de custo do P${m.geral.plano} (${m.geral.data}); não é somado ao Total geral nem a nenhum plano.` }] });
    linhas.push(null);
  }
  for (const a of m.avisos) linhas.push({ c: [{ v: `Aviso: ${a}` }] });
  return { nome: ABA_RESUMO, linhas, larguras: [46, 12, 16, 16, 16, 16, ...moedas.map(() => 16), 28], congelarPrimeiraLinha: true };
}

function abaDados(m: ModeloCusto): Aba {
  const linhas: (Linha | null)[] = [{ c: m.colunasDados.map((t) => negrito(t)) }];
  for (const r of m.dados) {
    linhas.push({ c: [{ v: r.modulo }, { v: r.linguagem }, { v: `P${r.plano}` }, { v: r.fase }, { v: r.tarefa }, { v: r.agente }, { v: r.modelo }, { v: r.ferramenta },
      { v: r.entrada, e: { fmt: 'inteiro' } }, { v: r.saida, e: { fmt: 'inteiro' } }, { v: r.cache_lido, e: { fmt: 'inteiro' } }, { v: r.cache_criado, e: { fmt: 'inteiro' } },
      { v: r.valor, e: { fmt: 'valor' } }, { v: r.moeda }, { v: r.data }] });
  }
  const aba: Aba = { nome: ABA_DADOS, linhas, larguras: [24, 14, 8, 8, 14, 22, 24, 14, 12, 12, 12, 12, 12, 8, 12], congelarPrimeiraLinha: true };
  // Tabela nomeada `Custos`; sem linhas de dados o Excel não aceita tabela, então só o cabeçalho.
  if (m.dados.length > 0) aba.tabela = { nome: TABELA_DADOS, colunas: m.colunasDados, linhasDeDados: m.dados.length };
  return aba;
}

/** Matriz agente x módulo (produto): a solução da D9 (4), sem tabela dinâmica (o .xlsx é escrito sem biblioteca). */
function abaMatriz(m: ModeloCusto): Aba {
  const { agentes, colunas } = m.matriz;
  const linhas: (Linha | null)[] = [];
  const arred = (n: number): number => Math.round(n * 1e8) / 1e8;
  const bloco = (titulo: string, dados: Record<string, Record<string, number>>, f: 'inteiro' | 'valor'): void => {
    linhas.push({ c: [negrito(titulo)] });
    linhas.push({ c: ['Agente', ...colunas, 'Total'].map((t) => negrito(t)) });
    const ini = linhas.length + 1;
    const cel = (a: string, c: string): number => (dados[a] as Record<string, number>)[c] as number;
    for (const a of agentes) {
      const linha = linhas.length + 1;
      const soma = colunas.reduce((s, c) => s + cel(a, c), 0);
      linhas.push({ c: [{ v: a }, ...colunas.map((c) => ({ v: cel(a, c), e: { fmt: f } })), { v: { f: `SUM(B${linha}:${colunaExcel(1 + colunas.length)}${linha})`, r: arred(soma) }, e: { fmt: f } }] });
    }
    const fim = linhas.length; // última linha de agente
    const tot: Celula[] = [negrito('Total')];
    for (let i = 0; i <= colunas.length; i++) {
      const col = colunaExcel(2 + i);
      const soma = agentes.reduce((s, a) => s + (i < colunas.length ? cel(a, colunas[i] as string) : colunas.reduce((x, c) => x + cel(a, c), 0)), 0);
      tot.push(negrito({ f: `SUM(${col}${ini}:${col}${fim})`, r: arred(soma) }, { fmt: f }));
    }
    linhas.push({ c: tot });
    linhas.push(null);
  };
  for (const moeda of m.moedas) bloco(`Valor (${moeda})`, m.matriz.valor[moeda] as Record<string, Record<string, number>>, 'valor');
  bloco('Saída (tokens)', m.matriz.saida, 'inteiro');
  return { nome: ABA_MATRIZ, linhas, larguras: [28, ...colunas.map(() => 22), 16] };
}

/** Monta a pasta (3 abas) do modelo; a data dos docProps é a maior data das fontes (sem relógio). */
export function montarPasta(m: ModeloCusto): Pasta {
  const maior = m.fontes.map((f) => f.data).sort().at(-1) ?? '1970-01-01';
  return { abas: [abaResumo(m), abaDados(m), abaMatriz(m)], data: maior };
}

/** Grava o .xlsx do modelo: Resumo (outline + SUBTOTAL), Dados (tabela `Custos`) e Agente x Módulo. Sem dependências. */
export async function escreverXlsx(m: ModeloCusto, arquivo: string): Promise<void> {
  const bytes = gerarXlsx(montarPasta(m));
  await mkdir(path.dirname(arquivo), { recursive: true });
  await writeFile(arquivo, bytes);
}

/** O custo.mjs é a fonte única do índice (F8.T7): o consolidar o reaproveita em vez de reescrever a lista (zero duplicação, mesmo bytes). */
async function carregarRegenerarIndice(): Promise<(dir: string) => void> {
  const arquivo = path.join(bundledContentDir(), 'SeedGrid', 'Toolkit', 'skills', 'sg-custo', 'scripts', 'custo.mjs');
  return ((await import(pathToFileURL(arquivo).href)) as { regenerarIndiceCustos: (dir: string) => void }).regenerarIndiceCustos;
}

const mesmaPasta = (a: string, b: string): boolean => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

async function nomeDoProduto(project: string): Promise<string> {
  try {
    const pkg = JSON.parse(await readFile(path.join(project, 'package.json'), 'utf8')) as { name?: unknown };
    if (typeof pkg.name === 'string' && pkg.name.trim()) return pkg.name.trim();
  } catch {
    // sem package.json legível: cai para o nome da pasta
  }
  return path.basename(project);
}

/** `seedgrid-ai custo consolidar`: lê os JSON do custo.mjs (não relê transcritos) e grava resumo-custos.xlsx. */
export async function custoCommand(opts: CustoOptions): Promise<CommandResult> {
  if (opts.scope !== 'consolidar') throw new ToolkitError('Uso: seedgrid-ai custo consolidar [--custos <pasta>]... [--planos <pasta>]... [--perfil host|plataforma] [--produto <nome>] [--saida <arquivo>]');
  const project = resolveProject(opts.project);
  const mod = await carregarConsolidar();
  const perfil = opts.perfil ?? 'host';
  if (!mod.PERFIS.includes(perfil)) throw new ToolkitError(`--perfil inválido: ${perfil} (use host ou plataforma)`);
  const resolver = (lista: string[] | undefined, padrao: string): string[] => (lista && lista.length > 0 ? lista : [padrao]).map((p) => path.resolve(project, p));
  const custos = resolver(opts.custos, path.join('docs', 'ai', 'custos'));
  const planos = resolver(opts.planos, path.join('docs', 'ai', 'plans'));
  const saida = path.resolve(project, opts.saida ?? path.join('docs', 'ai', 'custos', 'resumo-custos.xlsx'));
  const produto = opts.produto ?? (await nomeDoProduto(project));
  const lidos = mod.lerCustos(custos);
  if (lidos.entradas.length === 0) {
    throw new ToolkitError('Nenhum JSON de custo encontrado (P<plano>[-F<fase>]-custo-AAAA-MM-DD.json); rode o custo.mjs antes.', lidos.avisos);
  }
  // Módulo e linguagem (D12) só entram no perfil plataforma; o host agrupa por produto. Mapa quebrado é erro, não aviso.
  let resolvedor: unknown;
  let lidosPlanos: PlanosLidos | undefined;
  if (perfil === 'plataforma') {
    const padrao = path.join(bundledContentDir(), 'SeedGrid', 'Toolkit', 'skills', 'sg-custo', 'assets', 'mapa-custo.json');
    let mapa: unknown;
    try {
      mapa = mod.lerMapa(padrao, path.join(project, '.ai', 'local', 'mapa-custo.json'));
    } catch (e) {
      throw new ToolkitError(e instanceof Error ? e.message : String(e));
    }
    lidosPlanos = mod.lerPlanos(planos);
    resolvedor = mod.criarResolvedor({ mapa, planos: lidosPlanos });
  }
  const modelo = mod.consolidar(lidos.entradas, { perfil, produto, ...(resolvedor ? { resolver: resolvedor } : {}) });
  await escreverXlsx(modelo, saida);
  // F8.T8: planilha gravada dentro de uma pasta de custos (--custos) => regrava o INDEX.md dela; fora dela, não mexe.
  const pastaSaida = path.dirname(saida);
  const pastaIndice = path.basename(saida) === 'resumo-custos.xlsx' ? custos.find((c) => mesmaPasta(c, pastaSaida)) : undefined;
  if (pastaIndice) (await carregarRegenerarIndice())(pastaIndice);
  const avisos = [...lidos.avisos, ...(lidosPlanos?.avisos ?? []), ...modelo.avisos];
  const moedas = modelo.moedas.map((m) => `${m} ${(modelo.total.valores[m] ?? 0).toFixed(2)}`).join(' + ') || 'sem preço';
  const lines = [
    `Planilha gravada: ${saida}`,
    ...(pastaIndice ? [`Índice regravado: ${path.join(pastaIndice, 'INDEX.md')}`] : []),
    `Perfil: ${perfil}${perfil === 'host' ? ` (produto ${produto})` : ''}; fontes: ${modelo.fontes.length} (plano/fase); linhas em Dados: ${modelo.dados.length}`,
    `Total: ${moedas}; saída ${modelo.total.tokens.saida} tokens${modelo.total.parcial ? ' (PARCIAL: faltou preço)' : ''}`,
    ...(lidosPlanos ? [`Planos (${planos.length} pasta(s)): ${lidosPlanos.planos.size} plano(s) e ${lidosPlanos.tarefas.size} tarefa(s) lidos para inferir módulo e linguagem`] : opts.planos && opts.planos.length > 0 ? ['Planos: o perfil host agrupa por produto e não usa --planos'] : []),
    ...avisos.map((a) => `Aviso: ${a}`),
  ];
  return {
    exitCode: EXIT_OK,
    report: { command: 'custo consolidar', saida, indice: pastaIndice ? path.join(pastaIndice, 'INDEX.md') : null, perfil, produto, fontes: modelo.fontes, linhasDados: modelo.dados.length, total: modelo.total, avisos },
    lines,
  };
}
