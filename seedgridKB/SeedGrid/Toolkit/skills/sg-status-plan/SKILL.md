---
name: sg-status-plan
description: Lista o status de um plano por fase em quadro (uma tabela por fase com Tarefa, Descrição, Status e Impedimento), a situação geral e o que precisa do dono, de forma determinística por script. Use quando pedirem o status, o andamento ou o quadro de um plano ("status do plano 246", "o que falta no plano X"), no host e na plataforma.
metadata:
  toolkit: seedgrid-ai
---

# Status de um plano, por fase

O quadro sai de um script (`scripts/status-quadro.mjs`), não de resumo do modelo: o mesmo plano dá sempre o mesmo quadro. Reaproveita o parser da `sg-plan-goal` (`scripts/controle.mjs`), então vale para todo plano no formato dela. **Só lê o plano; não altera nada.**

## Passos
1. Ache o plano. Host: `docs/ai/plans/` (confira o `docs/ai/INDEX.md`). Plataforma: `seedgrid-platform-work/planos/` (confira o `INDEX.md` do work). Se o pedido deu só o número, o script procura `P<n>-*.md` nessas pastas; se achar mais de um ou nenhum, passe o caminho do `.md` (ou `--dir <pasta>`).
2. Rode: `node .ai/skills/sg-status-plan/scripts/status-quadro.mjs <numero | caminho-do-plano.md>`.
3. Entregue o quadro como saiu (Markdown) e, ao fim, resuma em poucas linhas a seção "O que precisa do dono". Não reescreva as tabelas.

## O que o quadro mostra
- Cabeçalho por fase: `## Fase Fn: título (x de y ✅)`; colunas `Tarefa | Descrição | Status | Impedimento`. Descrição = título da tarefa (até 90 caracteres).
- Status: ✅ `[x]`, ⏳ `[ ]`, 🔄 `[~]`, 🟡 parcial (`[ ]` com `Pendencia: PARCIAL`), ⛔ aguardando o "pode" do dono, `[>]` adiado, `[?]` decisão do dono.
- Impedimento (só tarefa não feita): vem do estado **real** do `depende-de` (tarefa ainda não `[x]`), do "pode" do dono e, como **nota secundária**, das linhas `Pendencia:`. Nota "aguarda X" com X já ✅ sai marcada como "possivelmente velha".
- Ao fim: situação geral (contagens e tarefas prontas para rodar), "O que precisa do dono" (decisões `[?]`, tarefas que esperam o "pode" e pendências com "PERGUNTA AO DONO" ou "Quem resolve: dono") e o aviso de que só o texto foi lido.

## Limites
- Não confere evidência, código nem teste: `[x]` é o que o plano diz. Para conferir, use `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano.md> status`, `portao` ou `checklist <fase>`.
- Plano fora do formato da `sg-plan-goal` (sem `## Fase ...` e tarefas `- [ ] **Id Título**`) sai com erro; para adequá-lo use a `sg-diagnostico`.
