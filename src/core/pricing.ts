import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Preço dos modelos Claude, buscado da página oficial em init/update (P231). Decisão do dono
 * (2026-12-09): o preço vem do toolkit, sempre em dólar — `.ai/local/precos-de-modelo.json`
 * deixou de ser passo obrigatório e serve só pra override (preço negociado, outra moeda, outra LLM).
 */

export const PRICING_FILE = '.ai/cache/precos-sugeridos.json';
export const PRICING_SOURCE_URL = process.env.SEEDGRID_AI_PRICING_URL || 'https://platform.claude.com/docs/en/about-claude/pricing.md';
const FETCH_TIMEOUT_MS = 8000;

export interface PriceLine {
  modelo: string;
  vigente_desde: string;
  /** Cache (P236.D6): nomes iguais aos do `custo.mjs` (`TIPOS`). Coluna ausente na página: o campo fica de fora (nunca 0 inventado). */
  por_milhao: { entrada: number; saida: number; cache_lido?: number; cache_criado_5m?: number; cache_criado_1h?: number };
}

export interface ParsedPrice {
  nome: string;
  entrada: number;
  saida: number;
  cache_lido?: number;
  cache_criado_5m?: number;
  cache_criado_1h?: number;
}

export interface PricingFile {
  moeda: 'USD';
  fonte: string;
  precos: PriceLine[];
}

export interface PricingSetup {
  file: string;
  status: 'added' | 'updated' | 'present' | 'skipped';
  reason: string;
}

/**
 * Nome de exibição da página (ex.: "Claude Opus 5.5") → id do modelo usado pelas ferramentas de IA
 * (ex.: `claude-opus-5-5`), que é o campo `modelo` que o `custo.mjs` liga ao preço. Modelo novo que a
 * página liste e não esteja aqui fica de fora (aviso), não quebra os demais.
 */
const MODEL_ID_BY_DISPLAY_NAME: Record<string, string> = {
  'Claude Fable 5.2': 'claude-fable-5-2',
  'Claude Fable 5.1': 'claude-fable-5-1',
  'Claude Fable 5': 'claude-fable-5',
  'Claude Opus 5.5': 'claude-opus-5-5',
  'Claude Opus 5': 'claude-opus-5',
  'Claude Opus 4.8': 'claude-opus-4-8',
  'Claude Opus 4.7': 'claude-opus-4-7',
  'Claude Opus 4.6': 'claude-opus-4-6',
  'Claude Sonnet 5.5': 'claude-sonnet-5-5',
  'Claude Sonnet 5': 'claude-sonnet-5',
  'Claude Sonnet 4.6': 'claude-sonnet-4-6',
  'Claude Haiku 5.5': 'claude-haiku-5-5',
  'Claude Haiku 4.5': 'claude-haiku-4-5',
};

/** Linha de tabela markdown (`| a | b | c |`) em células já sem espaço nas pontas. */
function splitRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return null;
  const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
  return cells.length > 1 ? cells : null;
}

/** `$4 / MTok`, com rodapé opcional (`<sup>2</sup>`) ou link markdown em volta → `4`. Formato inesperado → null. */
function parsePriceCell(cell: string): number | null {
  const sem = cell.replace(/<sup>.*?<\/sup>/g, '');
  const m = sem.match(/\$\s*([0-9]+(?:\.[0-9]+)?)/);
  return m ? Number.parseFloat(m[1] ?? '') : null;
}

/** `[Claude Opus 4.1](...)` → `Claude Opus 4.1`; remove parêntese final (`(retired...)`, `(for prompts...)`). */
function cleanModelName(cell: string): string {
  const link = cell.match(/^\[([^\]]+)\]/);
  const base = link ? link[1] ?? cell : cell;
  return base.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

/**
 * Extrai a tabela "Model pricing" do markdown oficial: linha com `Base input tokens` e `Output tokens`
 * no cabeçalho, seguida das linhas de modelo até a tabela acabar. Página sem essa tabela → `[]`
 * (quem chama decide se mantém o arquivo anterior).
 */
export function parsePricingMarkdown(markdown: string): ParsedPrice[] {
  const lines = markdown.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => {
    const cells = splitRow(l);
    return cells !== null && cells.some((c) => /base input tokens/i.test(c)) && cells.some((c) => /output tokens/i.test(c));
  });
  if (headerIdx === -1) return [];
  const header = splitRow(lines[headerIdx] ?? '');
  if (!header) return [];
  const colModelo = 0;
  const colEntrada = header.findIndex((c) => /base input tokens/i.test(c));
  const colSaida = header.findIndex((c) => /output tokens/i.test(c));
  if (colEntrada === -1 || colSaida === -1) return [];
  const colCacheLido = header.findIndex((c) => /cache hits/i.test(c));
  const colCriado5m = header.findIndex((c) => /5m cache writes/i.test(c));
  const colCriado1h = header.findIndex((c) => /1h cache writes/i.test(c));

  const out: ParsedPrice[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = splitRow(lines[i] ?? '');
    if (!cells) break; // tabela acabou
    if (/^:?-+:?$/.test(cells[0] ?? '')) continue; // linha separadora (|---|---|)
    const rawNome = cells[colModelo];
    if (!rawNome || !/claude/i.test(rawNome)) continue;
    if (/retired|descontinuad/i.test(rawNome)) continue;
    const nome = cleanModelName(rawNome);
    const entrada = parsePriceCell(cells[colEntrada] ?? '');
    const saida = parsePriceCell(cells[colSaida] ?? '');
    if (entrada === null || saida === null) continue;
    const row: ParsedPrice = { nome, entrada, saida };
    // Cache: só entra se a coluna existe e a célula tem preço legível.
    const extras: Array<[number, 'cache_lido' | 'cache_criado_5m' | 'cache_criado_1h']> = [[colCacheLido, 'cache_lido'], [colCriado5m, 'cache_criado_5m'], [colCriado1h, 'cache_criado_1h']];
    for (const [col, campo] of extras) {
      if (col === -1) continue;
      const v = parsePriceCell(cells[col] ?? '');
      if (v !== null) row[campo] = v;
    }
    out.push(row);
  }
  return out;
}

