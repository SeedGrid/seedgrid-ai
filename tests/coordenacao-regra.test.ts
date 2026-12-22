import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// Teste leve: lê só a regra de host direto do repositório (sem copiar a KB).
const TK = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const REGRA = process.env.COORDENACAO_REGRA ?? join(TK, 'rules/coordenacao.md');
const texto = readFileSync(REGRA, 'utf8').replace(/\r\n/g, '\n');

function trecho(inicio: RegExp, fim: RegExp): string {
  const i = texto.search(inicio);
  assert.ok(i >= 0, `trecho não achado: ${inicio}`);
  const resto = texto.slice(i + 1);
  const j = resto.search(fim);
  return j < 0 ? texto.slice(i) : texto.slice(i, i + 1 + j);
}
const passo8 = () => trecho(/^8\. \*\*Consolidar/m, /^###? /m);

test('passo 8: exige os comandos de custo, a planilha e a marca', () => {
  const p = passo8();
  for (const s of [
    'custo.mjs', 'tarefa', 'fase', 'resumo', '--curto', 'custo consolidar',
    'resumo-custos.xlsx', '--coordenacao', '--sessao', '--sem-gravar', 'P<plano>.F<fase>.T<tarefa>',
  ]) assert.ok(p.includes(s), `passo 8 sem "${s}"`);
  assert.match(p, /tarefa[^\n]*--curto/, 'comando de tarefa com --curto');
  assert.match(p, /fase[^\n]*--curto/, 'comando de fase com --curto');
  assert.match(p, /resumo[^\n]*--curto/, 'comando de resumo com --curto');
  assert.match(p, /fase FIM --curto[^\n]*recusad/, 'fase FIM --curto recusada');
});

test('passo 8: não cita o que foi superado', () => {
  const p = passo8();
  for (const linha of p.split('\n')) {
    if (linha.includes('--gravar')) assert.match(linha, /n[ãa]o use[^\n]*--gravar/i, `--gravar fora de "não use": ${linha.slice(0, 80)}`);
  }
  assert.ok(!p.includes('--apos'), 'passo 8 cita --apos');
  assert.ok(!texto.includes('exceljs'), 'regra cita exceljs');
});

test('todo scripts/*.mjs e references/*.md citado existe na KB', () => {
  const achados = new Set<string>();
  for (const m of texto.matchAll(/(?:\.ai\/skills\/([\w-]+)\/scripts\/[\w-]+\.mjs|\.\.\/references\/[\w-]+\.md|\.ai\/skills\/[\w-]+\/assets\/[\w-]+\.md)/g)) achados.add(m[0]);
  assert.ok(achados.size >= 4, 'esperava ao menos 4 caminhos citados');
  for (const c of achados) {
    const kb = c.startsWith('../') ? join(TK, 'rules', c) : join(TK, 'skills', c.replace('.ai/skills/', ''));
    assert.ok(existsSync(kb), `caminho citado não existe: ${c} -> ${kb}`);
  }
});

const passo7e = () => trecho(/^7e\. \*\*/m, /^8\. \*\*/m);

test('passo 7e: o Codex diz o que foi provado e o que não (P236.F9.T9)', () => {
  const p = passo7e();
  for (const s of ['apply_patch', 'task_name', '/hooks', 'trust_level', 'SEEDGRID_WORK', 'cifrada', 'peça a liberação ao dono']) assert.ok(p.includes(s), `passo 7e sem "${s}"`);
  assert.ok(!p.includes('ainda não cobre o Codex por inteiro'), 'passo 7e ainda diz que a trava não cobre o Codex');
  assert.ok(!p.includes('não conte com bloqueio'), 'passo 7e ainda diz "não conte com bloqueio"');
});

test('a regra de host não cita a plataforma (passo 7e)', () => {
  const p = passo7e();
  for (const s of ['seedgrid-platform-work', 'seedgrid-ia-dev', 'seedgridKB-dev']) assert.ok(!p.includes(s), `passo 7e cita "${s}"`);
});

test('documentos.md: a linha de custo não manda usar --gravar e cita a planilha', () => {
  const doc = readFileSync(join(TK, 'rules/documentos.md'), 'utf8').replace(/\r\n/g, '\n');
  const linha = doc.split('\n').find((l) => l.startsWith('| Custo |')) ?? '';
  assert.ok(linha.includes('--sem-gravar') && linha.includes('resumo-custos.xlsx'), 'linha de custo sem --sem-gravar ou sem a planilha');
  assert.ok(!linha.includes('(`--gravar`)'), 'linha de custo ainda manda usar --gravar');
});

const lerKb = (rel: string): string => readFileSync(join(TK, rel), 'utf8').replace(/\r\n/g, '\n');

test('passo 7e: frases que não podem sumir (apply_patch em shell, /hooks manual, SEEDGRID_WORK, hooks.json, fila)', () => {
  const p = passo7e();
  assert.match(p, /`apply_patch` escrito dentro de um comando de shell/, 'falta: apply_patch dentro de shell não é lido');
  assert.match(p, /rode `\/hooks` no Codex/, 'falta: /hooks é passo manual');
  assert.match(p, /defina `SEEDGRID_WORK`/, 'falta: SEEDGRID_WORK fora da estrutura');
  assert.match(p, /\.codex\/hooks\.json/, 'falta: hooks.json impede o bloco');
  assert.match(p, /formato de saída não provado/, 'falta: a fila no Codex não foi provada');
});

test('a regra de rodar todos os planos com as mesmas opções antes de consolidar está na skill e na referência', () => {
  for (const rel of ['skills/sg-custo/SKILL.md', 'references/custo-por-fase.md']) {
    assert.match(lerKb(rel), /mesmas[^\n]*--coordenacao[^\n]*--por-resposta[^\n]*--planos/, `${rel} sem a regra das mesmas opções`);
  }
});

test('skill, referências e índice não citam a plataforma', () => {
  for (const rel of ['skills/sg-custo/SKILL.md', 'references/custo-por-fase.md', 'references/indice-de-ferramentas.md']) {
    const txt = lerKb(rel);
    for (const s of ['seedgrid-platform-work', 'seedgrid-ia-dev', 'seedgridKB-dev']) assert.ok(!txt.includes(s), `${rel} cita "${s}"`);
  }
});

test('os exemplos de coordenação da skill rodam como escritos', () => {
  const skill = lerKb('skills/sg-custo/SKILL.md');
  const sec = skill.slice(skill.indexOf('### Coordenação do plano'), skill.indexOf('## Saída curta'));
  const blocos = [...sec.matchAll(/```\n([\s\S]*?)```/g)].map((m) => m[1] as string);
  assert.equal(blocos.length, 4, 'esperava 4 blocos de código na seção');
  const raiz = mkdtempSync(join(tmpdir(), 'sg-custo-ex-'));
  try {
    mkdirSync(join(raiz, 'docs/ai/plans'), { recursive: true });
    mkdirSync(join(raiz, '.ai/skills'), { recursive: true });
    cpSync(join(TK, 'skills/sg-custo'), join(raiz, '.ai/skills/sg-custo'), { recursive: true });
    const plano = join(raiz, 'docs/ai/plans/P9-2026-12-10-plano-de-exemplo.md');
    writeFileSync(plano, blocos[0] as string);
    writeFileSync(join(raiz, 'registros.json'), blocos[1] as string);
    const rodar = (bloco: string): { obtido: string; esperado: string } => {
      const [cmd, ...resto] = bloco.trim().split('\n');
      const [exe, ...args] = (cmd as string).split(' ');
      assert.equal(exe, 'node');
      const r = spawnSync(process.execPath, args, { cwd: raiz, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return { obtido: r.stdout.trim(), esperado: resto.join('\n') };
    };
    let x = rodar(blocos[2] as string);
    assert.equal(x.obtido, x.esperado);
    writeFileSync(plano, (blocos[0] as string).replace('sessoes-coordenacao: [sessao-a, sessao-b]\n', 'sessoes-coordenacao: [sessao-a, sessao-b]\nsessoes-liberadas: [sessao-b@2026-12-11]\n'));
    x = rodar(blocos[3] as string);
    assert.equal(x.obtido, x.esperado);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('passo 7e: a confiança do projeto não sobrepõe untrusted e a ausência de hooks.json é condição (QA P236.F9.T9)', () => {
  const p = passo7e();
  assert.match(p, /não sobrepõe[^\n]*`untrusted`/, 'falta: a confiança não sobrepõe projeto untrusted');
  assert.match(p, /os hooks ficam por sua conta/, 'falta: com .codex/hooks.json os hooks ficam por conta do usuário');
  assert.match(p, /não conte com ela no contexto do coordenador/, 'falta: não contar com a fila no Codex');
});
