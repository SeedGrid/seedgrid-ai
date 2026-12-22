import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/controle.mjs');
const mod = (await import(pathToFileURL(SCRIPT).href)) as {
  lerPlano: (t: string) => { fases: { chave: string; tarefas: { id: string; estado: string; dependeDe: string[]; escreve: string[]; temEvidencia: boolean }[] }[]; todas: { id: string; escreve: string[]; dependeDe: string[] }[] };
  proximas: (p: ReturnType<typeof mod.lerPlano>, max?: number) => { paralelo: string[]; semDeclararEscreve: string[]; espera: { id: string; motivo: string }[]; bloqueadas: { id: string; falta: string[] }[]; emAndamento: string[] };
  checklist: (p: ReturnType<typeof mod.lerPlano>, fase: string, completa: boolean, exetoDecisoes?: boolean) => { erros: string[] };
  pendencias: (p: ReturnType<typeof mod.lerPlano>) => { id: string; titulo: string; detalhe: string[]; bloqueia: string[] }[];
  bloqueadasPorDecisao: (p: ReturnType<typeof mod.lerPlano>) => Set<string>;
  varredura: (texto: string, completa?: boolean) => { blocos: { nome: string; total: number; feitos: number }[]; erros: string[] };
  lerPendencia: (corpo: string[]) => { texto: string; motivo: string; quem: string | null; desde: string | null } | null;
  avisosDeModulos: (p: ReturnType<typeof mod.lerPlano>, o?: { ids?: Set<string> | null; leitura?: { mapa: unknown; erro?: string } }) => string[];
  fechamento: (p: ReturnType<typeof mod.lerPlano>, texto: string) => { pulados: string[]; pendentes: { item: string; motivo: string; quem: string; desde: string }[]; erros: string[] };
};

const PLANO = `# Tarefas: exemplo

## Fase 1 — Base

- [x] **T1.1 Contrato** (\`depende-de\`: nada; \`escreve\`: docs/contrato.md)
  - Aceite: contrato revisado
  - Evidencia: commit abc1234
- [x] **T1.2 Sem evidencia** (\`depende-de\`: nada; \`escreve\`: docs/outra.md)
  - Aceite: algo

## Fase 2 — Código

- [ ] **T2.1 Backend** (\`depende-de\`: T1.1; \`escreve\`: backend/src/, backend/pom.xml)
- [ ] **T2.2 Front** (\`depende-de\`: T1.1; \`escreve\`: frontend/app/)
- [ ] **T2.3 Testes do backend** (\`depende-de\`: T1.1; \`escreve\`: backend/src/test/)
- [ ] **T2.4 Docs** (\`depende-de\`: T1.1; \`escreve\`: docs/guia.md)
- [ ] **T2.5 Mais docs** (\`depende-de\`: T1.1; \`escreve\`: docs/extra.md)
- [ ] **T2.6 Integração** (\`depende-de\`: T2.1, T2.2; \`escreve\`: e2e/)
- [~] **T2.7 Em andamento** (\`depende-de\`: nada; \`escreve\`: scripts/)

## Notas

- [ ] **X.1 Fora de fase** (\`depende-de\`: nada; \`escreve\`: nada)
`;

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
function arquivo(texto: string) {
  const d = mkdtempSync(join(tmpdir(), 'sg-controle-'));
  dirs.push(d);
  const f = join(d, 'plano.md');
  writeFileSync(f, texto);
  return f;
}
const roda = (f: string, ...a: string[]) => spawnSync(process.execPath, [SCRIPT, f, ...a], { encoding: 'utf8' });

test('lê fases, estados, depende-de, escreve e evidência; título fora de fase não vira tarefa', () => {
  const p = mod.lerPlano(PLANO);
  assert.deepEqual(p.fases.map((f) => f.chave), ['1', '2']);
  assert.equal(p.todas.length, 9);
  const t21 = p.fases[1]!.tarefas.find((t) => t.id === 'T2.1')!;
  assert.deepEqual(t21.dependeDe, ['T1.1']);
  assert.deepEqual(t21.escreve, ['backend/src/', 'backend/pom.xml']);
  assert.equal(p.fases[0]!.tarefas[0]!.temEvidencia, true);
  assert.equal(p.fases[0]!.tarefas[1]!.temEvidencia, false);
  assert.ok(!p.todas.some((t) => t.id === 'X.1'));
});

test('proximas: respeita depende-de, conflito de escrita com tarefa em andamento e o limite de 4', () => {
  const p = mod.lerPlano(PLANO);
  const r = mod.proximas(p);
  // T2.1 e T2.3 escrevem em backend/src (T2.3 dentro de T2.1): so a primeira entra
  assert.deepEqual(r.paralelo, ['T2.1', 'T2.2', 'T2.4', 'T2.5']);
  assert.ok(r.espera.some((e) => e.id === 'T2.3' && /comum com T2\.1/.test(e.motivo)));
  assert.deepEqual(r.bloqueadas, [{ id: 'T2.6', falta: ['T2.1', 'T2.2'] }]);
  assert.deepEqual(r.emAndamento, ['T2.7']);
  const limitado = mod.proximas(p, 2);
  assert.deepEqual(limitado.paralelo, ['T2.1', 'T2.2']);
  assert.ok(limitado.espera.some((e) => e.id === 'T2.4' && /limite de 2/.test(e.motivo)));
});

test('proximas: tarefa sem escreve entra, mas é avisada; depende-de feito libera a seguinte', () => {
  const p = mod.lerPlano('## Fase 1 — A\n\n- [x] **T1.1 A** (`depende-de`: nada; `escreve`: a/)\n  - Evidencia: ok\n- [ ] **T1.2 B** (`depende-de`: T1.1)\n- [ ] **T1.3 C** (`depende-de`: T1.2; `escreve`: c/)\n');
  const r = mod.proximas(p);
  assert.deepEqual(r.paralelo, ['T1.2']);
  assert.deepEqual(r.semDeclararEscreve, ['T1.2']);
  assert.deepEqual(r.bloqueadas, [{ id: 'T1.3', falta: ['T1.2'] }]);
});

test('checklist: [x] sem Evidencia falha; --completa falha com tarefa aberta; fase inexistente falha', () => {
  const p = mod.lerPlano(PLANO);
  assert.deepEqual(mod.checklist(p, '1', false).erros, ['T1.2: tarefa [x] sem linha "Evidencia:"']);
  const f2 = mod.checklist(p, '2', true).erros;
  assert.ok(f2.some((e) => e.startsWith('T2.1: tarefa ainda aberta')) && f2.some((e) => e.startsWith('T2.7: tarefa ainda aberta')));
  assert.equal(mod.checklist(p, '2', false).erros.length, 0);
  assert.match(mod.checklist(p, '9', false).erros[0] ?? '', /nao encontrada/);
});

