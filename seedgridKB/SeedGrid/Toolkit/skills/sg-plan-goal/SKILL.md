---
name: sg-plan-goal
description: Leva uma tarefa não trivial de um pedido solto até um plano de tarefas pronto para execução autônoma (por exemplo /goal), no formato fixo do toolkit - princípios, reconhecimento somente leitura, hipóteses provadas por testes, perguntas ao dono, contratos, tarefas com depende-de, escreve, aceite e evidência, bloco /goal por fase e execução em paralelo. Use para toda tarefa não trivial; o plano muda de tamanho, não de estrutura. Use também quando pedirem para criar, analisar ou revisar um plano (quem executa o método é o arquiteto).
metadata:
  toolkit: seedgrid-ai
---

# Do pedido ao plano pronto para o /goal

**Quem executa o método é o `arquiteto`** (o coordenador não monta o plano: aciona o `arquiteto`, repassa as perguntas dele ao dono e grava o arquivo). Método de 12 etapas, o mesmo para toda tarefa não trivial: **não há critério de "mudança grande"**. Uma tarefa pequena percorre as mesmas etapas com artefatos curtos (uma fase, poucas tarefas); o que muda é o tamanho do plano, não a estrutura. Cada etapa deixa um artefato. O plano e as tarefas ficam em `docs/ai/plans/` (veja `.ai/rules/documentos.md`); as decisões viram ADR com a skill `sg-adr`. Tarefa trivial (uma linha, correção óbvia) não precisa de plano: o coordenador faz direto. A `sg-plan-change` é a versão curta para tarefas pequenas e usa o mesmo formato de tarefa.

## Etapas

1. **Princípios e restrições do dono**, escritos no topo do plano: fonte da verdade, falhar fechado, o que é agnóstico, KB e documentação atualizadas ao fim de cada passo. Tudo abaixo respeita esses princípios.
2. **Reconhecimento somente leitura.** Leia o código e as migrations do próprio produto e a documentação; o contrato das extensions SeedGrid vem só da KB (`.ai/brain/`), e dúvida que a KB não responde vira demanda (HO-08), não leitura do fonte da extension; levante o "estado atual" e liste **hipóteses numeradas** (H1..Hn). Não altere nada em produção.
3. **Prove as hipóteses com testes reais** (banco real via Testcontainers, HTTP real): um "livro de regras" que descreve como o sistema funciona **hoje**. Isso acha o que a leitura de código não acha. Resultado inesperado é um **achado**, não um teste a consertar.
4. **Rodadas curtas de perguntas ao dono** (3 a 6 por vez), cada uma com a **sua recomendação** e uma decisão por pergunta. O dono responde, corrige ou diz que não entendeu (explique de novo). Cada decisão entra no plano na hora, com a data, **repetida em uma frase**. **Portão de decisões:** antes de liberar qualquer agente, varra o plano atrás de toda escolha que o executor teria de fazer sozinho (nome ou id novo, flag ou opção extra, rigor ou limiar, valor padrão, escopo, dependência nova, algo irreversível) e leve **todas** ao dono, cada uma como `P<plano>.F0.D<n>` com `Pergunta:` e `Recomendacao:`. A execução só começa com `controle.mjs <plano> portao` fechado (`[portao] fechado: 0 problema(s)`). Em produto com `docs/ai/spec/`, a resposta **também** vai, na mesma hora, para a spec e para o registro de decisões (`.ai/skills/sg-validate-change/scripts/spec-decisao.mjs`, regra `.ai/rules/spec-de-dominio.md`): dúvida só está fechada quando a resposta entrou lá, antes de a implementação seguir.
5. **Investigue antes de perguntar.** Tudo o que dá para verificar (código, documentação oficial, contagem de consumidores, spike descartável fora do projeto, trabalho longo delegado a um agente) você verifica. Só vão ao dono as dúvidas que são decisão dele.
6. **Limpezas sucessivas do plano.** Fica só o que está decidido; raciocínio e versões antigas vão para o arquivo (a decisão do dono não: ela já está no registro de decisões da spec e lá continua). Seções fixas: princípios, estado atual, decisões por módulo, contratos, testes e governança, ordem de execução, em aberto.
7. **Cruzamento entre módulos** depois de fechar cada um: tabela de conflitos X1..Xn, com proposta e decisão para cada.
8. **Contratos fechados antes de codar:** DTOs, códigos de erro estáveis, chaves de cache, campos novos e inventário do front (arquivo e linha).
9. **Divisão em tarefas.** Em produto com `docs/ai/spec/`, feature, correção solicitada e mudança de tela começam por uma tarefa "Escrever e aprovar o trecho da spec" (`escreve`: `docs/ai/spec/`), e as tarefas de código dependem dela; cada critério da spec vira um teste com `sg-spec: <id>` e a verificação de deriva (`check-spec.mjs --fechamento`) entra no aceite da fase. Fases com dependência explícita. Paralelo (trilhas por repositório, no máximo 4 agentes) só onde não há dependência e **nunca dois escrevendo no mesmo arquivo**; série onde há. Cada tarefa tem: passos em checklist, **critério de aceite**, testes unitários e de integração, e o repositório. Termine com uma fase de E2E e uma de publicação.
10. **Testes-guardiões.** O livro de regras vira guardião quando a regra é permanente (a expectativa se inverte no mesmo commit, citando a decisão). Convenção `*GuardianIT`/`*GuardianTest` com aviso no topo (BE-42). Liste os guardiões previstos por fase.
11. **Governança de execução.** Uma definição de pronto única (testes verdes, commit, registro no controle, documentação e KB). Use o `controle.mjs` desta skill (status, checklist, proximas); ele só lê o plano, então compare sempre com o **git real**; nunca confie só no arquivo. Commits iniciais separando o que era de terceiros do que é da sessão. Push e merge só com autorização do dono.
12. **Preparar o /goal.** O avaliador da condição **não lê arquivos**: a condição precisa exigir **evidência visível** na saída. Marque a tarefa como feita só com uma linha `Evidencia:`; use um verificador de checklist cuja saída entra na condição; defina limite de turnos; um comando `/goal` por fase; regras de retomada por limite de uso e de crédito.

