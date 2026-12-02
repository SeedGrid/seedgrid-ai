---
name: sg-validate-change
description: Valida uma mudança de código executando build, testes e verificações ligadas aos critérios de aceite, e registra evidências em um relatório. Use antes de declarar uma tarefa concluída ou após correções de revisão.
metadata:
  toolkit: seedgrid-ai
---

# Validar mudança

Comprove com evidências executadas que a mudança funciona; não declare sucesso sem verificar.

## Passos

1. **Critérios.** Liste os critérios de aceite. Se não existirem, derive-os do objetivo e informe isso.
2. **Comandos do projeto.** Descubra como compilar, testar e executar: consulte `.ai/local/` (se existir), README, scripts de build (`package.json`, `pom.xml`, `build.gradle`, `Makefile` etc.). Não invente comandos.
3. **Mapeamento.** Associe cada critério a uma verificação concreta (teste automatizado, comando, inspeção do comportamento).
4. **Execução.** Rode, nesta ordem quando aplicável: verificação de tipos/compilação, lint, testes afetados, suíte relevante, build. Exercite o comportamento alterado quando possível. Se o projeto tem `docs/ai/` e a mudança criou, renomeou ou mudou o status de algum documento lá, rode também o `--check` da skill `sg-docs-index` (índice geral `docs/ai/INDEX.md`): índice desatualizado reprova.
   Se a mudança traz migration de banco nova, rode também `node scripts/check-migrations.mjs <pasta-das-migrations> --new-since <ref-git>` (regra `BE-73`): reprova `DROP`, `RENAME`, `ALTER ... TYPE` e `NOT NULL` sem `DEFAULT`, salvo a marca `-- sg:contrair <motivo>` no script. Registre o resultado no relatório.
   Se o projeto tem `docs/ai/spec/` (spec de domínio), rode também `node .ai/skills/sg-validate-change/scripts/check-spec.mjs --fechamento` (deriva entre a spec e o produto: regra sem critério, critério sem teste, entidade só de um lado, tela sem página, dúvida aberta); reprova com a lista de problemas. Cada critério da spec tem de ter um teste com o comentário `sg-spec: <id do critério>` logo acima do método de teste; ao criar o teste de um critério, derive-o do dado/quando/então (veja `.ai/references/spec-de-dominio.md`, "Vínculo teste e regra"), usando os valores concretos do critério. Registre as linhas "NAO verificado" do script no relatório.
5. **Registro.** Preencha o modelo [assets/relatorio-validacao.md](assets/relatorio-validacao.md) com comandos, resultados e evidências resumidas.

## Regras

- Diferencie "passou", "falhou" e "não executado (motivo)". Nunca converta um "não executado" em "passou".
- Não execute ações que publiquem ou alterem serviços externos (deploy, envio de e-mail, pagamentos, push) sem autorização explícita.
- Se uma verificação falhar, devolva a evidência ao implementador em vez de corrigir por conta própria, salvo instrução contrária.
- Testes instáveis: repita uma vez e relate a instabilidade, sem ocultá-la.

## Saída

O relatório de validação preenchido, com conclusão "Aprovado", "Reprovado" ou "Aprovado com ressalvas".
