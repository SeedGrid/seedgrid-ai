#!/usr/bin/env node
// Chave "mantem spec viva?" do produto (P198.F4.T4). Node sem dependencia.
// A spec de dominio (docs/ai/spec/) deixa o processo mais lento, mas permite reconstruir o software a qualquer momento.
// O sg-new-product pergunta no inicio do projeto; o PADRAO E SIM. Sem arquivo, a spec esta viva.
// Resposta "nao": o scaffold nao cria docs/ai/spec/, a reconfiguracao nao sincroniza decisoes e o check-spec nao cobra nada.
//
//   node spec-viva.mjs estado   [--destino <pasta>]   mostra se a spec esta viva
//   node spec-viva.mjs ligar    [--destino <pasta>]   mantem a spec viva (cria docs/ai/spec/README.md se faltar)
//   node spec-viva.mjs desligar [--destino <pasta>]   para de manter a spec (nao apaga o que ja existe)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ARQUIVO_CHAVE = '.seedgrid/spec.json';

/** A spec esta viva? Padrao: sim. So `viva: false` no arquivo desliga. */
export function specViva(destino) {
  try { return JSON.parse(readFileSync(join(destino, ARQUIVO_CHAVE), 'utf8')).viva !== false; } catch { return true; }
}

/** Liga ou desliga. Desligar nao apaga nada: so para de manter e de cobrar. */
export function definirSpecViva(destino, viva) {
  mkdirSync(join(destino, '.seedgrid'), { recursive: true });
  writeFileSync(join(destino, ARQUIVO_CHAVE), JSON.stringify({ schema: 1, viva: !!viva }, null, 2) + '\n');
  return !!viva;
}

function arg(nome) { const i = process.argv.indexOf(`--${nome}`); return i >= 0 ? process.argv[i + 1] : undefined; }

async function main() {
  const [cmd] = process.argv.slice(2);
  const destino = resolve(arg('destino') ?? '.');
  if (cmd === 'estado') {
    console.log(`spec: ${specViva(destino) ? 'viva (padrao)' : 'desligada'}${existsSync(join(destino, 'docs/ai/spec')) ? '; docs/ai/spec existe' : '; docs/ai/spec nao existe'}`);
    return 0;
  }
  if (cmd === 'ligar') {
    definirSpecViva(destino, true);
    if (!existsSync(join(destino, 'docs/ai/spec'))) {
      const { readmeSpec } = await import('./spec-produto.mjs');
      mkdirSync(join(destino, 'docs/ai/spec'), { recursive: true });
      writeFileSync(join(destino, 'docs/ai/spec/README.md'), readmeSpec());
    }
    console.log('spec: viva. Daqui em diante valem .ai/rules/spec-de-dominio.md e o check-spec.');
    return 0;
  }
  if (cmd === 'desligar') {
    definirSpecViva(destino, false);
    console.log('spec: desligada. Nada novo e criado em docs/ai/spec/ e o check-spec nao cobra; o que ja existe fica.');
    return 0;
  }
  console.error('Uso: spec-viva.mjs estado|ligar|desligar [--destino <pasta>]');
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) process.exit(await main());
