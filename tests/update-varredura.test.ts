import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { EXIT_OK } from '../src/commands/common.js';
import { initCommand } from '../src/commands/init.js';
import { updateCommand } from '../src/commands/update.js';
import { levantarReferencias } from '../src/core/pins.js';
import { bundledContentDir } from '../src/core/env.js';
import type { BuildRunner } from '../src/core/pins.js';
import { cleanupAll, copyContent, editManifest, snapshot, tempProject, writeText } from './helpers.js';
import { CASOS } from './varredura-casos.js';

const registro = JSON.parse(await readFile(path.join(bundledContentDir(), 'SeedGrid', 'Toolkit', 'skills', 'sg-diagnostico', 'data', 'regras-por-versao.json'), 'utf8'));

// versão atual do conteúdo empacotado: lida do manifest, para o teste não quebrar a cada release
const ATUAL: string = JSON.parse(await readFile(path.join(bundledContentDir(), 'manifest.json'), 'utf8')).contentVersion;
const ATUAL_RE = ATUAL.replace(/\./g, '\\.');

after(cleanupAll);

const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });

const POM = `<project>
  <properties>
    <seedgrid.login-tenancy.version>2026.11.1</seedgrid.login-tenancy.version>
    <seedgrid.realtime.version>2026.11.0</seedgrid.realtime.version>
  </properties>
</project>
`;
const PKG = JSON.stringify({ name: 'x', scripts: { build: 'next build' }, dependencies: { '@seedgrid/fe-core': '2026.11.1', '@seedgrid/fe-theme': '^2026.11.2', react: '19.0.0' } }, null, 2) + '\n';

const VIOLACOES: Record<string, string> = {
  'frontend/app/a/page.tsx': '<SgButton disabled={x} />\n', // FE-43
  'frontend/app/b/page.tsx': '<SgButton onClick={() => void salvar()} />\n', // FE-46
  'frontend/app/security/users/user_edit/page.tsx': '<SgButton label="Salvar" enabled={!busy} onClick={() => submitUser()} />\n', // FE-49
};
const LIMPOS: Record<string, string> = {
  'frontend/app/a/page.tsx': '<SgButton enabled={!x} />\n',
  'frontend/app/b/page.tsx': '<SgButton onClick={() => salvar()} />\n',
};

/** Produto instalado numa versão antiga do AIDLC (0.8.3), com git limpo, pins atrasados e as violações dadas. */
async function produtoDefasado(arquivos: Record<string, string>, versao = '0.8.3'): Promise<string> {
  const project = await tempProject('produto ');
  const src = await copyContent();
  await editManifest(src, (m) => {
    m.contentVersion = versao;
  });
  const r = await initCommand({ project, target: 'both', mode: 'shared', source: src });
  assert.equal(r.exitCode, EXIT_OK, r.lines.join('\n'));
  for (const [rel, txt] of Object.entries({ ...arquivos, 'backend/pom.xml': POM, 'frontend/package.json': PKG })) await writeText(project, rel, txt);
  git(project, 'init', '-b', 'main');
  git(project, 'add', '-A');
  git(project, 'commit', '-q', '-m', 'produto defasado');
  return project;
}

const okRunner = (chamadas: string[]): BuildRunner => async (cwd, cmd, args) => {
  chamadas.push(`${path.basename(cwd)}: ${cmd} ${args.join(' ')}`);
  return { code: 0, output: '' };
};
const falhaMvn = (chamadas: string[]): BuildRunner => async (cwd, cmd, args) => {
  chamadas.push(`${path.basename(cwd)}: ${cmd} ${args.join(' ')}`);
  return /mvn/.test(cmd) ? { code: 1, output: 'linha1\n[ERROR] cannot find symbol: method foo()\n' } : { code: 0, output: '' };
};

