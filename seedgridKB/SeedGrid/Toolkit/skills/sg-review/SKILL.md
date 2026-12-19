---
name: sg-review
description: Verifica se o código-fonte de um projeto segue os padrões SeedGrid (front React com @seedgrid/fe-components e back Java), citando cada violação por id de regra, arquivo e linha. Use quando pedirem para revisar, auditar ou conferir o padrão SeedGrid, depois de implementar uma tela ou serviço, ou antes de abrir um PR. Aceita o escopo "front", "back" ou nenhum (os dois).
metadata:
  toolkit: seedgrid-ai
---

# Revisar o padrão SeedGrid

Confere o código contra as regras do toolkit e devolve uma lista objetiva de violações. **Somente leitura**: não edite arquivos, a menos que o usuário peça as correções depois.

## Escopo

- `front`: revisa só o front-end (regras `FE-nn`, arquivo `.ai/rules/frontend-seedgrid.md`).
- `back`: revisa só o back-end Java (regras `BE-nn`, arquivos `.ai/rules/backend-seedgrid.md` e `.ai/rules/backend-java-seedgrid.md`).
- Sem argumento: revisa os dois. Se o projeto só tiver um lado (sem `pom.xml`/`*.java` ou sem `package.json`/`*.tsx`), diga isso e revise apenas o que existe.

Alvo: por padrão, os arquivos alterados (`git diff --name-only <base>...HEAD` mais os não commitados). Se o usuário pedir "o projeto inteiro" ou não houver diff, varra `src/` (back) e `app/`, `components/` (front).

## Passos

1. Leia **apenas** a rule do escopo (`.ai/rules/frontend-seedgrid.md` e/ou `.ai/rules/backend-seedgrid.md` com `.ai/rules/backend-java-seedgrid.md`). Para dúvida sobre um componente ou extension, abra pelo índice da KB (`.ai/brain/SeedGrid/SeedGrid-components/Indice.md`, `.ai/brain/SeedGrid/Extensions/Indice.md`) e só a nota do grupo; nunca varra `.ai/brain/` inteira.
2. Faça primeiro as buscas mecânicas, sem abrir arquivo por arquivo. Exemplos:
   - Front: `<input`, `<button`, `<select`, `<textarea`, `<table` em `*.tsx`; `window.confirm`, `alert(`; `SgInputText`, `SgInputNumber` ou `<input type="number|date|tel|email">` em campo cujo nome/label indique telefone, whatsapp, cpf, cnpj, documento, e-mail, cep, senha, nascimento, data, e **qualquer valor em dinheiro** (valor, preço, mensalidade, taxa, saldo, limite, desconto, total) (FE-10 a FE-19, FE-25 e FE-29); `useState` ou formulário guardando dinheiro como `number` em vez da string do componente (FE-26).
   - Front Flutter: em cada `*.dart` com `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone`, `SgInputPostalCode` ou `SgInputEmail` (`grep -ln`), confira se o mesmo arquivo, ou a tela que o monta, tem o widget `SgForm` e envio por `handleSubmit` (busca por `SgForm\b|handleSubmit`; `SgFormController` não conta) (botão `SgButtonType.submit`). Sem `SgForm`, reporte como **FE-52** (o campo só impede o envio de valor inválido dentro do `SgForm`; fora dele só mostra o erro no blur). Falso positivo possível (medido: 22 de 24 achados eram assim): o próprio pacote `seedgrid_components` (`lib/src/inputs`), arquivos `*.g.dart` e `*.snippets.g.dart`, `test/` do pacote e do showcase, campo de filtro/busca sem envio, widget de showcase/exemplo, e campo que recebe o `SgForm` de um widget pai (abra o pai antes de reportar; se não conseguir confirmar, ponha em "Não verificado").
   - Front React, validação própria de documento: `*.ts`/`*.tsx` fora do pacote de componentes com cálculo de dígito verificador de CPF/CNPJ (nomes como `validarCpf`, `isValidCPF`, `validateCnpj`, buscados sem diferenciar maiúsculas, por exemplo `isValidCpf`; os pesos `[5,4,3,2,9,8,7,6,5,4,3,2]` identificam só CNPJ, e para CPF vale o nome ou `% 11` junto de `cpf`). Reporte como **FE-28** (use `required`, `validation` e `onValidation` do componente e `react-hook-form`). Falso positivo possível: teste (`*.test.*`, `*.spec.*`), showcase/exemplo, uso para gerar dado de teste, e quem usa o helper exportado pelo `@seedgrid/fe-components` (ex.: `isValidCnpj`), que não é validação própria. O bloqueio automático do React só vale a partir da versão do `@seedgrid/fe-components` que trouxer a T1s (ainda não publicada); antes disso o achado é recomendação.
   - Back: `@Inject` em atributo; `throw new RuntimeException`; `Resource` no nome de classe; `UPDATE ` em JPQL/SQL de código; endpoint que devolve `id` em vez de `publicId`; `"%" +` em `LIKE`; pacote no singular; `@Path("...")` com string literal em controller (BE-31); service público sem `@SgAudit` (BE-64); campo que represente CPF, CNPJ, inscrição estadual, e-mail, telefone, WhatsApp ou logradouro sem `@SgEncryptedField` com `searchField` e sem `@SgMaskRule` na auditoria (BE-61, BE-67); `@QueryParam` solto na listagem em vez de `@BeanParam` (BE-34); campo de filtro escrito como texto em vez do metamodelo (BE-35).
