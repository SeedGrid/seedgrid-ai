import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { EXIT_OK } from '../src/commands/common.js';
import { initCommand } from '../src/commands/init.js';
import { updateCommand } from '../src/commands/update.js';
import { parsePricingMarkdown, PRICING_FILE, setupPricing } from '../src/core/pricing.js';
import { cleanupAll, tempProject } from './helpers.js';

after(cleanupAll);

const TABELA_FAKE = [
  '| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |',
  '|---|---|---|---|---|---|',
  '| Claude Opus 5.5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok<sup>2</sup> | $20 / MTok |',
  '| Claude Opus 4.1 ([retired](https://example.com)) | $15 / MTok | $18.75 / MTok | $30 / MTok | $1.50 / MTok | $75 / MTok |',
  '| Claude Sonnet 5.5 | $2 / MTok | $2.50 / MTok | $4 / MTok | $0.10 / MTok<sup>2</sup> | $10 / MTok |',
  '| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |',
  '| Claude Haiku 5.5 (for prompts over 100,000 tokens) | $0.50 / MTok | $0.625 / MTok | $1 / MTok | $0.05 / MTok | $2.50 / MTok |',
  '| Modelo desconhecido da Claude X | $1 / MTok | $1 / MTok | $1 / MTok | $1 / MTok | $1 / MTok |',
].join('\n');

/** Mesma tabela sem as 3 colunas de cache (5m, 1h, cache hits): fixture dos testes antigos (só entrada e saída). */
const TABELA_FAKE_SEM_CACHE = TABELA_FAKE.split('\n')
  .map((l) => { const c = l.split('|').slice(1, -1); return '|' + [c[0], c[1], c[5]].join('|') + '|'; })
  .join('\n');

/** helpers.ts desliga a busca de preço por padrão (como o MCP); liga de novo só dentro do teste que precisa. */
async function withPricingEnabled(fn: () => Promise<void>): Promise<void> {
  delete process.env.SEEDGRID_AI_SKIP_PRICING;
  try {
    await fn();
  } finally {
    process.env.SEEDGRID_AI_SKIP_PRICING = '1';
  }
}

function withFetchMock(markdown: string | Error, fn: () => Promise<void>): Promise<void> {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    if (markdown instanceof Error) throw markdown;
    return new Response(markdown, { status: 200 });
  }) as typeof fetch;
  return fn().finally(() => {
    globalThis.fetch = original;
  });
}

describe('parsePricingMarkdown', () => {
  test('extrai modelo, preço de entrada e saída; ignora retirado e modelo sem id mapeado; mantém a 1ª linha do Haiku por faixa', () => {
    const rows = parsePricingMarkdown(TABELA_FAKE_SEM_CACHE);
    assert.deepEqual(rows.map((r) => r.nome), ['Claude Opus 5.5', 'Claude Sonnet 5.5', 'Claude Haiku 5.5', 'Claude Haiku 5.5', 'Modelo desconhecido da Claude X']);
    assert.deepEqual(rows[0], { nome: 'Claude Opus 5.5', entrada: 4, saida: 20 });
    assert.deepEqual(rows[1], { nome: 'Claude Sonnet 5.5', entrada: 2, saida: 10 });
  });

  test('página sem a tabela esperada devolve lista vazia', () => {
    assert.deepEqual(parsePricingMarkdown('# nada aqui\n\nsó texto.'), []);
  });
});

describe('parsePricingMarkdown: cache (P236.D6)', () => {
  test('lê cache lido (Cache hits), criado 5m e criado 1h; tira o rodapé <sup>', () => {
    const rows = parsePricingMarkdown(TABELA_FAKE);
    assert.deepEqual(rows[0], { nome: 'Claude Opus 5.5', entrada: 4, saida: 20, cache_lido: 0.2, cache_criado_5m: 5, cache_criado_1h: 8 });
    assert.deepEqual(rows[1], { nome: 'Claude Sonnet 5.5', entrada: 2, saida: 10, cache_lido: 0.1, cache_criado_5m: 2.5, cache_criado_1h: 4 });
  });

  test('tabela sem colunas de cache: campos ficam de fora, nunca 0', () => {
    const md = ['| Model | Base input tokens | Output tokens |', '|---|---|---|', '| Claude Opus 5.5 | $4 / MTok | $20 / MTok |'].join('\n');
    const rows = parsePricingMarkdown(md);
    assert.deepEqual(rows, [{ nome: 'Claude Opus 5.5', entrada: 4, saida: 20 }]);
    assert.equal('cache_lido' in rows[0]!, false);
  });

  test('célula de cache ilegível (n/a, -) fica de fora, nunca 0; a legível entra (parser e arquivo gerado)', async () => {
    const md = [
      '| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |',
      '|---|---|---|---|---|---|',
      '| Claude Opus 5.5 | $4 / MTok | n/a | $8 / MTok | - | $20 / MTok |',
    ].join('\n');
    const row = parsePricingMarkdown(md)[0]!;
    assert.equal('cache_lido' in row, false);
    assert.equal('cache_criado_5m' in row, false);
    assert.equal(row.cache_criado_1h, 8);
    const project = await tempProject();
    await mkdir(project, { recursive: true });
    await withPricingEnabled(() => withFetchMock(md, async () => {
      await setupPricing(project);
      const json = JSON.parse(await readFile(path.join(project, PRICING_FILE), 'utf8'));
      assert.deepEqual(json.precos[0].por_milhao, { entrada: 4, saida: 20, cache_criado_1h: 8 });
    }));
  });

  test('só uma coluna de cache presente: só ela entra', () => {
    const md = ['| Model | Base input tokens | Cache hits and refreshes | Output tokens |', '|---|---|---|---|', '| Claude Opus 5.5 | $4 / MTok | $0.40 / MTok | $20 / MTok |'].join('\n');
    assert.deepEqual(parsePricingMarkdown(md), [{ nome: 'Claude Opus 5.5', entrada: 4, saida: 20, cache_lido: 0.4 }]);
  });
});

