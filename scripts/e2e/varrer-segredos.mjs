// P207.F1.T3: varre a saida de uma rodada do e2e (relatorios, logs em fluxo JSON, transcripts) e o docs/ai do produto antes de
// a rodada ser guardada. Usa a mesma trava do pre-commit (check-secrets). Achado reprova; o valor nunca e impresso (so arquivo:linha e o tipo).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'check-secrets.mjs');

/** @param {string[]} pastas pastas a varrer (as que nao existem sao ignoradas) @returns {{ok: boolean, achados: string[]}} */
export function varrerSegredos(pastas) {
  const achados = [];
  for (const p of pastas.filter((x) => x && existsSync(x))) {
    const r = spawnSync(process.execPath, [SCRIPT, '--dir', p, '--linhas-longas'], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) {
      for (const l of `${r.stdout}${r.stderr}`.split(/\r?\n/)) if (/^\s+\S+:\d+/.test(l) || /^\s+\S+: arquivo de credencial/.test(l)) achados.push(`${p.split(/[\/]/).slice(-2).join('/')}/${l.trim()}`);
    }
  }
  return { ok: achados.length === 0, achados };
}
export { join };
