import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const DIR = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal');
const CONTROLE = join(DIR, 'scripts/controle.mjs');
const RELATORIO = join(DIR, 'assets/relatorio-de-agente.md');
type Marca = { tipo: string; agente: string | null; texto: string } | null;
type Tarefa = { id: string; marcas: { Dev: Marca; Revisor: Marca; QA: Marca } };
type Plano = { todas: Tarefa[] };
type Res = { ok: boolean; texto?: string; ja?: boolean; erro?: string };
type Opcoes = { tarefa?: string; papel?: string; agente?: string; evidencia?: string; substituir?: boolean; scripts?: Record<string, string>; na?: string };
const ctl = (await import(pathToFileURL(CONTROLE).href)) as {
  lerPlano: (t: string) => Plano;
  marcarTexto: (t: string, o: Opcoes) => Res;
  escreveSoDocumentacao: (e: string[]) => boolean;
  comTrava: <T>(arq: string, fn: (c: { minha: () => boolean }) => T, o?: { esperaMs?: number; velhaMs?: number }) => T;
  gravarAtomico: (arq: string, texto: string) => void;
  lerRelatorio: (t: string) => { tarefa: string | null; papel: string | null; agente: string | null; veredito: string | null; comandos: { comando: string; saida: string }[]; erros: string[] };
  comandosDaEvidencia: (e: string) => { comando: string; saida: string }[];
  comandoExiste: (c: string, ctx: { textoPlano?: string; scripts?: Record<string, string>; escreve?: string[]; raiz?: string }) => boolean;
};

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sg-marcar-')); dirs.push(d); return d; };

const cab = '---\nnumero: 9\naidlc: 0.10.0\nstatus: em-andamento\n---\n\n# Tarefas\n\n## Fase 1 — A\n\n';
const tarefa = (id: string, estado: string, dep: string, marcas: string[], escreve = `a/${id}.ts`) => `- [${estado}] **${id} Titulo** (\`depende-de\`: ${dep}; \`escreve\`: ${escreve})\n  - Aceite: rode \`npm run build\` e veja 0 erros\n${marcas.map((m) => `  - ${m}\n`).join('')}  - Evidencia:\n`;
const ABERTAS = ['Dev: [ ]', 'Revisor: [ ]', 'QA: [ ]'];
const T1 = (marcas: string[] = ABERTAS) => cab + tarefa('P9.F1.T1', ' ', 'nada', marcas) + '\nFim.\n';
const marca = (texto: string, id: string, rot: 'Dev' | 'Revisor' | 'QA') => ctl.lerPlano(texto).todas.find((t) => t.id === id)!.marcas[rot];
const ok = (r: Res) => { assert.equal(r.ok, true, r.erro); return r; };
const recusa = (r: Res, re: RegExp) => { assert.equal(r.ok, false); assert.match(r.erro!, re); };

const DEV = { tarefa: 'P9.F1.T1', papel: 'dev', agente: 'toolkit', evidencia: 'teste vermelho 0/3 e verde 3/3' };

test('marcarTexto: grava a linha Dev no lugar e so ela muda', () => {
  const t = T1();
  const r = ok(ctl.marcarTexto(t, DEV));
  assert.equal(r.ja, false);
  assert.equal(r.texto, t.replace('  - Dev: [ ]\n', '  - Dev: [x] toolkit teste vermelho 0/3 e verde 3/3\n'));
  assert.deepEqual(marca(r.texto!, 'P9.F1.T1', 'Dev'), { tipo: 'feita', agente: 'toolkit', texto: 'teste vermelho 0/3 e verde 3/3' });
  assert.equal(marca(r.texto!, 'P9.F1.T1', 'Revisor')!.tipo, 'aberta');
});

test('marcarTexto: ordem Dev -> Revisor -> QA; Revisor antes do Dev e QA antes do Revisor sao recusados', () => {
  recusa(ctl.marcarTexto(T1(), { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'ok' }), /ordem errada, Revisor antes do Dev/);
  recusa(ctl.marcarTexto(T1(), { ...DEV, papel: 'qa', agente: 'qa', evidencia: '`npm run build` -> 0 erros', scripts: { build: 'tsc' } }), /ordem errada, QA antes do Dev/);
  const comDev = ok(ctl.marcarTexto(T1(), DEV)).texto!;
  recusa(ctl.marcarTexto(comDev, { ...DEV, papel: 'qa', agente: 'qa', evidencia: '`npm run build` -> 0 erros', scripts: { build: 'tsc' } }), /ordem errada, QA antes do Revisor/);
  const comRev = ok(ctl.marcarTexto(comDev, { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'aprovado' })).texto!;
  const comQa = ok(ctl.marcarTexto(comRev, { ...DEV, papel: 'qa', agente: 'qa', evidencia: '`npm run build` -> 0 erros', scripts: { build: 'tsc' } })).texto!;
  assert.equal(marca(comQa, 'P9.F1.T1', 'QA')!.tipo, 'feita');
});

test('marcarTexto: Revisor igual ao Dev e recusado (sem diferenciar maiusculas); Dev n/a nao compara', () => {
  const comDev = ok(ctl.marcarTexto(T1(), DEV)).texto!;
  recusa(ctl.marcarTexto(comDev, { ...DEV, papel: 'revisor', agente: 'Toolkit', evidencia: 'aprovado' }), /Revisor igual ao Dev \(Toolkit\)/);
  ok(ctl.marcarTexto(T1(['Dev: n/a so documentacao', 'Revisor: [ ]', 'QA: [ ]']), { ...DEV, papel: 'revisor', agente: 'toolkit', evidencia: 'li' }));
});

