import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// P198.F2.T2: as regras e as skills mandam spec primeiro e fechamento de duvida com registro.
const TK = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const ler = (rel: string) => readFileSync(join(TK, rel), 'utf8').replace(/\r\n/g, '\n');

test('a regra spec-de-dominio traz as quatro regras de processo e o acrescimo do dono', () => {
  const r = ler('rules/spec-de-dominio.md');
  for (const trecho of [
    '1. **Spec primeiro.**',
    '2. **Regra de fechamento.**',
    '3. **Decisão tomada sozinha também se registra.**',
    '4. **Deriva verificada.**',
  ]) assert.ok(r.includes(trecho), `falta: ${trecho}`);
  assert.match(r, /correção solicitada/);
  assert.match(r, /mudança de tela/);
  assert.match(r, /só o domínio/i);
  assert.match(r, /cita a extension pelo nome/);
  assert.match(r, /check-spec\.mjs --fechamento/);
});

test('o arquiteto escreve a spec antes do plano de codigo e so segue com a spec aprovada', () => {
  const a = ler('agents/arquiteto.md');
  assert.match(a, /Spec primeiro/);
  assert.match(a, /trecho de spec em `status: rascunho`/);
  assert.match(a, /primeira tarefa do plano é escrever e aprovar a spec/);
  assert.match(a, /correção solicitada/);
  assert.match(a, /mudança de tela/);
});

test('sg-plan-goal manda a resposta do dono para a spec e a tarefa de spec vir antes do codigo', () => {
  const s = ler('skills/sg-plan-goal/SKILL.md');
  assert.match(s, /spec-decisao\.mjs/);
  assert.match(s, /dúvida só está fechada quando a resposta entrou lá, antes de a implementação seguir/);
  assert.match(s, /Escrever e aprovar o trecho da spec/);
  assert.match(s, /as tarefas de código dependem dela/);
});

test('a coordenacao proibe fechar duvida sem registrar e exige a deriva no fechamento', () => {
  const c = ler('rules/coordenacao.md');
  assert.match(c, /\*\*fechar\*\* a dúvida é registrar/);
  assert.match(c, /resposta que ficou só no chat não conta/);
  assert.match(c, /check-spec\.mjs --fechamento/);
  assert.match(c, /correção solicitada também entra na spec/);
});

test('sg-adr separa a decisao de dominio (registro da spec) da decisao de arquitetura (ADR)', () => {
  const a = ler('skills/sg-adr/SKILL.md');
  assert.match(a, /registro de decisões da spec/);
  assert.match(a, /não\*\* exige ADR/);
  assert.match(a, /Dúvida respondida não pode ficar só no plano ou no handoff/);
});

test('sg-validate-change roda o check-spec e documentos.md lista a pasta da spec', () => {
  assert.match(ler('skills/sg-validate-change/SKILL.md'), /check-spec\.mjs --fechamento/);
  assert.match(ler('rules/documentos.md'), /\| Spec de domínio \| `docs\/ai\/spec\/`/);
});
