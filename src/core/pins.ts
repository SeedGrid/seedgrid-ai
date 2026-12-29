import { execFile } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** P206.F2.T3: pins de extension (pom.xml) e de pacote npm (package.json) do produto, levados às versões do AIDLC instalado. */

export interface PinChange {
  /** Arquivo, relativo ao produto (separador /). */
  file: string;
  /** Propriedade do pom, artifactId ou pacote npm. */
  item: string;
  de: string;
  para: string;
}

export interface BuildResult {
  code: number;
  output: string;
}
export type BuildRunner = (cwd: string, command: string, args: string[], timeoutMs: number) => Promise<BuildResult>;

export interface PinsReport {
  /** simulado: --dry-run; sem-mudanca: já em dia; aplicado: gravado e build ok; revertido: build falhou, pins desfeitos; nao-aplicado: árvore suja ou opção. */
  status: 'simulado' | 'sem-mudanca' | 'aplicado' | 'revertido' | 'nao-aplicado';
  motivo: string;
  mudancas: PinChange[];
  builds: { cwd: string; comando: string; ok: boolean }[];
}

const VERSAO = String.raw`\d{4}\.\d+\.\d+`;
const SKIP = new Set(['node_modules', 'target', '.next', 'dist', 'build', '.git', '.ai', '.claude', '.agents', '.codex', 'coverage']);

export function compararVersao(a: string, b: string): number {
  const p = (v: string) => v.split('.').map((x) => Number.parseInt(x, 10) || 0);
  const x = p(a);
  const y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

async function* walk(dir: string, depth = 0): AsyncGenerator<string> {
  if (depth > 5) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p, depth + 1);
    else yield p;
  }
}

export interface Referencias {
  /** propriedade do pom (seedgrid.x.version) -> maior versão nos boilerplates */
  props: Map<string, string>;
  /** artifactId br.com.seedgrid -> versão literal mais nova (boilerplates e catálogo do sg-new-product) */
  artefatos: Map<string, string>;
  /** @seedgrid/* -> maior versão nos package.json dos boilerplates */
  npm: Map<string, string>;
}

function maior(m: Map<string, string>, k: string, v: string): void {
  const a = m.get(k);
  if (!a || compararVersao(a, v) < 0) m.set(k, v);
}

/** As versões "de referência" são as que o conteúdo do toolkit já traz (boilerplates sincronizados e catálogo), sem consultar a rede. */
export async function levantarReferencias(sourceDir: string, base: string): Promise<Referencias> {
  const ref: Referencias = { props: new Map(), artefatos: new Map(), npm: new Map() };
  const raiz = path.join(sourceDir, ...base.split('/'));
  for await (const f of walk(path.join(raiz, 'boilerplates'))) {
    const nome = path.basename(f);
    if (nome === 'pom.xml') {
      const x = await readFile(f, 'utf8');
      for (const m of x.matchAll(new RegExp(`<(seedgrid\\.[\\w.-]+\\.version)>(${VERSAO})<`, 'g'))) maior(ref.props, m[1]!, m[2]!);
      for (const m of x.matchAll(new RegExp(`<groupId>br\\.com\\.seedgrid</groupId>\\s*<artifactId>([\\w-]+)</artifactId>\\s*<version>(${VERSAO})</version>`, 'g'))) maior(ref.artefatos, m[1]!, m[2]!);
    } else if (nome === 'package.json') {
      let j: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      try {
        j = JSON.parse(await readFile(f, 'utf8'));
      } catch {
        continue;
      }
      for (const campo of [j.dependencies, j.devDependencies]) {
        for (const [pkg, v] of Object.entries(campo ?? {})) {
          const limpa = String(v).replace(/^[\^~]/, '');
          if (pkg.startsWith('@seedgrid/') && new RegExp(`^${VERSAO}$`).test(limpa)) maior(ref.npm, pkg, limpa);
        }
      }
    }
  }
  try {
    const cat = JSON.parse(await readFile(path.join(raiz, 'skills', 'sg-new-product', 'data', 'catalogo.json'), 'utf8')) as unknown;
    const visita = (o: unknown): void => {
      if (Array.isArray(o)) o.forEach(visita);
      else if (o && typeof o === 'object') {
        const r = o as Record<string, unknown>;
        if (typeof r.artifactId === 'string' && typeof r.versao === 'string' && new RegExp(`^${VERSAO}$`).test(r.versao)) maior(ref.artefatos, r.artifactId, r.versao);
        Object.values(r).forEach(visita);
      }
    };
    visita(cat);
  } catch {
    // sem catálogo: só os boilerplates
  }
  // A matriz do sg-new-product fixa versão literal em `pom_adicionar` ("br.com.seedgrid:artifact:versao"), por exemplo o seedgrid-apikeys
  // do modelo modular: sem ler a matriz, o update não subia esse pin (lacuna da 0.11.1). Mesma regra do check-catalogo-pins.
  try {
    const matriz = JSON.parse(await readFile(path.join(raiz, 'skills', 'sg-new-product', 'data', 'matriz-produto.json'), 'utf8')) as unknown;
    const re = new RegExp(`^br\\.com\\.seedgrid:([\\w-]+):(${VERSAO})$`);
    const visita = (o: unknown): void => {
      if (typeof o === 'string') {
        const m = o.match(re);
        if (m) maior(ref.artefatos, m[1]!, m[2]!);
      } else if (Array.isArray(o)) o.forEach(visita);
      else if (o && typeof o === 'object') Object.values(o).forEach(visita);
    };
    visita(matriz);
  } catch {
    // sem matriz: só boilerplates e catálogo
  }
  return ref;
}

