import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

// P198.F4.T4: "mantem spec viva?" (padrao sim). Resposta nao: o scaffold nao cria docs/ai/spec e o check-spec nao cobra.
const TOOLKIT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const SKILL = join(TOOLKIT, 'skills/sg-new-product');
const BOILERPLATES = join(TOOLKIT, 'boilerplates');
const CHECK = join(TOOLKIT, 'skills/sg-validate-change/scripts/check-spec.mjs');
const VIVA = join(SKILL, 'scripts/spec-viva.mjs');
const viva = (await import(pathToFileURL(VIVA).href)) as { specViva: (d: string) => boolean; definirSpecViva: (d: string, v: boolean) => boolean };
const { scaffold } = (await import(pathToFileURL(join(SKILL, 'scripts/scaffold-produto.mjs')).href)) as { scaffold: (o: { respostas: Record<string, unknown>; destino: string; boilerplates: string; data?: string }) => Promise<{ ok: boolean; erros?: string[] }> };

const BASE = { nome: 'Portal Chaves', slug: 'portal-chaves', pacote: 'br.com.acme.portal', dominioFront: 'app.acme.com.br', dominioAdmin: 'admin.acme.com.br', emailRemetente: 'noreply@acme.com.br', emailAdmin: 'dono@acme.com.br' };
const B2B = { ...BASE, modelo: 'login-tenancy-b2b', extensoes: [] as string[], selfEnter: 'nao', provedorWhatsapp: 'evolution', auditoria: 'postgres', armazenamentoAvatar: 'filesystem', armazenamentoBackup: 'filesystem', apikeysUso: 'Integracoes internas', billingProvider: 'stripe', trialDias: 14, planos: 'Basico,Pro' };
const RESPOSTAS = B2B;

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const novaPasta = () => { const d = mkdtempSync(join(tmpdir(), 'sg-spec-viva-')); dirs.push(d); return d; };
const roda = (...a: string[]) => spawnSync(process.execPath, [VIVA, ...a], { encoding: 'utf8' });

test('padrao e sim: sem arquivo a spec esta viva; desligar e ligar mudam a chave e ligar cria o README se faltar', () => {
  const d = novaPasta();
  assert.equal(viva.specViva(d), true);
  assert.match(roda('estado', '--destino', d).stdout, /viva \(padrao\)/);
  roda('desligar', '--destino', d);
  assert.equal(viva.specViva(d), false);
  assert.match(roda('estado', '--destino', d).stdout, /desligada/);
  assert.equal(existsSync(join(d, 'docs/ai/spec')), false);
  roda('ligar', '--destino', d);
  assert.equal(viva.specViva(d), true);
  assert.ok(existsSync(join(d, 'docs/ai/spec/README.md')));
  assert.equal(roda('nada').status, 2);
});

test('spec desligada: o scaffold nao cria docs/ai/spec e o check-spec nao cobra nada', async () => {
  const d = novaPasta();
  viva.definirSpecViva(d, false);
  const r = await scaffold({ respostas: RESPOSTAS, destino: d, boilerplates: BOILERPLATES, data: '2026-12-03' });
  assert.ok(r.ok, (r.erros ?? []).join('\n'));
  assert.equal(existsSync(join(d, 'docs/ai/spec')), false);
  const c = spawnSync(process.execPath, [CHECK, '--raiz', d, '--formato', '--fechamento'], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  assert.match(c.stdout, /spec desligada/);
});

test('spec viva (padrao): o scaffold cria docs/ai/spec e o check-spec exige a pasta quando ela falta', async () => {
  const d = novaPasta();
  const r = await scaffold({ respostas: RESPOSTAS, destino: d, boilerplates: BOILERPLATES, data: '2026-12-03' });
  assert.ok(r.ok, (r.erros ?? []).join('\n'));
  assert.ok(existsSync(join(d, 'docs/ai/spec/decisoes.md')));
  rmSync(join(d, 'docs/ai/spec'), { recursive: true, force: true });
  const c = spawnSync(process.execPath, [CHECK, '--raiz', d, '--formato'], { encoding: 'utf8' });
  assert.notEqual(c.status, 0, 'spec viva sem a pasta reprova');
});

test('a skill pergunta "mantem spec viva?" com padrao sim, e o script esta no manifest', () => {
  const skill = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  assert.match(skill, /Mantém spec viva\?/);
  assert.match(skill, /Sem resposta, vale \*\*sim\*\*/);
  assert.match(skill, /spec-viva\.mjs desligar/);
  assert.match(readFileSync(resolve(process.cwd(), 'seedgridKB/manifest.json'), 'utf8'), /scripts\/spec-viva\.mjs/);
  mkdirSync(join(tmpdir()), { recursive: true });
  writeFileSync(join(novaPasta(), 'x'), '');
});