test('marcarTexto: Dev so com o depende-de [x]; tarefa [x], [>], decisao e id inexistente ou repetido sao recusados', () => {
  const t = cab + tarefa('P9.F1.T0', ' ', 'nada', ABERTAS) + tarefa('P9.F1.T1', ' ', 'P9.F1.T0', ABERTAS);
  recusa(ctl.marcarTexto(t, DEV), /Dev antes do depende-de ficar \[x\] \(falta P9\.F1\.T0\)/);
  recusa(ctl.marcarTexto(cab + tarefa('P9.F1.T1', 'x', 'nada', ABERTAS), DEV), /esta \[x\]/);
  recusa(ctl.marcarTexto(cab + tarefa('P9.F1.T1', '>', 'nada', ABERTAS), DEV), /esta \[>\]/);
  recusa(ctl.marcarTexto(cab + tarefa('P9.F1.D1', ' ', 'nada', []), { ...DEV, tarefa: 'P9.F1.D1' }), /decisao do dono/);
  recusa(ctl.marcarTexto(T1(), { ...DEV, tarefa: 'P9.F1.T9' }), /nao encontrada/);
  recusa(ctl.marcarTexto(T1() + tarefa('P9.F1.T1', ' ', 'nada', ABERTAS), DEV), /repetida/);
  recusa(ctl.marcarTexto(T1(), { ...DEV, papel: 'tester' }), /papel "tester" invalido/);
  recusa(ctl.marcarTexto(T1(), { ...DEV, agente: 'dois nomes' }), /--agente/);
  recusa(ctl.marcarTexto(T1(), { ...DEV, evidencia: '   ' }), /--evidencia/);
});

test('marcarTexto: a mesma marca e idempotente; conteudo diferente e recusado, com substituir grava', () => {
  const t1 = ok(ctl.marcarTexto(T1(), DEV)).texto!;
  const de = ctl.marcarTexto(t1, DEV);
  assert.equal(ok(de).ja, true);
  assert.equal(de.texto, t1);
  assert.equal(ok(ctl.marcarTexto(t1, { ...DEV, evidencia: '  teste   vermelho 0/3 e verde 3/3 ' })).ja, true);
  recusa(ctl.marcarTexto(t1, { ...DEV, evidencia: 'outra coisa' }), /ja esta \[x\] por toolkit com outro conteudo/);
  const sub = ok(ctl.marcarTexto(t1, { ...DEV, evidencia: 'outra coisa', substituir: true }));
  assert.equal(marca(sub.texto!, 'P9.F1.T1', 'Dev')!.texto, 'outra coisa');
});

test('marcarTexto: preserva CRLF, LF, BOM e a ultima linha sem fim de linha', () => {
  const crlf = T1().replace(/\n/g, '\r\n');
  const r = ok(ctl.marcarTexto(crlf, DEV)).texto!;
  assert.ok(!/[^\r]\n/.test(r), 'nenhum LF solto');
  assert.equal(r.replace(/\r\n/g, '\n'), ok(ctl.marcarTexto(T1(), DEV)).texto);
  assert.ok(!ok(ctl.marcarTexto(T1(), DEV)).texto!.includes('\r'));
  const bom = '\uFEFF' + crlf;
  assert.equal(ok(ctl.marcarTexto(bom, DEV)).texto!.charCodeAt(0), 0xFEFF);
  // tarefa sem a linha Dev, no fim do arquivo sem fim de linha: a linha entra no lugar certo e o formato se mantem
  const semLinha = (eol: string) => (cab + '- [ ] **P9.F1.T1 Titulo** (`depende-de`: nada; `escreve`: a/)\n  - Aceite: ok').replace(/\n/g, eol);
  for (const eol of ['\n', '\r\n']) {
    const n = ok(ctl.marcarTexto(semLinha(eol), DEV)).texto!;
    assert.equal(n, semLinha(eol) + eol + '  - Dev: [x] toolkit teste vermelho 0/3 e verde 3/3');
    assert.equal(marca(n, 'P9.F1.T1', 'Dev')!.tipo, 'feita');
  }
});

test('marcarTexto: linha ausente entra na ordem certa (antes da Evidencia; Revisor entre Dev e QA)', () => {
  const t = cab + '- [ ] **P9.F1.T1 Titulo** (`depende-de`: nada; `escreve`: a/)\n  - Aceite: ok\n  - Evidencia:\n';
  const d = ok(ctl.marcarTexto(t, DEV)).texto!;
  assert.equal(d, cab + '- [ ] **P9.F1.T1 Titulo** (`depende-de`: nada; `escreve`: a/)\n  - Aceite: ok\n  - Dev: [x] toolkit teste vermelho 0/3 e verde 3/3\n  - Evidencia:\n');
  const comQa = d.replace('  - Evidencia:', '  - QA: [ ]\n  - Evidencia:');
  const r = ok(ctl.marcarTexto(comQa, { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'aprovado' })).texto!;
  assert.match(r, /  - Dev: \[x\][^\n]*\n  - Revisor: \[x\] revisor aprovado\n  - QA: \[ \]\n/);
});