export interface Edicao {
  rel: string;
  abs: string;
  antes: string;
  depois: string;
}

/** Calcula as mudanças de pin do produto sem gravar. Nunca rebaixa: só sobe o que está atrás da referência. */
export async function calcularPins(projectRoot: string, ref: Referencias): Promise<{ mudancas: PinChange[]; edicoes: Edicao[] }> {
  const mudancas: PinChange[] = [];
  const edicoes: Edicao[] = [];
  for await (const abs of walk(projectRoot)) {
    const nome = path.basename(abs);
    if (nome !== 'pom.xml' && nome !== 'package.json') continue;
    const rel = path.relative(projectRoot, abs).split(path.sep).join('/');
    const antes = await readFile(abs, 'utf8');
    let depois = antes;
    if (nome === 'pom.xml') {
      depois = depois.replace(new RegExp(`(<(seedgrid\\.[\\w.-]+\\.version)>)(${VERSAO})(<)`, 'g'), (todo, a: string, chave: string, v: string, z: string) => {
        const r = ref.props.get(chave);
        if (!r || compararVersao(v, r) >= 0) return todo;
        mudancas.push({ file: rel, item: chave, de: v, para: r });
        return `${a}${r}${z}`;
      });
      depois = depois.replace(new RegExp(`(<groupId>br\\.com\\.seedgrid</groupId>\\s*<artifactId>([\\w-]+)</artifactId>\\s*<version>)(${VERSAO})(</version>)`, 'g'), (todo, a: string, id: string, v: string, z: string) => {
        const r = ref.artefatos.get(id);
        if (!r || compararVersao(v, r) >= 0) return todo;
        mudancas.push({ file: rel, item: id, de: v, para: r });
        return `${a}${r}${z}`;
      });
    } else {
      depois = depois.replace(new RegExp(`("(@seedgrid/[\\w.-]+)"\\s*:\\s*")([\\^~]?)(${VERSAO})(")`, 'g'), (todo, a: string, pkg: string, pref: string, v: string, z: string) => {
        const r = ref.npm.get(pkg);
        if (!r || compararVersao(v, r) >= 0) return todo;
        mudancas.push({ file: rel, item: pkg, de: v, para: r });
        return `${a}${pref}${r}${z}`;
      });
    }
    if (depois !== antes) edicoes.push({ rel, abs, antes, depois });
  }
  return { mudancas, edicoes };
}

const TIMEOUT_BUILD = 15 * 60 * 1000;

export const buildRunnerPadrao: BuildRunner = (cwd, command, args, timeoutMs) =>
  new Promise((resolve) => {
    execFile(command, args, { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 26, shell: process.platform === 'win32' }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === 'number' ? ((err as unknown as { code: number }).code) : 1) : 0;
      resolve({ code, output: `${stdout}\n${stderr}${err && code === 1 && !stderr ? `\n${err.message}` : ''}` });
    });
  });

async function existe(p: string): Promise<boolean> {
  try {
    await readFile(p);
    return true;
  } catch {
    return false;
  }
}

