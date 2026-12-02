---
description: "Modelo de arquivo de fluxo da spec de domínio (docs/ai/spec/fluxo-<id>.md): atores, passos, endpoints e regras com critério de aceite. Formato completo em references/spec-de-dominio.md."
---
# Modelo: fluxo da spec

Copie o bloco abaixo para `docs/ai/spec/fluxo-<id>.md`. Formato e regras em [spec de domínio](../references/spec-de-dominio.md).

```yaml
---
tipo: fluxo
id: exemplo
nome: Nome do fluxo
descricao: "O que o fluxo faz e para quem."
status: rascunho
aidlc: 0.0.0
atores: [usuario]
passos:
  - ordem: 1
    ator: usuario
    acao: "o que o ator faz"
    resultado: "o que o produto faz"
regras:
  - id: EXEMPLO-R1
    descricao: "Frase afirmativa da regra."
    decisao: D-0001
    criterios:
      - id: EXEMPLO-R1-C1
        dado: "valor concreto"
        quando: "ação concreta"
        entao: "resultado observável"
---
```
