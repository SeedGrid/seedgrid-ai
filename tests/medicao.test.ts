import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const TOOLKIT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const SCRIPTS = join(TOOLKIT, 'skills/sg-new-product/scripts');
const FIXTURE = resolve(process.cwd(), 'tests/fixtures/piloto-aidlc.reduzido.jsonl');
const imp = (f: string) => import(pathToFileURL(join(SCRIPTS, f)).href);
/* eslint-disable @typescript-eslint/no-explicit-any */
const LT: any = await imp('linha-do-tempo.mjs');
const MED: any = await imp('medicao.mjs');
const SUB: any = await imp('verificar-subida.mjs');
const SCA: any = await imp('scaffold-produto.mjs');

const dirs: string[] = [];
const pasta = (p = 'sg-medicao-') => { const d = mkdtempSync(join(tmpdir(), p)); dirs.push(d); return d; };
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

// ---------- linha do tempo (F1.T1, F2.T3, F2.T4, F2.T5) ----------

test('linha-do-tempo: o piloto reduzido reproduz os tempos da investigacao, e a soma das categorias e o total', () => {
  const a = LT.analisarTranscript(FIXTURE, { subagentes: null });
  assert.equal(a.totalMs, 351009, 'total de 351 s');
  const c = a.categorias;
  assert.equal(c.gerar + c.exec + c.humana + c.fundo, a.totalMs, 'as categorias somam o total, sem sobra nem repeticao');
  const etapaMs = (e: string) => { const v = a.etapas[e]; return v.gerar + v.exec + v.humana + v.fundo; };
  assert.equal(Object.keys(a.etapas).reduce((s, e) => s + etapaMs(e), 0), a.totalMs, 'as etapas somam o total');
  assert.ok(Math.abs(etapaMs('entrevista') - 42000) < 6000, `entrevista ~42 s: ${etapaMs('entrevista')}`);
  assert.ok(Math.abs(etapaMs('sondagem') - 16000) < 4000, `sondagem ~16 s: ${etapaMs('sondagem')}`);
  // "subida ~145 s" da investigacao = espera ociosa (~98 s) + segunda execucao do verificar-subida (46,5 s)
  const subida = a.subida.esperaOciosaMs + a.subida.detalhe.at(-1).execMs;
  assert.ok(Math.abs(subida - 145000) < 8000, `espera + segunda execucao ~145 s: ${subida}`);
  assert.ok(Math.abs(a.subida.esperaOciosaMs - 98000) < 5000, `espera ociosa ~98 s: ${a.subida.esperaOciosaMs}`);
  assert.equal(a.subida.execucoes, 2, 'verificar-subida rodou duas vezes (a primeira tentativa foi bloqueada por permissao e nao conta)');
  assert.equal(a.chamadas, 61);
});

test('linha-do-tempo: espera humana fica fora do tempo de maquina e as mensagens do dono sao contadas', () => {
  const a = LT.analisarTranscript(FIXTURE, { subagentes: null });
  assert.equal(a.humano.interacoes, 2);
  assert.equal(a.maquinaMs, a.totalMs - a.humano.esperaMs);
  assert.ok(a.humano.esperaMs > 0 && a.humano.esperaMs < 15000);
  assert.ok(a.sondagem.bloqueadasPorPermissao >= 5, 'bloqueios de permissao contados');
  assert.ok(a.papeis.coordenador && a.papeis.dono, 'sem subagente, o tempo de maquina e do coordenador; a espera e do dono');
});

