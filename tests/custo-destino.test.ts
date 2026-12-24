// P236.F1.T2: --destino <pasta> grava o relatorio e o INDEX.md na pasta; sem a opcao, docs/ai/custos/ com
// conteudo identico; --sem-gravar vence as duas. P236.F8.T1: cada gravacao grava tambem o .json (os dados do --json) ao lado do .md.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts/custo.mjs');
const mod = (await import(pathToFileURL(SCRIPT).href)) as {
  main: (a: string[], o: { cwd: string; home?: string; saida: (s: string) => void; erro: (s: string) => void }) => number;
};

function projeto(): { raiz: string; args: string[] } {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-destino-'));
  writeFileSync(join(raiz, 'uso.json'), JSON.stringify([
    { modelo: 'modelo-x', timestamp: '2026-12-10T10:00:00Z', entrada: 100, saida: 50, tarefa: 'P9.F1.T1' },
    { modelo: 'modelo-x', timestamp: '2026-12-10T11:00:00Z', entrada: 10, saida: 5, tarefa: 'P9.F2.T1' },
  ]));
  writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
  return { raiz, args: ['9', 'resumo', '--fonte', 'json:uso.json', '--precos', join(raiz, 'precos.json')] };
}
const rodar = (raiz: string, extra: string[], args: string[]) => {
  let out = '';
  const code = mod.main([...args, ...extra], { cwd: raiz, home: join(raiz, 'sem-home'), saida: (s) => { out += s; }, erro: () => {} });
  return { code, out };
};
const arquivos = (d: string) => (existsSync(d) ? readdirSync(d).sort() : []);

