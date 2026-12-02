import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { parse } from 'yaml';

// P198.F2.T3: o sg-new-product cria docs/ai/spec/ com o registro de decisoes e a reconfiguracao o mantem coerente.
const TOOLKIT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const SKILL = join(TOOLKIT, 'skills/sg-new-product');
const BOILERPLATES = join(TOOLKIT, 'boilerplates');
const CHECK = join(TOOLKIT, 'skills/sg-validate-change/scripts/check-spec.mjs');
type Saida = { ok: boolean; erros?: string[]; criados?: string[] };
type Plano = { ok: boolean; erros?: string[]; aplicado: boolean; conflitos: number; decisoes?: { ok: boolean; trocadas: Array<{ pergunta: string; id: string }> } };
const { scaffold } = (await import(pathToFileURL(join(SKILL, 'scripts/scaffold-produto.mjs')).href)) as { scaffold: (o: { respostas: Record<string, unknown>; destino: string; boilerplates: string; data?: string }) => Promise<Saida> };
const { reconfigurar } = (await import(pathToFileURL(join(SKILL, 'scripts/reconfigurar.mjs')).href)) as { reconfigurar: (o: { respostas: Record<string, unknown>; destino: string; boilerplates: string; aplicar?: boolean }) => Promise<Plano> };

const BASE = { nome: 'Portal Chaves', slug: 'portal-chaves', pacote: 'br.com.acme.portal', dominioFront: 'app.acme.com.br', dominioAdmin: 'admin.acme.com.br', emailRemetente: 'noreply@acme.com.br', emailAdmin: 'dono@acme.com.br' };
const B2B = { ...BASE, modelo: 'login-tenancy-b2b', extensoes: [] as string[], selfEnter: 'nao', provedorWhatsapp: 'evolution', auditoria: 'postgres', armazenamentoAvatar: 'filesystem', armazenamentoBackup: 'filesystem', apikeysUso: 'Integracoes internas', billingProvider: 'stripe', trialDias: 14, planos: 'Basico,Pro' };
const COM_SELF_ENTER = { ...B2B, selfEnter: 'sim', selfEnterEscopo: 'ambos', selfEnterModo: 'convite' };

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
async function criar(respostas: Record<string, unknown>) {
  const destino = mkdtempSync(join(tmpdir(), 'sg-spec-scaffold-'));
  dirs.push(destino);
  const r = await scaffold({ respostas, destino, boilerplates: BOILERPLATES, data: '2026-12-02' });
  assert.ok(r.ok, (r.erros ?? []).join('\n'));
  gravarRespostas(destino, respostas);
  return destino;
}
function gravarRespostas(destino: string, respostas: Record<string, unknown>) {
  const f = join(destino, 'docs/ai/plans/respostas-produto.json');
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(respostas, null, 2));
}
const decisoes = (destino: string) => {
  const t = readFileSync(join(destino, 'docs/ai/spec/decisoes.md'), 'utf8');
  return parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(t)![1]!) as { tipo: string; decisoes: Array<Record<string, unknown>> };
};
const checarSpec = (destino: string) => spawnSync(process.execPath, [CHECK, '--raiz', destino, '--formato', '--fechamento'], { encoding: 'utf8' });

test('produto novo nasce com docs/ai/spec: README das convencoes e decisoes.md com a entrevista (origem dono)', async () => {
  const destino = await criar(B2B);
  assert.ok(existsSync(join(destino, 'docs/ai/spec/README.md')));
  assert.match(readFileSync(join(destino, 'docs/ai/spec/README.md'), 'utf8'), /Convencoes do contrato/);
  const d = decisoes(destino);
  assert.equal(d.tipo, 'decisoes');
  const modelo = d.decisoes.find((x) => x.id === 'E-modelo')!;
  assert.equal(modelo.origem, 'dono');
  assert.equal(modelo.tipo, 'escolha-scaffold');
  assert.equal(modelo.status, 'fechada');
  assert.equal(modelo.resposta, 'login-tenancy-b2b');
  assert.deepEqual(modelo.afetados, ['respostas:modelo']);
  assert.equal(modelo.data, '2026-12-02');
  // cada chave respondida aparece em alguma decisao
  const afetados = new Set(d.decisoes.flatMap((x) => x.afetados as string[]));
  for (const k of ['nome', 'slug', 'pacote', 'modelo', 'extensoes', 'auditoria', 'billingProvider', 'planos', 'dominioFront', 'emailAdmin']) assert.ok(afetados.has(`respostas:${k}`), `sem decisao para a resposta ${k}`);
  const r = checarSpec(destino);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /0 decisao|check-spec: 0 problema/);
});

