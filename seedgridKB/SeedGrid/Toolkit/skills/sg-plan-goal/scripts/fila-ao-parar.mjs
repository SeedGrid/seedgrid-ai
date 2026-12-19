#!/usr/bin/env node
// fila-ao-parar.mjs - hook SubagentStop: mostra a fila do plano ao coordenador a cada agente que termina (P236.F9.T3; decisao D19 (3)).
//
// Entrada (stdin, JSON): session_id, cwd (formato do hook; a F9.T0 provou so o do PreToolUse, o do SubagentStop segue a mesma base).
// Acha o(s) plano(s) da sessao (`sessoes-coordenacao`, via sessao-plano.mjs), roda `controle.mjs <plano> fila` (sem LLM) e devolve a saida
// no contexto: JSON `{ systemMessage, hookSpecificOutput: { hookEventName: "SubagentStop", additionalContext } }`. Sem plano associado,
// sem session_id ou com erro interno: nao escreve nada e sai 0 (nunca atrapalha o agente).
//
// Uso: node fila-ao-parar.mjs   (entrada por stdin; --codex nao muda nada: so o nome do evento fica igual)
// Sem dependencia de pacote.

import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { acharPlanosDaSessao } from './sessao-plano.mjs';
import { raizesDe } from './trava-sessao.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Texto da fila dos planos da sessao ('' se nao ha plano). */
export function filaDaSessao(entrada, { env = process.env, controle = join(AQUI, 'controle.mjs') } = {}) {
  const sessao = entrada?.session_id;
  if (!sessao || !/^[\w.-]+$/.test(String(sessao))) return '';
  const planos = [];
  for (const r of raizesDe(entrada.cwd ?? process.cwd(), null, env)) for (const p of acharPlanosDaSessao(r, sessao)) if (!planos.some((x) => x.arquivo === p.arquivo)) planos.push(p);
  const blocos = [];
  for (const p of planos) {
    const r = spawnSync(process.execPath, [controle, p.arquivo, 'fila'], { encoding: 'utf8', timeout: 20000 });
    if (r.status !== 0 || !r.stdout.trim()) continue;
    blocos.push(`Fila do plano${p.numero != null ? ` P${p.numero}` : ''} (controle.mjs fila):\n${r.stdout.trim()}`);
  }
  return blocos.join('\n\n');
}

export function saida(texto) {
  return { systemMessage: texto, hookSpecificOutput: { hookEventName: 'SubagentStop', additionalContext: texto } };
}

function main() {
  try {
    const entrada = JSON.parse(readFileSync(0, 'utf8').replace(/^﻿/, ''));
    const texto = filaDaSessao(entrada);
    if (texto) console.log(JSON.stringify(saida(texto)));
  } catch (e) {
    console.error(`[fila-ao-parar] aviso: erro interno, sem fila (${e instanceof Error ? e.message : e})`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main());
