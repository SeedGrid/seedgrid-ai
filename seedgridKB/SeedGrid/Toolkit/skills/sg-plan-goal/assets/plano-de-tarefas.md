---
numero: 0
sessoes-coordenacao: []   # preenchido sozinho pela trava de sessão (uma sessão de coordenação por plano); não preencha à mão
aidlc: 0.0.0   # contentVersion de .ai/toolkit-lock.json (regra documentos)
titulo: "<assunto, uma frase>"
status: proposto
data: AAAA-MM-DD
autor: "<quem escreveu>"
modulos: []
adrs: []
origem: "<quem pediu, quando e por quê; citação curta do pedido>"
goal: |
  /goal Plano completo de <caminho do plano>: primeiro rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> portao` e mostre `[portao] fechado: 0 problema(s)` (se estiver aberto, pare e pergunte ao dono todas as decisões, cada uma com a sua recomendação; nada executa antes); depois, para cada fase, rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> checklist <fase> --completa --exceto-decisoes` e mostre cada saída com 0 problema(s); depois rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> varredura --completa --exceto-decisoes` (se o plano tem varredura) e a conferência final da Fase FIM, e mostre as saídas com 0 problema(s). Itens com `Pendencia:` (motivo e quem resolve) são repassados ao dono e não contam como problema. Não pare entre fases nem lotes para perguntar: o portão já fechou as decisões. Se aparecer uma escolha que o plano não previa, pare só aquela trilha, avise o dono na hora e registre a falha de planejamento. Durante o plano só commit; push só no fim e só com o "pode" do dono. Máximo de <N> turnos. A condição só vale com essas saídas visíveis.
---

# Tarefas: <assunto>

**Identificador (número falante):** `P<plano>.F<fase>.T<tarefa>` para tarefa e `P<plano>.F<fase>.D<n>` para decisão do dono. Exemplos: `P111.F2.T3` (plano 111, fase 2, tarefa 3), `P24.F3b.T6`, `P111.F2.D1`; `F0` vale para o plano inteiro (`P111.F0.T1`, `P111.F0.D2`). Ao falar com o dono, cite plano, fase, tarefa **e o título**.

Legenda: `[ ]` aberta · `[~]` em andamento · `[x]` feita (só com linha `Evidencia:`) · `[>]` adiada · `[?]` decisão do dono · `n/a` não se aplica.

## Goal do plano (o /goal está no campo goal do cabeçalho, logo abaixo de origem)

Ordem das fases, série e paralelo vêm da seção "Ordem de execução" abaixo: **o que é paralelo vira agentes em paralelo (até 4, nunca dois escrevendo no mesmo caminho); o que é série espera**. Se o limite de turnos acabar, rode de novo: o `controle.mjs` retoma de onde parou.

**Regra de decisão:** Todas as decisões do dono saem **antes** de a execução começar. Toda escolha que o executor teria de fazer (produto, custo, dependência nova, algo irreversível, nome ou id novo, flag extra, rigor, padrão) vira uma tarefa `P<plano>.F0.D<n>` com `Pergunta:` e `Recomendacao:`, e o plano só executa com `controle.mjs <plano> portao` fechado. Dúvida que o planejamento não podia prever (surge no meio) é dúvida nova: **não decida sozinho**; marque a tarefa `[?]` com `Pergunta:` e `Recomendacao:`, siga com o que não depende dela e **pergunte todas no fim**; se ela parar tudo (nem back, nem front, nem documentação avançam), **pergunte na hora**. Dúvida que dava para prever e ficou para depois é falha de planejamento.

**Regra de pendência:** tarefa ou item que não terminou ganha `Pendencia:` com **Motivo**, **Quem resolve** e **Desde**. Sem `Pendencia:`, o item não terminou por esquecimento e **volta ao ciclo** na conferência final.

**Sessão de coordenação:** uma só sessão de coordenação por plano (mais uma sessão "geral" para perguntas transversais e planos novos). O campo `sessoes-coordenacao` do cabeçalho é **preenchido sozinho** (o primeiro subagente marcado `P<n>.` ou a primeira escrita no plano registra a sessão); toda `description` de subagente começa com `P<n>.F<f>.T<t>`. A regra completa, a trava e o que vale no Codex estão no passo 7e de `.ai/rules/coordenacao.md`.

(O `/goal` do plano inteiro está **no quadro do topo, no campo `goal` logo abaixo de `origem`**.)

## Princípios e restrições do dono

- <fonte da verdade, falhar fechado, o que é agnóstico, KB e documentação atualizadas ao fim de cada passo>

## Definição de pronto (vale para toda tarefa)

Testes verdes, commit, as 3 marcas `Dev:`, `Revisor:` e `QA:` fechadas (`[x] <agente> <evidência>` ou `n/a <motivo>`; o revisor é outro agente que não o dev; o `controle.mjs` cobra com `aidlc` 0.10.0 ou maior; o `documentador` grava cada marca com `controle.mjs <plano> marcar`, e a fila de cada papel é `controle.mjs <plano> fila`), linha `Evidencia:` preenchida, linha `Custo:` preenchida (com `aidlc` 0.10.0 ou maior o `controle.mjs` cobra; `Custo: sem uso marcado` é aceito), documentação e KB atualizadas, checklist da tarefa todo `[x]` (ou `n/a` com motivo). **Durante o plano só commit.** Push e merge só no fim e só com autorização do dono (exceção já autorizada: as KBs e o work).

## Como o goal corre (vale para o plano inteiro)

- **Vá até o fim.** Não pare ao terminar uma fase, um lote ou um grupo para perguntar nem para pedir revisão: siga para o próximo item possível.
- **Pergunta ao dono** vira tarefa `P<n>.F0.D<k>` na Fase 0 com `Pergunta:` e `Recomendacao:`, e é respondida **antes** da execução (`controle.mjs <plano> portao` fechado). As previsíveis saem antes; as que só aparecem durante a execução são entregues no fim, numa lista só (ou na hora, se pararem tudo).
- **Revisão do dono** (visual ou de conteúdo) não trava a fase seguinte: o que ele apontar volta como correção.
- **Commit a cada tarefa, push só no fim.** O push de repositório que publica algo (npm, showcase, Maven) exige o "pode" do dono; sem ele, a tarefa de publicação fica com `Pendencia:` (Quem resolve: dono).
- **Agentes em paralelo** sempre que a onda for paralela e os `escreve` não se cruzarem.

## Ferramentas (consultar o índice antes de criar)

O índice é `Toolkit/references/indice-de-ferramentas.md` (no produto: `.ai/references/indice-de-ferramentas.md`). **Preencha esta tabela antes de planejar as tarefas**: para cada ferramenta que o plano usa, diga se já existe no índice. Se não existe, a primeira tarefa da Fase 1 é criá-la, **com as definições** (o que faz, entrada, saída, código de saída, teste) e a linha no índice.

| Ferramenta | Para quê neste plano | No índice? | Onde está / tarefa que cria |
|---|---|---|---|
| `controle.mjs` | status, checklist, proximas, varredura | sim | `.ai/skills/sg-plan-goal/scripts/controle.mjs` |
| <ferramenta nova> | <o que mede ou gera> | não | P000.F1.T1 |

## Ordem de execução: série e paralelo (Gantt)

O plano já nasce com o que é série e o que é paralelo. Cada onda só começa quando a anterior termina. Dentro de uma onda **paralela**, o executor lança um agente por tarefa (até 4); em **série**, uma por vez, na ordem. O `controle.mjs <plano> proximas` confere: tarefas abertas com `depende-de` feito e sem `escreve` em comum.

| Onda | Tarefas | Modo | Agentes | Depende de | Escreve (sem sobreposição) |
|---|---|---|---|---|---|
| 1 | P000.F1.T1 | série | 1 | nada | scripts/ |
| 2 | P000.F1.T2, P000.F1.T3 | paralelo | 2 | onda 1 | docs/a/, docs/b/ |
| 3 | P000.F2.T1 | série | 1 | onda 2 | src/outro/ |
| FIM | P000.FIM.T1 a P000.FIM.T3 | série | 1 | todas | este plano |

## Varredura (obrigatória quando o plano percorre componentes, extensions ou telas)

Tudo que é transversal nasce com **uma linha por item**, para não haver como esquecer um. Veja o modelo `plano-varredura.md` (tabela gerada por `varredura-componentes.mjs` a partir da fonte única do código). Cada coluna da tabela é um item do **checklist por tarefa**.

## Checklist por tarefa (o que conferir em cada item)

Cada tarefa que percorre os itens da varredura carrega, no próprio corpo, a lista do que conferir em **cada** item, e o item só vira `[x]` com todos os pontos verdadeiros. A tarefa repete a lista (não remete a outra seção) para o executor ver sem procurar.

- [ ] ponto 1: <o que conferir, verificável>
- [ ] ponto 2: <...>

## Fase 1 — <nome>

Aceite da fase: <condição verificável>.

```
/goal Fase 1 de <caminho do plano>: rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> checklist 1 --completa` e mostre a saída com 0 problema(s). Não pare entre fases para perguntar: o portão já fechou as decisões previsíveis. Dúvida nova que surgir na execução vira tarefa `[?]` com `Pergunta:` e `Recomendacao:`; siga com o que não depende dela e entregue todas no fim; só se ela parar tudo (nem back, nem front, nem documentação avançam) pergunte na hora. Durante o plano só commit; push só no fim e só com o "pode" do dono. Máximo de 20 turnos. A condição só vale com essa saída visível.
```