test('decisoes.md fica fora do manifesto (registro vivo) e o README da spec entra nele', async () => {
  const destino = await criar(B2B);
  const m = JSON.parse(readFileSync(join(destino, '.seedgrid/manifesto.json'), 'utf8')) as { arquivos: Record<string, string> };
  assert.ok(!('docs/ai/spec/decisoes.md' in m.arquivos));
  assert.ok('docs/ai/spec/README.md' in m.arquivos);
});

test('reconfigurar: a resposta que mudou vira decisao nova, a antiga fica substituida, e a spec continua valida', async () => {
  const destino = await criar(B2B);
  // o dono ja registrou uma decisao propria: tem de sobreviver
  const arq = join(destino, 'docs/ai/spec/decisoes.md');
  const antes = readFileSync(arq, 'utf8');
  assert.ok(!/E-selfEnterModo/.test(antes));
  const r = await reconfigurar({ respostas: COM_SELF_ENTER, destino, boilerplates: BOILERPLATES, aplicar: true });
  assert.ok(r.ok && r.aplicado && r.conflitos === 0);
  gravarRespostas(destino, COM_SELF_ENTER);
  assert.ok(r.decisoes && r.decisoes.trocadas.length >= 2, JSON.stringify(r.decisoes));
  const d = decisoes(destino);
  const por = (id: string) => d.decisoes.find((x) => x.id === id)!;
  const antiga = por('E-selfEnter');
  assert.equal(antiga.status, 'substituida');
  const nova = por(antiga['substituida-por'] as string);
  assert.equal(nova.status, 'fechada');
  assert.equal(nova.resposta, 'sim');
  assert.equal(nova.origem, 'dono');
  assert.deepEqual(nova.afetados, ['respostas:selfEnter']);
  assert.ok(d.decisoes.some((x) => x.resposta === 'convite' && (x.afetados as string[]).includes('respostas:selfEnterModo')), 'pergunta nova ganhou decisao');
  const chk = checarSpec(destino);
  assert.equal(chk.status, 0, chk.stderr + chk.stdout);
  // voltar a resposta anterior: coerente de novo (nenhuma decisao some)
  const ids = d.decisoes.map((x) => x.id);
  const volta = await reconfigurar({ respostas: B2B, destino, boilerplates: BOILERPLATES, aplicar: true });
  assert.ok(volta.ok && volta.aplicado);
  gravarRespostas(destino, B2B);
  const d2 = decisoes(destino);
  for (const id of ids) assert.ok(d2.decisoes.some((x) => x.id === id), `a decisao ${id} nao pode sumir`);
  const vigenteSelfEnter = d2.decisoes.filter((x) => x.status === 'fechada' && (x.afetados as string[]).includes('respostas:selfEnter'));
  assert.equal(vigenteSelfEnter.length, 1);
  assert.equal(vigenteSelfEnter[0]!.resposta, 'nao');
  const chk2 = checarSpec(destino);
  assert.equal(chk2.status, 0, chk2.stderr + chk2.stdout);
});

test('reconfigurar com a mesma resposta nao mexe em decisoes.md', async () => {
  const destino = await criar(B2B);
  const arq = join(destino, 'docs/ai/spec/decisoes.md');
  const antes = readFileSync(arq, 'utf8');
  const r = await reconfigurar({ respostas: B2B, destino, boilerplates: BOILERPLATES, aplicar: true });
  assert.ok(r.ok);
  assert.equal(readFileSync(arq, 'utf8'), antes);
});
