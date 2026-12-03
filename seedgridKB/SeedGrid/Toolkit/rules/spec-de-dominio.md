---
description: "Spec primeiro: o domínio do produto (entidades, regras, fluxos, telas, permissões, correções e mudanças de tela) entra em docs/ai/spec/ antes do código; dúvida só fecha com a resposta registrada; decisão da IA se registra; deriva conferida ao fechar a feature."
---
# Spec primeiro, código depois

O produto tem uma **spec de domínio** em `docs/ai/spec/` (formato em [spec de domínio](../references/spec-de-dominio.md)). Com ela e com os testes de aceite, o AIDLC consegue refazer o produto na mesma linguagem sem ver o fonte. Escrever a spec depois do código só descreve o que a IA lembra, e sai incompleta; por isso a ordem é fixa.

**Quando vale:** produto que tem a pasta `docs/ai/spec/` (todo produto novo nasce com ela, pelo `sg-new-product`, **salvo se o dono respondeu "não" a "mantém spec viva?"**, chave `.seedgrid/spec.json`; o padrão é sim). Vale **em todo o ciclo**, back e front, e também depois de em produção: pedido de alteração, correção ou mudança de tela entra na spec antes do código. Produto antigo, sem a pasta: o `arquiteto` propõe criá-la ao planejar a próxima feature; até o dono aceitar, vale o fluxo anterior.

**O que a spec cobre:** só o domínio do produto. A funcionalidade das extensions fica na KB: a spec cita a extension pelo nome e não a descreve.

## As quatro regras

1. **Spec primeiro.** Para cada feature, **correção solicitada** e **mudança de tela**, a primeira coisa que o `arquiteto` entrega é o trecho da spec (entidade, fluxo, regra com critério dado/quando/então, tela, permissão), em `status: rascunho`. O dono revisa a spec, não o código. Com o "aprovado", o arquivo passa a `aprovada` e só então começa a implementação. Nenhuma correção e nenhuma mudança de tela fica só no código: a regra ou a tela alterada entra na spec **antes**, junto com uma decisão do tipo `correcao` ou `mudanca-de-tela`.
2. **Regra de fechamento.** Uma dúvida do dono só está resolvida quando a resposta entrou na spec ou no registro de decisões, **antes** de a implementação continuar. Quem recebe a resposta (o coordenador, na hora) roda `spec-decisao.mjs`, atualiza o trecho afetado e só depois devolve a resposta ao `arquiteto` ou delega. Resposta que ficou só no chat, no plano ou no handoff não conta como fechada. Dúvida ainda sem resposta fica registrada como decisão `aberta`.
3. **Decisão tomada sozinha também se registra.** Validação, mensagem de erro, ordenação, arredondamento, limite de tamanho: se a IA decidiu sem perguntar, registra a decisão com `origem: ia` e `revisada: false`, no ato, para o dono poder revisar. Esse é o lugar onde essas decisões deixam de sumir; o dono marca `revisada: true` (ou troca a decisão) quando revê.
4. **Deriva verificada.** Ao fechar cada feature (e em toda validação, `sg-validate-change`), rode `node .ai/skills/sg-validate-change/scripts/check-spec.mjs --fechamento`. Ele reprova regra sem critério, critério sem teste, teste que cita critério inexistente, entidade só no código ou só na spec, tela `implementada` sem página e dúvida aberta. Feature só é entregue com 0 problema(s). Ao escrever a spec, antes do código, use `--formato` (não olha o código).

## Quem faz o quê

| Quando | Papel | Faz |
| --- | --- | --- |
| Feature, correção ou mudança de tela pedida | `arquiteto` | Lê a spec existente, devolve as dúvidas, escreve o trecho de spec em rascunho e o plano. O plano só vai à implementação depois da spec aprovada |
| Resposta do dono | coordenador | Registra a decisão e atualiza a spec (regra 2) antes de seguir |
| Tela nova ou alterada | `ux-design` | O design cita a tela da spec (`id`); o que mudou vai para a spec, não só para o design |
| Implementação | `backend-java`, `backend-rust`, `frontend-*` | Implementam **o que a spec diz**. Divergência entre spec e o que o código precisa: param e devolvem a pergunta (não corrigem a spec calados). Cada critério vira um teste com o comentário `sg-spec: <id>` (veja `sg-validate-change`) |
| Teste | `qa` | Confere que há um teste por critério e que ele falha quando a regra é violada |
| Fim | `documentador` | Roda a verificação de deriva; não precisa mais descobrir as regras no código |

## Ao implementar

- Implemente **só** o que a spec aprovada descreve. Algo que o código precisa e a spec não diz é decisão: pergunte (regra 2) ou, se for detalhe, registre como decisão da IA (regra 3) **e** inclua a regra na spec.
- Ao concluir a entidade ou o fluxo, o arquivo passa a `implementada` na mesma mudança que traz o código e os testes.
- Não escreva segredo, token nem dado pessoal na spec.
