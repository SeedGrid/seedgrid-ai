// Garante a trava de credenciais do pre-commit neste clone (P207). Roda no inicio da sessao (hook SessionStart do Claude Code;
// nas outras ferramentas, por instrucao do AGENTS.md). Idempotente e barato.
//   - core.hooksPath vazio e .githooks/pre-commit existe  -> ativa (git config core.hooksPath .githooks)
//   - core.hooksPath aponta para outra pasta (ex.: Husky)  -> so avisa, nunca sobrescreve
//   - ja ativo, sem hook versionado ou fora de um repositorio -> silencio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
if (git('rev-parse', '--is-inside-work-tree') !== 'true') process.exit(0);
if (!fs.existsSync('.githooks/pre-commit')) process.exit(0);
const v = git('config', '--get', 'core.hooksPath');
if (!v) {
  if (git('config', 'core.hooksPath', '.githooks') !== null) console.log('[seedgrid] hook de pre-commit (trava de credenciais) estava desligado neste clone: ativado (git config core.hooksPath .githooks).');
  else console.log('[seedgrid] ATENCAO: hook de pre-commit desligado e nao consegui ativar. Rode: git config core.hooksPath .githooks');
} else if (v.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '') !== '.githooks') {
  console.log(`[seedgrid] aviso: core.hooksPath aponta para "${v}", nao para .githooks; a trava de credenciais do pre-commit nao roda por esse caminho (nao alterei).`);
}
