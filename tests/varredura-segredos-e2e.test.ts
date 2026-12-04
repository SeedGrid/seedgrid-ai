import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';
// @ts-expect-error módulo .mjs de script (sem tipos)
import { varrerSegredos } from '../../scripts/e2e/varrer-segredos.mjs';
import { PRE_COMMIT_HOOK } from '../src/core/git.js';
import { cleanupAll, tempProject } from './helpers.js';

after(cleanupAll);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-secrets.mjs');
// Valores gerados no teste: nenhum segredo (nem de aparência real) fica no fonte.
const hex = () => '9f3b' + randomBytes(16).toString('hex');
const ghToken = () => 'ghp_' + randomBytes(24).toString('hex');

async function grava(dir: string, rel: string, texto: string) {
  const f = path.join(dir, rel);
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f, texto, 'utf8');
}

describe('P207.F1.T3: credencial em docs/ai, relatório e log do e2e', () => {
  test('defeito plantado: relatório, handoff e log (linha longa em fluxo JSON) são reprovados, sem imprimir o valor', async () => {
    const saida = await tempProject('saida-');
    const valor = hex();
    const token = ghToken();
    await grava(saida, 'relatorio.json', JSON.stringify({ turnos: 3, config: { dbPassword: valor } }, null, 2));
    const linhaLonga = JSON.stringify({ tipo: 'assistant', texto: 'x'.repeat(2500) + ' use ' + token + ' no deploy' });
    await grava(saida, 'turno-01.json', linhaLonga + '\n');
    const produto = await tempProject('produto-');
    await grava(produto, 'docs/ai/handoffs/P1.F1.T1-handoff.md', `# Handoff\n\nAPI_KEY=${hex()}\n`);
    const r = varrerSegredos([saida, path.join(produto, 'docs', 'ai')]);
    assert.equal(r.ok, false);
    const texto = r.achados.join('\n');
    assert.match(texto, /relatorio\.json/);
    assert.match(texto, /turno-01\.json/);
    assert.match(texto, /handoffs\/P1\.F1\.T1-handoff\.md|P1\.F1\.T1-handoff\.md/);
    assert.ok(!texto.includes(valor) && !texto.includes(token), 'o achado não pode trazer o valor do segredo');
  });

  test('sem --linhas-longas a linha longa passa; com a flag (que o e2e usa) é achada', async () => {
    const d = await tempProject('longa-');
    await grava(d, 'log.json', JSON.stringify({ t: 'x'.repeat(2500) + ' ' + ghToken() }) + '\n');
    assert.equal(spawnSync(process.execPath, [SCRIPT, '--dir', d], { encoding: 'utf8' }).status, 0);
    assert.equal(spawnSync(process.execPath, [SCRIPT, '--dir', d, '--linhas-longas'], { encoding: 'utf8' }).status, 1);
  });

  test('sem falso positivo: saída limpa e pastas inexistentes passam', async () => {
    const saida = await tempProject('limpa-');
    await grava(saida, 'relatorio.json', JSON.stringify({ turnos: 3, custoTotalUsd: 1.2, contextoTokens: 190000, lacunas: [] }, null, 2));
    await grava(saida, 'etapas.md', '# Etapas\n\nA senha vem de SEEDGRID_DB_PASSWORD (variável de ambiente).\n');
    assert.deepEqual(varrerSegredos([saida, path.join(saida, 'nao-existe')]), { ok: true, achados: [] });
  });

  test('sem falso positivo nos documentos do próprio toolkit (docs/ do repositório e regras, templates e referências)', () => {
    const tk = path.join(ROOT, 'seedgridKB', 'SeedGrid', 'Toolkit');
    const r = varrerSegredos([path.join(ROOT, 'docs'), path.join(tk, 'rules'), path.join(tk, 'templates'), path.join(tk, 'references')]);
    assert.deepEqual(r.achados, []);
  });

  test('o pre-commit reprova segredo em docs/ai/ (relatório e handoff) e deixa passar o limpo', async () => {
    const project = await tempProject('repo-');
    const g = (...a: string[]) => execFileSync('git', a, { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    g('init', '-q', '-b', 'main');
    await grava(project, 'docs/ai/reports/P1.F1.T1-relatorio.md', '# Relatório\n\nTudo certo.\n');
    g('add', '.');
    const ignora = ['--ignore', '^\.ai/(brain|skills|rules|agents|templates|references)/', '--ignore', '^\.agents/', '--ignore', '^\.claude/(skills|agents)/'];
    assert.equal(PRE_COMMIT_HOOK.includes("--ignore '^\.ai/(brain|skills|rules|agents|templates|references)/'"), true, 'o teste espelha os mesmos --ignore do hook');
    const roda = () => spawnSync(process.execPath, [SCRIPT, '--staged', ...ignora], { cwd: project, encoding: 'utf8' });
    assert.equal(roda().status, 0);
    await grava(project, 'docs/ai/reports/P1.F1.T2-relatorio.md', `# Relatório\n\nSEEDGRID_DB_PASSWORD=${hex()}\n`);
    await grava(project, 'docs/ai/handoffs/P1.F1.T2-handoff.md', `# Handoff\n\njwtSecret: "${hex()}"\n`);
    g('add', '.');
    const r = roda();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /P1\.F1\.T2-relatorio\.md/);
    assert.match(r.stderr, /P1\.F1\.T2-handoff\.md/);
  });
});