/** Comandos de build do produto para as pastas cujos pins mudaram (mvn para pom.xml; instalar e build para package.json com script build). */
export async function comandosDeBuild(projectRoot: string, edicoes: Edicao[]): Promise<{ cwd: string; comando: string; args: string[] }[]> {
  const out: { cwd: string; comando: string; args: string[] }[] = [];
  const vistos = new Set<string>();
  for (const e of edicoes) {
    const dir = path.dirname(e.abs);
    if (vistos.has(e.abs)) continue;
    vistos.add(e.abs);
    if (path.basename(e.abs) === 'pom.xml') {
      const wrapper = (await existe(path.join(dir, 'mvnw'))) ? (process.platform === 'win32' ? 'mvnw.cmd' : './mvnw') : 'mvn';
      out.push({ cwd: dir, comando: wrapper, args: ['-B', '-q', '-DskipTests', 'package'] });
    } else {
      const pkg = JSON.parse(e.depois) as { scripts?: Record<string, string> };
      if (!pkg.scripts?.build) continue;
      const pm = (await existe(path.join(dir, 'pnpm-lock.yaml'))) ? 'pnpm' : (await existe(path.join(dir, 'yarn.lock'))) ? 'yarn' : 'npm';
      out.push({ cwd: dir, comando: pm, args: pm === 'pnpm' ? ['install', '--no-frozen-lockfile'] : ['install'] });
      out.push({ cwd: dir, comando: pm, args: ['run', 'build'] });
    }
  }
  void projectRoot;
  return out;
}

/** Arquivos de trava (lockfiles) das pastas de package.json alteradas: restaurados junto com os pins se o build falhar. */
async function travas(edicoes: Edicao[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const e of edicoes) {
    if (path.basename(e.abs) !== 'package.json') continue;
    for (const n of ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']) {
      const p = path.join(path.dirname(e.abs), n);
      try {
        m.set(p, await readFile(p, 'utf8'));
      } catch {
        // sem trava
      }
    }
  }
  return m;
}

const cauda = (s: string, n = 6) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-n).join(' | ').slice(0, 600);

/**
 * Sobe os pins do produto (só pom.xml e package.json), roda o build e, se falhar, desfaz só os pins (e as travas do gerenciador de pacotes).
 * `dryRun` só calcula. Nunca é chamada em árvore suja (quem chama confere).
 */
export async function atualizarPins(projectRoot: string, sourceDir: string, base: string, opts: { dryRun: boolean; runner?: BuildRunner }): Promise<PinsReport> {
  const ref = await levantarReferencias(sourceDir, base);
  const { mudancas, edicoes } = await calcularPins(projectRoot, ref);
  if (mudancas.length === 0) return { status: 'sem-mudanca', motivo: 'todas as versões de extension e de pacote npm já estão iguais ou acima das do AIDLC', mudancas, builds: [] };
  if (opts.dryRun) return { status: 'simulado', motivo: 'simulação: nada foi gravado', mudancas, builds: [] };
  const runner = opts.runner ?? buildRunnerPadrao;
  const travasAntes = await travas(edicoes);
  for (const e of edicoes) await writeFile(e.abs, e.depois);
  const builds: PinsReport['builds'] = [];
  let falha: string | null = null;
  for (const c of await comandosDeBuild(projectRoot, edicoes)) {
    const r = await runner(c.cwd, c.comando, c.args, TIMEOUT_BUILD);
    const comando = `${c.comando} ${c.args.join(' ')}`;
    builds.push({ cwd: path.relative(projectRoot, c.cwd).split(path.sep).join('/') || '.', comando, ok: r.code === 0 });
    if (r.code !== 0) {
      falha = `build falhou em ${path.relative(projectRoot, c.cwd).split(path.sep).join('/') || '.'} (${comando}, código ${r.code}): ${cauda(r.output)}`;
      break;
    }
  }
  if (falha) {
    for (const e of edicoes) await writeFile(e.abs, e.antes);
    for (const [p, txt] of travasAntes) await writeFile(p, txt);
    return { status: 'revertido', motivo: falha, mudancas, builds };
  }
  return { status: 'aplicado', motivo: builds.length ? 'build ok' : 'sem comando de build para as pastas alteradas', mudancas, builds };
}

/** O produto está num repositório git com a árvore limpa (nada modificado nem novo)? */
export function arvoreLimpa(projectRoot: string): Promise<{ limpa: boolean; motivo: string }> {
  return new Promise((resolve) => {
    execFile('git', ['status', '--porcelain'], { cwd: projectRoot, windowsHide: true, maxBuffer: 1 << 24 }, (err, stdout) => {
      if (err) return resolve({ limpa: false, motivo: 'a pasta não é um repositório git (ou o git não foi encontrado)' });
      const n = stdout.split('\n').filter(Boolean).length;
      resolve(n === 0 ? { limpa: true, motivo: '' } : { limpa: false, motivo: `a árvore git tem ${n} alteração(ões) não commitada(s)` });
    });
  });
}