- [ ] **P000.F1.T1 <Título curto>** (`depende-de`: nada; `escreve`: src/exemplo/, tests/exemplo.test.ts)
  - Modo: série (onda 1)
  - Passos: <checklist curto>
  - Checklist por item: [ ] ponto 1 · [ ] ponto 2 (para tarefa que percorre a varredura)
  - Aceite: <critério observável>
  - Testes: <unitários e de integração>
  - Dev: [ ]   <ao concluir: [x] <agente> <o que fez e o teste>; tarefa que não é código: n/a <motivo>>
  - Revisor: [ ]   <[x] <agente diferente do Dev> <parecer>; n/a <motivo>>
  - QA: [ ]   <[x] <agente> <comandos e contagens>; n/a <motivo>>
  - Evidencia: <comando, teste ou hash; preencha só ao marcar [x]>
  - Custo: <ao marcar [x], cole a linha de `node .ai/skills/sg-custo/scripts/custo.mjs <plano> tarefa <id> --curto`, ex.: US$ 0,42 · front-componentes US$ 0,30 · documentador US$ 0,12; sem uso marcado: `Custo: sem uso marcado`>
  - Custo-de: <só em bump em cascata: o módulo de origem que paga o custo, ex.: seedgrid-quarkus-ext-audit; apague a linha nas demais tarefas>
  - Pendencia: <só se não terminou. Motivo: ...; Quem resolve: ...; Desde: AAAA-MM-DD>