test('marcarTexto: linha nova no meio do arquivo em CRLF tambem termina em CRLF', () => {
  const t = (cab + '- [ ] **P9.F1.T1 Titulo** (`depende-de`: nada; `escreve`: a/)\n  - Aceite: ok\n  - Evidencia:\n\nFim.\n').replace(/\n/g, '\r\n');
  const r = ok(ctl.marcarTexto(t, DEV)).texto!;
  assert.ok(!/[^\r]\n/.test(r), 'nenhum LF solto');
  assert.match(r, /  - Dev: \[x\] toolkit teste vermelho 0\/3 e verde 3\/3\r\n  - Evidencia:/);
});

test('marcarTexto: subitem livre mais fundo ("    - revisor: aprovado") nao e a marca e nao e tocado', () => {
  const t = cab + '- [ ] **P9.F1.T1 Titulo** (`depende-de`: nada; `escreve`: a/)\n  - Aceite: ok\n    - revisor: aprovado em conversa\n  - Dev: [x] toolkit fez\n  - Revisor: [ ]\n  - QA: [ ]\n';
  const r = ok(ctl.marcarTexto(t, { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'li o diff' })).texto!;
  assert.match(r, /    - revisor: aprovado em conversa\n/);
  assert.match(r, /  - Revisor: \[x\] revisor li o diff\n/);
});

// ---- evidencia do QA ----
const preparaQa = (escreve = 'tests/x.test.ts') => {
  const t = cab + tarefa('P9.F1.T1', ' ', 'nada', ['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [ ]'], escreve);
  return t;
};
const QA = { tarefa: 'P9.F1.T1', papel: 'qa', agente: 'qa' };

