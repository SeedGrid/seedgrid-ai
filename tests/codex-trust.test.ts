import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'smol-toml';
import { LIMITE_HOOKS, MARCA_CONFIANCA, removeCodexTrust, setupCodexTrust } from '../src/core/codex-trust.js';

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** Mundo de teste: projeto e CODEX_HOME em pastas temporarias (o config real do usuario nunca entra). */
function mundo(config?: string, home = true) {
  const base = mkdtempSync(path.join(tmpdir(), 'sg-trust-'));
  dirs.push(base);
  const projeto = path.join(base, 'meu-projeto');
  mkdirSync(projeto);
  const codex = path.join(base, 'codex-home');
  if (home) mkdirSync(codex);
  const cfg = path.join(codex, 'config.toml');
  if (home && config !== undefined) writeFileSync(cfg, config);
  const env = { CODEX_HOME: codex } as NodeJS.ProcessEnv;
  const ts = () => new Date('2026-12-22T10:20:30Z');
  return { projeto, codex, cfg, env, opts: { env, now: ts } };
}
const ler = (f: string) => readFileSync(f, 'utf8');
const baks = (codex: string) => readdirSync(codex).filter((n) => n.endsWith('.bak'));
const DONO = '# meu config\nmodel = "x"\n\n[projects.\'/outro/projeto\']\ntrust_level = "trusted"\n\n[mcp_servers.a]\nurl = "https://x"\n';

test('sem o alvo codex: nada a fazer (null)', async () => {
  const w = mundo(DONO);
  assert.equal(await setupCodexTrust(w.projeto, ['claude'], w.opts), null);
  assert.equal(ler(w.cfg), DONO);
});

test('sem a pasta do Codex: nao cria nada e avisa', async () => {
  const w = mundo(undefined, false);
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'skipped');
  assert.match(r?.reason ?? '', /não existe; nada foi criado/);
  assert.equal(existsSync(w.codex), false);
});