- [ ] **P000.F1.T2 <Título curto>** (`depende-de`: P000.F1.T1; `escreve`: docs/)
  - Modo: paralelo (onda 2)
  - Aceite: <critério observável>
  - Dev: [ ]
  - Revisor: [ ]
  - QA: [ ]
  - Evidencia: <preencha só ao marcar [x]>
  - Custo: <preencha só ao marcar [x]>

**Custo da fase F1:** <ao fechar a fase, cole o bloco de `custo.mjs <plano> fase 1 --curto`: valor total (tarefas · coordenação), `- Por papel:`, `- Coordenação:`, `- Detalhe:` com o relatório em `docs/ai/custos/` e a planilha>

## Fase 2 — <nome>

- [ ] **P000.F2.T1 <Título curto>** (`depende-de`: P000.F1.T1, P000.F1.T2; `escreve`: src/outro/)
  - Modo: série (onda 3)
  - Aceite: <critério observável>
  - Dev: [ ]
  - Revisor: [ ]
  - QA: [ ]
  - Evidencia: <preencha só ao marcar [x]>
  - Custo: <preencha só ao marcar [x]>

**Custo da fase F2:** <ao fechar a fase, cole o bloco de `custo.mjs <plano> fase 2 --curto`>

## Fase FIM — Conferência e fechamento

Aceite da fase: todos os checklists conferidos; só ficam abertos itens com `Pendencia:` (motivo e quem resolve); o resto está `[x]` ou `n/a`.