test('sem --destino grava em docs/ai/custos/ com relatorio e INDEX.md', () => {
  const { raiz, args } = projeto();
  try {
    const r = rodar(raiz, [], args);
    assert.equal(r.code, 0);
    const dir = join(raiz, 'docs', 'ai', 'custos');
    const fs = arquivos(dir);
    assert.equal(fs.length, 3);
    const rel = fs.find((f) => /^P9-custo-\d{4}-\d{2}-\d{2}\.md$/.test(f))!;
    assert.ok(rel && fs.includes('INDEX.md') && fs.includes(rel.replace(/\.md$/, '.json')));
    assert.equal(readFileSync(join(dir, rel), 'utf8'), r.out);
    assert.match(readFileSync(join(dir, 'INDEX.md'), 'utf8'), /\| P9 \|/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--destino grava nessa pasta, com conteudo byte a byte igual ao padrao, e nada em docs/ai/custos/', () => {
  const { raiz, args } = projeto();
  try {
    const padrao = rodar(raiz, [], args);
    const dirPadrao = join(raiz, 'docs', 'ai', 'custos');
    const filesPadrao = arquivos(dirPadrao);
    const alt = rodar(raiz, ['--destino', 'saida/outra'], args);
    assert.equal(alt.code, 0);
    assert.equal(alt.out, padrao.out);
    const dirAlt = join(raiz, 'saida', 'outra');
    assert.deepEqual(arquivos(dirAlt), filesPadrao);
    for (const f of filesPadrao) assert.equal(readFileSync(join(dirAlt, f), 'utf8'), readFileSync(join(dirPadrao, f), 'utf8'));
    // destino absoluto, sem o padrao existir
    rmSync(join(raiz, 'docs'), { recursive: true, force: true });
    const abs = join(raiz, 'abs');
    rodar(raiz, ['--destino', abs], args);
    assert.deepEqual(arquivos(abs), filesPadrao);
    assert.equal(existsSync(join(raiz, 'docs')), false);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('o JSON gravado ao lado do .md traz os dados do --json, com o nome da fase, e o modo tarefa nao grava', () => {
  const { raiz, args } = projeto();
  try {
    const json = rodar(raiz, ['--json', '--sem-gravar'], args).out;
    rodar(raiz, ['--destino', 'c'], args);
    rodar(raiz, ['--destino', 'c'], ['9', 'fase', '2', ...args.slice(2)]);
    rodar(raiz, ['--destino', 'c'], ['9', 'fase', 'FIM', ...args.slice(2)]);
    const nomes = arquivos(join(raiz, 'c')).filter((f) => f.endsWith('.json'));
    assert.equal(nomes.length, 3);
    assert.ok(nomes.some((f) => /^P9-custo-\d{4}-\d{2}-\d{2}\.json$/.test(f)));
    assert.ok(nomes.some((f) => /^P9-F2-custo-\d{4}-\d{2}-\d{2}\.json$/.test(f)));
    assert.ok(nomes.some((f) => /^P9-FIM-custo-\d{4}-\d{2}-\d{2}\.json$/.test(f)));
    const plano = nomes.find((f) => /^P9-custo-/.test(f))!;
    const texto = readFileSync(join(raiz, 'c', plano), 'utf8');
    assert.equal(texto, json);
    const d = JSON.parse(texto) as { plano: number; fase: unknown; total: { valores: { USD: number } }; linhas: unknown[] };
    assert.equal(d.plano, 9);
    assert.equal(d.fase, null);
    assert.equal(d.linhas.length, 2);
    // a mao (entrada US$ 1/M, saida US$ 10/M): (100 + 50*10 + 10 + 5*10) / 1e6 = 0,00066
    assert.ok(Math.abs(d.total.valores.USD - 0.00066) < 1e-12);
    // sem dados pessoais: so campos de uso (nada de caminho, sessao ou conteudo)
    assert.doesNotMatch(texto, /sem-home|sg-custo-destino|uso\.json/);
    // modo tarefa e --sem-gravar nao gravam
    rodar(raiz, ['--destino', 'd'], ['9', 'tarefa', 'P9.F1.T1', ...args.slice(2)]);
    rodar(raiz, ['--destino', 'e', '--sem-gravar'], args);
    assert.equal(existsSync(join(raiz, 'd')), false);
    assert.equal(existsSync(join(raiz, 'e')), false);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('--sem-gravar vence --destino e o padrao: nada e gravado', () => {
  const { raiz, args } = projeto();
  try {
    const a = rodar(raiz, ['--sem-gravar'], args);
    const b = rodar(raiz, ['--destino', 'x', '--sem-gravar'], args);
    const c = rodar(raiz, ['--gravar', '--destino', 'x', '--sem-gravar'], args);
    assert.equal(a.code + b.code + c.code, 0);
    assert.equal(existsSync(join(raiz, 'docs')), false);
    assert.equal(existsSync(join(raiz, 'x')), false);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

// Indice lista a planilha resumo-custos.xlsx somente quando ela existe; idempotente.
test('INDEX.md lista resumo-custos.xlsx so quando o arquivo existe', () => {
  const { raiz, args } = projeto();
  try {
    assert.equal(rodar(raiz, [], args).code, 0);
    const dir = join(raiz, 'docs', 'ai', 'custos');
    const sem = readFileSync(join(dir, 'INDEX.md'), 'utf8');
    assert.ok(!sem.includes('Planilha') && !sem.includes('xlsx'));
    writeFileSync(join(dir, 'resumo-custos.xlsx'), 'x');
    assert.equal(rodar(raiz, [], args).code, 0);
    const com = readFileSync(join(dir, 'INDEX.md'), 'utf8');
    assert.ok(com.startsWith(sem.trimEnd()), 'a tabela nao muda');
    assert.ok(com.endsWith('\n## Planilha\n\n- [resumo-custos.xlsx](./resumo-custos.xlsx)\n'));
    assert.equal(rodar(raiz, [], args).code, 0);
    assert.equal(readFileSync(join(dir, 'INDEX.md'), 'utf8'), com, 'idempotente');
    rmSync(join(dir, 'resumo-custos.xlsx'));
    assert.equal(rodar(raiz, [], args).code, 0);
    assert.equal(readFileSync(join(dir, 'INDEX.md'), 'utf8'), sem, 'sem xlsx volta ao indice original');
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});