## Modo "adequar plano"

Quando o plano **já existe** em outro formato (briefing, plano de produto em prosa), não replaneje do zero: use a skill `sg-diagnostico` (diagnóstico, esqueleto no formato ao lado do original e conferência com o `controle.mjs`). As decisões do dono que o plano já traz entram como `[x]` com a origem; o original fica intacto.

## Formato fixo do plano de tarefas

Copie [assets/plano-de-tarefas.md](assets/plano-de-tarefas.md) e preencha, **inclusive o `aidlc:` do cabeçalho com o `contentVersion` de `.ai/toolkit-lock.json`** (o `controle.mjs status` avisa se faltar). O formato é o mesmo em todo plano, porque o `controle.mjs` lê esse formato:

- **Identificador falante (planos novos):** `P<plano>.F<fase>.T<tarefa>` e, para decisão do dono, `P<plano>.F<fase>.D<n>`. Exemplos: `P24.F3b.T6` = plano 24, fase 3b, tarefa 6; `P111.F2.D1` = decisão 1 da fase 2; `F0` = plano inteiro (`P111.F0.D2`); fase final `P111.FIM.T1`. O dono não precisa perguntar "o que é a T3b.6": o número já diz o plano. Planos antigos mantêm `T3b.6`; ao citar, diga sempre plano, fase, tarefa e o título. **Toda** menção a fase ou tarefa leva o id completo e o título, mesmo repetida no mesmo parágrafo e mesmo que o plano tenha sido citado antes: certo "P152.F2.T1 (Corrigir o agendador do backup)", errado "a F2.T1" ou "falta a F3.T1". Vale também nas mensagens a outros agentes e nas listas de pendências.
- **Fases** (`## Fase N — nome`) com dependência explícita e aceite da fase.
- **Cada tarefa** é uma linha `- [ ] **P111.F1.T1 Título** (`depende-de`: P111.F0.T1, P111.F0.T2; `escreve`: caminhos)` seguida de `Aceite`, `Testes` e, ao concluir, `Evidencia`.
- `[ ]` vira `[x]` **somente** com a linha `  - Evidencia: <comando, teste ou hash>` embaixo. Sem evidência, a tarefa não está feita.
- **Linha `Custo:`** abaixo de `Evidencia:`, com o custo da tarefa (valor e por papel); é gerada com `node .ai/skills/sg-custo/scripts/custo.mjs <plano> tarefa <id> --curto` (skill `sg-custo`, explicada em `.ai/references/custo-por-fase.md`); tarefa sem uso marcado leva `Custo: sem uso marcado`. Ao fechar a fase, o bloco `**Custo da fase F<n>:**` (de `fase <n> --curto`) vai depois da última tarefa; na Fase FIM, `**Custo do plano:**` (de `resumo --curto`), com uma tarefa "rodar o custo do plano e regerar a planilha". **Cobrança:** a partir do `aidlc` 0.10.0 (comparação numérica no `X.Y.Z` inicial; o sufixo `-plt...` é ignorado) o `controle.mjs` reprova tarefa `[x]` com id `T<n>` sem `Custo:` (decisão `D<n>` nunca é cobrada), fase fechada sem `**Custo da fase F<n>`** e a FIM fechada sem `**Custo do plano`. Plano com `aidlc` menor, ou sem `aidlc` (só aviso), não é cobrado.
- **Três marcas de estado por tarefa de código (D17): `- Dev:`, `- Revisor:` e `- QA:`**, abaixo de `Aceite`/`Testes` e antes de `Evidencia:`. Cada uma é `[ ]` (não feita), `[~]` (em andamento), `- Dev: [x] <agente> <evidência>` (feita; o agente é o nome do subagente, ex.: `toolkit`) ou `n/a <motivo>` (tarefa que não é código, ex.: `n/a (só documentação do plano)`). A ordem é Dev, depois Revisor, depois QA. **Cobrança:** a partir do `aidlc` 0.10.0, ou em qualquer plano em que alguma tarefa já traga as linhas, o `controle.mjs` reprova (`checklist` e `fechamento`) tarefa `[x]` (decisão `D<n>` nunca é cobrada) sem as 3 marcas fechadas (`[x]` ou `n/a` com motivo) e com o **Revisor igual ao Dev** (o revisor tem de ser outro agente, conferido pelo nome registrado, sem diferenciar maiúsculas); `status` e `proximas` mostram em qual das 3 a tarefa aberta está parada. Só vale a linha no nível da tarefa (mesma indentação de `Evidencia:`), com o rótulo exato `Dev:`, `Revisor:`, `QA:`; subitem livre mais fundo (`    - revisor: aprovado`) ou linha fora do formato conta como ausente. **Limite conhecido:** a comparação Revisor = Dev é pelo nome registrado; alias do mesmo agente (ex.: `documentador` e `doc`) não é detectado. Plano antigo, sem `aidlc` 0.10.0 e sem nenhuma das linhas, continua passando. Planos já abertos recebem as linhas por `node .ai/skills/sg-plan-goal/scripts/migrar-marcas.mjs --work <pasta do work> [--dry-run]` (varre os planos `em-andamento` e `proposto`; tarefa `[x]` ganha `n/a (anterior à D17)`, as demais `[ ]`; idempotente; rode primeiro com `--dry-run`).
- **`depende-de` e `escreve` são obrigatórios**: sem eles o executor não pode provar o que roda em paralelo. `escreve` lista os arquivos, pastas ou módulos que a tarefa grava.
- **Um bloco `/goal` por fase** e **um `/goal` do plano inteiro** (seção "Goal do plano inteiro" do template), com limite de turnos e condição que exige evidência visível na saída (etapa 12).
- **Decisão do dono: todas as decisões do dono saem **antes** de a execução começar.** O planejamento (etapa 4) fecha tudo na Fase 0 (`P<plano>.F0.D<n>`, `[x]` com `Evidencia:` com a resposta e a data) e o `controle.mjs <plano> portao` precisa estar fechado; com o portão aberto, `proximas` não libera nenhuma tarefa. Só é decisão do dono o que é produto, custo, dependência nova ou irreversível; dúvida técnica se resolve com teste ou spike. **Dúvida que o planejamento não podia prever** (surge no meio da execução) é dúvida nova: o executor não decide; marca a tarefa `[?]` com `Pergunta:` e `Recomendacao:`, segue com tudo que não depende dela e **pergunta todas no fim**. Só se a dúvida **parar tudo** (nada mais avança, nem back, nem front, nem documentação) ele pergunta **na hora**. Dúvida que dava para prever e ficou para depois é falha de planejamento.
- **Uma definição de pronto única** no topo do plano.

