import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const SCRIPT = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit/skills/sg-status-plan/scripts/status-quadro.mjs');

const PLANO = `---
numero: 7
---
# Plano de exemplo

## Fase F0 — Base

- [x] **P7.F0.T1 Contrato** (\`depende-de\`: nada; \`escreve\`: a.md)
  - Evidencia: commit abc
- [>] **P7.F0.T2 Prova adiada** (\`depende-de\`: nada; \`escreve\`: b.md)
  - Pendencia: Motivo: adiada por decisão do dono; Quem resolve: dono. Desde: 2026-12-01

## Fase F1 — Código

- [x] **P7.F1.T1 Entidade** (\`depende-de\`: P7.F0.T1; \`escreve\`: c.java)
- [ ] **P7.F1.T2 Serviço | com pipe** (\`depende-de\`: P7.F1.T1; \`escreve\`: d.java)
  - Pendencia: PARCIAL: falta o teste; Quem resolve: qa. Desde: 2026-12-02
- [ ] **P7.F1.T3 Tela** (\`depende-de\`: P7.F1.T2, P7.F0.T2; \`escreve\`: e.tsx)
  - Pendencia: aguarda P7.F1.T1; Quem resolve: front.
- [ ] **P7.F1.T4 Pronta velha** (\`depende-de\`: P7.F1.T1; \`escreve\`: f.md)
  - Pendencia: aguarda P7.F1.T1; Quem resolve: documentador.
- [~] **P7.F1.T5 Em andamento** (\`depende-de\`: nada; \`escreve\`: g.md)

## Fase FIM — Fechamento

- [ ] **P7.FIM.T1 Publicar** (\`depende-de\`: P7.F1.T3; só com o "pode" do dono; \`escreve\`: Nexus)
- [?] **P7.FIM.T2 Escolher o nome** (\`depende-de\`: nada; \`escreve\`: x)
  - Pendencia: PERGUNTA AO DONO: qual nome? Quem resolve: dono.
`;

