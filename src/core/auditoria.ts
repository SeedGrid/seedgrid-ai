import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PinsReport } from './pins.js';

/** P206.F2.T2/T4: varredura do produto (só as regras novas) e plano de correção. O motor vive na skill sg-diagnostico do conteúdo. */

export interface RegraAchada {
  id: string;
  titulo: string;
  versao: string;
  tema: string;
  significado: string;
  nota: string;
  tipo: 'check' | 'a-mao' | 'coberta';
  quantidade: number;
  aceitas: number;
  arquivos: string[];
  violacoes: { regra: string; file: string; detalhe: string }[];
}

export interface Varredura {
  dir: string;
  de: string | null;
  ate: string | null;
  regras: RegraAchada[];
  totalViolacoes: number;
  aMao: { id: string; titulo: string; conferirAMao: string }[];
}

interface Motor {
  varrer(dir: string, opts: { de?: string; ate?: string }): Varredura;
  renderTabela(res: Varredura): string[];
}

async function toolkitBase(sourceDir: string): Promise<string> {
  try {
    const m = JSON.parse(await readFile(path.join(sourceDir, 'manifest.json'), 'utf8')) as { toolkitBase?: string };
    return m.toolkitBase ?? 'SeedGrid/Toolkit';
  } catch {
    return 'SeedGrid/Toolkit';
  }
}

export async function pastaDaSkill(sourceDir: string): Promise<string> {
  return path.join(sourceDir, ...(await toolkitBase(sourceDir)).split('/'), 'skills', 'sg-diagnostico');
}

export { toolkitBase };

/** Carrega o motor da fonte do conteúdo; null se a fonte não o traz (conteúdo antigo). */
async function carregarMotor(sourceDir: string): Promise<Motor | null> {
  const arq = path.join(await pastaDaSkill(sourceDir), 'scripts', 'varredura.mjs');
  if (!existsSync(arq)) return null;
  const mod = (await import(pathToFileURL(arq).href)) as { varrer: Motor['varrer']; renderTabela: Motor['renderTabela'] };
  return { varrer: mod.varrer, renderTabela: mod.renderTabela };
}

export interface ResultadoVarredura {
  executada: boolean;
  motivo?: string;
  varredura?: Varredura;
  linhas: string[];
}

/** Roda as regras que entraram depois de `de` até `ate` no produto. Só leitura. */
export async function varrerProduto(sourceDir: string, projectRoot: string, de: string | null, ate: string): Promise<ResultadoVarredura> {
  const motor = await carregarMotor(sourceDir);
  if (!motor) return { executada: false, motivo: 'a fonte do conteúdo não traz sg-diagnostico/scripts/varredura.mjs', linhas: ['Varredura não executada: a fonte do conteúdo não traz a skill de varredura.'] };
  try {
    const varredura = motor.varrer(projectRoot, { de: de ?? undefined, ate });
    return { executada: true, varredura, linhas: motor.renderTabela(varredura) };
  } catch (err) {
    const motivo = (err as Error).message;
    return { executada: false, motivo, linhas: [`Varredura não executada: ${motivo}`] };
  }
}

/** Grava o plano de correção no produto (docs/ai/plans/P<n>-AAAA-MM-DD-correcao-aidlc-<versão>.md) por `diagnostico.mjs --correcao`. */
export async function gerarPlanoCorrecao(sourceDir: string, projectRoot: string, entrada: { de: string | null; ate: string; varredura: Varredura | null; pins: PinsReport | null }): Promise<{ arquivo: string | null; erro?: string }> {
  const script = path.join(await pastaDaSkill(sourceDir), 'scripts', 'diagnostico.mjs');
  if (!existsSync(script)) return { arquivo: null, erro: 'a fonte do conteúdo não traz diagnostico.mjs' };
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'seedgrid-ai-correcao-'));
  try {
    const json = path.join(tmp, 'entrada.json');
    await writeFile(json, JSON.stringify(entrada));
    const r = await new Promise<{ code: number; out: string }>((resolve) => {
      const c = spawn(process.execPath, [script, '--correcao', json, '--projeto', projectRoot], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      c.stdout.on('data', (d: Buffer) => (out += d.toString()));
      c.stderr.on('data', (d: Buffer) => (out += d.toString()));
      c.on('error', (e) => resolve({ code: 1, out: e.message }));
      c.on('close', (code) => resolve({ code: code ?? 1, out }));
    });
    const m = /^PLANO:\s*(.+)$/m.exec(r.out);
    if (r.code !== 0 || !m) return { arquivo: null, erro: r.out.trim().slice(0, 400) || `diagnostico.mjs saiu com código ${r.code}` };
    return { arquivo: m[1]!.trim() };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
