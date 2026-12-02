---
name: sg-auditar-produto
description: Varre o produto contra as regras do AIDLC que têm check e explica cada achado (significado, exemplo do erro, como corrigir e a nota da KB), sem alterar nada. Use quando pedirem para "auditar o produto", "ver o que mudou no AIDLC", "o que significa a regra FE-46" ou "por que o seedgrid-ai update acusou isso", e para conferir uma regra depois de corrigi-la.
metadata:
  toolkit: seedgrid-ai
---

# Auditar o produto contra as regras do AIDLC

Só leitura: a skill **roda a varredura e explica**; ela não corrige código, não sobe versão e não cria plano. Quem cria o plano de correção é o `seedgrid-ai update` (arquivo `docs/ai/plans/P<n>-AAAA-MM-DD-correcao-aidlc-<versão>.md`); quem corrige são as tarefas desse plano.

A fonte é o registro `.ai/skills/sg-diagnostico/data/regras-por-versao.json`: cada regra tem a versão do AIDLC em que passou a ser cobrada do produto, o `significado`, um exemplo do erro, como corrigir, a nota da KB e o check (ou como conferir à mão, quando não há check).

## Rodar a varredura sob demanda

```
node .ai/skills/sg-diagnostico/scripts/varredura.mjs --dir . [--de <versão>] [--ate <versão>] [--regra FE-43,FE-46] [--json]
```

- Sem `--de`/`--ate`, roda **todas** as regras com check. Para ver só o que é novo desde a instalação do produto, use `--de <contentVersion antigo>` (o antigo está no plano de correção, no campo `origem`).
- Sai com 0 sem violações e com 1 com violações. `--json` devolve uma entrada por regra (quantidade, arquivos, achados).
- Regra sem check aparece como "Conferir à mão" com o que olhar; nunca conta como violação.
- Violação que a equipe decidiu aceitar: `.ai/local/auditoria-baseline.json`, `{ "aceitas": ["FE-43|frontend/app/x/page.tsx"] }` (o `.ai/local/` o toolkit nunca sobrescreve). Ela deixa de contar na tabela e no plano.

## Explicar o que cada coisa significa

Quando o usuário perguntar "o que é isso?", **explique a partir do registro, nunca de memória**:

1. `node .ai/skills/sg-diagnostico/scripts/varredura.mjs --listar` mostra todas as regras, a versão e se têm check.
2. `node .ai/skills/sg-diagnostico/scripts/varredura.mjs --explicar <id>` (por exemplo `FE-46`) imprime o significado, o exemplo do erro, como corrigir e a **nota da KB**.
3. Leia a nota indicada (no produto: `.ai/rules/...` para as regras do toolkit, `.ai/brain/SeedGrid/...` para a KB de componentes) e cite o trecho que fundamenta a regra.
4. Para um achado concreto, abra o arquivo apontado pela varredura, mostre a linha e diga qual é a correção. Não aplique: se o usuário quiser corrigir, é tarefa do plano (ou peça a correção como uma mudança normal, com o fluxo de sempre).

## Regras para quem corrige o AIDLC

Toda regra nova do AIDLC entra **junto com**: (a) uma entrada em `regras-por-versao.json` com `versao`, `significado`, `exemplo`, `correcao` e `nota` existente na KB; (b) um check com teste e controle negativo (`tests/varredura.test.ts` exige um caso ruim e um bom por regra do check), ou `conferirAMao` dizendo o que olhar. Sem isso o `update` não enxerga o problema nos produtos já gerados.