/** Entrada e saída sempre; cache só quando a página trouxe a coluna (ordem estável no JSON). */
function porMilhao(row: ParsedPrice): PriceLine['por_milhao'] {
  const p: PriceLine['por_milhao'] = { entrada: row.entrada, saida: row.saida };
  if (row.cache_lido !== undefined) p.cache_lido = row.cache_lido;
  if (row.cache_criado_5m !== undefined) p.cache_criado_5m = row.cache_criado_5m;
  if (row.cache_criado_1h !== undefined) p.cache_criado_1h = row.cache_criado_1h;
  return p;
}

async function fetchPricingMarkdown(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/markdown,text/plain' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function readExisting(full: string): Promise<PricingFile | null> {
  try {
    const raw = await readFile(full, 'utf8');
    const json = JSON.parse(raw) as PricingFile;
    return Array.isArray(json.precos) ? json : null;
  } catch {
    return null;
  }
}

/**
 * Busca o preço público dos modelos Claude e grava `.ai/cache/precos-sugeridos.json` (área
 * gerenciada pelo toolkit, nunca `.ai/local/`). Falha de rede ou página sem a tabela esperada:
 * não aborta `init`/`update`, mantém o arquivo anterior (se existir) e avisa.
 */
export async function setupPricing(projectRoot: string): Promise<PricingSetup> {
  if (process.env.SEEDGRID_AI_SKIP_PRICING === '1') {
    return { file: PRICING_FILE, status: 'skipped', reason: 'SEEDGRID_AI_SKIP_PRICING=1' };
  }
  const full = path.join(projectRoot, PRICING_FILE);
  const existing = await readExisting(full);

  let markdown: string;
  try {
    markdown = await fetchPricingMarkdown(PRICING_SOURCE_URL);
  } catch (err) {
    const reason = `não foi possível buscar ${PRICING_SOURCE_URL}: ${(err as Error).message}`;
    if (existing) return { file: PRICING_FILE, status: 'present', reason: `${reason} (arquivo anterior mantido)` };
    return { file: PRICING_FILE, status: 'skipped', reason };
  }

  const rows = parsePricingMarkdown(markdown);
  const naoMapeados = new Set<string>();
  const vigenteDesde = new Date().toISOString().slice(0, 10);
  const precos: PriceLine[] = [];
  const jaAdicionado = new Set<string>();
  for (const row of rows) {
    const modelo = MODEL_ID_BY_DISPLAY_NAME[row.nome];
    if (!modelo) {
      naoMapeados.add(row.nome);
      continue;
    }
    // Modelo com mais de uma linha na tabela (ex.: Haiku por faixa de tamanho de prompt): fica só a primeira
    // (a faixa-base), já que o id do modelo não distingue a faixa.
    if (jaAdicionado.has(modelo)) continue;
    jaAdicionado.add(modelo);
    precos.push({ modelo, vigente_desde: vigenteDesde, por_milhao: porMilhao(row) });
  }

  if (precos.length === 0) {
    const reason = `a tabela de preços não foi encontrada em ${PRICING_SOURCE_URL} (formato da página pode ter mudado)`;
    if (existing) return { file: PRICING_FILE, status: 'present', reason: `${reason} (arquivo anterior mantido)` };
    return { file: PRICING_FILE, status: 'skipped', reason };
  }

  const file: PricingFile = { moeda: 'USD', fonte: PRICING_SOURCE_URL, precos };
  const novoConteudo = JSON.stringify(file, null, 2) + '\n';
  const anteriorConteudo = existing ? JSON.stringify(existing, null, 2) + '\n' : null;
  if (novoConteudo === anteriorConteudo) {
    return { file: PRICING_FILE, status: 'present', reason: `${precos.length} modelo(s), sem mudança de preço` };
  }

  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, novoConteudo, 'utf8');
  const aviso = naoMapeados.size > 0 ? `; modelo(s) da página ainda sem id mapeado (ignorados): ${[...naoMapeados].join(', ')}` : '';
  return {
    file: PRICING_FILE,
    status: existing ? 'updated' : 'added',
    reason: `${precos.length} modelo(s) em USD, vigente desde ${vigenteDesde}${aviso}`,
  };
}