function rodar(...args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

test('status-quadro: uma tabela por fase, contagem, status e impedimento pelo depende-de real', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-status-plan-'));
  try {
    const f = join(dir, 'P7-exemplo.md');
    writeFileSync(f, PLANO);
    const r = rodar(f);
    assert.equal(r.status, 0, r.stderr);
    const o = r.stdout;
    assert.match(o, /^# Status do plano 7: Plano de exemplo/m);
    assert.match(o, /^## Fase F0: Base \(1 de 2 ✅\)$/m);
    assert.match(o, /^## Fase F1: Código \(1 de 5 ✅\)$/m);
    assert.match(o, /^## Fase FIM: Fechamento \(0 de 2 ✅\)$/m);
    assert.equal((o.match(/^\| Tarefa \| Descrição \| Status \| Impedimento \|$/gm) ?? []).length, 3);
    assert.match(o, /\| F0\.T1 \| Contrato \| ✅ \| — \|/);
    assert.match(o, /\| F0\.T2 \| Prova adiada \| `\[>\]` adiado \|/);
    assert.match(o, /\| F1\.T2 \| Serviço \\\| com pipe \| 🟡 parcial \|/);
    assert.match(o, /\| F1\.T3 \| Tela \| ⏳ \| depende de F1\.T2 \[ \], F0\.T2 \[>\]; nota: aguarda P7\.F1\.T1/);
    // nota "aguarda" com o depende-de já ✅: marcada como possivelmente velha; a tarefa está pronta
    assert.match(o, /\| F1\.T4 \| Pronta velha \| ⏳ \| nota \(possivelmente velha/);
    assert.match(o, /\| F1\.T5 \| Em andamento \| 🔄 \| — \|/);
    assert.match(o, /\| FIM\.T1 \| Publicar \| ⛔ \| depende de F1\.T3 \[ \]; aguarda o "pode" do dono/);
    assert.match(o, /\| FIM\.T2 \| Escolher o nome \| `\[\?\]` decisão do dono \|/);
    assert.match(o, /2 de 9 tarefas ✅ \(22%\); 1 em andamento; 4 abertas \(1 parciais, 1 aguardando "pode" do dono\); 1 adiada\(s\); 1 decisões do dono\./);
    assert.match(o, /Prontas para rodar .*: F1\.T2, F1\.T4\./);
    const dono = o.slice(o.indexOf('## O que precisa do dono'));
    assert.match(dono, /### Perguntas abertas ao dono\n\n- \*\*FIM\.T2\*\* Escolher o nome: qual nome\?/);
    assert.match(dono, /### Aguardando o seu "pode"\n\n- \*\*FIM\.T1\*\* Publicar: publicação/);
    assert.doesNotMatch(dono, /### Ações manuais suas/); // bloco vazio é omitido
    assert.ok(dono.indexOf('Perguntas abertas') < dono.indexOf('Aguardando o seu'));
    assert.doesNotMatch(dono, /F0\.T2/); // adiada não entra em bloco nenhum
    assert.doesNotMatch(dono, /F1\.T3/); // só espera outra tarefa
    assert.match(o, /só leu o texto do plano: não conferiu evidência/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('status-quadro: acha o plano pelo número em --dir e falha com mensagem clara', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-status-plan-'));
  try {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'P7-exemplo.md'), PLANO);
    const ok = rodar('7', '--dir', dir);
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /## Fase F1: Código/);
    const nao = rodar('99', '--dir', dir);
    assert.equal(nao.status, 2);
    assert.match(nao.stderr, /plano 99 não encontrado/);
    writeFileSync(join(dir, 'P7-outro.md'), PLANO);
    const amb = rodar('7', '--dir', dir);
    assert.equal(amb.status, 2);
    assert.match(amb.stderr, /ambíguo/);
    const vazio = join(dir, 'vazio.md');
    writeFileSync(vazio, '# nada\n');
    assert.equal(rodar(vazio).status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('status-quadro: bloco de ações manuais, ordem numérica das tarefas e corte sem parêntese aberto', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-status-plan-'));
  try {
    const longa = 'texto de apoio '.repeat(8) + '(detalhe que não cabe na nota e fica pendurado) fim';
    const plano = `---
numero: 8
---
# Plano B

## Fase F1 — Ordem

- [ ] **P8.F1.T10 Dez** (\`depende-de\`: nada; \`escreve\`: a)
- [ ] **P8.F1.T2 Dois** (\`depende-de\`: nada; \`escreve\`: b)
  - Pendencia: Motivo: ${longa}; Quem resolve: dono. Desde: 2026-12-01
- [ ] **P8.F1.T1 Um** (\`depende-de\`: nada; \`escreve\`: c)
- [ ] **P8.F1.T3 Teste no Claude.ai** (\`depende-de\`: nada; \`escreve\`: d)
  - Pendencia: Motivo: depende de ação manual do dono; Quem resolve: dono. Desde: 2026-12-02
- [>] **P8.F1.T4 Adiada** (\`depende-de\`: nada; \`escreve\`: e)
  - Pendencia: PERGUNTA AO DONO: isto não deve aparecer. Quem resolve: dono.
`;
    const f = join(dir, 'P8-b.md');
    writeFileSync(f, plano);
    const r = rodar(f);
    assert.equal(r.status, 0, r.stderr);
    const o = r.stdout;
    const ordem: number[] = ['F1.T1', 'F1.T2', 'F1.T3', 'F1.T4', 'F1.T10'].map((id) => o.indexOf(`| ${id} |`));
    assert.ok(ordem.every((v, i) => v > 0 && (i === 0 || v > ordem[i - 1]!)), `ordem: ${ordem}`);
    const dono = o.slice(o.indexOf('## O que precisa do dono'));
    assert.match(dono, /### Ações manuais suas\n\n- \*\*F1\.T3\*\* Teste no Claude\.ai: depende de ação manual do dono/);
    assert.doesNotMatch(dono, /### Perguntas abertas|### Aguardando/);
    assert.doesNotMatch(dono, /não deve aparecer/);
    // nota longa: cortada em fim de palavra, sem parêntese pendente
    const linha = o.split('\n').find((l) => l.startsWith('| F1.T2 |')) ?? '';
    const nota = /nota: (.*?) \(dono\)/.exec(linha)?.[1] ?? '';
    assert.ok(nota.endsWith('…'), nota);
    assert.equal((nota.match(/\(/g) ?? []).length, (nota.match(/\)/g) ?? []).length, nota);
    assert.doesNotMatch(nota, /\s…$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