test('config.toml inexistente (pasta existe): cria so com a secao, TOML valido, sem copia', async () => {
  const w = mundo();
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'added');
  const t = ler(w.cfg);
  assert.equal(t, `${MARCA_CONFIANCA}\n[projects.'${path.resolve(w.projeto)}']\ntrust_level = "trusted"\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(parse(t))), { projects: { [path.resolve(w.projeto)]: { trust_level: 'trusted' } } });
  assert.deepEqual(baks(w.codex), []);
});

test('grava preservando o resto byte a byte, com copia igual ao original; repetido e idempotente', async () => {
  const w = mundo(DONO);
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'added');
  const t = ler(w.cfg);
  assert.ok(t.startsWith(DONO + '\n' + MARCA_CONFIANCA + '\n'), 'o original fica intacto no inicio');
  assert.equal(ler(r!.backup!), DONO);
  assert.equal(baks(w.codex).length, 1);
  assert.equal((parse(t).projects as Record<string, { trust_level: string }>)[path.resolve(w.projeto)]?.trust_level, 'trusted');
  const r2 = await setupCodexTrust(w.projeto, ['codex'], { ...w.opts, now: () => new Date('2026-12-22T11:00:00Z') });
  assert.equal(r2?.status, 'present');
  assert.equal(ler(w.cfg), t);
  assert.equal(baks(w.codex).length, 1, 'sem nova copia');
});

test('arquivo sem quebra de linha final e arquivo CRLF: cada um mantem o seu fim de linha', async () => {
  const a = mundo('a = 1');
  await setupCodexTrust(a.projeto, ['codex'], a.opts);
  assert.ok(ler(a.cfg).startsWith('a = 1\n' + MARCA_CONFIANCA), 'sem newline final: um só fim de linha antes do bloco');
  const b = mundo('a = 1\r\nb = 2\r\n');
  await setupCodexTrust(b.projeto, ['codex'], b.opts);
  const t = ler(b.cfg);
  assert.ok(t.startsWith('a = 1\r\nb = 2\r\n\r\n' + MARCA_CONFIANCA + '\r\n'));
  assert.ok(!/(?<!\r)\n/.test(t), 'nenhum LF solto');
});

test('nunca sobrepoe: untrusted e outro valor so avisam; ja trusted (outra grafia do caminho) e present', async () => {
  const p = (w: ReturnType<typeof mundo>) => path.resolve(w.projeto);
  for (const nivel of ['untrusted', 'qualquer']) {
    const w = mundo();
    const cfg = `[projects.'${p(w)}']\ntrust_level = "${nivel}"\n`;
    writeFileSync(w.cfg, cfg);
    const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
    assert.equal(r?.status, 'skipped');
    assert.match(r?.reason ?? '', new RegExp(`trust_level = "${nivel}"`));
    assert.equal(ler(w.cfg), cfg);
    assert.deepEqual(baks(w.codex), []);
  }
  const w = mundo();
  const outra = p(w).replace(/\\/g, '/') + '/';
  const cfg = `[projects.'${outra}']\ntrust_level = "trusted"\n`;
  writeFileSync(w.cfg, cfg);
  assert.equal((await setupCodexTrust(w.projeto, ['codex'], w.opts))?.status, 'present');
  assert.equal(ler(w.cfg), cfg);
});

test('TOML invalido ou caminho com aspas simples: nao altera', async () => {
  const w = mundo('isto = = nao e toml');
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'skipped');
  assert.match(r?.reason ?? '', /inválido/);
  assert.equal(ler(w.cfg), 'isto = = nao e toml');
  const q = mundo(DONO);
  const r2 = await setupCodexTrust(path.join(q.projeto, "o'neil"), ['codex'], q.opts);
  assert.equal(r2?.status, 'skipped');
  assert.match(r2?.reason ?? '', /aspas simples/);
  assert.equal(ler(q.cfg), DONO);
});

test('o aviso da confianca dos hooks acompanha o resultado e diz o que se sabe e o que falta', async () => {
  const w = mundo(DONO);
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.ok(r?.reason.includes(LIMITE_HOOKS));
  assert.match(LIMITE_HOOKS, /hooks\.state/);
  assert.match(LIMITE_HOOKS, /\/hooks/);
});

test('remove tira so o que o toolkit gravou e devolve o arquivo byte a byte; cria copia', async () => {
  const w = mundo(DONO);
  await setupCodexTrust(w.projeto, ['codex'], w.opts);
  const depoisDoInit = ler(w.cfg);
  const r = await removeCodexTrust(w.projeto, { ...w.opts, now: () => new Date('2026-12-22T12:00:00Z') });
  assert.equal(r?.status, 'added');
  assert.equal(ler(w.cfg), DONO);
  assert.equal(ler(r!.backup!), depoisDoInit);
  assert.equal(await removeCodexTrust(w.projeto, w.opts), null, 'segunda vez: nada a fazer');
  // config que so tinha a secao do toolkit: sobra vazio
  const v = mundo();
  await setupCodexTrust(v.projeto, ['codex'], v.opts);
  await removeCodexTrust(v.projeto, v.opts);
  assert.equal(ler(v.cfg), '');
});

test('remove nao toca confianca do dono (sem a marca) nem a secao editada depois', async () => {
  const w = mundo();
  const cfg = `[projects.'${path.resolve(w.projeto)}']\ntrust_level = "trusted"\n`;
  writeFileSync(w.cfg, cfg);
  assert.equal(await removeCodexTrust(w.projeto, w.opts), null);
  assert.equal(ler(w.cfg), cfg);
  const e = mundo();
  await setupCodexTrust(e.projeto, ['codex'], e.opts);
  writeFileSync(e.cfg, ler(e.cfg).replace('"trusted"', '"untrusted"'));
  const antes = ler(e.cfg);
  assert.equal(await removeCodexTrust(e.projeto, e.opts), null);
  assert.equal(ler(e.cfg), antes);
  // outro projeto marcado pelo toolkit fica
  const m = mundo();
  const outro = path.join(path.dirname(m.projeto), 'outro');
  mkdirSync(outro);
  await setupCodexTrust(m.projeto, ['codex'], { ...m.opts, now: () => new Date('2026-12-22T10:00:00Z') });
  await setupCodexTrust(outro, ['codex'], { ...m.opts, now: () => new Date('2026-12-22T10:00:01Z') });
  await removeCodexTrust(m.projeto, { ...m.opts, now: () => new Date('2026-12-22T10:00:02Z') });
  const sobra = parse(ler(m.cfg)).projects as Record<string, unknown>;
  assert.deepEqual(Object.keys(sobra), [path.resolve(outro)]);
});

test('trava de teste: dentro do node --test e sem CODEX_HOME o config real nao e tocado', async () => {
  const w = mundo(DONO);
  const antes = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = 'child-v8';
  try {
    const r = await setupCodexTrust(w.projeto, ['codex'], { env: {} as NodeJS.ProcessEnv });
    assert.equal(r?.status, 'skipped');
    assert.match(r?.reason ?? '', /config real do Codex não é tocado/);
    assert.equal(await removeCodexTrust(w.projeto, { env: {} as NodeJS.ProcessEnv }), null);
  } finally {
    if (antes === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = antes;
  }
});

test('cópias no mesmo segundo nunca se sobrescrevem (gravar e remover seguidos)', async () => {
  const w = mundo(DONO);
  const a = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  const b = await removeCodexTrust(w.projeto, w.opts); // mesmo relógio fixo = mesmo segundo
  assert.equal(b?.status, 'added');
  assert.notEqual(a?.backup, b?.backup);
  assert.equal(baks(w.codex).length, 2);
  assert.equal(ler(a!.backup!), DONO);
  assert.equal(ler(w.cfg), DONO);
});

test('I1: SEEDGRID_AI_SKIP_CODEX_TRUST=1 desliga gravar e remover, mesmo com CODEX_HOME', async () => {
  const w = mundo(DONO);
  const env = { ...w.env, SEEDGRID_AI_SKIP_CODEX_TRUST: '1' } as NodeJS.ProcessEnv;
  const r = await setupCodexTrust(w.projeto, ['codex'], { ...w.opts, env });
  assert.equal(r?.status, 'skipped');
  assert.match(r?.reason ?? '', /SEEDGRID_AI_SKIP_CODEX_TRUST/);
  assert.equal(ler(w.cfg), DONO);
  assert.deepEqual(baks(w.codex), []);
  await setupCodexTrust(w.projeto, ['codex'], w.opts);
  const gravado = ler(w.cfg);
  assert.equal(await removeCodexTrust(w.projeto, { ...w.opts, env }), null);
  assert.equal(ler(w.cfg), gravado, 'o remove também não toca com a variável');
});

test('I2: remove com [projects] vazio declarado pelo dono tira a confiança do toolkit', async () => {
  const w = mundo('[projects]\n');
  assert.equal((await setupCodexTrust(w.projeto, ['codex'], w.opts))?.status, 'added');
  const r = await removeCodexTrust(w.projeto, w.opts);
  assert.equal(r?.status, 'added');
  assert.equal(ler(w.cfg), '[projects]\n');
});

test('S1: init seguido de remove devolve o arquivo byte a byte (sem newline final, só comentários, EOL misto, vazio, só espaços, linhas em branco no fim)', async () => {
  const casos = ['a = 1', '# só comentário', '# c1\n# c2\n', 'a = 1\r\nb = 2\n', 'a = 1\nb = 2\r\n', '', '  ', '\n', 'a = 1\n\n\n', '\ufeffa = 1\n', '[projects]\n', 'x = "é"\n'];
  for (const original of casos) {
    const w = mundo();
    writeFileSync(w.cfg, original);
    const a = await setupCodexTrust(w.projeto, ['codex'], w.opts);
    assert.equal(a?.status, 'added', JSON.stringify(original));
    const r = await removeCodexTrust(w.projeto, w.opts);
    assert.equal(r?.status, 'added', JSON.stringify(original));
    assert.equal(Buffer.compare(readFileSync(w.cfg), Buffer.from(original, 'utf8')), 0, 'volta byte a byte: ' + JSON.stringify(original));
  }
});

test('S2: config com bytes que não são UTF-8 válido: nem grava nem remove, e o arquivo fica intacto', async () => {
  const w = mundo();
  const ruim = Buffer.concat([Buffer.from('# nome \n', 'utf8'), Buffer.from([0xe9, 0xff, 0xfe]), Buffer.from('\na = 1\n', 'utf8')]);
  writeFileSync(w.cfg, ruim);
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'skipped');
  assert.match(r?.reason ?? '', /UTF-8/);
  assert.equal(Buffer.compare(readFileSync(w.cfg), ruim), 0);
  assert.deepEqual(baks(w.codex), []);
  const r2 = await removeCodexTrust(w.projeto, w.opts);
  assert.equal(r2?.status, 'skipped');
  assert.equal(Buffer.compare(readFileSync(w.cfg), ruim), 0);
});

test('QA: a seção nova que alteraria o significado do config (projects inline) não é gravada nem copiada', async () => {
  const dono = '# dono\nprojects = { }\nmodel = "x"\n';
  const w = mundo(dono);
  const r = await setupCodexTrust(w.projeto, ['codex'], w.opts);
  assert.equal(r?.status, 'skipped');
  assert.equal(ler(w.cfg), dono);
  assert.deepEqual(baks(w.codex), []);
});