## Plano de varredura de componentes (resolver ou verificar algo em TODOS, sem esquecer nenhum)

Quando o plano precisa resolver ou verificar algo em **todos** os componentes SeedGrid (React e Flutter) e sempre sobra um ou outro, não confie na lembrança de quem executa: o plano leva uma **tabela com uma linha por componente**, copiada do modelo [assets/plano-varredura.md](assets/plano-varredura.md). O mesmo modelo serve para extensions ou telas: troque só a fonte da lista.

- **A lista vem de uma fonte única e atual, não é digitada.** O `scripts/varredura-componentes.mjs` lê o repositório de código (`--plataforma <raiz do seedgrid-platform>`, ou a variável `SEEDGRID_PLATFORM_DIR`), então componente novo aparece sozinho. Duas fontes, as que já existem: `paridade` (padrão: `front/seedgrid-fe-flutter/docs/paridade.json`, todos os componentes públicos do pacote React e o estado de cada um no Flutter) e `showcase` (as páginas de componente dos dois showcases: pastas `sg-*` do React e `sg_*_page.dart` do Flutter). Escolha pela natureza da checagem; não invente uma terceira lista.
- **Colunas:** `Componente` | `React` | `Flutter` (`sim` ou `nao`: o componente existe na plataforma) | `Feito React` | `Feito Flutter` (`[ ]`, `[~]`, `[x]` ou `n/a` quando não existe naquela plataforma) | `Quem conferiu` | `Evidencia` (curta: comando ou hash). Todo `[x]` exige as duas últimas preenchidas.
- **Critério de "feito" = o verificador concordou.** O plano nomeia o **verificador do assunto** (script ou teste que mede a checagem em todos os componentes e sai 1 se divergir). O componente só vira `[x]` na plataforma quando ele passa para esse componente; marcar à mão sem rodar o verificador não vale.
- **Comandos do `varredura-componentes.mjs`:** `gerar` imprime o bloco da tabela; `atualizar <plano>` acrescenta as linhas dos componentes novos sem tocar nas já marcadas; `conferir <plano> [--completa]` **percorre a lista inteira** e sai 1 se algum componente da fonte não tem linha, se há linha que não é componente da fonte, se um `[x]` não tem quem conferiu e evidência, ou, com `--completa`, se sobrou marca aberta.
- **No `/goal` do plano:** inclua `varredura-componentes.mjs conferir <plano> --completa` e o comando do verificador do assunto, os dois com 0 problema(s) e a saída visível. O bloco da tabela fica entre `<!-- varredura:<nome>:inicio -->` e `<!-- varredura:<nome>:fim -->`; o `controle.mjs <plano> varredura` confere só as regras da tabela (qualquer lista).

