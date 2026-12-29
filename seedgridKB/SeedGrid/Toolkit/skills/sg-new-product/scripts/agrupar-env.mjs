#!/usr/bin/env node
// Agrupa um dev.env / dev.env.example por bloco comentado, um por extension/finalidade
// ("# ===== Titulo (extension) ====="). Sem dependencias.
// Uso: node agrupar-env.mjs <arquivo> [--check]
//  - cada variavel leva consigo os comentarios imediatamente acima dela (inclusive os separados por linha em branco);
//  - banners antigos de secao ("# ====" / titulo curto / "# ====") e linhas "# --- X ---" sao regerados, nao copiados;
//  - chave duplicada: vale a ULTIMA (como no runtime); a anterior e removida e reportada;
//  - SO no .example (CLI: pelo nome do arquivo): o dev.env.example nao leva NADA de producao: comentario (ou trecho de comentarios seguidos) que fale de producao,
//    openssl, Stripe live etc. e descartado, e variavel comentada fica so "# NOME=" (o passo a passo esta em docs/publicar-em-producao.md);
//  - nada se perde: o numero de chaves unicas antes e depois e conferido;
//  - --check: nao grava; sai 1 se houver duplicata ou se o arquivo mudaria.
// O formato do bloco e combinado com o sg-dev-env (gerar-dev-env.mjs): "# ===== Titulo =====".
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BLOCOS = [
  ['Aplicacao e HTTP', /^(APP_NAME|HTTP_PORT|PRODUCT_PREFIX|OTEL_|QUARKUS_|LOG_)/],
  ['Banco de dados principal', /^(SEEDGRID_DB_|DB_|DATABASE_)/],
  ['Subdominio / multitenancy (subdomain-tenancy): dominio e bancos', /^SEEDGRID_SUBDOMAIN_TENANCY_(?!MAILER_|ADMIN_)/],
  ['Administrador inicial (subdomain-tenancy)', /^SEEDGRID_SUBDOMAIN_TENANCY_ADMIN_/],
  ['E-mail de confirmacao do subdominio (subdomain-tenancy)', /^SEEDGRID_SUBDOMAIN_TENANCY_MAILER_/],
  ['E-mail de boas-vindas e recuperacao de senha (security)', /^SEEDGRID_SECURITY_MAILER_/],
  ['Chaves JWT e criptografia (security)', /^(SECURITY_(PRIVATE|PUBLIC)_KEY|SEEDGRID_SECURITY_(ENCRYPTION|JWT)|MP_JWT_)/],
  ['Politica de senha (security)', /^(SECURITY_PASSWORD_|SEEDGRID_SECURITY_PASSWORD_|SECURITY_RBAC_)/],
  ['Avatar (security)', /^SEEDGRID_SECURITY_AVATAR_/],
  ['Primeiro administrador (security)', /^SEEDGRID_SECURITY_(FIRST_ADMIN|DEFAULT_COMPANY)/],
  ['Autenticacao: 2FA, auto-cadastro e links do front (security)', /^(SEEDGRID_SECURITY_|SECURITY_)/],
  ['Login social (security-social)', /^SEEDGRID_SOCIAL_/],
  ['Cadastro (login-tenancy)', /^(SEEDGRID_SIGNUP_|SEEDGRID_LOGIN_TENANCY_)/],
  ['Privacidade / criptografia de dados (privacy)', /^SEEDGRID_PRIVACY_/],
  ['Auditoria (audit)', /^SEEDGRID_AUDIT_/],
  ['E-mail do backup (backup)', /^SEEDGRID_BACKUP_MAILER_/],
  ['Armazenamento do backup (backup)', /^SEEDGRID_BACKUP_/],
  ['WhatsApp (whatsapp)', /^SEEDGRID_WHATSAPP_/],
  ['Tempo real (realtime / Pulse)', /^SEEDGRID_REALTIME_/],
  ['Cobranca e trial (billing)', /^(SEEDGRID_BILLING_|SEEDGRID_TRIAL_|STRIPE_)/],
  ['Robo de pricing de IA (pricing)', /^(SEEDGRID_PRICING_|SEEDGRID_AI_)/],
  ['Anexos clinicos (produto)', /^APP_CLINICO_/],
];
export const OUTROS = 'Outras variaveis';
const SEP = '\u0000SEP'; // fim de secao antigo: comentario pendente pertence a variavel anterior
export const AVISO_CHAVE = '# SO PARA TESTE: nao use em producao (veja docs/publicar-em-producao.md)';
export const PRODUCAO = /openssl|\bPRD\b|prd_|produ[cç][aã]o|production|sk_live|whsec|\blive\b|contabo|easypanel/i;
const reCom = /^# [A-Z][A-Z0-9_]*=/;
const reChave = /^([A-Za-z_][A-Za-z0-9_]*)=/;