3. Abra só os arquivos com suspeita e confirme no contexto. Descarte falsos positivos (por exemplo, `<input>` dentro do próprio pacote de componentes, ou comentário que justifica a exceção da FE-01).
4. Para regras que exigem julgamento (FE-02, BE-05, BE-11, BE-40), reporte só o que você consegue sustentar com o trecho de código. Diga o que **não** conseguiu verificar.
5. Ao revisar uma tarefa concluída, rode também `node .ai/skills/sg-branch-status/scripts/branch-status.mjs` e reporte como violação **HO-04** (`.ai/rules/branches.md`) a branch da tarefa que continua existindo (local ou remota) ou o worktree que sobrou depois do merge.
6. Reporte como violação **HO-08/HO-09** (`.ai/rules/limites-do-host.md`): alteração em fonte ou `pom.xml` de extension SeedGrid dentro do produto; referência, link ou gravação em `seedgrid-platform-work`, na KB de plataforma ou em ADR de plataforma; documento do produto fora de `docs/ai/`.

## Saída

```markdown
## Padrão SeedGrid: <front|back|front e back>
Escopo revisado: <arquivos ou pastas>

### Violações
| Regra | Local | Problema | Correção |
| --- | --- | --- | --- |
| FE-10 | app/clientes/cliente_edit/page.tsx:84 | telefone com SgInputText | trocar por SgInputPhone |

### Não verificado
- itens que dependem de execução ou de contexto que você não tinha

### Resumo
N violações (X bloqueantes). Conformes: <regras checadas sem achados>.
```

Classifique como **bloqueante** o que afeta segurança ou contrato (BE-10, BE-25, BE-30, FE-32) e como **ajuste** o resto. Sem violações, diga isso e liste o que foi checado, sem inventar achados.

## Bloco final para automação

O `seedgrid-ai review` lê o resultado desta skill. Por isso, **termine sempre a resposta** com exatamente um bloco assim (JSON válido, sem comentários), depois do relatório:

````markdown
```seedgrid-review-json
{"scope": "front", "violations": 1, "blocking": 0, "notVerified": 0}
```
````

- `scope`: `front`, `back` ou `both`.
- `violations`: total de violações do relatório; `blocking`: quantas são bloqueantes.
- `notVerified`: quantos itens ficaram em "Não verificado".