## Execução em paralelo

Ao começar uma fase, monte o grafo das tarefas e **lance em paralelo tudo o que não depende de tarefa aberta**, em vez de seguir a ordem do documento. O comando `proximas` do `controle.mjs` faz essa conta:

- no máximo **4 agentes** ao mesmo tempo (limite de subagentes e de custo);
- **nunca dois escrevendo no mesmo caminho**: tarefas com `escreve` em comum esperam;
- **mais de 4 só em worktrees**: cada agente além do quarto roda no próprio worktree e branch, e os merges voltam **em série** para a branch do plano; o teto acima de 4 é definido no plano da fase;
- **ao fazer o merge, apague a branch (local e remota), remova o worktree e o diretório** criado; worktree com mudança não mergeada não some sozinho: reporte e pergunte ao dono (`sg-branch-status` lista os sem dono).

## Controle do plano

`node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano.md> <comando>`:

- `status`: progresso por fase.
- `checklist <fase> [--completa [--exceto-decisoes]]`: toda tarefa `[x]` precisa de `Evidencia:`; com `--completa`, falha se sobrou tarefa aberta; com `--exceto-decisoes`, tarefa aberta que depende (direta ou indiretamente) de uma `[?]` não conta, porque está esperando o dono. É a saída que entra na condição do `/goal`.
- `portao`: **portão de decisões.** Sai 1 enquanto houver decisão da **Fase 0** aberta (tarefa `.D<n>` ou `[?]` que não esteja `[x]`) ou decisão `[x]` sem `Evidencia:`. Roda antes de qualquer execução e abre o `/goal`; `proximas` não libera ninguém com o portão aberto (`--sem-portao` só para consultar) e avisa **parada total** quando só restam tarefas esperando uma dúvida do dono.
- `pendencias`: lista as perguntas ao dono (cada tarefa `[?]` com `Pergunta:` e `Recomendacao:`) e as tarefas que ela bloqueia; sai 0. Entra na condição do goal geral, para a lista aparecer na saída.
- `varredura [--completa]`: confere as regras das tabelas de varredura do plano (seção "Plano de varredura de componentes"): item repetido, `Feito` inválido, `[x]` sem `Quem conferiu` e `Evidencia` e, com `--completa`, marca ainda aberta. A cobertura da lista (nenhum componente faltando) é do `varredura-componentes.mjs conferir`.
- `proximas [--max 4] [--json]`: o que pode rodar em paralelo agora, o que espera (conflito de escrita, acima do limite) e o que está bloqueado.

