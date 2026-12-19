// P236.F1.T4: --curto (linha "Custo:" por tarefa e blocos de fase/plano). As linhas casam com a cobranca do controle.mjs (F2.T1).
// Precos: entrada 1 e saida 10 por milhao (cache 0). Somas conferidas a mao (ver comentarios).
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-custo/scripts/custo.mjs');
const CONTROLE = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-plan-goal/scripts/controle.mjs');
const mod = (await import(pathToFileURL(SCRIPT).href)) as {
  main: (a: string[], o: { cwd: string; home?: string; saida: (s: string) => void; erro: (s: string) => void }) => number;
};
type Fase = { chave: string };
const controle = (await import(pathToFileURL(CONTROLE).href)) as {
  lerPlano: (t: string) => { fases: Fase[] };
  problemasDeCusto: (p: unknown, f: Fase) => string[];
};

const M = 1_000_000;
function projeto(): string {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-curto-'));
  const r = (timestamp: string, entrada: number, saida: number, o: object, modelo = 'modelo-x') => ({ modelo, timestamp, entrada, saida, ...o });
  writeFileSync(join(raiz, 'uso.json'), JSON.stringify([
    r('2026-12-10T08:00:00Z', 1 * M, 0.1 * M, { tarefa: 'P9.F1.T1', papel: 'dev' }), // 2,00
    r('2026-12-10T08:30:00Z', 2 * M, 0, { tarefa: 'P9.F1.T2', papel: 'qa' }), // 2,00
    r('2026-12-10T09:00:00Z', 0, 0.3 * M, { tarefa: 'P9.F1.T2', papel: 'dev' }), // 3,00
    r('2026-12-10T09:10:00Z', 0.5 * M, 0, { tarefa: 'P9.FIM.T1', papel: 'documentador' }), // 0,50
    r('2026-12-10T10:00:00Z', 4 * M, 0, {}), // coordenacao da F1: 4,00
    r('2026-12-10T12:00:00Z', 1 * M, 0.1 * M, {}), // coordenacao do plano: 2,00
    r('2026-12-10T13:00:00Z', 0, 100_000, { tarefa: 'P8.F1.T1', papel: 'dev' }, 'sem-preco'), // outro plano, sem preco
    r('2026-12-11T08:00:00Z', 1 * M, 0, { tarefa: 'P7.F2.T3', papel: 'qa' }), // plano 7: qa com preco 1,00 ...
    r('2026-12-11T08:10:00Z', 0, 100_000, { tarefa: 'P7.F2.T3', papel: 'qa' }, 'sem-preco'), // ... e sem preco: parcial
    r('2026-12-11T09:00:00Z', 1 * M, 0, { tarefa: 'P7.F2.T4', papel: 'qa' }), // 1,00 (qa entra antes de dev na entrada)
    r('2026-12-11T09:10:00Z', 0, 0.1 * M, { tarefa: 'P7.F2.T4', papel: 'dev' }), // 1,00
  ]));
  writeFileSync(join(raiz, 'precos.json'), JSON.stringify({ moeda: 'USD', precos: [{ modelo: 'modelo-x', vigente_desde: '2026-01-01', por_milhao: { entrada: 1, saida: 10, cache_lido: 0, cache_criado_5m: 0, cache_criado_1h: 0 } }] }));
  return raiz;
}
const COORD = ['--coordenacao', 'P9.F1=2026-12-10T09:30:00Z,2026-12-10T10:30:00Z', '--coordenacao', 'P9=2026-12-10T11:30:00Z,2026-12-10T12:30:00Z'];
function rodar(raiz: string, args: string[]) {
  let out = ''; let err = '';
  const code = mod.main([...args, '--fonte', 'json:uso.json', '--precos', join(raiz, 'precos.json')], { cwd: raiz, home: join(raiz, 'sem-home'), saida: (s) => { out += s; }, erro: (s) => { err += s; } });
  return { code, out, err };
}

