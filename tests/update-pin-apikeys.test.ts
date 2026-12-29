import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { EXIT_OK } from '../src/commands/common.js';
import { initCommand } from '../src/commands/init.js';
import { updateCommand } from '../src/commands/update.js';
import { bundledContentDir } from '../src/core/env.js';
import { calcularPins, levantarReferencias } from '../src/core/pins.js';
import type { BuildRunner } from '../src/core/pins.js';
import { cleanupAll, copyContent, editManifest, tempProject, writeText } from './helpers.js';

after(cleanupAll);

const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
const okRunner: BuildRunner = async () => ({ code: 0, output: '' });

const dep = (artifactId: string, versao: string) => `    <dependency>\n      <groupId>br.com.seedgrid</groupId>\n      <artifactId>${artifactId}</artifactId>\n      <version>${versao}</version>\n    </dependency>\n`;
const pomModular = (apikeys: string) => `<project>\n  <dependencies>\n${dep('seedgrid-apikeys', apikeys)}    <dependency>\n      <groupId>org.postgresql</groupId>\n      <artifactId>postgresql</artifactId>\n      <version>42.7.3</version>\n    </dependency>\n  </dependencies>\n</project>\n`;

async function produto(pom: string): Promise<string> {
  const project = await tempProject('produto ');
  const src = await copyContent();
  await editManifest(src, (m) => {
    m.contentVersion = '0.11.0';
  });
  const r = await initCommand({ project, target: 'both', mode: 'shared', source: src });
  assert.equal(r.exitCode, EXIT_OK, r.lines.join('\n'));
  await writeText(project, 'backend/pom.xml', pom);
  git(project, 'init', '-b', 'main');
  git(project, 'add', '-A');
  git(project, 'commit', '-q', '-m', 'produto modular antigo');
  return project;
}

describe('update sobe o apikeys do modular antigo (pin da matriz-produto, 0.11.2)', () => {
  test('a referência de apikeys vem da matriz e é 2026.12.5', async () => {
    const ref = await levantarReferencias(bundledContentDir(), 'SeedGrid/Toolkit');
    assert.equal(ref.artefatos.get('seedgrid-apikeys'), '2026.12.5');
  });

  test('modular antigo com apikeys 2026.12.1: sobe para 2026.12.5 e só isso muda', async () => {
    const antes = pomModular('2026.12.1');
    const project = await produto(antes);
    const res = await updateCommand({ project, buildRunner: okRunner });
    assert.equal(res.exitCode, EXIT_OK, res.lines.join('\n'));
    const depois = await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8');
    assert.equal(depois, antes.replace('2026.12.1', '2026.12.5'), 'só a versão do apikeys muda (postgresql 42.7.3 intacto)');
    assert.match(res.lines.join('\n'), /backend\/pom\.xml: seedgrid-apikeys 2026\.12\.1 -> 2026\.12\.5/);
  });

  test('controle: apikeys já em 2026.12.5 (ou mais novo) não muda', async () => {
    const ref = await levantarReferencias(bundledContentDir(), 'SeedGrid/Toolkit');
    for (const v of ['2026.12.5', '2026.12.9']) {
      const proj = await tempProject('controle ');
      await writeText(proj, 'backend/pom.xml', pomModular(v));
      const { mudancas, edicoes } = await calcularPins(proj, ref);
      assert.deepEqual(mudancas, [], v);
      assert.deepEqual(edicoes, [], v);
    }
  });
});
