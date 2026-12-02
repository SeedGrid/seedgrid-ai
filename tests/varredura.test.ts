import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// build-test/tests/varredura.test.js -> raiz do repositorio
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKILL = path.join(ROOT, 'seedgridKB', 'SeedGrid', 'Toolkit', 'skills', 'sg-diagnostico');
const ENGINE = path.join(SKILL, 'scripts', 'varredura.mjs');
const eng: any = await import(pathToFileURL(ENGINE).href);
const registro = eng.carregarRegistro();

type Tree = Record<string, string>;
function withTree(files: Tree, fn: (dir: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'varredura-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(dir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, 'utf8');
    }
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const EMPRESA = 'frontend/app/security/companies/company_edit/page.tsx';
const SAFE_MENU = 'export const navItems = [\n  {\n    href: "/security",\n    label: "Seguranca",\n    children: [\n      { href: "/security/users/user_list", label: "Usuarios" },\n    ],\n  },\n];\n';
const SHELL_CFG = 'const userMenu = [{ id: "settings", label: "Configurações", url: "/configuracao/display_settings" }];';

/** Um caso ruim e um bom por id de regra do script (controle negativo). */
const CASOS: Record<string, { ruim: Tree; bom: Tree }> = {
  'campo-mascarado': {
    ruim: { 'frontend/app/u/user_edit/page.tsx': '<SgInputText id="user-phone" label="Telefone" />' },
    bom: { 'frontend/app/u/user_edit/page.tsx': '<SgInputPhone id="user-phone" label="Telefone" />' },
  },
  'empresa-campo-texto': {
    ruim: { [EMPRESA]: '<SgInputText id="company-email" label="E-mail" />' },
    bom: { [EMPRESA]: '<SgInputEmail id="company-email" label="E-mail" />' },
  },
  'empresa-cnpj-sem-busca': {
    ruim: { [EMPRESA]: '<SgInputCNPJ id="company-cnpj" validateWithPublicaCnpj />' },
    bom: { [EMPRESA]: '<SgInputCNPJ id="company-cnpj" validateWithPublicaCnpj onPublicaCnpjResult={x} />' },
  },
  'empresa-cep-sem-busca': {
    ruim: { [EMPRESA]: '<SgInputPostalCode id="company-cep" onViaCepResult={x} />' },
    bom: { [EMPRESA]: '<SgInputPostalCode id="company-cep" validateWithViaCep onViaCepResult={x} />' },
  },
  'empresa-tipo-pessoa': {
    ruim: { [EMPRESA]: '<SgSelect label="Tipo de pessoa" />' },
    bom: { [EMPRESA]: '<SgSelect label="Porte" />' },
  },
  'menu-seguranca-solto': {
    ruim: { 'frontend/app/data.ts': 'export const navItems = [\n  { href: "/security/users/user_list", label: "Usuarios" },\n];\n' },
    bom: { 'frontend/app/data.ts': SAFE_MENU },
  },
  'menu-ordem': {
    ruim: { 'frontend/app/data.ts': ['export const navItems = [', '  { href: "/security/companies/company_list", label: "Empresas" },', '  { href: "/midias/media_list", label: "Midias" },', '];', ''].join('\n') },
    bom: { 'frontend/app/data.ts': ['export const navItems = [', '  { href: "/midias/media_list", label: "Midias" },', '  { href: "/security/companies/company_list", label: "Empresas" },', '];', ''].join('\n') },
  },
  'configuracao-duplicada-no-menu': {
    ruim: { 'frontend/app/components/Shell.tsx': SHELL_CFG, 'frontend/app/data.ts': 'export const navItems = [\n  { href: "/configuracao/display_settings", label: "Config" },\n];\n' },
    bom: { 'frontend/app/components/Shell.tsx': SHELL_CFG, 'frontend/app/data.ts': 'export const navItems = [\n  { href: "/dispositivos", label: "Dispositivos" },\n];\n' },
  },
  'contador-requests-por-padrao': {
    ruim: { 'backend/src/AppUsageMeters.java': 'class A { List<X> m(){ return List.of(new UsageMeterDefinition(REQUESTS, "Requisicoes")); } }' },
    bom: { 'backend/src/AppUsageMeters.java': 'class A { List<X> m(){ return List.of(new UsageMeterDefinition("exports", "Exportacoes")); } }' },
  },
  'instrucao-admin-no-cliente': {
    ruim: { 'frontend/app/assinatura/View.tsx': 'const t = "Cadastre o ID de preco do Stripe nesse plano";' },
    bom: { 'admin/app/plans/plan_edit/page.tsx': 'const t = "Cadastre o ID de preco do Stripe nesse plano";' },
  },
  'botao-grava-com-void': {
    ruim: { 'frontend/app/a/page.tsx': '<SgButton onClick={() => void salvar()} />' },
    bom: { 'frontend/app/a/page.tsx': '<SgButton onClick={() => salvar()} />' },
  },
  'form-onsubmit-grava': {
    ruim: { 'frontend/app/a/page.tsx': '<form onSubmit={onSubmit}><SgButton type="submit" /></form>' },
    bom: { 'frontend/app/a/page.tsx': '<form onSubmit={(event) => event.preventDefault()}><SgButton type="submit" onClick={() => salvar()} /></form>' },
  },
  'console-log-sensivel': {
    ruim: { 'frontend/lib/http.ts': 'export function f(init: RequestInit) {\n  console.log("[API Request] Headers:", init.headers);\n}\n' },
    bom: { 'frontend/lib/http.ts': 'console.log("carregou a tela");\n' },
  },
  'sino-despacha-por-tipo': {
    ruim: { 'frontend/app/components/Shell.tsx': 'function abrir(n) { switch (n.type) { case "backup.finished": baixar(n); break; default: break; } }' },
    bom: { 'frontend/lib/notification-actions.ts': 'export function registra(reg) { reg("backup.finished", { run: baixar }); }' },
  },
  'nome-do-produto-fixo': {
    ruim: { 'frontend/app/page.tsx': 'export default function P() { return <h1>Bem-vindo ao SeedGrid Report</h1>; }' },
    bom: { 'frontend/app/page.tsx': 'export default function P() { return <h1>{PRODUCT_NAME}</h1>; }' },
  },
  'token-de-tema-inexistente': {
    ruim: { 'frontend/app/a.tsx': 'export const css = { color: "var(--sg-color-text)" };' },
    bom: { 'frontend/app/a.tsx': 'export const css = { color: "rgb(var(--sg-text))" };' },
  },
  'salvar-sem-gate': {
    ruim: { 'frontend/app/security/users/user_edit/page.tsx': '<SgButton\n  label="Salvar"\n  enabled={!submitting}\n  onClick={() => submitUser()}\n/>' },
    bom: { 'frontend/app/security/users/user_edit/page.tsx': '<SgButton\n  label="Salvar"\n  enabled={saveReady}\n  onClick={() => submitUser()}\n/>' },
  },
  'sg-disabled': {
    ruim: { 'frontend/app/a/page.tsx': '<SgButton disabled={salvando} />' },
    bom: { 'frontend/app/a/page.tsx': '<SgButton enabled={!salvando} />' },
  },
};

test('registro: campos obrigatórios, ids únicos, notas da KB existentes e check coerente com o script', () => {
  const ids = new Set<string>();
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'seedgridKB', 'manifest.json'), 'utf8'));
  for (const r of registro.regras) {
    assert.ok(!ids.has(r.id), `id repetido: ${r.id}`);
    ids.add(r.id);
    for (const k of ['titulo', 'versao', 'tema', 'significado', 'exemplo', 'correcao', 'nota']) assert.ok(typeof r[k] === 'string' && r[k].length > 0, `${r.id}: falta ${k}`);
    assert.match(r.versao, /^\d+\.\d+\.\d+$/, r.id);
    assert.ok(eng.compararVersao(r.versao, manifest.contentVersion) <= 0, `${r.id}: versão ${r.versao} acima do conteúdo ${manifest.contentVersion}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'seedgridKB', ...r.nota.split('/'))), `${r.id}: nota inexistente ${r.nota}`);
    const modos = [r.check, r.verificadoPor, r.conferirAMao].filter(Boolean).length;
    assert.equal(modos, 1, `${r.id}: deve ter exatamente um de check, verificadoPor ou conferirAMao`);
    if (r.verificadoPor) assert.ok(registro.regras.some((x: any) => x.id === r.verificadoPor && x.check), `${r.id}: verificadoPor inválido`);
    if (r.check) {
      const src = fs.readFileSync(path.join(SKILL, 'scripts', 'checks', `${r.check.script}.mjs`), 'utf8');
      for (const regra of r.check.regras) {
        assert.ok(src.includes(`'${regra}'`), `${r.id}: o script ${r.check.script} não emite a regra ${regra}`);
        assert.ok(CASOS[regra], `${r.id}: falta caso ruim/bom (controle negativo) para ${regra} em tests/varredura.test.ts`);
      }
    }
  }
});

test('registro: toda regra que o check-padroes-tela emite está no registro (nada fica sem significado)', () => {
  const src = fs.readFileSync(path.join(SKILL, 'scripts', 'checks', 'check-padroes-tela.mjs'), 'utf8');
  const emitidas = new Set([...src.matchAll(/\badd\('([a-z0-9-]+)'/g)].map((m) => m[1]).concat([...src.matchAll(/\['Sg\w+', \[[^\]]*\], '([a-z0-9-]+)'\]/g)].map((m) => m[1])));
  const registradas = new Set(registro.regras.flatMap((r: any) => (r.check?.script === 'check-padroes-tela' ? r.check.regras : [])));
  for (const e of emitidas) assert.ok(registradas.has(e), `regra ${e} do check-padroes-tela sem entrada em regras-por-versao.json`);
});

for (const [regra, caso] of Object.entries(CASOS)) {
  const entrada = registro.regras.find((r: any) => r.check?.regras.includes(regra));
  test(`varredura: ${entrada?.id ?? '?'} (${regra}) acusa o caso ruim e não acusa o bom`, () => {
    assert.ok(entrada, `sem entrada no registro para ${regra}`);
    withTree(caso.ruim, (dir) => {
      const res = eng.varrer(dir, { registro });
      const r = res.regras.find((x: any) => x.id === entrada.id);
      assert.ok(r.quantidade >= 1, `${regra}: esperava violação`);
      assert.ok(r.violacoes.some((v: any) => v.regra === regra), `${regra}: violação com outro id`);
      assert.ok(r.arquivos.length >= 1);
    });
    withTree(caso.bom, (dir) => {
      const res = eng.varrer(dir, { registro });
      const r = res.regras.find((x: any) => x.id === entrada.id);
      assert.equal(r.quantidade, 0, `${regra}: o caso bom não pode reprovar`);
    });
  });
}

test('intervalo: só as regras que entraram depois de `de` até `ate`', () => {
  const ids = (de?: string, ate?: string) => eng.regrasDoIntervalo(registro, { de, ate }).map((r: any) => r.id);
  assert.ok(!ids('0.8.3', '0.8.5').includes('FE-38'), 'FE-38 é da 0.8.3, não é nova para quem está na 0.8.3');
  assert.ok(!ids('0.8.3', '0.8.5').includes('BE-70'));
  assert.ok(ids('0.8.3', '0.8.5').includes('FE-43'));
  assert.deepEqual(ids('0.8.5', '0.8.5'), [], 'produto em dia: nenhuma regra nova');
  assert.ok(ids('0.8.4', '0.8.4').length === 0);
  assert.ok(ids(undefined, '0.8.3').includes('FE-38') && !ids(undefined, '0.8.3').includes('FE-43'));
  assert.ok(ids(undefined, undefined).length === registro.regras.length);
  assert.ok(ids('0.7.0', '0.8.5').includes('BE-70'));
});

test('intervalo: produto em dia (de = ate) não varre nada mesmo com violação plantada (controle negativo)', () => withTree(CASOS['sg-disabled']!.ruim, (dir) => {
  const res = eng.varrer(dir, { registro, de: '0.8.5', ate: '0.8.5' });
  assert.equal(res.regras.length, 0);
  assert.equal(res.totalViolacoes, 0);
  assert.match(eng.renderTabela(res).join('\n'), /0 violações/);
  const antigo = eng.varrer(dir, { registro, de: '0.8.4', ate: '0.8.5' });
  assert.equal(antigo.totalViolacoes, 1);
}));

test('à mão: regra sem check aparece como "conferir à mão" e nunca como violação', () => withTree({ 'frontend/app/a.txt': 'x' }, (dir) => {
  const res = eng.varrer(dir, { registro, de: '0.8.2', ate: '0.8.5' });
  const ids = res.aMao.map((m: any) => m.id);
  assert.ok(ids.includes('FE-36') && ids.includes('BE-75'));
  assert.equal(res.totalViolacoes, 0);
}));

test('produto: ignora .ai (cópias de boilerplate do toolkit) e node_modules', () => withTree({
  '.ai/boilerplates/x/frontend/app/a/page.tsx': '<SgButton disabled />',
  'frontend/node_modules/y/page.tsx': '<SgButton disabled />',
  'frontend/app/ok/page.tsx': '<SgButton enabled={false} />',
}, (dir) => {
  assert.equal(eng.varrer(dir, { registro, ids: ['FE-43'] }).totalViolacoes, 0);
}));

test('baseline do produto: violação aceita em .ai/local/auditoria-baseline.json não conta', () => withTree({
  ...CASOS['sg-disabled']!.ruim,
  '.ai/local/auditoria-baseline.json': JSON.stringify({ aceitas: ['FE-43|frontend/app/a/page.tsx'] }),
}, (dir) => {
  const res = eng.varrer(dir, { registro, ids: ['FE-43'] });
  assert.equal(res.totalViolacoes, 0);
  assert.equal(res.regras[0].aceitas, 1);
}));

test('CLI: --json por regra, filtro --regra, código de saída e --explicar', () => withTree(CASOS['botao-grava-com-void']!.ruim, (dir) => {
  const run = (...a: string[]) => spawnSync(process.execPath, [ENGINE, ...a], { encoding: 'utf8' });
  const r = run('--dir', dir, '--json', '--regra', 'FE-46');
  assert.equal(r.status, 1, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.regras.length, 1);
  assert.equal(j.regras[0].id, 'FE-46');
  assert.equal(j.regras[0].quantidade, 1);
  assert.equal(run('--dir', dir, '--json', '--regra', 'FE-43').status, 0);
  assert.equal(run('--dir', dir, '--regra', 'XX-99').status, 2);
  const ex = run('--explicar', 'fe-46');
  assert.equal(ex.status, 0);
  assert.match(ex.stdout, /Promise/);
  assert.match(ex.stdout, /Nota da KB: SeedGrid\/SeedGrid-components\/react\/buttons\/API\.md/);
}));

test('checks: --dir, --json e --regra em qualquer pasta (check-sg-enabled e check-padroes-tela)', () => withTree({
  'app/a/page.tsx': '<SgButton disabled />',
  'app/b/page.tsx': '<SgButton onClick={() => void salvar()} />',
}, (dir) => {
  const sg = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check-sg-enabled.mjs'), '--dir', dir, '--json'], { encoding: 'utf8' });
  assert.equal(sg.status, 1);
  assert.deepEqual(JSON.parse(sg.stdout).violacoes.map((v: any) => [v.regra, v.file]), [['sg-disabled', 'app/a/page.tsx']]);
  const pt = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check-padroes-tela.mjs'), '--dir', dir, '--no-baseline', '--json'], { encoding: 'utf8' });
  assert.equal(pt.status, 1);
  assert.deepEqual(JSON.parse(pt.stdout).violacoes.map((v: any) => v.regra), ['botao-grava-com-void']);
  const filtrado = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check-padroes-tela.mjs'), '--dir', dir, '--no-baseline', '--json', '--regra', 'menu-ordem'], { encoding: 'utf8' });
  assert.equal(filtrado.status, 0);
  assert.equal(JSON.parse(filtrado.stdout).violacoes.length, 0);
  const limpo = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check-sg-enabled.mjs'), '--dir', dir, '--json', '--regra', 'outra'], { encoding: 'utf8' });
  assert.equal(limpo.status, 0);
}));