test('tarefa --curto: linha Custo com total e por papel; sem uso marcado; sem preco mostra tokens; nao grava', () => {
  const raiz = projeto();
  try {
    const a = rodar(raiz, ['9', 'tarefa', 'P9.F1.T2', '--curto']);
    assert.equal(a.code, 0);
    assert.equal(a.out, '  - Custo: US$ 5,00 · dev US$ 3,00 · qa US$ 2,00\n'); // 3 + 2
    assert.equal(rodar(raiz, ['9', 'tarefa', 'P9.F1.T1', '--curto']).out, '  - Custo: US$ 2,00 · dev US$ 2,00\n');
    assert.equal(rodar(raiz, ['9', 'tarefa', 'P9.F1.T9', '--curto']).out, '  - Custo: sem uso marcado\n');
    assert.equal(rodar(raiz, ['8', 'tarefa', 'P8.F1.T1', '--curto']).out, '  - Custo: saída 100 mil tokens (sem preço) · dev saída 100 mil tokens (sem preço)\n');
    assert.deepEqual(readdirSync(raiz).sort(), ['precos.json', 'uso.json']); // nada gravado
    const x = rodar(raiz, ['9', 'tarefa', 'P7.F1.T1']); // id de outro plano
    assert.equal(x.code, 2);
    assert.match(x.err, /uso: custo\.mjs/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('fase --curto e resumo --curto: blocos do contrato; Detalhe so gravando; planilha so se existe', () => {
  const raiz = projeto();
  try {
    const d = ['--destino', 'saida/rel'];
    const f1 = rodar(raiz, ['9', 'fase', '1', '--curto', ...COORD, ...d]);
    assert.equal(f1.code, 0);
    const L = f1.out.split('\n');
    assert.equal(L[0], '**Custo da fase F1:** US$ 11,00 (tarefas US$ 7,00 · coordenação US$ 4,00)'); // 2 + 5 = 7; coord F1 = 4
    assert.equal(L[1], '- Por papel: dev US$ 5,00 · qa US$ 2,00');
    assert.equal(L[2], '- Coordenação: US$ 4,00 (sessão principal; janela 2026-12-10T09:30/10:30)');
    assert.match(L[3] ?? '', /^- Detalhe: \[P9-F1-custo-\d{4}-\d{2}-\d{2}\.md\]\(saida\/rel\/P9-F1-custo-\d{4}-\d{2}-\d{2}\.md\)$/); // sem planilha: sem "planilha"
    assert.ok(readdirSync(join(raiz, 'saida', 'rel')).some((n) => /^P9-F1-custo-/.test(n))); // o relatorio completo foi gravado

    writeFileSync(join(raiz, 'saida', 'rel', 'resumo-custos.xlsx'), 'x');
    const p = rodar(raiz, ['9', 'resumo', '--curto', ...COORD, ...d]);
    const P = p.out.split('\n');
    assert.equal(P[0], '**Custo do plano:** US$ 13,50 (tarefas US$ 7,50 · coordenação US$ 6,00)'); // 7 + 0,50; 4 + 2
    assert.equal(P[1], '- Por papel: dev US$ 5,00 · documentador US$ 0,50 · qa US$ 2,00');
    assert.equal(P[2], '- Coordenação: US$ 6,00 (sessão principal; janela 2026-12-10T09:30/10:30; 2026-12-10T11:30/12:30)');
    assert.match(P[3] ?? '', /\]\(saida\/rel\/P9-custo-[\d-]+\.md\) · planilha: \[resumo-custos\.xlsx\]\(saida\/rel\/resumo-custos\.xlsx\)$/);

    const fim = rodar(raiz, ['9', 'fase', 'FIM', '--curto', '--sem-gravar']); // a FIM nao tem custo proprio: so o resumo --curto
    assert.equal(fim.code, 2);
    assert.equal(fim.out, '');
    assert.match(fim.err, /o custo do plano sai com `resumo --curto`; a fase FIM não tem custo próprio/);
    const fimLonga = rodar(raiz, ['9', 'fase', 'FIM', '--sem-gravar']); // sem --curto segue como antes
    assert.equal(fimLonga.code, 0);
    assert.match(fimLonga.out, /^# Custo do P9 — fase FIM/);
    const js = rodar(raiz, ['9', 'resumo', '--curto', '--json', '--sem-gravar']); // --json ignora --curto
    assert.equal(js.code, 0);
    assert.equal(JSON.parse(js.out).plano, 9);
    const semUso = rodar(raiz, ['9', 'fase', '5', '--curto', '--sem-gravar']);
    assert.equal(semUso.out, '**Custo da fase F5:** sem uso marcado\n'); // fase sem uso: aceito pelo controle
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('as linhas casam com a cobranca do controle.mjs (F2.T1): plano cobrado completo passa; sem as linhas reprova', () => {
  const raiz = projeto();
  try {
    const d = ['--destino', 'saida/rel', '--sem-gravar'];
    const t1 = rodar(raiz, ['9', 'tarefa', 'P9.F1.T1', '--curto']).out;
    const t2 = rodar(raiz, ['9', 'tarefa', 'P9.F1.T2', '--curto']).out;
    const tf = rodar(raiz, ['9', 'tarefa', 'P9.FIM.T1', '--curto']).out;
    const f1 = rodar(raiz, ['9', 'fase', '1', '--curto', ...COORD, ...d]).out;
    const pl = rodar(raiz, ['9', 'resumo', '--curto', ...COORD, ...d]).out;
    const plano = (c: { t1: string; t2: string; tf: string; f1: string; pl: string }) => [
      '---', 'aidlc: 0.10.0', '---', '', '# P9', '',
      '## Fase 1 — Teste', '',
      '- [x] **P9.F1.T1 Primeira**', '  - Evidencia: ok', c.t1.trimEnd(), '',
      '- [x] **P9.F1.T2 Segunda**', '  - Evidencia: ok', c.t2.trimEnd(), '', c.f1, '',
      '## Fase FIM — Fechamento', '',
      '- [x] **P9.FIM.T1 Fechar**', '  - Evidencia: ok', c.tf.trimEnd(), '', c.pl, '',
    ].join('\n');
    const problemas = (texto: string) => { const p = controle.lerPlano(texto); return p.fases.flatMap((f) => controle.problemasDeCusto(p, f)); };
    assert.deepEqual(problemas(plano({ t1, t2, tf, f1, pl })), []);
    // sem as linhas (mutacao): a cobranca reprova tarefa e resumo
    assert.equal(problemas(plano({ t1: '', t2: '', tf: '', f1: '', pl: '' })).length, 5); // 3 tarefas + resumo da F1 + resumo do plano
    // so a linha de uma tarefa "sem uso marcado" e aceita
    assert.deepEqual(problemas(plano({ t1: '  - Custo: sem uso marcado', t2, tf, f1, pl })), []);
    // determinismo
    assert.equal(rodar(raiz, ['9', 'resumo', '--curto', ...COORD, ...d]).out, pl);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('parcial, --sem-gravar sem Detalhe, coordenacao nao medida e ordem estavel dos papeis', () => {
  const raiz = projeto();
  try {
    assert.equal(rodar(raiz, ['7', 'tarefa', 'P7.F2.T3', '--curto']).out, '  - Custo: US$ 1,00 (parcial) · qa US$ 1,00 (parcial)\n');
    assert.equal(rodar(raiz, ['7', 'tarefa', 'P7.F2.T4', '--curto']).out, '  - Custo: US$ 2,00 · dev US$ 1,00 · qa US$ 1,00\n'); // dev antes de qa, apesar da entrada
    const b = rodar(raiz, ['7', 'fase', '2', '--curto', '--sem-gravar']);
    assert.equal(b.code, 0);
    assert.equal(b.out, '**Custo da fase F2:** US$ 3,00 (parcial) (tarefas US$ 3,00 (parcial) · coordenação não medida)\n- Por papel: dev US$ 1,00 · qa US$ 2,00 (parcial)\n- Coordenação: não medida\n'); // sem Detalhe
    assert.doesNotMatch(b.out, /Detalhe/);
    assert.deepEqual(readdirSync(raiz).sort(), ['precos.json', 'uso.json']);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});