describe('setupPricing', () => {
  test('grava .ai/cache/precos-sugeridos.json em USD, com os modelos mapeados (Haiku dedup pela 1ª faixa)', async () => {
    const project = await tempProject();
    await mkdir(project, { recursive: true });
    await withPricingEnabled(() => withFetchMock(TABELA_FAKE_SEM_CACHE, async () => {
      const r = await setupPricing(project);
      assert.equal(r.status, 'added');
      const json = JSON.parse(await readFile(path.join(project, PRICING_FILE), 'utf8'));
      assert.equal(json.moeda, 'USD');
      const porModelo = Object.fromEntries(json.precos.map((p: any) => [p.modelo, p.por_milhao]));
      assert.deepEqual(porModelo['claude-opus-5-5'], { entrada: 4, saida: 20 });
      assert.deepEqual(porModelo['claude-sonnet-5-5'], { entrada: 2, saida: 10 });
      assert.deepEqual(porModelo['claude-haiku-5-5'], { entrada: 0.1, saida: 0.5 });
      assert.equal(json.precos.some((p: any) => p.modelo === 'claude-opus-4-1'), false, 'modelo retirado não entra');
    }));
  });

  test('arquivo gerado traz o preço de cache (cache_lido, cache_criado_5m, cache_criado_1h) e mantém entrada/saída', async () => {
    const project = await tempProject();
    await mkdir(project, { recursive: true });
    await withPricingEnabled(() => withFetchMock(TABELA_FAKE, async () => {
      await setupPricing(project);
      const json = JSON.parse(await readFile(path.join(project, PRICING_FILE), 'utf8'));
      const porModelo = Object.fromEntries(json.precos.map((p: any) => [p.modelo, p.por_milhao]));
      assert.deepEqual(porModelo['claude-opus-5-5'], { entrada: 4, saida: 20, cache_lido: 0.2, cache_criado_5m: 5, cache_criado_1h: 8 });
      assert.deepEqual(porModelo['claude-sonnet-5-5'], { entrada: 2, saida: 10, cache_lido: 0.1, cache_criado_5m: 2.5, cache_criado_1h: 4 });
      assert.deepEqual(porModelo['claude-haiku-5-5'], { entrada: 0.1, saida: 0.5, cache_lido: 0.01, cache_criado_5m: 0.125, cache_criado_1h: 0.2 });
    }));
  });

  test('página sem colunas de cache: arquivo só com entrada e saída', async () => {
    const project = await tempProject();
    await mkdir(project, { recursive: true });
    const md = ['| Model | Base input tokens | Output tokens |', '|---|---|---|', '| Claude Opus 5.5 | $4 / MTok | $20 / MTok |'].join('\n');
    await withPricingEnabled(() => withFetchMock(md, async () => {
      await setupPricing(project);
      const json = JSON.parse(await readFile(path.join(project, PRICING_FILE), 'utf8'));
      assert.deepEqual(json.precos[0].por_milhao, { entrada: 4, saida: 20 });
    }));
  });

  test('falha de rede sem arquivo anterior: skipped, sem derrubar o init', async () => {
    const project = await tempProject();
    await mkdir(project, { recursive: true });
    await withPricingEnabled(() => withFetchMock(new Error('timeout'), async () => {
      const r = await setupPricing(project);
      assert.equal(r.status, 'skipped');
      await assert.rejects(readFile(path.join(project, PRICING_FILE), 'utf8'));
    }));
  });

  test('falha de rede com arquivo anterior: mantém o anterior (present)', async () => {
    const project = await tempProject();
    await withPricingEnabled(async () => {
      await withFetchMock(TABELA_FAKE, async () => {
        await setupPricing(project);
      });
      const anterior = await readFile(path.join(project, PRICING_FILE), 'utf8');
      await withFetchMock(new Error('timeout'), async () => {
        const r = await setupPricing(project);
        assert.equal(r.status, 'present');
      });
      assert.equal(await readFile(path.join(project, PRICING_FILE), 'utf8'), anterior);
    });
  });

  test('init roda com SEEDGRID_AI_SKIP_PRICING=1 (padrão dos testes) e não grava o arquivo', async () => {
    const project = await tempProject();
    const res = await initCommand({ project });
    assert.equal(res.exitCode, EXIT_OK, res.lines.join('\n'));
    await assert.rejects(readFile(path.join(project, PRICING_FILE), 'utf8'));
  });

  test('update também busca o preço de novo (sem mudança de conteúdo do toolkit)', async () => {
    const project = await tempProject();
    await initCommand({ project }); // SEEDGRID_AI_SKIP_PRICING=1 aqui (padrão dos testes): sem rede
    await withPricingEnabled(() => withFetchMock(TABELA_FAKE, async () => {
      const res = await updateCommand({ project });
      assert.equal(res.exitCode, EXIT_OK, res.lines.join('\n'));
      assert.ok(res.lines.some((l) => l.includes('Preço de modelo')));
      const json = JSON.parse(await readFile(path.join(project, PRICING_FILE), 'utf8'));
      assert.ok(json.precos.length > 0);
    }));
  });
});
