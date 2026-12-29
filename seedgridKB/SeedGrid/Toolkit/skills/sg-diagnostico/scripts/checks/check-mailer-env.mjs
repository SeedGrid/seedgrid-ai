#!/usr/bin/env node
// BE-80: o mailer da extension security le SEEDGRID_SECURITY_MAILER_* direto do ambiente.
// Varre um produto (ou os boilerplates) e acusa, sem alterar nada:
//   mailer-security-mapeado     application.properties com `seedgrid.security.mailer.* = ${...}` (a extension nao precisa de mapeamento)
//   mailer-security-sem-prefixo `SECURITY_MAILER_*` sem o prefixo SEEDGRID_ em env, run.sh, docs, workflows, properties
//   env-chave-duplicada         a mesma chave duas vezes no dev.env / dev.env.example (a ultima vence e esconde o valor certo)
//   mailer-fora-do-bloco        variavel de mailer (security, subdomain-tenancy, backup) fora do bloco "# ===== ... =====" da sua extension
// Sem dependencias.  node check-mailer-env.mjs [--dir <pasta>] [--json] [--regra a,b] [--ignore <nome>]
// Sai 1 se houver violacao. --json imprime { check, dir, violacoes: [{ regra, file, line, detalhe }] } (caminhos relativos a --dir).
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opts = (n) => args.flatMap((a, k) => (a === n ? [args[k + 1]] : []));
const root = path.resolve(opts('--dir')[0] ?? process.cwd());
const SKIP = new Set(['node_modules', '.next', 'dist', 'build', 'target', '.git', 'data', ...opts('--ignore')]);
const json = args.includes('--json');
const filtro = opts('--regra').flatMap((r) => r.split(',')).filter(Boolean);
const ativa = (r) => filtro.length === 0 || filtro.includes(r);

const EXT = /\.(properties|sh|md|ya?ml|env|example|txt|toml|conf)$/i;
const ENV_NOME = /^(dev\.env(\.example)?|\.env(\.example)?|[^/]*\.env)$/i;
const ENV_ARQ = /^(dev\.env(\.example)?|\.env(\.example)?)$/i;
const SEM_PREFIXO = /(?<![A-Za-z0-9_])SECURITY_MAILER_[A-Z_]+/;
const MAPEADO = /^\s*seedgrid\.security\.mailer\.[\w.-]+\s*=\s*\$\{/;
const CHAVE = /^([A-Za-z_][A-Za-z0-9_]*)=/;
const BLOCO = /^# ===== (.*) =====\s*$/;
const MAILERS = [
  ['SEEDGRID_SECURITY_MAILER_', 'security'],
  ['SEEDGRID_SUBDOMAIN_TENANCY_MAILER_', 'subdomain-tenancy'],
  ['SEEDGRID_BACKUP_MAILER_', 'backup'],
];

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if ((EXT.test(e.name) || ENV_NOME.test(e.name)) && fs.statSync(p).size < 2_000_000) yield p;
  }
}

const violacoes = [];
const add = (regra, file, line, detalhe) => { if (ativa(regra)) violacoes.push({ regra, file: path.relative(root, file).split(path.sep).join('/'), line, detalhe }); };

if (fs.existsSync(root)) for (const file of walk(root)) {
  const nome = path.basename(file);
  const linhas = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const props = /^application[\w-]*\.properties$/.test(nome);

  linhas.forEach((l, i) => {
    if (props && MAPEADO.test(l)) add('mailer-security-mapeado', file, i + 1, l.trim());
    const m = SEM_PREFIXO.exec(l);
    if (m) add('mailer-security-sem-prefixo', file, i + 1, `${m[0]} (use SEEDGRID_${m[0]})`);
  });

  if (ENV_ARQ.test(nome)) {
    const vistas = new Map();
    const porPrefixo = new Map(); // prefixo -> [{ chave, line, bloco }]
    let bloco = null;
    linhas.forEach((l, i) => {
      const b = BLOCO.exec(l);
      if (b) { bloco = b[1]; return; }
      const k = CHAVE.exec(l);
      if (!k) return;
      if (vistas.has(k[1])) add('env-chave-duplicada', file, i + 1, `${k[1]} ja definida na linha ${vistas.get(k[1])}; vale a ultima`);
      else vistas.set(k[1], i + 1);
      const mm = MAILERS.find(([p]) => k[1].startsWith(p));
      if (mm) porPrefixo.set(mm[0], [...(porPrefixo.get(mm[0]) ?? []), { chave: k[1], line: i + 1, bloco }]);
    });
    for (const [prefixo, itens] of porPrefixo) {
      const ext = MAILERS.find(([p]) => p === prefixo)[1];
      const blocos = new Set(itens.map((x) => x.bloco));
      const mistura = [...porPrefixo].some(([p2, it2]) => p2 !== prefixo && it2.some((x) => blocos.has(x.bloco)));
      for (const x of itens) {
        if (x.bloco === null) add('mailer-fora-do-bloco', file, x.line, `${x.chave} esta fora de qualquer bloco "# ===== ... (${ext}) ====="`);
        else if (blocos.size > 1) add('mailer-fora-do-bloco', file, x.line, `${x.chave} espalhada em ${blocos.size} blocos; as variaveis do mailer de ${ext} ficam num bloco so`);
        else if (mistura) add('mailer-fora-do-bloco', file, x.line, `${x.chave} divide o bloco "${x.bloco}" com o mailer de outra extension`);
      }
    }
  }
}

if (json) console.log(JSON.stringify({ check: 'check-mailer-env', dir: root, violacoes }));
else if (violacoes.length) { for (const v of violacoes) console.error(`${v.file}:${v.line} [${v.regra}] ${v.detalhe}`); console.error(`check-mailer-env: ${violacoes.length} violacao(oes)`); }
else console.log('check-mailer-env: ok');
process.exit(violacoes.length ? 1 : 0);