test('linha-do-tempo: sintetico com subagente, tokens e releitura', () => {
  const t = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const u = (s: number, content: unknown) => ({ type: 'user', timestamp: t(s), sessionId: 'S', message: { role: 'user', content } });
  const asst = (s: number, id: string, content: unknown[], out = 10) => ({ type: 'assistant', timestamp: t(s), sessionId: 'S', message: { id, role: 'assistant', content, usage: { input_tokens: 1, output_tokens: out, cache_read_input_tokens: 100, cache_creation_input_tokens: 5 } } });
  const linhas = [
    u(0, 'faca um produto'),
    asst(2, 'm1', [{ type: 'tool_use', id: 'a', name: 'Read', input: { file_path: 'D:/p/.ai/rules/documentos.md' } }]),
    u(3, [{ type: 'tool_result', tool_use_id: 'a', content: 'x'.repeat(2048) }]),
    asst(5, 'm2', [{ type: 'tool_use', id: 'b', name: 'Read', input: { file_path: 'D:/p/.ai/rules/documentos.md' } }]),
    u(6, [{ type: 'tool_result', tool_use_id: 'b', content: 'x'.repeat(2048) }]),
    asst(8, 'm3', [{ type: 'tool_use', id: 'c', name: 'Agent', input: { subagent_type: 'arquiteto', description: 'P1.F1.T1 plano' } }]),
    u(38, [{ type: 'tool_result', tool_use_id: 'c', content: 'pronto' }]),
    asst(40, 'm4', [{ type: 'text', text: 'Aprova o plano?' }]),
    u(100, 'sim, aprovado'),
    asst(102, 'm5', [{ type: 'text', text: 'Feito.' }]),
  ];
  const a = LT.analisar(linhas);
  assert.equal(a.totalMs, 102000);
  assert.equal(a.humano.esperaMs, 60000, 'da pergunta (40 s) a resposta (100 s)');
  assert.equal(a.humano.aprovacoes, 1);
  assert.equal(a.maquinaMs, 42000);
  assert.equal(a.etapas.coordenacao.exec, 30000, 'o subagente roda 30 s dentro da chamada Agent');
  assert.equal(a.papeis.arquiteto.exec, 30000, 'o papel vem do subagent_type');
  assert.equal(a.contexto.releituras.length, 1, 'documentos.md lido duas vezes');
  assert.equal(a.usage.total.saida, 50);
  assert.equal(a.contexto.primeiroTurnoTokens, 106);
});

test('linha-do-tempo: sessao pausada por mais de 30 min e retomada conta como espera humana, nao como geracao', () => {
  const t = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const a = LT.analisar([
    { type: 'user', timestamp: t(0), message: { role: 'user', content: 'oi' } },
    { type: 'assistant', timestamp: t(2), message: { id: 'a', role: 'assistant', content: [{ type: 'text', text: 'ola' }] } },
    { type: 'assistant', timestamp: t(7200), message: { id: 'b', role: 'assistant', content: [{ type: 'text', text: 'voltei' }] } },
  ]);
  assert.equal(a.categorias.humana, 7198000);
  assert.equal(a.maquinaMs, 2000);
});

test('linha-do-tempo: subagentes lidos da pasta (meta.json) viram tempo, papel e tokens por agente', () => {
  const d = pasta();
  const t = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const lin = [
    { type: 'user', isSidechain: true, timestamp: t(0), message: { role: 'user', content: 'Voce atua no papel `frontend-react`, tarefa P1.F4.T1' } },
    { type: 'assistant', isSidechain: true, timestamp: t(4), message: { id: 'x', role: 'assistant', content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: 'frontend/app/page.tsx' } }], usage: { output_tokens: 7, input_tokens: 1 } } },
    { type: 'user', isSidechain: true, timestamp: t(5), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'w', content: 'ok' }] } },
  ];
  mkdirSync(join(d, 'subagents'));
  writeFileSync(join(d, 'subagents', 'agent-aaa.jsonl'), lin.map((l) => JSON.stringify(l)).join('\n'));
  writeFileSync(join(d, 'subagents', 'agent-aaa.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'P1.F4.T1 frontend-react: tela' }));
  const r = LT.analisarSubagentes(join(d, 'subagents'));
  assert.equal(r.length, 1);
  assert.equal(r[0].papel, 'frontend-react');
  assert.equal(r[0].ms, 5000);
  assert.equal(r[0].usage.saida, 7);
  assert.ok(r[0].etapas['implementacao-front']);
});

// ---------- chave liga/desliga e marcas (F2.T1, F2.T7) ----------

test('medicao: vem desligada, o medidor desligado nao cria pasta nem arquivo (controle negativo)', () => {
  const d = pasta();
  assert.equal(MED.medicaoAtiva(d), false);
  const m = MED.criarMedidor(d, 'teste');
  assert.equal(m.ligado, false);
  m.inicio('x')(); m.fecharAbertas();
  assert.equal(existsSync(join(d, 'docs')), false, 'docs/ai/meter nao pode existir');
});