- [ ] **P000.FIM.T1 Conferir todos os checklists** (`depende-de`: P000.F1.T1, P000.F1.T2, P000.F2.T1; `escreve`: este plano)
  - Rodar `controle.mjs <plano> checklist <fase> --completa` em **todas** as fases e `varredura --completa` na varredura; ler cada tarefa e cada linha da varredura.
  - Item `[ ]` ou `[~]` **sem** `Pendencia:` foi pulado: **volta ao ciclo** (reabrir a tarefa, executar, conferir de novo). Repetir até não restar item pulado.
  - Item `[x]` sem `Evidencia:` ou sem "Quem conferiu" volta para `[ ]`.
  - Aceite: nenhuma tarefa nem linha da varredura em `[ ]`/`[~]` sem `Pendencia:`; as saídas dos comandos coladas na evidência.
  - Dev: n/a (conferência do plano, sem código)
  - Revisor: n/a (conferência do plano, sem código)
  - QA: n/a (conferência do plano, sem código)
  - Evidencia: <preencha só ao marcar [x]>
  - Custo: <preencha só ao marcar [x]>

- [ ] **P000.FIM.T2 Repassar as pendências ao dono** (`depende-de`: P000.FIM.T1; `escreve`: este plano)
  - Listar, em tabela (Item | Motivo da pendência | Quem resolve | O que destrava), tudo que ficou com `Pendencia:`, mais as perguntas `[?]` (`controle.mjs <plano> pendencias`). Entregar ao dono no chat.
  - Aceite: tabela entregue; cada pendência tem motivo e responsável; nada pendente sem constar.
  - Dev: n/a (conferência do plano, sem código)
  - Revisor: n/a (conferência do plano, sem código)
  - QA: n/a (conferência do plano, sem código)
  - Evidencia: <preencha só ao marcar [x]>
  - Custo: <preencha só ao marcar [x]>

- [ ] **P000.FIM.T3 Fechar o plano (e rodar o custo do plano)** (`depende-de`: P000.FIM.T2; `escreve`: este plano)
  - Com tudo resolvido: `status: concluido`, `fechado-por` preenchido, plano arquivado, índice regerado. Com pendências do dono: o plano fica `em-andamento` **só com os itens pendentes abertos** (todo o resto resolvido) ou, por decisão do dono, as pendências vão para plano novo (`[>]` com o destino).
  - Antes de fechar: rodar o custo do plano (`node .ai/skills/sg-custo/scripts/custo.mjs <plano> resumo --curto`), colar o bloco em `**Custo do plano:**` no fim desta fase e regerar a planilha `docs/ai/custos/resumo-custos.xlsx` (`seedgrid-ai custo consolidar`).
  - Aceite: `status` coerente com a situação; `INDEX.md` conferido; `**Custo do plano:**` preenchido.
  - Dev: n/a (conferência do plano, sem código)
  - Revisor: n/a (conferência do plano, sem código)
  - QA: n/a (conferência do plano, sem código)
  - Evidencia: <preencha só ao marcar [x]>
  - Custo: <preencha só ao marcar [x]>

**Custo do plano:** <ao fechar o plano, cole o bloco de `custo.mjs <plano> resumo --curto`>

## Como o executor usa este plano

- **Retomar pelo plano, não pela memória:** ler este arquivo, achar a primeira tarefa `[ ]`/`[~]` da onda em curso, rodar o verificador do assunto para ver o estado real, só então editar.
- `controle.mjs <plano> proximas` lista o que pode rodar **em paralelo agora**: tarefas abertas com todo `depende-de` feito e sem caminho de `escreve` em comum, até 4 por vez. Em onda paralela, **lance um agente por tarefa**; em onda série, uma por vez.
- Tarefa sem `escreve` declarado não prova paralelismo: declare os arquivos ou módulos que ela grava.
- **Uma tarefa por módulo de código:** tarefa que escreve em mais de um módulo de código é quebrada, uma por módulo. Exceção: bump em cascata, que fica numa tarefa só com a linha `- Custo-de: <módulo de origem>` abaixo do cabeçalho. O `controle.mjs` avisa (sem reprovar) da tarefa aberta com dois ou mais módulos de código e sem `Custo-de:`.
- Acima de 4 agentes, só em worktrees próprios (um por agente), com merge em série; ao terminar, apague a branch e remova o worktree **e o diretório**.
- **Não inventar:** dado de um item vem do código ou do manifesto, não da memória; sem achar, anotar "não encontrado" na evidência e deixar `[ ]` com `Pendencia:`.
- **Parar e perguntar** (não decidir sozinho): decisão do dono que o plano não podia prever (`[?]`; vai no fim, ou na hora se parar tudo), divergência que parece bug, mudança irreversível.
