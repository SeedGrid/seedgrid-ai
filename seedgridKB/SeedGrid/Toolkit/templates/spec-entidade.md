---
description: "Modelo de arquivo de entidade da spec de domínio (docs/ai/spec/entidade-<id>.md): copie, preencha e rode o check-spec. Formato completo em references/spec-de-dominio.md."
---
# Modelo: entidade da spec

Copie o bloco abaixo para `docs/ai/spec/entidade-<id>.md` e troque os valores. Todo `D-xxxx` vem de `spec-decisao.mjs`. Formato e regras em [spec de domínio](../references/spec-de-dominio.md).

```yaml
---
tipo: entidade
id: exemplo
nome: Exemplo
descricao: "Uma frase: o que a entidade é."
status: rascunho
aidlc: 0.0.0
classe: Exemplo
campos:
  - nome: nome
    tipo: texto
    obrigatorio: true
    tamanho-max: 100
api:
  base: /api/exemplos
  operacoes: [listar, obter, criar, atualizar, excluir]
permissoes:
  - codigo: EXEMPLO_READ
    descricao: "Consultar exemplos"
regras:
  - id: EXEMPLO-R1
    descricao: "Frase afirmativa da regra."
    decisao: D-0001
    criterios:
      - id: EXEMPLO-R1-C1
        dado: "valor concreto"
        quando: "ação concreta"
        entao: "resultado observável"
        http: 422
        erro: EXEMPLO_INVALIDO
telas: []
---
```