O script só lê o plano; compare sempre com o git real (commits, testes), nunca confie só no arquivo.

## Formato obrigatório de todo plano

Todo plano nasce no formato de `assets/plano-de-tarefas.md` (plano que percorre componentes, extensions ou telas usa também `assets/plano-varredura.md`). Não escreva plano fora dele. O que o formato exige, na ordem em que aparece:

1. **Cabeçalho com `origem`** (quem pediu, quando, por quê) e, **no mesmo quadro do topo, logo abaixo de `origem`, o campo `goal` com o `/goal` do plano inteiro**, com a regra de decisão e a regra de pendência.
2. **Ferramentas:** antes de planejar as tarefas, consulte o índice (`Toolkit/references/indice-de-ferramentas.md`) e preencha a tabela "Ferramentas". Ferramenta que não existe vira a **primeira tarefa** ("Criar a ferramenta X", com o que faz, entrada, saída, código de saída e teste) e entra no índice no mesmo commit. Não crie script sem olhar o índice.
3. **Ordem de execução: série e paralelo (Gantt):** tabela de ondas com tarefas, modo, agentes, dependência e caminhos de escrita. O que é paralelo é executado com agentes em paralelo (até 4, sem dois escrevendo no mesmo caminho); o que é série espera. A divisão depende de cada plano e é decidida na hora de escrever, não na hora de executar.
4. **Varredura e checklist por tarefa** quando o plano é transversal (percorre todos os componentes, extensions ou telas): uma linha por item da fonte única do código, e **cada tarefa repete no corpo o checklist do que conferir em cada item**, para ninguém fazer alguns itens e esquecer outros.
5. **Fase FIM — Conferência e fechamento:** (a) conferir todos os checklists; o que foi pulado volta ao ciclo; (b) repassar as pendências ao dono, em tabela com **motivo** e **quem resolve**; (c) fechar. No fim ficam abertos só os itens com `Pendencia:` (motivo e responsável); todos os outros já estão resolvidos.

Todo item não terminado tem `Pendencia:` com Motivo, Quem resolve e Desde. Item aberto sem `Pendencia:` é item esquecido e volta ao ciclo.

**Como o goal corre:** vai até o fim sem parar entre fases ou lotes para perguntar (o portão de decisões fecha antes as dúvidas previsíveis; as que surgirem na execução vêm no fim, na FIM.T2, ou na hora se pararem tudo); **durante o plano só commit, push só no fim e só com o "pode" do dono** (as KBs e o work já são autorizados); revisão do dono não trava a fase seguinte; onda paralela roda com agentes em paralelo.

## Regras que nasceram de erros

- **Afirmação sobre comportamento = teste, não só leitura.** Uma conclusão tirada da documentação de um framework estava errada; um spike mostrou o contrário.
- **Nunca `git add -A` em diretório compartilhado:** varreu arquivos de outra sessão. Adicione arquivo por arquivo, ou trabalhe em um worktree próprio.
- **Nunca `taskkill` geral nem porta padrão de teste:** mate só o PID do teste e aponte o cliente HTTP para a porta do app.
- **Decisão registrada invertida** só apareceu quando o dono releu. Por isso a decisão é repetida em uma frase ao registrar.

## Saída

Plano (etapas 1 a 8), tarefas (etapas 9 a 12) e a lista das ADRs a registrar (`sg-adr`). Pare e peça aprovação do dono antes de iniciar a execução, **com todas as decisões já respondidas** (`portao` fechado).