test('medicao: ligar grava marcas em docs/ai/meter/etapas.jsonl; desligar de novo para de gravar', () => {
  const d = pasta();
  MED.definirMedicao(d, true);
  assert.equal(MED.medicaoAtiva(d), true);
  let rel = 1000; const agora = () => (rel += 250);
  const m = MED.criarMedidor(d, 'teste', { agora, execucao: 'e1' });
  const fim = m.inicio('passo-a', { app: 'frontend' }); fim({ n: 1 }); fim({ n: 2 });
  m.inicio('aberta'); m.fecharAbertas(false);
  const marcas = MED.lerEtapas(d);
  assert.equal(marcas.length, 2, 'fim idempotente: uma linha por etapa');
  assert.equal(marcas[0].etapa, 'passo-a'); assert.equal(marcas[0].ms, 250); assert.equal(marcas[0].n, 1); assert.equal(marcas[0].app, 'frontend');
  assert.equal(marcas[1].ok, false);
  MED.definirMedicao(d, false);
  const m2 = MED.criarMedidor(d, 'teste'); m2.inicio('z')();
  assert.equal(MED.lerEtapas(d).length, 2, 'desligada: nada novo');
});

test('medicao: relatorio so grava com a chave ligada e usa o transcript + as marcas', async () => {
  const d = pasta();
  const off = await MED.relatorio({ destino: d, transcrito: FIXTURE });
  assert.equal(off.gravou, false);
  assert.equal(existsSync(join(d, 'docs')), false);
  MED.definirMedicao(d, true);
  const m = MED.criarMedidor(d, 'verificar-subida', { execucao: 'a' }); m.inicio('verificar-subida')(); m.inicio('boot-backend')();
  m.fecharAbertas(true);
  const on = await MED.relatorio({ destino: d, transcrito: FIXTURE, agora: new Date('2026-12-02T10:15:00Z') });
  assert.equal(on.gravou, true);
  const md = readFileSync(on.md, 'utf8');
  assert.match(md, /^---\naidlc: /);
  assert.match(md, /## Por etapa/); assert.match(md, /## Por papel/); assert.match(md, /Subida desmembrada/);
  assert.ok(on.md.replace(/\\/g, '/').includes('docs/ai/meter/'));
  assert.equal(JSON.parse(readFileSync(on.json, 'utf8')).totalMs, 351009);
});

// ---------- marcas dos scripts do toolkit ----------

function portaLivre(): Promise<number> {
  return new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });
}
async function produtoFalso() {
  const d = pasta('sg-subida-med-');
  const porta = await portaLivre();
  writeFileSync(join(d, 'produto.json'), JSON.stringify({ slug: 'falso', servicos: [{ nome: 'backend', tipo: 'backend', porta }] }));
  mkdirSync(join(d, 'backend'));
  writeFileSync(join(d, 'backend/dev.env'), 'SEEDGRID_SECURITY_FIRST_ADMIN_USER_EMAIL=a@f.test\nSEEDGRID_SECURITY_FIRST_ADMIN_USER_INITIAL_PASSWORD=SenhaDeTeste#1\n');
  writeFileSync(join(d, 'backend/servidor.mjs'), `import http from 'node:http';
http.createServer((q, r) => { let c = ''; q.on('data', (x) => (c += x)); q.on('end', () => {
  if (q.url === '/q/health/ready') { r.writeHead(200); return r.end('{}'); }
  if (q.url === '/public/auth/login') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{"accessToken":"t"}'); }
  if (q.url === '/me/profile') { r.writeHead(q.headers.authorization === 'Bearer t' ? 200 : 401); return r.end('{}'); }
  r.writeHead(404); r.end(); }); }).listen(${porta}, '127.0.0.1');`);
  writeFileSync(join(d, 'backend/run.sh'), '#!/bin/bash\nexec node servidor.mjs\n');
  return d;
}