test('marcar qa: evidencia sem comando e saida colados e recusada', () => {
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: 'tudo passou' }), /sem comando e saida colados/);
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: 'rodei `npm run build` e passou' }), /sem comando e saida colados/);
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run build` ->' }), /sem comando e saida colados/);
});

test('marcar qa: comando existe so no package.json, na linha Evidencia: de OUTRA tarefa ou no escreve; texto livre do plano nao vale', () => {
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`comando-que-nao-existe --x` -> 5/5' }), /nao existem.*comando-que-nao-existe/);
  // o Aceite da propria tarefa cita `npm run build`: texto livre do plano NAO autoriza
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run build` -> 0 erros' }), /nao existem.*npm run build/);
  assert.equal(ok(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run build` -> 0 erros', scripts: { build: 'tsc' } })).ja, false);
  ok(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run lint` -> 0', scripts: { lint: 'eslint .' } }));
  ok(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm test` -> 12/12', scripts: { test: 'node --test' } }));
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm install foo` -> ok', scripts: { install: 'x' } }), /nao existem/);
  // escreve (a extensao e ignorada: o .js compilado casa com o .ts do escreve)
  ok(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`node --test build-test/tests/x.test.js` -> 7/7' }));
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`node --test build-test/tests/outro.test.js` -> 7/7' }), /nao existem/);
  // linha Evidencia: de outra tarefa autoriza; a da propria tarefa nao
  const outra = preparaQa() + tarefa('P9.F1.T2', 'x', 'nada', []).replace('  - Evidencia:\n', '  - Evidencia: rodei `meucmd --ok` -> 1\n');
  ok(ctl.marcarTexto(outra, { ...QA, evidencia: '`meucmd --ok` -> 1' }));
  // Aceite (texto livre) de outra tarefa nao autoriza
  const livre = preparaQa() + tarefa('P9.F1.T2', 'x', 'nada', []).replace('rode `npm run build` e veja 0 erros', 'rode `meucmd2 --ok`');
  recusa(ctl.marcarTexto(livre, { ...QA, evidencia: '`meucmd2 --ok` -> 1' }), /nao existem.*meucmd2/);
  const propria = preparaQa().replace('  - Evidencia:\n', '  - Evidencia: `meucmd --ok` -> 1\n');
  recusa(ctl.marcarTexto(propria, { ...QA, evidencia: '`meucmd --ok` -> 1' }), /nao existem/);
});

test('marcar qa: TODOS os pares precisam de comando existente; comando de uma palavra so e recusado', () => {
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`fantasma x` -> 1/1; `npm run build` -> 0 erros', scripts: { build: 'tsc' } }), /nao existem.*fantasma x/);
  ok(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run lint` -> 0; `npm run build` -> 0 erros', scripts: { build: 'tsc', lint: 'x' } }));
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`ls` -> a b', scripts: { ls: 'x' } }), /uma palavra so/);
  recusa(ctl.marcarTexto(preparaQa(), { ...QA, evidencia: '`npm run build` -> 0; `pwd` -> /x', scripts: { build: 'tsc' } }), /uma palavra so.*pwd/);
});

test('comandoExiste e comandosDaEvidencia: limites de palavra e separadores', () => {
  assert.equal(ctl.comandoExiste('ls', { textoPlano: 'tem tools e fails no texto' }), false);
  assert.equal(ctl.comandoExiste('ls', { textoPlano: 'rode ls agora' }), true);
  assert.equal(ctl.comandoExiste('', { textoPlano: 'x' }), false);
  assert.equal(ctl.comandoExiste('pnpm lint', { scripts: { lint: 'x' } }), true);
  assert.deepEqual(ctl.comandosDaEvidencia('`a b` => 1/1; `c` : ok; `d` = 2 e texto'), [{ comando: 'a b', saida: '1/1;' }, { comando: 'c', saida: 'ok;' }, { comando: 'd', saida: '2 e texto' }]);
});

test('comandoExiste: caminho compilado do escreve, node dist/cli.js <sub> e node --test de arquivo existente; o resto continua recusado', () => {
  const raiz = tmp();
  mkdirSync(join(raiz, 'tests')); mkdirSync(join(raiz, 'lib')); writeFileSync(join(raiz, 'tests/a.test.ts'), ''); writeFileSync(join(raiz, 'lib/b.test.ts'), ''); writeFileSync(join(raiz, 'fora.test.ts'), '');
  const esc = ['tests/plano-marcar.test.ts', 'src/cli.ts'];
  // aceitos
  assert.equal(ctl.comandoExiste('node --test build-test/tests/plano-marcar.test.js', { escreve: esc, raiz }), true);
  assert.equal(ctl.comandoExiste('node --test ./build-test/tests/plano-marcar.test.js', { escreve: esc, raiz }), true);
  assert.equal(ctl.comandoExiste('node dist/cli.js validate', { raiz }), true);
  assert.equal(ctl.comandoExiste('node dist/cli.js validate --base x', { raiz }), true);
  assert.equal(ctl.comandoExiste('node dist/src/cli.js x', { escreve: ['src/src/cli.ts'], raiz }), true);
  assert.equal(ctl.comandoExiste('node --experimental-strip-types --test tests/a.test.ts', { raiz }), true);
  // recusados
  assert.equal(ctl.comandoExiste('node dist/cli.js', { raiz }), false);
  assert.equal(ctl.comandoExiste('node dist/outro.js validate', { raiz }), false);
  for (const sub of ['--help', '123', '-x', 'validate;rm', 'Validate', 'a1']) assert.equal(ctl.comandoExiste('node dist/cli.js ' + sub, { raiz }), false, sub);
  assert.equal(ctl.comandoExiste('node dist/cli.js check-pack', { raiz }), true);
  assert.equal(ctl.comandoExiste('node --test nao-existe.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test tests/a.test.ts tests/nao-existe.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test *.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test build-test/tests/outro.test.js', { escreve: esc, raiz }), false);
  assert.equal(ctl.comandoExiste('node dist/cli.js validate'.replace('node', 'rm'), { raiz }), false);
  assert.equal(ctl.comandoExiste('fantasma x', { escreve: esc, raiz }), false);
  assert.equal(ctl.comandoExiste('node --test ../fora.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test tests/../fora.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test ' + join(raiz, 'tests/a.test.ts').replace(/\\/g, '/'), { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test /etc/passwd.test.js', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test lib/b.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node --test lib/b.test.ts', { escreve: ['lib/b.test.ts'], raiz }), true);
  assert.equal(ctl.comandoExiste('node --test fora.test.ts', { raiz }), false);
  assert.equal(ctl.comandoExiste('node outro.js build-test/tests/plano-marcar.test.js', { escreve: ['x/y.ts'], raiz }), false);
  assert.equal(ctl.comandoExiste('node x.js build-test/tests/plano-marcar.test.js', { escreve: ['tests/plano-marcar.test.ts'], raiz }), true); // limite conhecido: regra (c) casa o basename do escreve
  // limite conhecido: citar o proprio arquivo do escreve basta (nao prova que rodou)
  assert.equal(ctl.comandoExiste('cat tests/plano-marcar.test.ts', { escreve: esc, raiz }), true);
});

test('marcar qa: evidencia com node --test build-test e node dist/cli.js validate e aceita; arquivo de teste inexistente, nao', () => {
  const esc = 'tests/x.test.ts';
  const prep = () => {
    const c = ok(ctl.marcarTexto(cab + tarefa('P9.F1.T1', ' ', 'nada', ABERTAS, esc) + '\nFim.\n', DEV)).texto!;
    return ok(ctl.marcarTexto(c, { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'aprovado' })).texto!;
  };
  const QAx = { ...DEV, papel: 'qa', agente: 'qa' };
  ok(ctl.marcarTexto(prep(), { ...QAx, evidencia: '`node --test build-test/tests/x.test.js` -> 29/29; `node dist/cli.js validate` -> rc=0' }));
  recusa(ctl.marcarTexto(prep(), { ...QAx, evidencia: '`node --test build-test/tests/y.test.js` -> 1/1' }), /nao existem.*y\.test/);
  recusa(ctl.marcarTexto(prep(), { ...QAx, evidencia: '`node dist/cli.js` -> ok' }), /nao existem/);
});

// ---- relatorio padrao ----
const REL = (v = 'aprovado', papel = 'qa', tarefaId = 'P9.F1.T1') => `## Relatório de agente\n\n- Tarefa: ${tarefaId}\n- Papel: ${papel}\n- Agente: qa\n- Veredito: ${v}\n\n### Comandos e saídas\n\n- \`npm run build\` -> 0 erros\n- \`node --test build-test/tests/x.test.js\` -> 7/7\n\n### Arquivos alterados\n\n- a (x)\n`;

test('relatorio padrao: o asset existe com os campos que o controle le; o modelo cru nao e aceito', () => {
  assert.ok(existsSync(RELATORIO));
  const modelo = readFileSync(RELATORIO, 'utf8');
  for (const campo of ['- Tarefa:', '- Papel:', '- Agente:', '- Veredito:', 'Comandos e saídas']) assert.ok(modelo.includes(campo), campo);
  const lido = ctl.lerRelatorio(modelo);
  assert.ok(lido.erros.length >= 4, 'os placeholders <...> do modelo nao valem');
  const r = ctl.lerRelatorio(REL());
  assert.deepEqual(r.erros, []);
  assert.deepEqual([r.tarefa, r.papel, r.agente, r.veredito], ['P9.F1.T1', 'qa', 'qa', 'aprovado']);
  assert.deepEqual(r.comandos, [{ comando: 'npm run build', saida: '0 erros' }, { comando: 'node --test build-test/tests/x.test.js', saida: '7/7' }]);
  assert.match(ctl.lerRelatorio(REL('reprovado')).erros[0]!, /so "aprovado" \(exato\) grava/);
  assert.match(ctl.lerRelatorio(REL('com ressalva')).erros[0]!, /so "aprovado" \(exato\) grava/);
  assert.match(ctl.lerRelatorio(REL('aprovado com ressalva menor')).erros[0]!, /"aprovado" \(exato\)/);
  assert.match(ctl.lerRelatorio(REL('aprovado, mas falta teste')).erros[0]!, /"aprovado" \(exato\)/);
  assert.deepEqual(ctl.lerRelatorio(REL('Aprovado')).erros, []);
  assert.match(ctl.lerRelatorio(REL('aprovado', 'tester')).erros[0]!, /Papel "tester"/);
  assert.match(ctl.lerRelatorio('texto solto').erros.join(), /sem a linha "- Tarefa:"/);
});

// ---- CLI ----
const roda = (arq: string, ...a: string[]) => spawnSync(process.execPath, [CONTROLE, arq, ...a], { encoding: 'utf8' });

test('CLI marcar: grava, e idempotente, recusa com rc 1 sem mexer no arquivo, sem lock sobrando', () => {
  const arq = join(tmp(), 'p.md');
  writeFileSync(arq, T1());
  const a = roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--agente', 'toolkit', '--evidencia', 'teste 3/3');
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /P9\.F1\.T1 Dev: gravada \(toolkit\)/);
  const depois = readFileSync(arq, 'utf8');
  assert.match(depois, /  - Dev: \[x\] toolkit teste 3\/3\n/);
  const b = roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--agente', 'toolkit', '--evidencia', 'teste 3/3');
  assert.equal(b.status, 0); assert.match(b.stdout, /ja estava gravada/);
  assert.equal(readFileSync(arq, 'utf8'), depois);
  const c = roda(arq, 'marcar', 'P9.F1.T1', 'revisor', '--agente', 'toolkit', '--evidencia', 'li');
  assert.equal(c.status, 1); assert.match(c.stderr, /recusado: .*Revisor igual ao Dev/);
  assert.equal(readFileSync(arq, 'utf8'), depois);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--agente').status, 2);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--agente', 'x', '--evidencia', 'y', '--zzz').status, 2);
  assert.equal(existsSync(`${arq}.lock`), false);
});

test('CLI marcar qa: confere o comando no package.json do --package', () => {
  const d = tmp();
  const arq = join(d, 'p.md'); const pkg = join(d, 'package.json');
  writeFileSync(arq, preparaQa());
  writeFileSync(pkg, JSON.stringify({ scripts: { lint: 'eslint .' } }));
  const ruim = roda(arq, 'marcar', 'P9.F1.T1', 'qa', '--agente', 'qa', '--evidencia', '`npm run lint` -> 0', '--package', join(d, 'nao-existe.json'));
  assert.equal(ruim.status, 1); assert.match(ruim.stderr, /nao existem/);
  const bom = roda(arq, 'marcar', 'P9.F1.T1', 'qa', '--agente', 'qa', '--evidencia', '`npm run lint` -> 0', '--package', pkg);
  assert.equal(bom.status, 0, bom.stderr);
});

test('CLI marcar --relatorio: tarefa, papel, agente e evidencia vem do relatorio; reprovado e tarefa trocada sao recusados', () => {
  const d = tmp();
  const arq = join(d, 'p.md'); const rel = join(d, 'r.md');
  writeFileSync(arq, preparaQa());
  writeFileSync(rel, REL('reprovado'));
  const r1 = roda(arq, 'marcar', '--relatorio', rel);
  assert.equal(r1.status, 1); assert.match(r1.stderr, /so "aprovado" \(exato\) grava/);
  writeFileSync(rel, REL());
  const r2 = roda(arq, 'marcar', 'P9.F1.T2', '--relatorio', rel);
  assert.equal(r2.status, 1); assert.match(r2.stderr, /e da tarefa P9\.F1\.T1, nao de P9\.F1\.T2/);
  const antes = readFileSync(arq, 'utf8');
  const pkg = join(d, 'package.json');
  writeFileSync(pkg, JSON.stringify({ scripts: { build: 'tsc' } }));
  const r3 = roda(arq, 'marcar', '--relatorio', rel, '--package', pkg);
  assert.equal(r3.status, 0, r3.stderr);
  const qa = marca(readFileSync(arq, 'utf8'), 'P9.F1.T1', 'QA')!;
  assert.equal(qa.tipo, 'feita'); assert.equal(qa.agente, 'qa');
  assert.match(qa.texto, /^aprovado; `npm run build` -> 0 erros; `node --test build-test\/tests\/x\.test\.js` -> 7\/7$/);
  assert.notEqual(readFileSync(arq, 'utf8'), antes);
  // relatorio de QA sem comando que exista e recusado pelo mesmo controle
  writeFileSync(rel, REL().replace(/- `npm run build` -> 0 erros\n- `node --test[^\n]*\n/, '- `fantasma` -> 1\n'));
  writeFileSync(arq, preparaQa());
  assert.equal(roda(arq, 'marcar', '--relatorio', rel, '--package', pkg).status, 1);
});

const rodaAsync = (args: string[], env: Record<string, string>) => new Promise<number | null>((ok2) => {
  const p = spawn(process.execPath, args, { stdio: 'ignore', env: { ...process.env, ...env } });
  p.on('close', (c) => ok2(c));
});

test('CLI marcar: 6 marcacoes simultaneas (trava de arquivo) nao perdem nenhuma', async () => {
  const d = tmp();
  const arq = join(d, 'p.md');
  const ids = [1, 2, 3, 4, 5, 6].map((n) => `P9.F1.T${n}`);
  writeFileSync(arq, cab + ids.map((id) => tarefa(id, ' ', 'nada', ABERTAS)).join(''));
  // SG_CONTROLE_ATRASO_MS alarga a janela leitura-gravacao: sem a trava, as marcacoes se sobrescrevem
  const codigos = await Promise.all(ids.map((id) => rodaAsync([CONTROLE, arq, 'marcar', id, 'dev', '--agente', 'toolkit', '--evidencia', `feito ${id}`], { SG_CONTROLE_ATRASO_MS: '120' })));
  assert.deepEqual(codigos, [0, 0, 0, 0, 0, 0]);
  const texto = readFileSync(arq, 'utf8');
  for (const id of ids) assert.equal(marca(texto, id, 'Dev')!.texto, `feito ${id}`, id);
  assert.equal(existsSync(`${arq}.lock`), false);
  // 2 marcacoes iguais ao mesmo tempo: uma grava, a outra ve "ja gravada"; o arquivo fica com uma linha so
  const cod2 = await Promise.all([0, 1].map(() => rodaAsync([CONTROLE, arq, 'marcar', 'P9.F1.T1', 'revisor', '--agente', 'revisor', '--evidencia', 'ok'], { SG_CONTROLE_ATRASO_MS: '120' })));
  assert.deepEqual(cod2, [0, 0]);
  assert.equal((readFileSync(arq, 'utf8').match(/P9\.F1\.T1[^\n]*\n(?:  [^\n]*\n)*?  - Revisor: \[x\]/g) ?? []).length, 1);
  assert.equal((readFileSync(arq, 'utf8').match(/- Revisor: \[x\] revisor ok/g) ?? []).length, 1);
});

// ---- --substituir, trava e gravacao atomica ----
test('--substituir: so troca marca sem marca posterior fechada; n/a nunca; revisor igual ao dev continua recusado', () => {
  const sub = ok(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [ ]', 'QA: [ ]']), { ...DEV, evidencia: 'nova rodada', substituir: true }));
  assert.equal(marca(sub.texto!, 'P9.F1.T1', 'Dev')!.texto, 'nova rodada');
  recusa(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [ ]']), { ...DEV, evidencia: 'x', substituir: true }), /nao troco Dev com Revisor ja fechado/);
  recusa(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [x] qa ok']), { ...DEV, evidencia: 'x', substituir: true }), /nao troco Dev com Revisor e QA ja fechados/);
  recusa(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [x] qa ok']), { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'x', substituir: true }), /nao troco Revisor com QA ja fechado/);
  recusa(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: n/a so documentacao']), { ...DEV, papel: 'revisor', agente: 'revisor', evidencia: 'x', substituir: true }), /nao troco Revisor com QA ja fechado/);
  recusa(ctl.marcarTexto(T1(['Dev: n/a (anterior à D17)', 'Revisor: [ ]', 'QA: [ ]']), { ...DEV, evidencia: 'x', substituir: true }), /esta n\/a/);
  recusa(ctl.marcarTexto(T1(['Dev: n/a (anterior à D17)', 'Revisor: [ ]', 'QA: [ ]']), { ...DEV, evidencia: 'x' }), /esta n\/a/);
  recusa(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [ ]']), { ...DEV, papel: 'revisor', agente: 'toolkit', evidencia: 'x', substituir: true }), /Revisor igual ao Dev/);
  assert.equal(ok(ctl.marcarTexto(T1(['Dev: [x] toolkit fez', 'Revisor: [x] revisor ok', 'QA: [ ]']), { ...DEV, papel: 'revisor', agente: 'revisor2', evidencia: 'segunda rodada', substituir: true })).ja, false);
});

test('comTrava: token proprio, so remove a propria trava, trava fresca de outro estoura, trava velha e quebrada', () => {
  const d = tmp(); const arq = join(d, 'p.md'); const lock = `${arq}.lock`;
  writeFileSync(arq, 'x');
  ctl.comTrava(arq, ({ minha }) => { assert.ok(existsSync(lock)); assert.ok(minha()); assert.match(readFileSync(lock, 'utf8'), /^\d+-[0-9a-f]{16}$/); });
  assert.equal(existsSync(lock), false);
  // outro dono apareceu dentro da secao critica: o finally nao apaga a trava dele
  ctl.comTrava(arq, ({ minha }) => { unlinkSync(lock); writeFileSync(lock, 'outro-token'); assert.equal(minha(), false); });
  assert.equal(readFileSync(lock, 'utf8'), 'outro-token');
  // fresca de outro: espera e estoura, sem apagar
  assert.throws(() => ctl.comTrava(arq, () => 1, { esperaMs: 150 }), /travado por outra marcacao/);
  assert.equal(readFileSync(lock, 'utf8'), 'outro-token');
  // velha: quebrada por rename, nada sobra
  const velho = new Date(Date.now() - 60000);
  utimesSync(lock, velho, velho);
  assert.equal(ctl.comTrava(arq, ({ minha }) => minha(), { esperaMs: 2000 }), true);
  assert.deepEqual(readdirSync(dirname(arq)), ['p.md']);
});

test('CLI marcar: trava velha (mais de 30 s) de processo morto nao prende o plano', () => {
  const d = tmp(); const arq = join(d, 'p.md');
  writeFileSync(arq, T1());
  writeFileSync(`${arq}.lock`, '99999-morto');
  const velho = new Date(Date.now() - 120000);
  utimesSync(`${arq}.lock`, velho, velho);
  const r = roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--agente', 'toolkit', '--evidencia', 'ok 1/1');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(d), ['p.md']);
  assert.match(readFileSync(arq, 'utf8'), /  - Dev: \[x\] toolkit ok 1\/1/);
});

test('gravarAtomico: troca o arquivo por rename (inode novo), sem temporario sobrando, mesmo na falha', () => {
  const d = tmp(); const arq = join(d, 'p.md');
  writeFileSync(arq, 'a');
  const antes = statSync(arq, { bigint: true }).ino;
  ctl.gravarAtomico(arq, 'novo');
  assert.equal(readFileSync(arq, 'utf8'), 'novo');
  assert.notEqual(statSync(arq, { bigint: true }).ino, antes);
  assert.deepEqual(readdirSync(d), ['p.md']);
  assert.throws(() => ctl.gravarAtomico(join(d, 'sub', 'q.md'), 'x'));
  assert.deepEqual(readdirSync(d), ['p.md']);
});

// ---- --na (revisor e qa de tarefa so de documentacao) ----
const DOC = (marcas: string[], escreve = 'docs/guia.md') => cab + tarefa('P9.F1.T1', ' ', 'nada', marcas, escreve);
const DEV_FEITO = 'Dev: [x] documentador escreveu o guia';

test('escreveSoDocumentacao: .md, nada e o plano valem; codigo, config, diretorio e vazio nao', () => {
  for (const ok1 of [['docs/guia.md'], ['a.md', 'b/c.MD'], ['nada'], ['este plano'], ['o plano'], ['`docs/x.md`', 'este plano']]) assert.equal(ctl.escreveSoDocumentacao(ok1), true, ok1.join());
  for (const ruim of [[], ['a/x.ts'], ['x.mjs'], ['tests/a.json'], ['docs/'], ['a.md', 'b.java'], ['plano.ts'], ['scripts/hook.sh'], ['src/x.rs']]) assert.equal(ctl.escreveSoDocumentacao(ruim), false, ruim.join());
});

test('escreveSoDocumentacao: SKILL.md, .md sob rules/ ou agents/ e "plano <palavras>" nao contam; --na e recusado nelas', () => {
  for (const ruim of [['seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/SKILL.md'], ['SKILL.md'], ['skills/x/skill.md'], ['seedgridKB/SeedGrid/Toolkit/rules/coordenacao.md'], ['.ai/rules/x.md'], ['.ai/agents/toolkit.md'], ['.claude/agents/x.md'], ['.codex/agents/x.md'], ['rules\\\\x.md'], ['docs/a.md', 'a/agents/b.md'], ['plano de codigo'], ['este plano alterado'], ['plano novo']]) {
    assert.equal(ctl.escreveSoDocumentacao(ruim), false, ruim.join());
    recusa(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]'], ruim.join(', ')), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }), /--na so vale/);
  }
  for (const bom of [['docs/rules-guia.md'], ['docs/agentsx/a.md'], ['README.md'], ['plano'], ['Plano'], ['o plano'], ['este plano']]) assert.equal(ctl.escreveSoDocumentacao(bom), true, bom.join());
});

test('marcarTexto --na: grava "n/a <motivo>" em Revisor e QA de tarefa so de documentacao', () => {
  const r = ok(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]']), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'so documentacao, sem codigo' }));
  assert.equal(r.ja, false);
  assert.deepEqual(marca(r.texto!, 'P9.F1.T1', 'Revisor'), { tipo: 'na', agente: null, texto: 'so documentacao, sem codigo' });
  assert.match(r.texto!, /  - Revisor: n\/a so documentacao, sem codigo\n/);
  const q = ok(ctl.marcarTexto(r.texto!, { tarefa: 'P9.F1.T1', papel: 'qa', na: 'sem teste: texto' }));
  assert.equal(marca(q.texto!, 'P9.F1.T1', 'QA')!.tipo, 'na');
  for (const e of ['nada', 'este plano']) ok(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]'], e), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }));
});

test('marcarTexto --na: recusa dev, motivo vazio, escreve de codigo, ordem errada, tarefa fechada, marca ja fechada', () => {
  const base = [DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]'];
  const na = (o: Opcoes) => ctl.marcarTexto(DOC(base), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x', ...o });
  recusa(na({ papel: 'dev' }), /nunca para dev/);
  recusa(na({ na: '' }), /exige o motivo/);
  recusa(na({ na: '   ' }), /exige o motivo/);
  for (const e of ['a/x.ts', 'scripts/x.mjs', 'seedgridKB/manifest.json', 'docs/', '', 'a.md, b.java']) recusa(ctl.marcarTexto(DOC(base, e), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }), /--na so vale para tarefa cujo escreve e documentacao/);
  recusa(ctl.marcarTexto(DOC(['Dev: [ ]', 'Revisor: [ ]', 'QA: [ ]']), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }), /ordem errada, Revisor antes do Dev/);
  recusa(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]']), { tarefa: 'P9.F1.T1', papel: 'qa', na: 'x' }), /ordem errada, QA antes do Revisor/);
  recusa(ctl.marcarTexto(DOC(base).replace('- [ ] **P9.F1.T1', '- [x] **P9.F1.T1'), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }), /esta \[x\]/);
  recusa(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: [x] revisor leu', 'QA: [ ]']), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'x' }), /ja esta \[x\] por revisor; --na nao troca/);
  recusa(ctl.marcarTexto(DOC([DEV_FEITO, 'Revisor: n/a motivo antigo', 'QA: [ ]']), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'outro motivo' }), /n\/a com outro motivo/);
  recusa(ctl.marcarTexto(DOC(base), { tarefa: 'P9.F1.T9', papel: 'revisor', na: 'x' }), /nao encontrada/);
});

test('marcarTexto --na: idempotente com o mesmo motivo; preserva CRLF', () => {
  const t = DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]']);
  const r = ok(ctl.marcarTexto(t, { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'so  documentacao' })).texto!;
  const de = ctl.marcarTexto(r, { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'so documentacao' });
  assert.equal(ok(de).ja, true); assert.equal(de.texto, r);
  const crlf = ok(ctl.marcarTexto(t.replace(/\n/g, '\r\n'), { tarefa: 'P9.F1.T1', papel: 'revisor', na: 'doc' })).texto!;
  assert.ok(!/[^\r]\n/.test(crlf));
  assert.match(crlf, /  - Revisor: n\/a doc\r\n/);
});

test('CLI marcar --na: grava, recusa motivo vazio, dev e escreve de codigo; nao combina com --agente', () => {
  const d = tmp(); const arq = join(d, 'p.md');
  writeFileSync(arq, DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]']));
  const a = roda(arq, 'marcar', 'P9.F1.T1', 'revisor', '--na', 'so documentacao');
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /Revisor: gravada \(n\/a\)/);
  assert.match(readFileSync(arq, 'utf8'), /  - Revisor: n\/a so documentacao\n/);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'revisor', '--na', 'so documentacao').stdout.includes('ja estava gravada'), true);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'qa', '--na', '').status, 1);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'dev', '--na', 'x').status, 1);
  assert.equal(roda(arq, 'marcar', 'P9.F1.T1', 'qa', '--na', 'x', '--agente', 'qa').status, 2);
  writeFileSync(arq, DOC([DEV_FEITO, 'Revisor: [ ]', 'QA: [ ]'], 'tests/a.test.ts'));
  const c = roda(arq, 'marcar', 'P9.F1.T1', 'revisor', '--na', 'x');
  assert.equal(c.status, 1); assert.match(c.stderr, /--na so vale/);
  assert.deepEqual(readdirSync(d), ['p.md']);
});

// ---- regra escrita ----
const kb = (rel: string) => readFileSync(resolve(process.cwd(), 'seedgridKB', rel), 'utf8');

test('coordenacao.md de host, SKILL e manifest trazem fila, marcar, --aguardar, relatorio e o loop', () => {
  const c = kb('SeedGrid/Toolkit/rules/coordenacao.md');
  for (const trecho of ['controle.mjs <plano> fila', 'marcar --relatorio', 'relatorio-de-agente.md', 'ScheduleWakeup', 'notificação de término', 'fila --aguardar', 'uma só sessão de coordenação por plano', 'portão de decisões abre', 'Codex', '--na', 'trava anti-esquecimento', '   - **Fila:**']) assert.ok(c.includes(trecho), trecho);
  const s = kb('SeedGrid/Toolkit/skills/sg-plan-goal/SKILL.md');
  for (const trecho of ['`fila [dev|revisor|qa]', '--aguardar', '`marcar <tarefa>', 'Revisor igual ao Dev', 'trava de arquivo', 'relatorio-de-agente.md', '--na "<motivo>"', 'trava anti-esquecimento', 'rename atômico', 'exato']) assert.ok(s.includes(trecho), trecho);
  assert.ok(kb('manifest.json').includes('assets/relatorio-de-agente.md'));
  assert.ok(!/seedgridKB-dev/.test(c), 'a regra de host nao cita a KB de plataforma');
});
