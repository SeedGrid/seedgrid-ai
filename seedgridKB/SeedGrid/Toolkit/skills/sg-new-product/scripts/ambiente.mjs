#!/usr/bin/env node
// Sondagem do ambiente em UMA chamada: runtime de contêiner (docker ou podman), maven, java, node, pnpm e portas do produto.
// Substitui a tentativa e erro de "docker --version", "podman --version", "mvn -v", "netstat"... (cada uma custa uma volta do modelo e,
// com comando composto ou redirecionamento, ainda pode ser bloqueada por permissao). So le; nao sobe nem para nada.
//   node ambiente.mjs [--destino <pasta do produto>] [--json]
// Sem --destino usa a pasta corrente; as portas vêm do docker-compose.yml e do produto.json, quando existem.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';

/** Roda `cmd args` sem shell composto; devolve a primeira linha da saida ou null se nao existir/falhar. */
export function versao(cmd, args = ["--version"], ms = 20000) {
  return new Promise((ok) => {
    let p;
    try { p = spawn(cmd, args, { shell: windows && /^(pnpm|mvn)$/.test(cmd), windowsHide: true }); } catch { return ok(null); }
    let out = '';
    const t = setTimeout(() => { try { p.kill(); } catch { /* ja saiu */ } ok(null); }, ms);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.once('error', () => { clearTimeout(t); ok(null); });
    p.once('close', (c) => { clearTimeout(t); ok(c === 0 ? (out.split(/\r?\n/).find((l) => l.trim()) ?? '').trim() : null); });
  });
}

export function portaAberta(porta, host = '127.0.0.1', ms = 1000) {
  return new Promise((ok) => {
    const s = createConnection({ port: porta, host });
    const fim = (v) => { s.destroy(); ok(v); };
    s.setTimeout(ms, () => fim(false));
    s.once('connect', () => fim(true));
    s.once('error', () => fim(false));
  });
}

/** Portas que o produto vai usar: as publicadas no compose e as de produto.json. */
export function portasDoProduto(destino) {
  const portas = new Set();
  const compose = join(destino, 'docker-compose.yml');
  if (existsSync(compose)) for (const m of readFileSync(compose, 'utf8').matchAll(/["']?(?:\$\{[^}]*:-)?(\d{2,5})\}?:\d{2,5}["']?\s*$/gm)) portas.add(Number(m[1]));
  try { for (const s of JSON.parse(readFileSync(join(destino, 'produto.json'), 'utf8')).servicos ?? []) if (Number.isInteger(s.porta)) portas.add(s.porta); } catch { /* sem produto.json */ }
  return [...portas].sort((a, b) => a - b);
}

export async function sondar(destino = process.cwd()) {
  const [docker, podman, mvn, java, node, pnpm] = await Promise.all([
    versao('docker'), versao('podman'), versao('mvn', ['-v']), versao('java', ['-version']), versao('node'), versao('pnpm'),
  ]);
  // O runtime que o verificar-subida usa: docker se existir, senao podman (mesma ordem de achaRuntime).
  const runtime = docker ? 'docker' : podman ? 'podman' : null;
  const lista = portasDoProduto(destino);
  const estados = await Promise.all(lista.map(async (p) => [p, await portaAberta(p)]));
  const ocupadas = estados.filter(([, o]) => o).map(([p]) => p);
  return { runtime, docker, podman, mvn, java, node, pnpm, portas: { do_produto: lista, ocupadas }, faltando: Object.entries({ runtime, mvn, java, node, pnpm }).filter(([, v]) => !v).map(([k]) => k) };
}

async function main() {
  const i = process.argv.indexOf('--destino');
  const destino = resolve(i >= 0 ? process.argv[i + 1] : process.cwd());
  const r = await sondar(destino);
  if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 2)); return; }
  console.log(`runtime: ${r.runtime ?? 'NENHUM (nem docker nem podman)'}${r.runtime ? ` (${r[r.runtime]})` : ''}`);
  console.log(`maven: ${r.mvn ?? 'ausente'}\njava: ${r.java ?? 'ausente'}\nnode: ${r.node ?? 'ausente'}\npnpm: ${r.pnpm ?? 'ausente'}`);
  console.log(`portas do produto: ${r.portas.do_produto.join(', ') || '-'}; ocupadas: ${r.portas.ocupadas.join(', ') || 'nenhuma'}`);
  if (r.faltando.length) console.log(`FALTANDO: ${r.faltando.join(', ')}`);
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main().catch((e) => { console.error(e?.stack ?? String(e)); process.exit(1); });