test('verificar-subida: com a medicao ligada marca os subpassos; desligada nao cria docs/ai/meter', async () => {
  const off = await produtoFalso();
  const r0 = await SUB.verificar({ destino: off, timeout: 30, front: false });
  assert.equal(r0.ok, true);
  assert.equal(existsSync(join(off, 'docs')), false, 'desligada: nada gravado');

  const on = await produtoFalso();
  MED.definirMedicao(on, true);
  const r1 = await SUB.verificar({ destino: on, timeout: 30, front: false });
  assert.equal(r1.ok, true, 'a medicao nao muda o resultado');
  const marcas = MED.lerEtapas(on);
  const nomes = marcas.map((m: any) => m.etapa);
  for (const e of ['banco-e-conteineres', 'boot-backend', 'prova-fluxo-de-negocio', 'limpeza', 'verificar-subida']) assert.ok(nomes.includes(e), `falta a marca ${e}: ${nomes}`);
  assert.equal(new Set(marcas.map((m: any) => m.execucao)).size, 1, 'uma execucao');
  const resumo = MED.resumoSubida(marcas);
  assert.equal(resumo.execucoes, 1);
  assert.ok(resumo.subpassos.find((s: any) => s.etapa === 'boot-backend').ms > 0);
  await SUB.verificar({ destino: on, timeout: 30, front: false });
  assert.equal(MED.resumoSubida(MED.lerEtapas(on)).execucoes, 2, 'conta as execucoes por sessao');
});

// ---------- sondagem do ambiente em uma chamada (F4.T3) ----------

test('ambiente: uma chamada devolve runtime, versoes e portas ocupadas do produto', async () => {
  const AMB: any = await imp('ambiente.mjs');
  const d = pasta('sg-amb-');
  const ocupada = await portaLivre();
  const srv = createServer().listen(ocupada, '127.0.0.1');
  try {
    writeFileSync(join(d, 'produto.json'), JSON.stringify({ servicos: [{ nome: 'backend', tipo: 'backend', porta: ocupada }] }));
    // portas livres sorteadas: as fixas (5440, 8025) podem estar ocupadas por outro produto na maquina de quem testa
    const pg = await portaLivre();
    const mail = await portaLivre();
    writeFileSync(join(d, 'docker-compose.yml'), `services:\n  postgres:\n    ports:\n      - "${pg}:5432"\n  mailpit:\n    ports:\n      - "\${MAILPIT_PORT:-${mail}}:8025"\n`);
    assert.deepEqual(AMB.portasDoProduto(d), [pg, mail, ocupada].sort((a, b) => a - b));
    const r = await AMB.sondar(d);
    assert.match(String(r.node), /^v\d+/);
    assert.deepEqual(r.portas.ocupadas, [ocupada]);
    assert.ok('runtime' in r && Array.isArray(r.faltando));
    assert.equal(r.runtime, r.docker ? 'docker' : r.podman ? 'podman' : null, 'mesma ordem do verificar-subida: docker antes de podman');
  } finally { srv.close(); }
});

test('scaffold: marca as etapas so com a medicao ligada', async () => {
  const BOIL = join(TOOLKIT, 'boilerplates');
  const resp = { nome: 'Portal Chaves', slug: 'portal-chaves', pacote: 'br.com.acme.portal', dominioFront: 'app.acme.com.br', emailRemetente: 'noreply@acme.com.br', emailAdmin: 'dono@acme.com.br', modelo: 'modular', selfEnter: 'nao', extensoes: ['apikeys'], apikeysUso: 'x' };
  const off = pasta('sg-sca-off-');
  assert.equal((await SCA.scaffold({ respostas: resp, destino: off, boilerplates: BOIL })).ok, true);
  assert.equal(existsSync(join(off, 'docs/ai/meter')), false, 'desligada: sem docs/ai/meter');
  const on = pasta('sg-sca-on-');
  MED.definirMedicao(on, true);
  assert.equal((await SCA.scaffold({ respostas: resp, destino: on, boilerplates: BOIL })).ok, true);
  const nomes = MED.lerEtapas(on).map((m: any) => m.etapa);
  for (const e of ['scaffold', 'resolver-matriz', 'copiar-boilerplate', 'pom-front-e-arquivos-gerados', 'docs-ai-indice-mock-readme']) assert.ok(nomes.includes(e), `falta ${e}: ${nomes}`);
  const manifesto = JSON.parse(readFileSync(join(on, '.seedgrid/manifesto.json'), 'utf8'));
  assert.ok(!Object.keys(manifesto.arquivos).some((f) => f.includes('meter') || f.includes('medicao')), 'a medicao nao entra no manifesto do produto');
});
