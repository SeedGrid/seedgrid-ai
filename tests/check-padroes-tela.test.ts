import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// build-test/tests/check-padroes-tela.test.js -> raiz do repositorio
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-padroes-tela.mjs');

function withTree(files: Record<string, string>, fn: (dir: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-padroes-tela-'));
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
const run = (dir: string, ...extra: string[]) => {
  const r = spawnSync(process.execPath, [SCRIPT, '--dir', dir, '--no-baseline', ...extra], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};

const ruins: Record<string, [Record<string, string>, string]> = {
  'campo de CEP com SgInputText': [{ 'app/company_edit/page.tsx': '<SgInputText id="company-postal-code" label="CEP" inputProps={{ value: v }} />' }, 'campo-mascarado'],
  'telefone com SgInputText': [{ 'app/x/user_edit/page.tsx': '<SgInputText\n  id="user-phone"\n  label="Telefone"\n/>' }, 'campo-mascarado'],
  'item de seguranca solto na raiz do menu': [{ 'frontend/app/data.ts': 'export const navItems = [\n  { href: "/security/users/user_list", label: "Usuarios" },\n];\n' }, 'menu-seguranca-solto'],
  'Empresas e Seguranca antes de itens do produto': [{ 'frontend/app/data.ts': ['export const navItems = [', '  { href: "/security/companies/company_list", label: "Empresas" },', '  { href: "/midias/media_list", label: "Midias" },', '];', ''].join('\n') }, 'menu-ordem'],
  'instrucao de admin no app do cliente': [{ 'frontend/app/assinatura/View.tsx': 'const t = "Cadastre o ID de preco do Stripe nesse plano";' }, 'instrucao-admin-no-cliente'],
  'console.log com cabecalho da requisicao': [{ 'frontend/lib/http.ts': 'export function f(init: RequestInit) {\n  console.log("[API Request] Headers:", init.headers);\n}\n' }, 'console-log-sensivel'],
  'console.log com corpo e senha': [{ 'frontend/app/auth/login.tsx': 'console.log("login", body, password);' }, 'console-log-sensivel'],
  'FE-39: e-mail da empresa com SgInputText': [{ 'frontend/app/security/companies/company_edit/page.tsx': '<SgInputText id="company-email" label="E-mail" inputProps={{ value: v }} />' }, 'empresa-campo-texto'],
  'FE-39: SgInputCNPJ sem a busca ligada': [{ 'frontend/app/auth/SignupForm.tsx': '<SgInputCNPJ id="signup-cnpj" validateWithPublicaCnpj />' }, 'empresa-cnpj-sem-busca'],
  'FE-39: SgInputPostalCode sem a busca ligada': [{ 'frontend/app/security/companies/company_edit/page.tsx': '<SgInputPostalCode id="company-cep" onViaCepResult={x} />' }, 'empresa-cep-sem-busca'],
  'FE-39: seletor Tipo de pessoa': [{ 'frontend/app/security/companies/company_edit/page.tsx': '<SgSelect label="Tipo de pessoa" />' }, 'empresa-tipo-pessoa'],
  'contador requests por padrao': [{ 'backend/src/AppUsageMeters.java': 'class A { List<X> m(){ return List.of(new UsageMeterDefinition(REQUESTS, "Requisicoes")); } }' }, 'contador-requests-por-padrao'],
};
for (const [nome, [files, regra]] of Object.entries(ruins)) {
  test(`reprova: ${nome}`, () => withTree(files, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(regra));
  }));
}

test('passa: exemplo corrigido (mascara, menu agrupado, texto no admin, contador do dominio)', () => withTree({
  'app/company_edit/page.tsx': '<SgInputText id="company-name" label="Nome" />\n<SgInputCpfCnpj id="company-doc" label="CNPJ" />',
  'frontend/app/data.ts': 'export const navItems = [\n  {\n    href: "/security",\n    label: "Seguranca",\n    children: [\n      { href: "/security/users/user_list", label: "Usuarios" },\n    ],\n  },\n];\n',
  'frontend/app/empresas/data.ts': 'export const navItems = [{ href: "/security/companies/company_list", label: "Empresas" }];',
  'admin/app/plans/plan_edit/page.tsx': 'const t = "Cadastre o ID de preco do Stripe";',
  'backend/src/AppUsageMeters.java': 'class A { List<X> m(){ return List.of(new UsageMeterDefinition("exports", "Exportacoes")); } }',
}, (dir) => {
  const r = run(dir);
  assert.equal(r.code, 0, r.out);
}));

test('baseline: entrada que deixou de ocorrer reprova (o baseline so encolhe)', () => withTree({
  'app/x_edit/page.tsx': '<SgInputText id="nome" label="Nome" />',
  'base.json': JSON.stringify({ conhecidas: ['campo-mascarado|app/x_edit/page.tsx'] }),
}, (dir) => {
  const r = spawnSync(process.execPath, [SCRIPT, '--dir', dir, '--baseline', path.join(dir, 'base.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(`${r.stdout}${r.stderr}`, /baseline obsoleto/);
}));

test('FE-46: onClick com void numa acao de gravacao reprova; devolver a Promise passa', () => {
  withTree({ 'app/a/page.tsx': '<SgButton onClick={() => void salvar()} />' }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1);
    assert.match(r.out, /botao-grava-com-void/);
  });
  withTree({ 'app/a/page.tsx': '<SgButton onClick={() => salvar()} />' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
  withTree({ 'app/a/page.tsx': '<SgButton onClick={() => void abrirDialogo()} />' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
});

test('FE-46: form com onSubmit que faz mais que preventDefault reprova; so preventDefault passa', () => {
  withTree({ 'app/a/page.tsx': '<form onSubmit={onSubmit}><SgButton type="submit" /></form>' }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1);
    assert.match(r.out, /form-onsubmit-grava/);
  });
  withTree({ 'app/a/page.tsx': '<form onSubmit={(event) => { void salvar(); }}><SgButton type="submit" /></form>' }, (dir) => {
    assert.equal(run(dir).code, 1);
  });
  withTree({ 'app/a/page.tsx': '<form onSubmit={(event) => event.preventDefault()}><SgButton type="submit" onClick={() => salvar()} /></form>' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
  withTree({ 'app/a/page.tsx': '<form onSubmit={(e) => e.preventDefault()}><input /></form>' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
});

test('passa: console.log sem dado sensivel e console de arquivo de teste', () => withTree({
  'frontend/lib/x.ts': 'console.log("carregou a tela");\n',
  'frontend/lib/y.test.ts': 'console.log("token", token);\n',
}, (dir) => {
  const r = run(dir);
  assert.equal(r.code, 0, r.out);
}));

test('FE-45: "Configuracoes" no sgUserMenu e tambem no menu lateral reprova; so no sgUserMenu passa', () => {
  const shell = 'const userMenu = [{ id: "settings", label: "Configurações", url: "/configuracao/display_settings" }];';
  withTree({
    'frontend/app/components/Shell.tsx': shell,
    'frontend/app/data.ts': 'export const navItems = [\n  { href: "/configuracao/display_settings", label: "Configuracao do Display" },\n];\n',
  }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /configuracao-duplicada-no-menu/);
  });
  withTree({
    'frontend/app/components/Shell.tsx': shell,
    'frontend/app/data.ts': 'export const navItems = [\n  { href: "/dispositivos", label: "Dispositivos" },\n];\n',
  }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
  // sem "Configuracoes" no sgUserMenu, /configuracao/* no menu lateral (admins dos boilerplates) nao reprova
  withTree({
    'admin/app/components/Shell.tsx': 'const userMenu = [{ id: "profile", label: "Meu perfil", url: "/perfil" }];',
    'admin/app/data.ts': 'export const navItems = [\n  { href: "/configuracao/moedas", label: "Moedas" },\n];\n',
  }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
});

test('FE-48: o host que despacha a acao do sino por type (switch ou if/else encadeado) reprova; registro por tipo passa', () => {
  withTree({
    'frontend/app/components/Shell.tsx': 'function abrir(n) { switch (n.type) { case "backup.finished": baixar(n); break; default: break; } }',
  }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /sino-despacha-por-tipo/);
  });
  withTree({
    'admin/lib/notification-actions.ts': 'export function abrir(n) { if (n.type === "backup.finished") baixar(n); else if (n.type === "backup.failed") ir(n); }',
  }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /sino-despacha-por-tipo/);
  });
  withTree({
    'frontend/lib/notification-actions.ts': '// nao use if (n.type === "a.b") nem n.type === "c.d"\nexport function registra(reg) { reg("backup.finished", { run: baixar }); reg("backup.failed", { run: ir }); }',
    'frontend/app/components/Shell.tsx': 'const x = n.type === "backup.finished";',
  }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
});

test('P180.F2.T17: nome fixo do produto em tela reprova; brand.ts, logo, comentario e teste passam', () => {
  withTree({
    'frontend/app/page.tsx': 'export default function P() { return <h1>Bem-vindo ao SeedGrid Report</h1>; }',
  }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /nome-do-produto-fixo/);
  });
  withTree({
    'frontend/lib/brand.ts': 'export const DEFAULT_PRODUCT_NAME = "SeedGrid App";',
    'frontend/app/components/SeedGridLogo.tsx': '<svg aria-label="SeedGrid App" />',
    'admin/app/page.tsx': '// antes dizia SeedGrid Report\nexport default function P() { return <h1>{PRODUCT_NAME}</h1>; }',
    'frontend/lib/brand.test.ts': 'expect(x).toBe("SeedGrid App");',
  }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
  });
});

test('FE-49 (P194.F1.T2): Salvar que grava sem enabled={saveReady} reprova; com saveReady e as excecoes passam', () => {
  const sem = '<SgButton\n  label="Salvar"\n  enabled={!submitting}\n  onClick={() => submitUser()}\n/>';
  withTree({ 'frontend/app/security/users/user_edit/page.tsx': sem }, (dir) => {
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /salvar-sem-gate/);
  });
  withTree({ 'admin/app/plans/plan_edit/page.tsx': '<SgButton label="Salvar" onClick={onSubmit} />' }, (dir) => {
    assert.equal(run(dir).code, 1);
  });
  withTree({ 'frontend/app/security/users/user_edit/page.tsx': '<SgButton\n  label="Salvar"\n  enabled={saveReady}\n  onClick={() => submitUser()}\n/>' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
  // sem botao que grava (so navega) e telas de excecao nao reprovam
  withTree({ 'frontend/app/x/x_edit/page.tsx': '<SgButton label="Voltar" onClick={() => router.push("/x")} />' }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
  withTree({ 'frontend/app/backup/export_edit/page.tsx': sem, 'admin/app/ai/models/model_edit/page.tsx': sem }, (dir) => {
    assert.equal(run(dir).code, 0);
  });
});
