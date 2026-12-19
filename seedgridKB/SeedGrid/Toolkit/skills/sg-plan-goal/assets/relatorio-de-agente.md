---
description: "Relatório padrão que todo agente (dev, revisor, qa) devolve ao coordenador; o documentador o repassa ao `controle.mjs marcar --relatorio`."
---
# Relatório de agente

Todo agente que o coordenador aciona para uma tarefa de plano devolve **este relatório**, uma tarefa por relatório, e cola-o no fim da resposta. O coordenador o repassa ao `documentador`, que roda `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> marcar --relatorio <arquivo>` (o agente de código nunca edita o plano). As quatro primeiras linhas são lidas pelo script: mantenha o rótulo exato.

```markdown
## Relatório de agente

- Tarefa: P<plano>.F<fase>.T<tarefa>
- Papel: dev | revisor | qa
- Agente: <nome do subagente, ex.: toolkit, revisor, qa>
- Veredito: aprovado | com ressalva | reprovado

### Comandos e saídas

- `<comando exato>` -> <saída colada: contagem, código de saída ou trecho que prova>
- `<outro comando>` -> <saída>

### Arquivos alterados

- <caminho> (<o que mudou>)

### Pendências e observações

- <o que ficou por fazer, quem resolve; ou "nenhuma">
```

Regras:

- **Uma linha por comando**, no formato `` `comando` -> saída ``: o comando entre crases, o separador `->` e a saída colada (não resumida em "passou"). Pode haver várias linhas.
- **Veredito:** só `aprovado`, exato e sem texto depois, grava a marca. `aprovado com ressalva`, `com ressalva` e `reprovado` voltam ao dev (o `marcar --relatorio` recusa).
- **Dev:** Comandos e saídas = o teste vermelho antes e o verde depois, com a contagem. **Revisor:** os achados e a conferência do diff (ao menos um comando, ex.: `git diff --stat`). **QA:** os testes rodados e as contagens; o `marcar qa` exige que **todo** comando exista (script do `package.json`, linha `Evidencia:` de outra tarefa ou caminho do `escreve` da tarefa), que tenha mais de uma palavra, e recusa evidência sem comando e saída. **Isso é trava anti-esquecimento, não prova de que o comando rodou.**
- **Revisor é outro agente que não o dev** (o `controle.mjs` confere o nome); QA só depois do revisor; a ordem é Dev, Revisor, QA.
- Não inclua credencial, token ou senha no relatório.