test('CLI: status, checklist com saída 0/1, proximas --json e erros de uso com saída 2', () => {
  const f = arquivo(PLANO);
  const s = roda(f, 'status');
  assert.equal(s.status, 0);
  assert.match(s.stdout, /Fase 1: 2\/2 feitas/);
  assert.match(s.stdout, /Fase 2: 0\/7 feitas, 1 em andamento, 6 abertas/);
  assert.equal(roda(f, 'checklist', '1').status, 1);
  assert.match(roda(f, 'checklist', '1').stdout, /fase 1: 1 problema/);
  assert.equal(roda(f, 'checklist', '2').status, 0);
  const j = JSON.parse(roda(f, 'proximas', '--json').stdout);
  assert.deepEqual(j.paralelo, ['T2.1', 'T2.2', 'T2.4', 'T2.5']);
  assert.equal(roda(f, 'nada').status, 2);
  assert.equal(roda(arquivo('# sem tarefas\n'), 'status').status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

test('o template do plano é lido pelo controle sem erro de formato', () => {
  const modelo = readFileSync(resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/assets/plano-de-tarefas.md'), 'utf8');
  const p = mod.lerPlano(modelo);
  assert.deepEqual(p.fases.map((f) => f.chave), ['1', '2', 'FIM']);
  assert.ok(p.todas.every((t) => t.escreve.length > 0), 'todo exemplo do template declara escreve');
  const r = mod.proximas(p);
  assert.deepEqual(r.paralelo, ['P000.F1.T1']);
});

test('o template traz as 3 marcas (Dev, Revisor, QA) em toda tarefa e, com aidlc 0.10.0, nao e cobrado enquanto aberto', () => {
  const modelo = readFileSync(resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/assets/plano-de-tarefas.md'), 'utf8');
  for (const rot of ['Dev', 'Revisor', 'QA']) assert.equal((modelo.match(new RegExp('^  - ' + rot + ':', 'gm')) ?? []).length, 6, rot);
  assert.match(modelo, /migrar-marcas|3 marcas/);
});

const PLANO_DECISAO = `# Tarefas: com decisao

## Fase 1 — A

- [x] **T1.1 Feita** (\`depende-de\`: nada; \`escreve\`: a/)
  - Evidencia: abc
- [?] **T1.2 Escolher banco** (\`depende-de\`: nada; \`escreve\`: este plano)
  - Pergunta: Postgres ou MySQL?
  - Recomendacao: Postgres
- [ ] **T1.3 Migrar** (\`depende-de\`: T1.2; \`escreve\`: db/)
- [ ] **T1.4 Depois da migracao** (\`depende-de\`: T1.3; \`escreve\`: db2/)
- [ ] **T1.5 Livre** (\`depende-de\`: T1.1; \`escreve\`: livre/)
`;

test('decisao do dono: --exceto-decisoes ignora so o que espera a [?]; pendencias lista pergunta e bloqueios', () => {
  const p = mod.lerPlano(PLANO_DECISAO);
  assert.deepEqual([...mod.bloqueadasPorDecisao(p)].sort(), ['T1.3', 'T1.4']);
  assert.deepEqual(mod.checklist(p, '1', true).erros.sort(), ['T1.3','T1.4','T1.5'].map((i) => `${i}: tarefa ainda aberta (sem "Pendencia:" com "Quem resolve:", foi esquecida)`));
  assert.deepEqual(mod.checklist(p, '1', true, true).erros, ['T1.5: tarefa ainda aberta (sem "Pendencia:" com "Quem resolve:", foi esquecida)']);
  const q = mod.pendencias(p);
  assert.equal(q.length, 1);
  assert.equal(q[0]!.id, 'T1.2');
  assert.deepEqual(q[0]!.bloqueia.sort(), ['T1.3', 'T1.4']);
  assert.ok(q[0]!.detalhe.some((l) => /Recomendacao: Postgres/.test(l)));
});

test('CLI: pendencias imprime as perguntas e sai 0; --exceto-decisoes zera o checklist quando o resto esta feito', () => {
  const feito = PLANO_DECISAO.replace('- [ ] **T1.5 Livre** (`depende-de`: T1.1; `escreve`: livre/)', '- [x] **T1.5 Livre** (`depende-de`: T1.1; `escreve`: livre/)\n  - Evidencia: ok');
  const f = arquivo(feito);
  const p = roda(f, 'pendencias');
  assert.equal(p.status, 0);
  assert.match(p.stdout, /T1\.2: .*Escolher banco/);
  assert.match(p.stdout, /bloqueia: T1\.3, T1\.4/);
  assert.match(p.stdout, /1 pergunta\(s\) ao dono/);
  assert.equal(roda(f, 'checklist', '1', '--completa').status, 1);
  const ok = roda(f, 'checklist', '1', '--completa', '--exceto-decisoes');
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /fase 1: 0 problema/);
  assert.match(roda(arquivo(PLANO), 'pendencias').stdout, /0 pergunta/);
});

test('identificador falante P<plano>.F<fase>.T<tarefa>: lido em fase 3b e FIM, com depende-de e proximas', () => {
  const p = mod.lerPlano(`# T

## Fase 3b — Algo

- [x] **P24.F3b.T5 Feita** (\`depende-de\`: nada; \`escreve\`: a/)
  - Evidencia: ok
- [ ] **P24.F3b.T6 Repetir o E2E** (\`depende-de\`: P24.F3b.T5; \`escreve\`: b/)

## Fase FIM — Fechar

- [ ] **P24.FIM.T1 Fechar** (\`depende-de\`: P24.F3b.T6; \`escreve\`: este plano)
`);
  assert.deepEqual(p.fases.map((f) => f.chave), ['3b', 'FIM']);
  assert.deepEqual(p.todas.map((t) => t.id), ['P24.F3b.T5', 'P24.F3b.T6', 'P24.FIM.T1']);
  assert.deepEqual(p.todas[1]!.dependeDe, ['P24.F3b.T5']);
  const r = mod.proximas(p);
  assert.deepEqual(r.paralelo, ['P24.F3b.T6']);
  assert.deepEqual(r.bloqueadas, [{ id: 'P24.FIM.T1', falta: ['P24.F3b.T6'] }]);
});

const VARREDURA = (linhas: string[]) => ['## Varredura: componentes', '', '<!-- varredura:comp:inicio -->', '| Item | Exemplos no React | Exemplos no Flutter | Feito | Quem conferiu | Evidência |', '|---|---|---|---|---|---|', ...linhas, '<!-- varredura:comp:fim -->'].join('\n');

test('varredura: item [x] precisa de quem conferiu e de evidência; aberto só reprova com --completa', () => {
  const ok = VARREDURA(['| SgButton | 15 | 15 | [x] | front | verificador: ok |', '| SgInputText | 19 | 15 | [ ] |  |  |']);
  let r = mod.varredura(ok);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.blocos, [{ nome: 'comp', total: 2, feitos: 1, pendentes: [], abertos: ['SgInputText'] }]);
  r = mod.varredura(ok, true);
  assert.deepEqual(r.erros, ['varredura comp: "SgInputText" ainda nao esta [x] (e sem "Pendencia" com "quem resolve", foi esquecido)']);
  r = mod.varredura(VARREDURA(['| SgButton | 15 | 15 | [x] |  |  |']));
  assert.deepEqual(r.erros, ['varredura comp: "SgButton" esta [x] sem "Quem conferiu"', 'varredura comp: "SgButton" esta [x] sem "Evidencia"']);
});

test('varredura: reprova item repetido, Feito inválido, cabeçalho sem as colunas, bloco sem fim e plano sem varredura', () => {
  assert.match(mod.varredura(VARREDURA(['| A | 1 | 1 | [ ] |  |  |', '| A | 1 | 1 | [ ] |  |  |'])).erros.join('\n'), /item repetido "A"/);
  assert.match(mod.varredura(VARREDURA(['| A | 1 | 1 | feito |  |  |'])).erros.join('\n'), /"Feito" invalido/);
  assert.match(mod.varredura('<!-- varredura:x:inicio -->\n| Item | Feito |\n|---|---|\n| A | [ ] |\n<!-- varredura:x:fim -->').erros.join('\n'), /precisa de "Item"/);
  assert.match(mod.varredura('<!-- varredura:x:inicio -->\n| Item |').erros.join('\n'), /falta o marcador de fim/);
  assert.match(mod.varredura('# sem varredura').erros.join('\n'), /nenhum bloco/);
});

test('o modelo de varredura é um bloco válido para o controle (cabeçalho e marcadores) e o comando roda no plano', () => {
  const modelo = readFileSync(resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/assets/plano-varredura.md'), 'utf8');
  const r = mod.varredura(modelo);
  assert.deepEqual(r.erros, []);
  assert.equal(r.blocos[0]?.total, 2);
  assert.equal(mod.varredura(modelo, true).erros.length, 2, 'completa reprova as 2 linhas abertas do modelo');
  const dir = mkdtempSync(join(tmpdir(), 'sg-varredura-'));
  try {
    const plano = join(dir, 'plano.md');
    writeFileSync(plano, PLANO + '\n' + VARREDURA(['| A | 1 | 1 | [x] | front | ok |']) + '\n', 'utf8');
    const ok = spawnSync(process.execPath, [SCRIPT, plano, 'varredura', '--completa'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /varredura comp: 1\/1 itens conferidos/);
    assert.match(ok.stdout, /0 problema\(s\)/);
    writeFileSync(plano, PLANO + '\n' + VARREDURA(['| A | 1 | 1 | [ ] |  |  |']) + '\n', 'utf8');
    assert.equal(spawnSync(process.execPath, [SCRIPT, plano, 'varredura', '--completa'], { encoding: 'utf8' }).status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


// ---------- Pendencia (P157.F2.T1): item aberto com "Quem resolve" e tratado; sem ela e esquecido ----------
test('lerPendencia: placeholder do modelo não conta; lê motivo, quem resolve e desde', () => {
  assert.equal(mod.lerPendencia(['  - Pendencia: <só se não terminou. Motivo: ...; Quem resolve: ...; Desde: AAAA-MM-DD>']), null);
  assert.equal(mod.lerPendencia(['  - Aceite: x']), null);
  const a = mod.lerPendencia(['  - Pendencia: Motivo: aguardando o pode do dono; Quem resolve: dono; Desde: 2026-11-07']);
  assert.deepEqual([a?.motivo, a?.quem, a?.desde], ['aguardando o pode do dono', 'dono', '2026-11-07']);
  const b = mod.lerPendencia(['  - Pendencia: aguardando o "pode" do dono. Quem resolve: dono. Desde: 2026-11-07.']);
  assert.deepEqual([b?.motivo, b?.quem], ['aguardando o "pode" do dono', 'dono']);
  const c = mod.lerPendencia(['  - Pendencia: falta um dado']);
  assert.equal(c?.quem, null);
});

const PLANO_PEND = `# Tarefas: pendencias

## Fase 1 — A

- [x] **T1.1 Feita** (\`depende-de\`: nada; \`escreve\`: a/)
  - Evidencia: abc
- [ ] **T1.2 Esquecida** (\`depende-de\`: nada; \`escreve\`: b/)
  - Aceite: x
- [ ] **T1.3 Com pendencia** (\`depende-de\`: nada; \`escreve\`: c/)
  - Pendencia: aguardando o pode. Quem resolve: dono. Desde: 2026-11-07.
- [ ] **T1.4 Pendencia incompleta** (\`depende-de\`: nada; \`escreve\`: d/)
  - Pendencia: falta um dado
`;

test('checklist --completa: item aberto com Pendencia e Quem resolve não é problema; sem ela é esquecido; sem Quem resolve reprova', () => {
  const p = mod.lerPlano(PLANO_PEND);
  const erros = mod.checklist(p, '1', true).erros.join('\n');
  assert.match(erros, /T1\.2: tarefa ainda aberta/);
  assert.match(erros, /T1\.4: "Pendencia:" sem "Quem resolve:"/);
  assert.doesNotMatch(erros, /T1\.3/);
});

test('fechamento: lista o que foi pulado, a tabela de pendências para o dono e sai 1 se houver pulado', () => {
  const p = mod.lerPlano(PLANO_PEND);
  const f = mod.fechamento(p, PLANO_PEND);
  assert.ok(f.pulados.some((x) => x.startsWith('T1.2: aberta sem "Pendencia:"')));
  assert.ok(f.pulados.some((x) => x.startsWith('T1.4: "Pendencia:" sem "Quem resolve:"')));
  assert.deepEqual(f.pendentes.map((x) => [x.item, x.quem]), [['T1.3', 'dono']]);
  const dir = mkdtempSync(join(tmpdir(), 'sg-fech-'));
  try {
    const plano = join(dir, 'plano.md');
    writeFileSync(plano, PLANO_PEND, 'utf8');
    const ruim = spawnSync(process.execPath, [SCRIPT, plano, 'fechamento'], { encoding: 'utf8' });
    assert.equal(ruim.status, 1);
    assert.match(ruim.stderr, /PULADO T1\.2/);
    assert.match(ruim.stdout, /\| T1\.3 \| aguardando o pode \| dono \|/);
    const limpo = PLANO_PEND.replace(/- \[ \] \*\*T1\.2 Esquecida[^\n]*\n  - Aceite: x\n/, '').replace(/- \[ \] \*\*T1\.4[^\n]*\n  - Pendencia: falta um dado\n/, '');
    writeFileSync(plano, limpo, 'utf8');
    const ok = spawnSync(process.execPath, [SCRIPT, plano, 'fechamento'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /0 problema\(s\); 1 pendencia\(s\) para o dono/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fechamento: tarefa [?] e as que dependem dela vão como pendência do dono, não como pulado', () => {
  const p = mod.lerPlano(PLANO_DECISAO);
  const f = mod.fechamento(p, PLANO_DECISAO);
  assert.deepEqual(f.pendentes.map((x) => x.item), ['T1.2', 'T1.3', 'T1.4']);
  assert.deepEqual(f.pulados, ['T1.5: aberta sem "Pendencia:" (foi pulada; volta ao ciclo)']);
});

test('varredura: item aberto com coluna Pendencia (quem resolve) não reprova --completa; sem ela reprova; fechamento lista os dois', () => {
  const tab = (linhas: string[]) => `<!-- varredura:comp:inicio -->\n| Componente | Feito | Quem conferiu | Evidencia | Pendencia (motivo e quem resolve) |\n|---|---|---|---|---|\n${linhas.join('\n')}\n<!-- varredura:comp:fim -->\n`;
  const ok = mod.varredura(tab(['| A | [x] | doc | ok |  |', '| B | [ ] |  |  | falta o dado. Quem resolve: dono |']), true);
  assert.deepEqual(ok.erros, []);
  const ruim = mod.varredura(tab(['| A | [ ] |  |  |  |']), true);
  assert.match(ruim.erros.join('\n'), /"A" ainda nao esta \[x\] \(e sem "Pendencia"/);
  const plano = PLANO + '\n' + tab(['| A | [ ] |  |  |  |', '| B | [ ] |  |  | falta o dado. Quem resolve: dono |']);
  const f = mod.fechamento(mod.lerPlano(plano), plano);
  assert.ok(f.pulados.some((x) => x.startsWith('comp/A: item da varredura aberto sem "Pendencia"')));
  assert.ok(f.pendentes.some((x) => x.item === 'comp/B' && x.quem === 'dono'));
});

test('o modelo de plano traz o campo goal no cabeçalho, Ferramentas, ondas e a Fase FIM com 3 tarefas', () => {
  const modelo = readFileSync(resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/assets/plano-de-tarefas.md'), 'utf8');
  const cab = (/^---\r?\n([\s\S]*?)\r?\n---/.exec(modelo)?.[1] ?? '').replace(/\r/g, '');
  assert.match(cab, /^origem:/m);
  assert.match(cab, /^goal: \|\n  \/goal /m);
  assert.ok(cab.indexOf('origem:') < cab.indexOf('goal:'), 'o goal fica logo abaixo de origem');
  assert.match(modelo, /^## Ferramentas/m);
  assert.match(modelo, /^## Ordem de execução: série e paralelo/m);
  const p = mod.lerPlano(modelo);
  assert.deepEqual(p.fases.at(-1)?.tarefas.map((t) => t.id), ['P000.FIM.T1', 'P000.FIM.T2', 'P000.FIM.T3']);
});

// Portão de decisões: toda decisão do dono sai antes de a execução começar.
type Portao = { aberto: boolean; abertas: string[]; surgidas: string[]; semEvidencia: string[]; paradaTotal: string[] };
const portao = (mod as unknown as { portao: (p: ReturnType<typeof mod.lerPlano>) => Portao }).portao;

const PLANO_PORTAO = (d1: string, extra = '') => `# Tarefas: portao

## Fase 0 — Decisoes

- ${d1} **P9.F0.D1 Escolher o rigor** (\`depende-de\`: nada; \`escreve\`: este plano)
  - Pergunta: reprovar em rascunho?
  - Recomendacao: nao
${d1 === '[x]' ? '  - Evidencia: dono respondeu "nao" em 2026-12-03\n' : ''}
## Fase 1 — Codigo

- [ ] **P9.F1.T1 Implementar** (\`depende-de\`: P9.F0.D1; \`escreve\`: src/)
${extra}`;

test('portao: decisao aberta fecha o portao; decisao [x] com evidencia abre', () => {
  const aberto = portao(mod.lerPlano(PLANO_PORTAO('[?]')));
  assert.equal(aberto.aberto, true);
  assert.deepEqual(aberto.abertas, ['P9.F0.D1']);
  assert.deepEqual(aberto.surgidas, []);
  const fechado = portao(mod.lerPlano(PLANO_PORTAO('[x]')));
  assert.equal(fechado.aberto, false);
  const semEv = portao(mod.lerPlano(PLANO_PORTAO('[x]').replace(/  - Evidencia:.*\n/, '')));
  assert.equal(semEv.aberto, true);
  assert.deepEqual(semEv.semEvidencia, ['P9.F0.D1']);
});

test('portao: duvida nova fora da Fase 0 nao fecha o portao (vai no fim); so a parada total pede resposta na hora', () => {
  const extra = '- [?] **P9.F1.T2 Escolher o nome da flag** (`depende-de`: nada; `escreve`: src/)\n  - Pergunta: nome?\n  - Recomendacao: --x\n';
  const r = portao(mod.lerPlano(PLANO_PORTAO('[x]', extra)));
  assert.equal(r.aberto, false);
  assert.deepEqual(r.surgidas, ['P9.F1.T2']);
  assert.deepEqual(r.paradaTotal, [], 'a T1 ainda pode rodar');
  // tudo depende da duvida nova e nada esta em andamento: parada total
  const parada = PLANO_PORTAO('[x]', '- [?] **P9.F1.T2 Escolher o nome da flag** (`depende-de`: nada; `escreve`: src/)\n  - Pergunta: nome?\n  - Recomendacao: --x\n').replace('(`depende-de`: P9.F0.D1; `escreve`: src/)', '(`depende-de`: P9.F1.T2; `escreve`: src/)');
  assert.deepEqual(portao(mod.lerPlano(parada)).paradaTotal, ['P9.F1.T2']);
  const f = arquivo(parada);
  assert.match(roda(f, 'proximas').stdout, /PARADA TOTAL/);
  assert.match(roda(f, 'status').stderr, /PARADA TOTAL/);
});

test('CLI portao: sai 1 aberto e 0 fechado; proximas nao libera ninguem com o portao aberto; status avisa', () => {
  const aberto = arquivo(PLANO_PORTAO('[?]'));
  const p = roda(aberto, 'portao');
  assert.equal(p.status, 1);
  assert.match(p.stdout, /\[portao\] ABERTO: 1 problema/);
  assert.match(p.stderr, /decisao aberta P9\.F0\.D1/);
  const j = JSON.parse(roda(aberto, 'proximas', '--json').stdout);
  assert.deepEqual(j.paralelo, []);
  assert.deepEqual(j.portaoAberto, ['P9.F0.D1']);
  assert.match(roda(aberto, 'status').stderr, /PORTAO DE DECISOES ABERTO/);
  assert.match(roda(aberto, 'proximas').stdout, /PORTAO DE DECISOES ABERTO/);
  const consulta = JSON.parse(roda(aberto, 'proximas', '--json', '--sem-portao').stdout);
  assert.equal(consulta.portaoAberto, undefined);

  const fechado = arquivo(PLANO_PORTAO('[x]'));
  const ok = roda(fechado, 'portao');
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /\[portao\] fechado: 0 problema/);
  assert.deepEqual(JSON.parse(roda(fechado, 'proximas', '--json').stdout).paralelo, ['P9.F1.T1']);
});

test('o modelo de plano, a skill, o arquiteto e a coordenacao exigem o portao de decisoes antes de executar', () => {
  const base = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
  const le = (r: string) => readFileSync(join(base, r), 'utf8');
  assert.match(le('skills/sg-plan-goal/assets/plano-de-tarefas.md'), /controle\.mjs <plano> portao/);
  assert.doesNotMatch(le('skills/sg-plan-goal/assets/plano-de-tarefas.md'), /entregue no fim as perguntas que sobraram/);
  assert.match(le('skills/sg-plan-goal/SKILL.md'), /Portão de decisões/);
  assert.doesNotMatch(le('skills/sg-plan-goal/SKILL.md'), /ao final, pergunta tudo de uma vez ao dono/);
  assert.match(le('agents/arquiteto.md'), /Portão de decisões/);
  assert.match(le('rules/coordenacao.md'), /Portão de decisões/);
});

// P236.F2.T1: cobrança de custo por aidlc (D4).
const ctl = mod as unknown as {
  aidlcDe: (t: string) => string | null;
  compararVersao: (a: string, b: string) => number | null;
  cobraCusto: (a: string | null) => boolean;
  VERSAO_CUSTO: string;
};
/** Plano com F1 fechada (T1 [x], D1 [x]) e a FIM fechada; `custo` liga as linhas de custo, `resumo` os blocos de resumo. */
const PLANO_CUSTO = (aidlc: string | null, { custo = true, resumo = true, fimFechada = true } = {}) => `---
numero: 9
${aidlc === null ? '' : `aidlc: ${aidlc}\n`}status: em-andamento
---
# Plano 9

## Fase 0 — Decisões

- [x] **P9.F0.D1 Escolha** (\`depende-de\`: nada; \`escreve\`: este plano)
  - Evidencia: decisão do dono registrada em 2026-12-10

## Fase 1 — Base

- [x] **P9.F1.T1 Código** (\`depende-de\`: P9.F0.D1; \`escreve\`: src/a.ts)
  - Evidencia: commit abc1234
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
${custo ? '  - Custo: US$ 0,42 · extension-java US$ 0,30 · documentador US$ 0,12\n' : ''}  - Custo-de: seedgrid-quarkus-ext-audit
- [x] **P9.F1.D2 Dúvida que surgiu** (\`depende-de\`: nada; \`escreve\`: este plano)
  - Evidencia: resposta do dono
${resumo ? `
**Custo da fase F1:** US$ 0,42 (tarefas US$ 0,30 · coordenação US$ 0,12)
- Por papel: extension-java US$ 0,30 · documentador US$ 0,12
` : ''}
## Fase 2 — Aberta

- [x] **P9.F2.T1 Feita** (\`depende-de\`: P9.F1.T1; \`escreve\`: src/b.ts)
  - Evidencia: commit def5678
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
  - Custo: sem uso marcado
- [ ] **P9.F2.T2 Aberta** (\`depende-de\`: P9.F2.T1; \`escreve\`: src/c.ts)

## Fase FIM — Fechamento

- [${fimFechada ? 'x' : ' '}] **P9.FIM.T1 Custo do plano** (\`depende-de\`: P9.F2.T2; \`escreve\`: este plano)
  - Evidencia: custo.mjs 9 resumo
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
${custo ? '  - Custo: US$ 0,05\n' : ''}${resumo ? `
**Custo do plano:** US$ 0,47 (tarefas US$ 0,35 · coordenação US$ 0,12)
` : `
**Custo do plano:** <preencher na FIM.T1>
`}
## Notas
`;

test('custo: aidlc lido do cabeçalho e comparado numericamente no X.Y.Z (sufixo -plt ignorado)', () => {
  assert.equal(ctl.VERSAO_CUSTO, '0.10.0');
  assert.equal(ctl.aidlcDe(PLANO_CUSTO('0.10.0-plt.0.7.0')), '0.10.0-plt.0.7.0');
  assert.equal(ctl.aidlcDe('---\naidlc: "0.10.0"   # contentVersion\n---\n'), '0.10.0');
  assert.equal(ctl.aidlcDe(PLANO_CUSTO(null)), null);
  assert.equal(ctl.compararVersao('0.10.0', '0.9.9'), 1, '0.10.0 > 0.9.9 (numérico, não texto)');
  assert.equal(ctl.compararVersao('0.9.9', '0.10.0'), -1);
  assert.equal(ctl.compararVersao('0.10.0-plt.0.7.0', '0.10.0'), 0);
  assert.equal(ctl.compararVersao('lixo', '0.10.0'), null);
  for (const v of ['0.9.2', '0.9.2-plt.0.6.0', '0.9.9', null, 'lixo']) assert.equal(ctl.cobraCusto(v), false, `sem cobrança: ${v}`);
  for (const v of ['0.10.0', '0.10.0-plt.0.7.0', '0.10.1', '1.0.0']) assert.equal(ctl.cobraCusto(v), true, `com cobrança: ${v}`);
});

test('custo: aidlc 0.9.2, 0.9.2-plt.0.6.0 e ausente não são cobrados, mesmo sem linha Custo nem resumo', () => {
  for (const v of ['0.9.2', '0.9.2-plt.0.6.0', null]) {
    const p = mod.lerPlano(PLANO_CUSTO(v, { custo: false, resumo: false }));
    for (const f of ['0', '1', '2', 'FIM']) assert.deepEqual(mod.checklist(p, f, false).erros, [], `aidlc ${v}, fase ${f}`);
    assert.deepEqual(mod.fechamento(p, PLANO_CUSTO(v, { custo: false, resumo: false })).erros, [], `fechamento aidlc ${v}`);
  }
  const f = arquivo(PLANO_CUSTO(null, { custo: false, resumo: false }));
  const r = roda(f, 'checklist', '1');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /\[aviso\] plano sem "aidlc:".*cobranca de custo desligada/);
  assert.doesNotMatch(roda(arquivo(PLANO_CUSTO('0.9.2', { custo: false, resumo: false })), 'checklist', '1').stderr, /aviso/);
});

test('custo: aidlc 0.10.0 e 0.10.0-plt.0.7.0 cobram (a) tarefa T sem Custo, (b) fase fechada sem resumo, (c) FIM sem Custo do plano', () => {
  for (const v of ['0.10.0', '0.10.0-plt.0.7.0']) {
    const p = mod.lerPlano(PLANO_CUSTO(v, { custo: false, resumo: false }));
    const e1 = mod.checklist(p, '1', false).erros;
    assert.equal(e1.length, 2, e1.join('\n'));
    assert.match(e1[0]!, /^P9\.F1\.T1: tarefa \[x\] sem linha "Custo:".*custo\.mjs 9 tarefa P9\.F1\.T1 --curto/);
    assert.match(e1[1]!, /^fase 1: fechada sem "\*\*Custo da fase F1:\*\*".*custo\.mjs 9 fase 1 --curto/);
    assert.ok(!e1.some((e) => /D2/.test(e)), 'D<n> nunca é cobrada');
    assert.deepEqual(mod.checklist(p, '0', false).erros, [], 'fase só de decisões: nada cobrado');
    assert.deepEqual(mod.checklist(p, '2', false).erros, [], 'fase com tarefa aberta não é fechada; T1 tem "Custo: sem uso marcado"');
    const eFim = mod.checklist(p, 'FIM', false).erros;
    assert.equal(eFim.length, 2, eFim.join('\n'));
    assert.match(eFim[1]!, /^fase FIM: fechada sem "\*\*Custo do plano:\*\*".*custo\.mjs 9 resumo --curto/, 'placeholder <...> não conta');
    assert.equal(mod.fechamento(p, PLANO_CUSTO(v, { custo: false, resumo: false })).erros.length, 4);
  }
});

test('custo: com as linhas preenchidas passa; o resumo depois da última tarefa é reconhecido; FIM aberta não cobra o resumo', () => {
  const texto = PLANO_CUSTO('0.10.0');
  const p = mod.lerPlano(texto);
  for (const f of ['0', '1', '2', 'FIM']) assert.deepEqual(mod.checklist(p, f, false).erros, [], `fase ${f}`);
  assert.deepEqual(mod.fechamento(p, texto).erros, []);
  // O resumo fica no texto da fase, depois da última tarefa (que é uma decisão D2).
  assert.ok(p.fases.find((x) => x.chave === '1')!.tarefas.at(-1)!.id === 'P9.F1.D2');
  const aberta = mod.lerPlano(PLANO_CUSTO('0.10.0', { resumo: false, fimFechada: false }));
  assert.deepEqual(mod.checklist(aberta, 'FIM', false).erros, [], 'FIM aberta: sem cobrança do resumo');
  const f = arquivo(texto);
  const r = roda(f, 'checklist', '1', '--completa');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /fase 1: 0 problema/);
  const ruim = roda(arquivo(PLANO_CUSTO('0.10.0', { custo: false })), 'checklist', '1');
  assert.equal(ruim.status, 1);
  assert.match(ruim.stderr, /P9\.F1\.T1: tarefa \[x\] sem linha "Custo:"/);
  const fech = roda(arquivo(PLANO_CUSTO('0.10.0', { resumo: false })), 'fechamento');
  assert.equal(fech.status, 1);
  assert.match(fech.stderr, /fase FIM: fechada sem "\*\*Custo do plano:\*\*"/);
});

/** Plano 0.10.0 com F1, F2 e F3b fechadas; `resumos` diz o texto depois da última tarefa de cada fase. */
const PLANO_RESUMOS = (resumos: Record<'1' | '2' | '3b', string>) => `---
numero: 9
aidlc: 0.10.0
status: em-andamento
---
# Plano 9

## Fase 1 — Base

- [x] **P9.F1.T1 Código** (\`depende-de\`: nada; \`escreve\`: src/a.ts)
  - Evidencia: commit abc1234
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
  - Custo: US$ 0,42
${resumos['1']}
## Fase 2 — Segunda

- [x] **P9.F2.T1 Feita** (\`depende-de\`: P9.F1.T1; \`escreve\`: src/b.ts)
  - Evidencia: commit def5678
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
  - Custo: US$ 0,10
${resumos['2']}
## Fase 3b — Subfase

- [x] **P9.F3b.T1 Feita** (\`depende-de\`: P9.F2.T1; \`escreve\`: src/c.ts)
  - Evidencia: commit 0123abc
  - Dev: n/a (fixture do custo, sem código)
  - Revisor: n/a (fixture do custo, sem código)
  - QA: n/a (fixture do custo, sem código)
  - Custo: US$ 0,05
${resumos['3b']}
## Notas
`;
const R1 = '\n**Custo da fase F1:** US$ 0,42 (tarefas US$ 0,42)\n';
const R2 = '\n**Custo da fase F2:** US$ 0,10 (tarefas US$ 0,10)\n';
const R3b = '\n**Custo da fase F3b:** US$ 0,05 (tarefas US$ 0,05)\n';

test('custo: o resumo tem de ser o da própria fase (F2, F3b), fora de bloco de código', () => {
  const ok = mod.lerPlano(PLANO_RESUMOS({ '1': R1, '2': R2, '3b': R3b }));
  for (const f of ['1', '2', '3b']) assert.deepEqual(mod.checklist(ok, f, false).erros, [], `fase ${f} com o próprio resumo`);
  // O resumo da F1 colado na F2 não vale para a F2.
  const colado = mod.lerPlano(PLANO_RESUMOS({ '1': R1, '2': R1, '3b': R3b }));
  assert.deepEqual(mod.checklist(colado, '1', false).erros, []);
  const e2 = mod.checklist(colado, '2', false).erros;
  assert.equal(e2.length, 1, e2.join('\n'));
  assert.match(e2[0]!, /^fase 2: fechada sem "\*\*Custo da fase F2:\*\*"/);
  // F1 não aceita o da F10 nem o da F1b; F3b não aceita o da F3.
  const parecido = mod.lerPlano(PLANO_RESUMOS({ '1': '\n**Custo da fase F10:** US$ 1\n\n**Custo da fase F1b:** US$ 1\n', '2': R2, '3b': '\n**Custo da fase F3:** US$ 1\n' }));
  assert.match(mod.checklist(parecido, '1', false).erros.join('\n'), /fase 1: fechada sem "\*\*Custo da fase F1:\*\*"/);
  assert.match(mod.checklist(parecido, '3b', false).erros.join('\n'), /fase 3b: fechada sem "\*\*Custo da fase F3b:\*\*"/);
  // Dentro de bloco de código (``` ou ~~~) não conta; depois do bloco fechado volta a contar.
  const emBloco = mod.lerPlano(PLANO_RESUMOS({ '1': '\n```markdown' + R1 + '```\n', '2': '\n~~~' + R2 + '~~~\n', '3b': '\n```\nexemplo\n```\n' + R3b }));
  assert.match(mod.checklist(emBloco, '1', false).erros.join('\n'), /fase 1: fechada sem "\*\*Custo da fase F1:\*\*"/);
  assert.match(mod.checklist(emBloco, '2', false).erros.join('\n'), /fase 2: fechada sem "\*\*Custo da fase F2:\*\*"/);
  assert.deepEqual(mod.checklist(emBloco, '3b', false).erros, [], 'resumo depois do bloco fechado conta');
  // Pela linha de comando: o fechamento reprova a F2 com o resumo da F1.
  const fech = roda(arquivo(PLANO_RESUMOS({ '1': R1, '2': R1, '3b': R3b })), 'fechamento');
  assert.equal(fech.status, 1);
  assert.match(fech.stderr, /fase 2: fechada sem "\*\*Custo da fase F2:\*\*"/);
});

// ───────────── Aviso de quebra por modulo (P236.F8.T3) ─────────────
const AUDIT = 'seedgrid-platform/java/seedgrid-quarkus-ext-audit/src/';
const BILLING = 'seedgrid-platform/java/seedgrid-quarkus-ext-billing/src/';
const PLANO_QUEBRA = (aidlc: string | null, escreve: string, extra = '', estado = ' ') => `---
${aidlc ? `aidlc: ${aidlc}\n` : ''}---
# Plano P9

## Fase 1 — Código

- [${estado}] **P9.F1.T1 Tarefa** (\`depende-de\`: nada; \`escreve\`: ${escreve})
${extra}  - Aceite: algo
`;
const AVISO_MOD = /P9\.F1\.T1: escreve em 2 modulos de codigo \(audit, billing\)/;
const e2 = `${AUDIT}, ${BILLING}`;

test('quebra por módulo: escreve com dois repositórios de código → aviso em checklist, status e proximas, sem mudar o código de saída', () => {
  const f = arquivo(PLANO_QUEBRA('0.10.0', e2));
  const c = roda(f, 'checklist', '1');
  assert.match(c.stderr, new RegExp('\\[aviso\\] ' + AVISO_MOD.source));
  assert.equal(c.status, 0, 'o aviso não vira problema: checklist sai 0');
  assert.match(c.stdout, /fase 1: 0 problema\(s\)/);
  const comparar = roda(arquivo(PLANO_QUEBRA('0.10.0', AUDIT)), 'checklist', '1');
  assert.equal(comparar.status, c.status, 'mesmo código de saída com e sem o aviso');
  assert.match(roda(f, 'status').stderr, new RegExp('\\[aviso\\] ' + AVISO_MOD.source));
  const p = roda(f, 'proximas');
  assert.equal(p.status, 0);
  assert.match(p.stdout, new RegExp('AVISO ' + AVISO_MOD.source));
  const j = JSON.parse(roda(f, 'proximas', '--json').stdout) as { avisos: string[] };
  assert.equal(j.avisos.length, 1);
  assert.match(j.avisos[0]!, AVISO_MOD);
  assert.equal(JSON.parse(roda(arquivo(PLANO_QUEBRA('0.10.0', AUDIT)), 'proximas', '--json').stdout).avisos.length, 0);
});

test('quebra por módulo: com Custo-de: não avisa; com o valor vazio ou placeholder, avisa', () => {
  for (const f of ['checklist 1', 'status', 'proximas']) {
    const [cmd, ...a] = f.split(' ');
    assert.doesNotMatch(roda(arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Custo-de: seedgrid-quarkus-ext-audit\n')), cmd!, ...a).stderr + roda(arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Custo-de: `audit`\n')), cmd!, ...a).stdout, /escreve em 2 modulos/, f);
  }
  assert.match(roda(arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Custo-de: <modulo>\n')), 'checklist', '1').stderr, AVISO_MOD);
  assert.match(roda(arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Custo-de : seedgrid-quarkus-ext-audit\n')), 'checklist', '1').stderr, AVISO_MOD, 'espaço antes dos dois pontos não vale (igual ao consolidar)');
  assert.match(roda(arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Custo-de:\n')), 'checklist', '1').stderr, AVISO_MOD);
});

test('quebra por módulo: KB mais um módulo de código, mesmo módulo repetido e caminho sem repositório não avisam', () => {
  const casos = [
    `seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/SKILL.md, ${AUDIT}`,
    `${AUDIT}, seedgrid-platform/java/seedgrid-quarkus-ext-audit/pom.xml`,
    `${AUDIT}, src/x.ts, tests/y.test.ts`,
    `seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/SKILL.md, seedgrid-ia/src/cli.ts`,
    'este plano',
  ];
  for (const e of casos) {
    const f = arquivo(PLANO_QUEBRA('0.10.0', e));
    assert.doesNotMatch(roda(f, 'checklist', '1').stderr, /escreve em \d modulos/, e);
    assert.doesNotMatch(roda(f, 'status').stderr, /escreve em \d modulos/, e);
    assert.doesNotMatch(roda(f, 'proximas').stdout, /AVISO P9/, e);
  }
});

test('quebra por módulo: aidlc 0.9.2 e plano sem aidlc não avisam; sufixo -plt é ignorado; tarefa [x] e decisão não avisam', () => {
  for (const v of ['0.9.2', null]) {
    const f = arquivo(PLANO_QUEBRA(v, e2));
    assert.doesNotMatch(roda(f, 'checklist', '1').stderr, /escreve em \d modulos/, String(v));
    assert.doesNotMatch(roda(f, 'status').stderr, /escreve em \d modulos/, String(v));
    assert.doesNotMatch(roda(f, 'proximas').stdout, /AVISO P9/, String(v));
  }
  assert.match(roda(arquivo(PLANO_QUEBRA('0.10.0-plt.0.7.3', e2)), 'checklist', '1').stderr, AVISO_MOD);
  const feita = arquivo(PLANO_QUEBRA('0.10.0', e2, '  - Evidencia: commit abc\n  - Custo: sem uso marcado\n  - Dev: n/a x\n  - Revisor: n/a x\n  - QA: n/a x\n', 'x'));
  assert.doesNotMatch(roda(feita, 'checklist', '1').stderr, /escreve em \d modulos/);
  const dec = arquivo(PLANO_QUEBRA('0.10.0', e2).replace('P9.F1.T1', 'P9.F1.D1'));
  assert.doesNotMatch(roda(dec, 'status').stderr, /escreve em \d modulos/);
});

test('quebra por módulo: avisosDeModulos usa o mapa injetado (módulo explícito, override) e só avisa com dois ou mais', () => {
  const mapa = { naoCodigo: ['kb'], moduloNaoCodigo: 'KB/Toolkit', agrupadores: [], prefixosDeNome: [], modulos: { 'seedgrid-a': 'A', 'seedgrid-b': 'B', 'seedgrid-c': 'A' }, linguagemPorPapel: {} };
  const avisos = (e: string) => mod.avisosDeModulos(mod.lerPlano(PLANO_QUEBRA('0.10.0', e)), { leitura: { mapa } });
  assert.equal(avisos('seedgrid-a/x, seedgrid-b/y').length, 1);
  assert.match(avisos('seedgrid-a/x, seedgrid-b/y')[0]!, /\(A, B\)/);
  assert.equal(avisos('seedgrid-a/x, seedgrid-c/y').length, 0, 'dois repositórios do mesmo módulo contam um');
  assert.equal(avisos('kb/x, seedgrid-a/y').length, 0);
  assert.deepEqual(mod.avisosDeModulos(mod.lerPlano(PLANO_QUEBRA('0.10.0', e2)), { leitura: { mapa: null } }), [], 'sem mapa: silêncio');
  assert.match(mod.avisosDeModulos(mod.lerPlano(PLANO_QUEBRA('0.10.0', e2)), { leitura: { mapa: null, erro: 'quebrado' } })[0]!, /desligado: quebrado/);
});

function instalacao(opcoes: { sgCusto: boolean; override?: string }) {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-controle-inst-'));
  dirs.push(raiz);
  const skills = join(SCRIPT, '..', '..', '..');
  mkdirSync(join(raiz, '.ai/skills/sg-plan-goal/scripts'), { recursive: true });
  copyFileSync(SCRIPT, join(raiz, '.ai/skills/sg-plan-goal/scripts/controle.mjs'));
  if (opcoes.sgCusto) {
    mkdirSync(join(raiz, '.ai/skills/sg-custo/scripts'), { recursive: true });
    mkdirSync(join(raiz, '.ai/skills/sg-custo/assets'), { recursive: true });
    for (const a of ['consolidar.mjs', 'leitores.mjs']) copyFileSync(join(skills, 'sg-custo/scripts', a), join(raiz, '.ai/skills/sg-custo/scripts', a));
    copyFileSync(join(skills, 'sg-custo/assets/mapa-custo.json'), join(raiz, '.ai/skills/sg-custo/assets/mapa-custo.json'));
  }
  if (opcoes.override !== undefined) { mkdirSync(join(raiz, '.ai/local'), { recursive: true }); writeFileSync(join(raiz, '.ai/local/mapa-custo.json'), opcoes.override); }
  const controle = join(raiz, '.ai/skills/sg-plan-goal/scripts/controle.mjs');
  return (plano: string, ...a: string[]) => spawnSync(process.execPath, [controle, arquivo(plano), ...a], { encoding: 'utf8' });
}

test('quebra por módulo: instalação sem a skill sg-custo ou sem mapa desliga o aviso em silêncio; o override do projeto vale', () => {
  const sem = instalacao({ sgCusto: false })(PLANO_QUEBRA('0.10.0', e2), 'checklist', '1');
  assert.equal(sem.status, 0);
  assert.equal(sem.stderr, '', 'sem a skill sg-custo: nada em stderr');
  const semMapa = instalacao({ sgCusto: true });
  assert.match(semMapa(PLANO_QUEBRA('0.10.0', e2), 'checklist', '1').stderr, AVISO_MOD, 'instalação completa avisa');
  const sobrescrito = instalacao({ sgCusto: true, override: JSON.stringify({ modulos: { 'seedgrid-platform/java/seedgrid-quarkus-ext-billing': 'audit' } }) });
  assert.doesNotMatch(sobrescrito(PLANO_QUEBRA('0.10.0', e2), 'checklist', '1').stderr, /escreve em \d modulos/, 'o override junta billing em audit: um módulo só');
  const quebrado = instalacao({ sgCusto: true, override: '{ nao e json' })(PLANO_QUEBRA('0.10.0', e2), 'checklist', '1');
  assert.equal(quebrado.status, 0, 'mapa quebrado não vira problema');
  assert.match(quebrado.stderr, /\[aviso\] aviso de quebra por modulo desligado: mapa-custo\.json ilegível/);
});

// Uma sessão por plano (P236.F9.T6): aviso, nunca problema.
const cab = (num: number, campos: string, status = 'em-andamento') => `---\nnumero: ${num}\nstatus: ${status}\n${campos}---\n\n# Tarefas\n\n## Fase 1 — Base\n\n- [ ] **T1.1 Uma** (\`depende-de\`: nada; \`escreve\`: docs/a.md)\n`;
const AVISO_SESSAO = /sessao s-123 esta no sessoes-coordenacao de dois planos: P1 \(a\.md\) e P2 \(b\.md\); vale uma sessao de coordenacao por plano/;
function work(a: string, b: string, gerais?: string) {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-sessao-'));
  dirs.push(raiz);
  mkdirSync(join(raiz, 'planos', 'x'), { recursive: true });
  mkdirSync(join(raiz, 'planos', 'y'), { recursive: true });
  mkdirSync(join(raiz, 'scripts'), { recursive: true });
  writeFileSync(join(raiz, 'planos', 'x', 'a.md'), a);
  writeFileSync(join(raiz, 'planos', 'y', 'b.md'), b);
  if (gerais !== undefined) writeFileSync(join(raiz, 'scripts', 'sessoes-gerais.json'), gerais);
  return { a: join(raiz, 'planos', 'x', 'a.md'), raiz };
}

test('uma sessão por plano: mesmo id em dois planos → aviso em status, checklist e proximas, sem mudar o código de saída', () => {
  const w = work(cab(1, 'sessoes-coordenacao: [s-123]\n'), cab(2, 'sessoes-coordenacao: [s-123, outra]\n'));
  assert.match(roda(w.a, 'status').stderr, new RegExp('\\[aviso\\] ' + AVISO_SESSAO.source));
  const c = roda(w.a, 'checklist', '1');
  assert.match(c.stderr, new RegExp('\\[aviso\\] ' + AVISO_SESSAO.source));
  assert.equal(c.status, 0, 'o aviso não vira problema');
  assert.equal(roda(arquivo(PLANO), 'checklist', '1').status, roda(arquivo(PLANO), 'checklist', '1').status);
  assert.match(roda(w.a, 'proximas').stdout, new RegExp('AVISO ' + AVISO_SESSAO.source));
  const j = JSON.parse(roda(w.a, 'proximas', '--json').stdout) as { avisos: string[] };
  assert.equal(j.avisos.length, 1);
  assert.match(j.avisos[0]!, AVISO_SESSAO);
});

test('uma sessão por plano: o código de saída do checklist com problema real é o mesmo com e sem o aviso', () => {
  const ruim = (campos: string) => cab(1, campos).replace('- [ ] **T1.1 Uma**', '- [x] **T1.1 Uma**');
  const sem = work(ruim(''), cab(2, ''));
  const com = work(ruim('sessoes-coordenacao: [s-123]\n'), cab(2, 'sessoes-coordenacao: [s-123]\n'));
  const r1 = roda(sem.a, 'checklist', '1');
  const r2 = roda(com.a, 'checklist', '1');
  assert.equal(r1.status, 1);
  assert.equal(r2.status, r1.status);
  assert.match(r2.stderr, /\[aviso\] sessao s-123/);
});

test('uma sessão por plano: sessão geral ou com liberação (em qualquer dos planos) → sem aviso', () => {
  const c1 = 'sessoes-coordenacao: [s-123]\n';
  for (const g of ['{"sessoes":["s-123"]}', '["s-123"]']) {
    const w = work(cab(1, c1), cab(2, c1), g);
    assert.doesNotMatch(roda(w.a, 'status').stderr, /sessao s-123/, g);
    assert.equal(JSON.parse(roda(w.a, 'proximas', '--json').stdout).avisos.length, 0);
  }
  const lib = work(cab(1, c1 + 'sessoes-liberadas: [s-123@2026-12-21]\n'), cab(2, c1));
  assert.doesNotMatch(roda(lib.a, 'checklist', '1').stderr, /sessao s-123/, 'liberação no próprio plano');
  const libOutro = work(cab(1, c1), cab(2, c1 + 'sessoes-liberadas: [s-123@2026-12-21]\n'));
  assert.doesNotMatch(roda(libOutro.a, 'checklist', '1').stderr, /sessao s-123/, 'liberação no outro plano');
  const libOutraSessao = work(cab(1, c1 + 'sessoes-liberadas: [s-999@2026-12-21]\n'), cab(2, c1));
  assert.match(roda(libOutraSessao.a, 'status').stderr, /sessao s-123/, 'liberação de outro id não vale');
  const geralQuebrado = work(cab(1, c1), cab(2, c1), '{ nao e json');
  assert.match(roda(geralQuebrado.a, 'status').stderr, /sessao s-123/, 'lista ilegível = sem gerais');
});

test('uma sessão por plano: plano sem o campo, outro plano sem o campo, plano fechado ou arquivado → sem aviso', () => {
  const c1 = 'sessoes-coordenacao: [s-123]\n';
  const sem = work(cab(1, ''), cab(2, c1));
  assert.doesNotMatch(roda(sem.a, 'status').stderr, /sessao s-123/);
  assert.doesNotMatch(roda(arquivo(PLANO), 'status').stderr, /sessao/);
  assert.doesNotMatch(roda(work(cab(1, c1), cab(2, 'sessoes-coordenacao: [outra]\n')).a, 'status').stderr, /sessao s-123/, 'ids diferentes');
  assert.doesNotMatch(roda(work(cab(1, c1), cab(2, c1, 'concluido')).a, 'status').stderr, /sessao s-123/, 'outro plano fechado');
  const arq = work(cab(1, c1), cab(2, ''));
  mkdirSync(join(arq.raiz, 'planos', 'arquivo'), { recursive: true });
  writeFileSync(join(arq.raiz, 'planos', 'arquivo', 'c.md'), cab(3, c1));
  assert.doesNotMatch(roda(arq.a, 'status').stderr, /sessao s-123/, 'plano em arquivo/');
});

test('uma sessão por plano: avisosDeSessoes com a lista de gerais injetada e CRLF no cabeçalho', () => {
  const m = mod as unknown as { avisosDeSessoes: (a: string, t: string, o?: { gerais?: string[] }) => string[] };
  const c1 = 'sessoes-coordenacao: [s-123]\n';
  const w = work(cab(1, c1).replace(/\n/g, '\r\n'), cab(2, c1).replace(/\n/g, '\r\n'));
  const t = readFileSync(w.a, 'utf8');
  assert.equal(m.avisosDeSessoes(w.a, t).length, 1);
  assert.equal(m.avisosDeSessoes(w.a, t, { gerais: ['s-123'] }).length, 0);
});

test('uma sessão por plano: com três planos o aviso cita os outros sempre em ordem alfabética de caminho', () => {
  const c1 = 'sessoes-coordenacao: [s-123]\n';
  const w = work(cab(1, c1), cab(2, c1));
  mkdirSync(join(w.raiz, 'planos', 'a'), { recursive: true });
  writeFileSync(join(w.raiz, 'planos', 'a', 'z.md'), cab(3, c1));
  writeFileSync(join(w.raiz, 'planos', 'y', 'a2.md'), cab(4, c1));
  const m = /esta no sessoes-coordenacao de dois planos: P1 \(a\.md\) e (.*?); vale/.exec(roda(w.a, 'status').stderr);
  assert.equal(m?.[1], 'P3 (z.md), P4 (a2.md), P2 (b.md)');
});

test('uma sessão por plano: a leitura do cabeçalho do controle.mjs não diverge da do sessao-plano.mjs', async () => {
  const sp = (await import(pathToFileURL(resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/sessao-plano.mjs')).href)) as {
    lerSessoes: (t: string) => { ok: boolean; coordenacao: string[]; liberadas: string[]; status: string };
  };
  const m = mod as unknown as { listaDoCabecalho: (t: string, k: string) => { itens: string[]; status: string; numero: number | null } };
  const base = '---\nnumero: 7\nstatus: "concluido" # fechado\nsessoes-coordenacao: [a, "b", c.d]\nsessoes-liberadas: [a@2026-12-21]\n---\n\n# T\n';
  const textos = [
    base,
    base.replace(/\n/g, '\r\n'),
    '\uFEFF' + base,
    '\uFEFF' + base.replace(/\n/g, '\r\n'),
    base.replace('[a, "b", c.d]', '[]').replace('concluido', 'em-andamento'),
    base.replace(/sessoes-[a-z]+: .*\n/g, ''),
    base.replace('[a, "b", c.d] ', '[x, y] # nota\n').replace('# nota\n', '# nota'),
  ];
  for (const t of textos) {
    const a = sp.lerSessoes(t);
    assert.ok(a.ok, JSON.stringify(t));
    const c = m.listaDoCabecalho(t, 'sessoes-coordenacao');
    assert.deepEqual(c.itens, a.coordenacao, JSON.stringify(t));
    assert.deepEqual(m.listaDoCabecalho(t, 'sessoes-liberadas').itens, a.liberadas, JSON.stringify(t));
    assert.equal(c.status, a.status, JSON.stringify(t));
    assert.equal(c.numero, 7);
  }
});

test('uma sessão por plano: a liberação casa o id inteiro (s1x@data não libera s1; s1@data libera)', () => {
  const c1 = 'sessoes-coordenacao: [s1]\n';
  const solto = work(cab(1, c1 + 'sessoes-liberadas: [s1x@2026-12-21]\n'), cab(2, c1));
  assert.equal(JSON.parse(roda(solto.a, 'proximas', '--json').stdout).avisos.length, 1);
  assert.match(roda(solto.a, 'status').stderr, /sessao s1 esta/);
  const certa = work(cab(1, c1 + 'sessoes-liberadas: [s1@2026-12-21]\n'), cab(2, c1));
  assert.equal(JSON.parse(roda(certa.a, 'proximas', '--json').stdout).avisos.length, 0);
  const outro = work(cab(1, c1), cab(2, c1 + 'sessoes-liberadas: [s1x@2026-12-21]\n'));
  assert.equal(JSON.parse(roda(outro.a, 'proximas', '--json').stdout).avisos.length, 1, 'também no outro plano');
});
