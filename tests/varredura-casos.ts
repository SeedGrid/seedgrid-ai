export type Tree = Record<string, string>;

const EMPRESA = 'frontend/app/security/companies/company_edit/page.tsx';
const SAFE_MENU = 'export const navItems = [\n  {\n    href: "/security",\n    label: "Seguranca",\n    children: [\n      { href: "/security/users/user_list", label: "Usuarios" },\n    ],\n  },\n];\n';
const SHELL_CFG = 'const userMenu = [{ id: "settings", label: "Configurações", url: "/configuracao/display_settings" }];';

/** Um caso ruim e um bom por id de regra do script (controle negativo). */
export const CASOS: Record<string, { ruim: Tree; bom: Tree }> = {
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
  'mailer-security-mapeado': {
    ruim: { 'backend/src/main/resources/application.properties': 'seedgrid.security.mailer.host=${SEEDGRID_SECURITY_MAILER_HOST:localhost}\n' },
    bom: { 'backend/src/main/resources/application.properties': 'quarkus.http.port=8080\n' },
  },
  'mailer-security-sem-prefixo': {
    ruim: { 'backend/dev.env.example': '# ===== E-mail (security) =====\nSECURITY_MAILER_HOST=localhost\n' },
    bom: { 'backend/dev.env.example': '# ===== E-mail (security) =====\nSEEDGRID_SECURITY_MAILER_HOST=localhost\n' },
  },
  'env-chave-duplicada': {
    ruim: { 'backend/dev.env': '# ===== E-mail (security) =====\nSEEDGRID_SECURITY_MAILER_PASSWORD=a\n# ===== Outras =====\nSEEDGRID_SECURITY_MAILER_PASSWORD=b\n' },
    bom: { 'backend/dev.env': '# ===== E-mail (security) =====\nSEEDGRID_SECURITY_MAILER_PASSWORD=a\n' },
  },
  'mailer-fora-do-bloco': {
    ruim: { 'backend/dev.env': '# ===== E-mail do backup (backup) =====\nSEEDGRID_BACKUP_MAILER_HOST=h\nSEEDGRID_SECURITY_MAILER_HOST=h\n' },
    bom: { 'backend/dev.env': '# ===== E-mail do backup (backup) =====\nSEEDGRID_BACKUP_MAILER_HOST=h\n\n# ===== E-mail (security) =====\nSEEDGRID_SECURITY_MAILER_HOST=h\n' },
  },
  'sg-disabled': {
    ruim: { 'frontend/app/a/page.tsx': '<SgButton disabled={salvando} />' },
    bom: { 'frontend/app/a/page.tsx': '<SgButton enabled={!salvando} />' },
  },
};