async function planos(project: string): Promise<string[]> {
  try {
    return (await readdir(path.join(project, 'docs', 'ai', 'plans'))).filter((n) => n.endsWith('.md'));
  } catch {
    return [];
  }
}
const semVersoes = (s: string) => s.replace(/\d{4}\.\d+\.\d+/g, 'V');
/** Tudo que é código do produto: fora o que o toolkit instala (.ai, .claude, .agents, .codex, AGENTS.md, CLAUDE.md) e os planos. */
async function codigo(project: string): Promise<Record<string, string>> {
  const snap = await snapshot(project, { ignoreBackups: true });
  return Object.fromEntries(Object.entries(snap).filter(([k]) => !/^(\.ai|\.claude|\.agents|\.codex|\.git|docs\/ai)\//.test(k) && !/^(AGENTS|CLAUDE)\.md$/.test(k)));
}

describe('update varre o produto, sobe os pins e cria o plano de correção (P206)', () => {
  test('produto defasado: tabela por regra, pins atualizados, build rodado, plano sem aviso e código além dos pins intacto', async () => {
    const project = await produtoDefasado(VIOLACOES);
    const antes = await codigo(project);
    const chamadas: string[] = [];
    const res = await updateCommand({ project, buildRunner: okRunner(chamadas) });
    assert.equal(res.exitCode, EXIT_OK, res.lines.join('\n'));
    const out = res.lines.join('\n');

    // tabela da varredura: as três regras plantadas, 1x cada, com significado e arquivo
    assert.match(out, new RegExp(`Varredura \\(regras novas entre 0\\.8\\.3 e ${ATUAL_RE}\\)`));
    for (const id of ['FE-43', 'FE-46', 'FE-49']) assert.match(out, new RegExp(`${id}\\s+1x`), id);
    assert.match(out, /frontend\/app\/a\/page\.tsx/);
    assert.match(out, /significa: .*enabled/);
    assert.match(out, /Conferir à mão \(sem check\): .*BE-75/);
    assert.doesNotMatch(out, /BE-70/, 'BE-70 é da 0.7.4: não é nova para quem está na 0.8.3');

    // pins: só pom.xml e package.json, sempre para cima, prefixo ^ preservado
    const ref = await levantarReferencias(bundledContentDir(), 'SeedGrid/Toolkit');
    const pom = await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8');
    assert.ok(pom.includes(`<seedgrid.login-tenancy.version>${ref.props.get('seedgrid.login-tenancy.version')}<`), pom);
    assert.ok(!pom.includes('2026.11.1<'));
    const pkg = JSON.parse(await readFile(path.join(project, 'frontend', 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies['@seedgrid/fe-core'], ref.npm.get('@seedgrid/fe-core'));
    assert.equal(pkg.dependencies['@seedgrid/fe-theme'], `^${ref.npm.get('@seedgrid/fe-theme')}`);
    assert.equal(pkg.dependencies.react, '19.0.0');
    assert.match(out, /Versões atualizadas: \d+ pin\(s\)/);
    assert.match(out, /backend\/pom\.xml: seedgrid\.login-tenancy\.version 2026\.11\.1 -> /);
    assert.ok(chamadas.some((c) => /backend: mvn/.test(c)) && chamadas.some((c) => /frontend: npm run build/.test(c)), chamadas.join(' / '));

    // o código do produto só mudou nos números de versão dos dois arquivos de pin
    const depois = await codigo(project);
    assert.deepEqual(Object.keys(depois).sort(), Object.keys(antes).sort());
    for (const k of Object.keys(antes)) {
      if (k === 'backend/pom.xml' || k === 'frontend/package.json') {
        assert.notEqual(depois[k], antes[k], k);
        assert.equal(semVersoes(depois[k]!), semVersoes(antes[k]!), `${k}: mudou além das versões`);
      } else assert.equal(depois[k], antes[k], `${k} não pode mudar`);
    }

    // plano de correção: proposto, formato da sg-plan-goal, sem aviso no controle.mjs status
    const nomes = await planos(project);
    assert.equal(nomes.length, 1);
    assert.match(nomes[0]!, new RegExp(`^P1-\\d{4}-\\d{2}-\\d{2}-correcao-aidlc-${ATUAL_RE}\\.md$`));
    const plano = await readFile(path.join(project, 'docs', 'ai', 'plans', nomes[0]!), 'utf8');
    assert.match(plano, /^status: proposto$/m);
    assert.match(plano, new RegExp(`^aidlc: ${ATUAL_RE}\\b`, 'm'));
    assert.match(plano, /^goal: \|/m);
    for (const id of ['FE-43', 'FE-46', 'FE-49']) assert.match(plano, new RegExp(`Corrigir ${id}:`));
    assert.match(plano, /Conferir à mão BE-75/);
    assert.match(plano, /Fase FIM/);
    assert.doesNotMatch(plano, /<definir/);
    const st = spawnSync(process.execPath, [path.join(project, '.ai', 'skills', 'sg-plan-goal', 'scripts', 'controle.mjs'), path.join(project, 'docs', 'ai', 'plans', nomes[0]!), 'status'], { encoding: 'utf8' });
    assert.equal(st.status, 0, st.stderr);
    assert.equal(st.stderr.trim(), '', `controle.mjs status deve sair sem aviso: ${st.stderr}`);
    assert.match(st.stdout, new RegExp(`AIDLC do plano: ${ATUAL_RE}`));
    const prox = spawnSync(process.execPath, [path.join(project, '.ai', 'skills', 'sg-plan-goal', 'scripts', 'controle.mjs'), path.join(project, 'docs', 'ai', 'plans', nomes[0]!), 'proximas'], { encoding: 'utf8' });
    assert.equal(prox.status, 0, prox.stderr);

    // as tarefas fecham quando a regra é corrigida: a varredura do produto de volta mostra 0 para a regra
    await writeText(project, 'frontend/app/a/page.tsx', LIMPOS['frontend/app/a/page.tsx']!);
    const v = spawnSync(process.execPath, [path.join(project, '.ai', 'skills', 'sg-diagnostico', 'scripts', 'varredura.mjs'), '--dir', project, '--regra', 'FE-43', '--json'], { encoding: 'utf8' });
    assert.equal(v.status, 0, v.stdout);
  });

  test('uma violação plantada de CADA regra com check: tabela e plano cobrem todas; controle.mjs status sem aviso', async () => {
    const plantadas: Record<string, string> = {};
    Object.values(CASOS).forEach((c, i) => {
      for (const [rel, txt] of Object.entries(c.ruim)) plantadas[`c${i}/${rel}`] = txt;
    });
    const project = await produtoDefasado(plantadas, '0.8.0');
    const res = await updateCommand({ project, semPins: true });
    const out = res.lines.join('\n');
    const ids = (registro.regras as { id: string; check?: unknown }[]).filter((r) => r.check).map((r) => r.id);
    assert.ok(ids.length >= 14);
    for (const id of ids) assert.match(out, new RegExp(`^\\s+${id}\\s+[1-9]\\d*x`, 'm'), `${id} ausente da tabela`);
    const nomes = await planos(project);
    assert.equal(nomes.length, 1);
    const arq = path.join(project, 'docs', 'ai', 'plans', nomes[0]!);
    const plano = await readFile(arq, 'utf8');
    for (const id of ids) assert.match(plano, new RegExp(`Corrigir ${id}:`), `${id} ausente do plano`);
    const ctl = path.join(project, '.ai', 'skills', 'sg-plan-goal', 'scripts', 'controle.mjs');
    const st = spawnSync(process.execPath, [ctl, arq, 'status'], { encoding: 'utf8' });
    assert.equal(st.status, 0, st.stderr);
    assert.equal(st.stderr.trim(), '', st.stderr);
    // uma fase por tema, mais a conferência à mão e a fase FIM
    const fases = [...plano.matchAll(/^## Fase (\S+) — (.+)$/gm)].map((m) => m[2]!);
    assert.ok(fases.includes('Botões e formulários') && fases.includes('Menu e navegação'), fases.join(' | '));
    assert.ok(fases.some((f) => /Conferir à mão/.test(f)));
  });

  test('segundo update (produto em dia): nenhuma regra nova, nenhum pin, nenhum plano novo (controle negativo)', async () => {
    const project = await produtoDefasado(VIOLACOES);
    await updateCommand({ project, buildRunner: okRunner([]) });
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '-m', 'update aplicado');
    const chamadas: string[] = [];
    const res = await updateCommand({ project, buildRunner: okRunner(chamadas) });
    assert.equal(res.exitCode, EXIT_OK);
    const out = res.lines.join('\n');
    assert.match(out, /nenhuma regra nova no intervalo; 0 violações/);
    assert.match(out, /Versões: nada a atualizar/);
    assert.match(out, /Plano de correção: não foi necessário/);
    assert.equal((await planos(project)).length, 1);
    assert.deepEqual(chamadas, []);
  });

  test('produto defasado sem violações plantadas: 0 violações e nenhum plano', async () => {
    const project = await produtoDefasado(LIMPOS);
    // sem pins atrasados também: usa as versões do AIDLC
    const ref = await levantarReferencias(bundledContentDir(), 'SeedGrid/Toolkit');
    await writeFile(path.join(project, 'backend', 'pom.xml'), `<p><seedgrid.login-tenancy.version>${ref.props.get('seedgrid.login-tenancy.version')}</seedgrid.login-tenancy.version></p>\n`);
    await writeFile(path.join(project, 'frontend', 'package.json'), JSON.stringify({ dependencies: { '@seedgrid/fe-core': ref.npm.get('@seedgrid/fe-core') } }) + '\n');
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '-m', 'pins em dia');
    const res = await updateCommand({ project, buildRunner: okRunner([]) });
    const out = res.lines.join('\n');
    assert.match(out, /0 violações nas regras com check/);
    assert.match(out, /Versões: nada a atualizar/);
    assert.deepEqual(await planos(project), []);
    assert.equal((res.report.planoCorrecao as unknown), undefined);
  });

  test('build quebrado: desfaz só os pins (arquivos idênticos aos de antes) e o plano registra o motivo (decisão P206.F0.D1)', async () => {
    const project = await produtoDefasado(LIMPOS);
    const pomAntes = await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8');
    const pkgAntes = await readFile(path.join(project, 'frontend', 'package.json'), 'utf8');
    const chamadas: string[] = [];
    const res = await updateCommand({ project, buildRunner: falhaMvn(chamadas) });
    assert.equal(res.exitCode, EXIT_OK, 'o update continua: só os pins são desfeitos');
    const out = res.lines.join('\n');
    assert.match(out, /Versões NÃO mantidas: o build falhou/);
    assert.match(out, /cannot find symbol/);
    assert.equal(await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8'), pomAntes);
    assert.equal(await readFile(path.join(project, 'frontend', 'package.json'), 'utf8'), pkgAntes);
    // o resto do update foi feito (lock novo) e o plano nasceu só por causa dos pins
    assert.match(await readFile(path.join(project, '.ai', 'toolkit-lock.json'), 'utf8'), new RegExp(`"contentVersion": "${ATUAL_RE}"`));
    const nomes = await planos(project);
    assert.equal(nomes.length, 1);
    const plano = await readFile(path.join(project, 'docs', 'ai', 'plans', nomes[0]!), 'utf8');
    assert.match(plano, /Subir seedgrid\.login-tenancy\.version de 2026\.11\.1 para /);
    assert.match(plano, /o build do produto falhou[^\n]*cannot find symbol/);
    const st = spawnSync(process.execPath, [path.join(project, '.ai', 'skills', 'sg-plan-goal', 'scripts', 'controle.mjs'), path.join(project, 'docs', 'ai', 'plans', nomes[0]!), 'status'], { encoding: 'utf8' });
    assert.equal(st.stderr.trim(), '', st.stderr);
  });

  test('árvore git suja ou sem git: varre e mostra, mas não mexe em versão', async () => {
    const project = await produtoDefasado(VIOLACOES);
    await writeText(project, 'frontend/app/novo.tsx', '<SgButton enabled />\n'); // arquivo novo não commitado
    const pomAntes = await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8');
    const chamadas: string[] = [];
    const res = await updateCommand({ project, buildRunner: okRunner(chamadas) });
    const out = res.lines.join('\n');
    assert.match(out, /FE-43\s+1x/);
    assert.match(out, /Versões não atualizadas: a árvore git tem \d+ alteração/);
    assert.equal(await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8'), pomAntes);
    assert.deepEqual(chamadas, []);
    assert.equal((await planos(project)).length, 1, 'o plano de correção (violações) é gerado mesmo sem mexer em versão');

    const semGit = await tempProject('sem git ');
    const r = await initCommand({ project: semGit, target: 'both', mode: 'shared', source: await (async () => { const s = await copyContent(); await editManifest(s, (m) => { m.contentVersion = '0.8.3'; }); return s; })() });
    assert.equal(r.exitCode, EXIT_OK);
    await writeText(semGit, 'backend/pom.xml', POM);
    const r2 = await updateCommand({ project: semGit, buildRunner: okRunner([]) });
    assert.match(r2.lines.join('\n'), /Versões não atualizadas: a pasta não é um repositório git/);
    assert.equal(await readFile(path.join(semGit, 'backend', 'pom.xml'), 'utf8'), POM);
  });

  test('--dry-run mostra a varredura e os pins sem gravar nada; --sem-varredura e --sem-pins desligam', async () => {
    const project = await produtoDefasado(VIOLACOES);
    const antes = await snapshot(project, { ignoreBackups: true });
    const res = await updateCommand({ project, dryRun: true, buildRunner: okRunner([]) });
    const out = res.lines.join('\n');
    assert.match(out, /FE-46\s+1x/);
    assert.match(out, /Versões \(simulação\): \d+ pin\(s\)/);
    assert.match(out, /Plano de correção: seria criado/);
    assert.deepEqual(await snapshot(project, { ignoreBackups: true }), antes);

    const sem = await updateCommand({ project, semVarredura: true, semPins: true, buildRunner: okRunner([]) });
    const o2 = sem.lines.join('\n');
    assert.match(o2, /Varredura desligada/);
    assert.match(o2, /--sem-pins/);
    assert.deepEqual(await planos(project), []);
    const pom = await readFile(path.join(project, 'backend', 'pom.xml'), 'utf8');
    assert.equal(pom, POM);
  });

  test('violação aceita em .ai/local/auditoria-baseline.json não entra na tabela nem no plano', async () => {
    const project = await produtoDefasado({ 'frontend/app/a/page.tsx': '<SgButton disabled={x} />\n' });
    await writeText(project, '.ai/local/auditoria-baseline.json', JSON.stringify({ aceitas: ['FE-43|frontend/app/a/page.tsx'] }));
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '-m', 'baseline');
    const res = await updateCommand({ project, semPins: true });
    assert.doesNotMatch(res.lines.join('\n'), /FE-43\s+[1-9]\d*x/);
    assert.match(res.lines.join('\n'), /1 já aceita\(s\)/);
    assert.deepEqual(await planos(project), []);
  });
});