// Trechos de comentarios seguidos que falam de producao somem (so depois da 1a variavel: o preambulo e' aviso).
function semProducao(linhas) {
  const k0 = linhas.findIndex((l) => reChave.test(l));
  const r = [];
  for (let i = 0; i < linhas.length;) {
    if (k0 < 0 || i < k0 || !/^#/.test(linhas[i]) || /^# =+\s*$/.test(linhas[i]) || /^# ===== /.test(linhas[i])) { r.push(linhas[i++]); continue; }
    let j = i;
    while (j < linhas.length && /^#/.test(linhas[j]) && !/^# =+\s*$/.test(linhas[j]) && !/^# ===== /.test(linhas[j])) j++;
    const trecho = linhas.slice(i, j);
    if (trecho.some((l) => l !== AVISO_CHAVE && PRODUCAO.test(l))) { r.push(SEP, ...trecho.filter((l) => reCom.test(l)).map((l) => l.replace(/^(# [A-Z][A-Z0-9_]*=).*$/, '$1'))); } // so a linha "# NOME=" sobrevive
    else r.push(...trecho.map((l) => l.replace(/^(# [A-Z][A-Z0-9_]*=).*$/, '$1')));
    i = j;
  }
  return r;
}

function limparBanners(linhas, exemplo) {
  if (exemplo) linhas = semProducao(linhas);
  const r = [];
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (/^# =+\s*$/.test(l)) {
      let j = i + 1;
      while (j < linhas.length && /^# /.test(linhas[j]) && !/^# =+\s*$/.test(linhas[j])) j++;
      if (j < linhas.length && /^# =+\s*$/.test(linhas[j]) && j - i - 1 <= 3) { i = j; r.push(SEP); continue; } // titulo antigo de secao
    }
    if (/^# --- .* ---\s*$/.test(l)) { r.push(SEP); continue; }
    if (/^# ===== .* =====\s*$/.test(l)) { r.push(SEP); continue; }
    r.push(l);
  }
  return r;
}

// exemplo: true so para o dev.env.example (versionado): la o filtro de producao e o corte "# NOME=valor" -> "# NOME=" valem.
// No dev.env real os comentarios e as variaveis comentadas do dev ficam intactos.
export function agruparEnv(texto, { exemplo = false } = {}) {
  const eol = texto.includes('\r\n') ? '\r\n' : '\n';
  const linhas = limparBanners(texto.split(/\r?\n/), exemplo);
  const entradas = []; const cabecalho = [];
  let pend = []; let viuChave = false;
  for (const l of linhas) {
    if (l === SEP) { if (entradas.length && pend.length) { entradas.at(-1).linhas.push(...pend); pend = []; } continue; }
    const m = reChave.exec(l);
    if (m) {
      if (!viuChave) { const i = pend.map((x) => x.startsWith('# ####')).lastIndexOf(true); if (i >= 0) { cabecalho.push(...pend.slice(0, i + 1)); pend = pend.slice(i + 1); } }
      viuChave = true; entradas.push({ chave: m[1], linhas: [...pend, l] }); pend = [];
    } else if (l.trim() === '') {
      if (!viuChave) { cabecalho.push(...pend, l); pend = []; } // antes da 1a variavel: preambulo
    } else pend.push(l);
  }
  const final = pend; // comentarios depois da ultima variavel

  const ultimo = new Map();
  entradas.forEach((e, i) => ultimo.set(e.chave, i));
  const dup = [];
  const unicas = entradas.filter((e, i) => { if (ultimo.get(e.chave) !== i) { dup.push(e.chave); return false; } return true; });

  const grupos = new Map();
  for (const e of unicas) {
    const alvo = (BLOCOS.find(([, re]) => re.test(e.chave)) ?? [OUTROS])[0];
    if (!grupos.has(alvo)) grupos.set(alvo, []);
    grupos.get(alvo).push(e);
  }
  const saida = cabecalho.filter((l, i, a) => !(l === '' && (i === 0 || a[i - 1] === '')));
  while (saida.length && saida.at(-1) === '') saida.pop();
  for (const nome of [...BLOCOS.map((b) => b[0]), OUTROS]) {
    const g = grupos.get(nome);
    if (!g) continue;
    saida.push('', `# ===== ${nome} =====`);
    for (const e of g) saida.push(...e.linhas);
  }
  if (final.length) saida.push('', '# ===== Notas =====', ...final);
  const novo = saida.join(eol) + eol;
  const antes = new Set(entradas.map((e) => e.chave)).size;
  const depois = new Set(novo.split(/\r?\n/).map((l) => reChave.exec(l)?.[1]).filter(Boolean)).size;
  if (antes !== depois) throw new Error(`agruparEnv: chaves antes=${antes} depois=${depois}`);
  return { texto: novo, duplicadas: [...new Set(dup)], chaves: depois, blocos: grupos.size };
}

// Chaves duplicadas e variaveis fora de bloco "# ===== ... =====" (para o guardiao de teste).
export function problemasDoEnv(texto) {
  const dup = []; const vistas = new Set(); const foraDeBloco = [];
  const producao = [];
  let bloco = false;
  for (const l of texto.split(/\r?\n/)) {
    if (/^# ===== .* =====\s*$/.test(l)) bloco = true;
    if (bloco && l !== AVISO_CHAVE && ((/^#/.test(l) && PRODUCAO.test(l)) || /sk_live|whsec_|openssl/i.test(l) || (reCom.test(l) && !/^# [A-Z][A-Z0-9_]*=$/.test(l)))) producao.push(l);
    const m = reChave.exec(l);
    if (!m) continue;
    if (vistas.has(m[1])) dup.push(m[1]); vistas.add(m[1]);
    if (!bloco) foraDeBloco.push(m[1]);
  }
  return { duplicadas: dup, foraDeBloco, producao };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/').replace(/^([a-z]):/i, (_, d) => `${d.toUpperCase()}:`) || process.argv[1]?.endsWith('agrupar-env.mjs')) {
  const [arq, flag] = process.argv.slice(2);
  if (!arq) { console.error('uso: agrupar-env.mjs <arquivo> [--check]'); process.exit(2); }
  const atual = readFileSync(arq, 'utf8');
  const r = agruparEnv(atual, { exemplo: /\.example$/i.test(arq) });
  if (r.duplicadas.length) console.error(`duplicadas (vale a ultima): ${r.duplicadas.join(', ')}`);
  const mudou = r.texto !== atual;
  if (flag === '--check') { console.error(mudou ? 'mudaria' : 'ok'); process.exit(mudou || r.duplicadas.length ? 1 : 0); }
  if (mudou) writeFileSync(arq, r.texto);
  console.error(`${arq}: ${r.chaves} chaves, ${r.blocos} blocos${mudou ? ' (gravado)' : ' (sem mudanca)'}`);
}
