---
description: "Formato da spec de domínio do produto (docs/ai/spec/): entidade, fluxo, regra com critério de aceite (dado, quando, então), tela, permissão e registro de decisões, com exemplos completos e o que o check-spec confere. Leia antes de escrever ou alterar qualquer trecho da spec."
---
# Spec de domínio do produto

A spec é a **memória do domínio do produto**: o que o produto é, em campos fixos que uma pessoa lê e um script confere. Com a spec e os testes de aceite (um por critério), o AIDLC consegue refazer o produto **na mesma linguagem**, sem ver o fonte atual. O processo (spec antes do código, fechamento de dúvida, decisão da IA, deriva) está em [spec primeiro](../rules/spec-de-dominio.md); este documento é só o **formato**.

## O que entra e o que fica de fora

| Entra na spec (domínio do produto) | Fica de fora |
| --- | --- |
| Entidades, campos e a API de cada uma | Funcionalidade das extensions (login, billing, auditoria, backup...): a spec só **cita a extension pelo nome** (`extensions: [security]`) |
| Regras de negócio, cada uma com critério de aceite | O que está em `respostas-produto.json` (modelo, extensions, provedores, domínios): é a camada 1, e cada resposta aparece no registro de decisões |
| Fluxos (passos, atores, endpoints) | Detalhe visual da tela (cor, espaçamento): é do design system |
| Telas (rota, campos, ações, permissão) | Código, SQL e nome de método |
| Permissões do domínio | Segredos (mesma regra do `respostas-produto.json`) |
| **Toda correção solicitada e toda mudança de tela** (regra ou tela alterada, mais uma decisão) | |

Uma correção ou mudança de tela que ficou só no código **não aconteceu** para a spec. `docs/ai/spec/` (no singular) não é `docs/ai/specs/` (especificação de tarefa, outro tipo de documento).

## Arquivos

```
docs/ai/spec/
  README.md              convenções do contrato (abaixo); o scaffold o cria
  decisoes.md            registro de decisões (um só arquivo)
  entidade-<id>.md       uma entidade por arquivo
  fluxo-<id>.md          um fluxo por arquivo
```

Cada arquivo é Markdown com **cabeçalho YAML** entre `---`. O cabeçalho é a spec (o script lê só ele); o corpo é texto livre para o dono ler (motivo, desenho, observações) e nunca é conferido.

### YAML aceito

O script aceita um subconjunto de YAML, o suficiente para o Obsidian e para o `yaml` do npm lerem igual: mapas com dois espaços de recuo, listas com `- `, listas curtas `[a, b]`, textos entre aspas duplas, números, `true`/`false`, comentários `# ...` em linha própria. Texto com `: ` (dois-pontos e espaço) ou que comece com `[`, `{`, `*`, `&`, `!`, `|`, `>` vai **entre aspas**. Sem âncoras, sem blocos `|` ou `>`. Chave desconhecida é erro (campo inventado); chave obrigatória ausente é erro (campo faltando).

## Entidade (`entidade-<id>.md`)

| Chave | Obrigatória | Conteúdo |
| --- | --- | --- |
| `tipo` | sim | `entidade` |
| `id` | sim | identificador `[a-z][a-z0-9-]*`; é o nome do arquivo (`entidade-livro.md`) |
| `nome` | sim | nome para pessoas |
| `descricao` | sim | uma frase: o que a entidade é |
| `status` | sim | `rascunho` (escrita), `aprovada` (o dono aprovou, falta implementar) ou `implementada` (está no código e nos testes) |
| `aidlc` | sim | `contentVersion` de `.ai/toolkit-lock.json` |
| `classe` | sim | nome da classe de persistência no código (`Livro`); o check compara com as `@Entity` do backend |
| `tecnica` | não | `true` para entidade interna sem API nem tela (tabela de ligação); dispensa `api`, `permissoes` e `telas` |
| `extensions` | não | lista de nomes de extension que a entidade usa (só o nome) |
| `campos` | sim | lista (abaixo) |
| `api` | sim, salvo `tecnica` | `base` (caminho, começa com `/`), `operacoes` (`listar`, `obter`, `criar`, `atualizar`, `excluir`) e `ordenacao` opcional (nome de campo) |
| `permissoes` | sim, salvo `tecnica` | lista (abaixo) |
| `regras` | sim | lista de regras (abaixo); pode ser `[]` |
| `telas` | sim, salvo `tecnica` | lista de telas (abaixo); pode ser `[]` |

**Campo** (`campos[]`): `nome` e `tipo` obrigatórios. `tipo` é `texto`, `inteiro`, `decimal`, `booleano`, `data`, `data-hora`, `enum` ou `referencia`. Opcionais: `obrigatorio`, `unico`, `somente-leitura` (o cliente não grava; o produto calcula), `padrao`, `descricao`, `formato` (texto livre curto), `tamanho-min` e `tamanho-max` (só `texto`), `minimo` e `maximo` (só `inteiro` e `decimal`), `valores` (obrigatório e só em `enum`), `ref` (obrigatório e só em `referencia`: o `id` de outra entidade), `erro` (código `MAIUSCULO_COM_UNDERLINE` que o produto devolve quando o próprio campo é violado: ausente, nulo, tamanho, formato, limite; sem `erro`, vale a regra do campo com critério e `erro` próprio). Um campo com regra de negócio e critério usa o `erro` do critério.

## Fluxo (`fluxo-<id>.md`)

Mesmas chaves comuns (`tipo: fluxo`, `id`, `nome`, `descricao`, `status`, `aidlc`, `extensions`) mais:

| Chave | Obrigatória | Conteúdo |
| --- | --- | --- |
| `atores` | sim | perfis ou sistemas que participam (`[bibliotecario]`) |
| `passos` | sim | lista de `ordem` (1, 2, 3...), `ator` (um de `atores`), `acao`, `resultado` |
| `entidades` | não | ids das entidades que o fluxo toca |
| `api` | não | `endpoints`: lista de `metodo` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), `caminho`, `permissao` (código declarado), `status` (HTTP de sucesso) e `descricao` |
| `permissoes` | não | lista (abaixo) |
| `regras` | sim | lista de regras; pode ser `[]` |
| `telas` | não | lista de telas |

## Regra e critério de aceite

**Regra** (`regras[]`): `id` (`<ENTIDADE-OU-FLUXO>-R<n>`, em maiúsculas: `LIVRO-R2`), `descricao` (uma frase afirmativa), `decisao` (o `id` da decisão em `decisoes.md` que a originou; **obrigatória**: o que não tem decisão não foi pedido) e `criterios` (**pelo menos um**).

**Critério** (`criterios[]`): `id` (`<id da regra>-C<n>`, `LIVRO-R2-C1`), `dado`, `quando`, `entao` (os três obrigatórios, em texto) e, quando o resultado é uma resposta HTTP, `http` (o status) e `erro` (o código estável de erro, `[A-Z][A-Z0-9_]*`, que exige `http`). Os critérios são o contrato de aceite: **cada critério vira um teste**, e o teste carrega o vínculo no código (veja "Vínculo teste e regra").

Escreva `dado` com valores concretos (`o autor Ana tem o e-mail ana@exemplo.com`), nunca "um valor válido". Critério com valor vago gera teste fraco e uma reconstrução diferente.

## Tela

**Tela** (`telas[]`): `id` (`[a-z][a-z0-9-]*`, único em toda a spec), `rota` (começa com `/`), `titulo`, `tipo` (`lista`, `formulario`, `detalhe` ou `painel`), `permissao` (código declarado), `campos` (nomes dos campos exibidos; em tela de entidade, têm de existir na entidade), `acoes` (lista de `nome`, `efeito` e `permissao` opcional), `decisao` (**obrigatória**: a decisão que criou ou mudou a tela), `rotulos`, `estados` e `mensagens` opcionais (o que o front precisa para ser refeito só pela spec, abaixo) e `status` opcional (`planejada`: a tela está na spec e ainda não foi construída, o check não procura a página; `implementada`, o padrão). Mudou a tela? Altere a tela aqui **e** registre uma decisão `mudanca-de-tela`.

### O que o front precisa da spec

Para refazer as telas **sem ver o código**, a spec fixa o que muda o que a pessoa vê, e só isso (cor, espaçamento e o funcionamento dos componentes SeedGrid são do design system e da KB):

- `campos`: a **ordem** em que aparecem (lista) e, em `rotulos`, o texto exibido de cada um quando difere do nome (`rotulos: { paisOrigem: "País de origem" }`; a chave tem de ser um dos `campos`).
- `estados`: o texto de cada estado que o produto escolheu, entre `vazio` (lista sem registro), `carregando`, `erro` (falha ao carregar) e `sem-permissao`. Estado não listado segue a convenção de tela abaixo.
- `mensagens`: textos de sucesso, confirmação e recusa que o produto escolheu, por chave livre (`excluir-confirmacao`, `salvo`). Texto de erro de regra já está no `erro` do critério.
- `acoes`: o `efeito` diz o que acontece e para onde vai a pessoa depois (volta à lista, abre o formulário, mostra o erro recusado).

**Convenções de tela** (valem quando a spec não diz outra coisa; quem refaz aplica sem perguntar):

| Situação | Padrão |
|---|---|
| Lista | Ordem de `api.ordenacao`; sem registro mostra "Nenhum registro"; busca filtra pelo `efeito` da ação |
| Formulário | Campos na ordem de `campos`; obrigatórios marcados; **Salvar só habilita com os obrigatórios válidos (criação) ou depois de alterar algo (edição)** (FE-49) |
| Salvar | Cria ou altera e volta à lista; o erro de regra aparece com o texto do `erro` do critério; clique repetido não duplica (FE-46) |
| Excluir | Pede confirmação; erro de regra (por exemplo, entidade em uso) aparece com o texto do critério |
| Sem a permissão da tela | Não mostra o item no menu; abrir a rota direto mostra `sem-permissao` |
| Busca da lista | Caixa com rótulo e placeholder vindos de `mensagens` (`busca-rotulo`, `busca-placeholder`); sem eles, "Buscar"; só consulta com o mínimo de caracteres que o `efeito` da ação de busca disser (sem número, 1) |
| Textos padrão (pt-BR) | Salvar "Salvar", Cancelar "Cancelar", Excluir "Excluir", confirmação "Tem certeza que deseja excluir?", sucesso "Salvo com sucesso", recusa sem `code` conhecido "Não foi possível concluir a operação"; outro idioma é a tradução desses textos, e o texto que a spec escolher em `mensagens` vale só para o pt-BR |
| Permissão parcial | Sem a permissão de leitura de uma entidade referida (ex.: `LIVRO_READ` sem `AUTOR_READ`), a coluna e o filtro dela somem e a criação que exige a referência fica indisponível |
| Nome do produto e cores | `PRODUCT_NAME` (FE-55) e tokens do tema (FE-56); nunca texto ou cor fixa |

Mudou um texto, um rótulo ou um estado? É mudança de tela: altere aqui **e** registre a decisão `mudanca-de-tela`.

## Permissão

**Permissão** (`permissoes[]`): `codigo` (`[A-Z][A-Z0-9_]*`, único em toda a spec) e **uma** destas: `descricao` (a permissão é do domínio do produto e o produto a cria) ou `extension` (o nome da extension que a define; o produto só a usa). `perfis` (opcional, só com `descricao`): lista dos perfis (roles) que **recebem** a permissão no produto; sem `perfis`, só o perfil de administrador (`ADMIN`) a recebe.

## Convenções do formato

O que a spec **não diz**, vale este padrão; quem refaz o produto o aplica sem perguntar, e quem escreve a spec só precisa dizer o que **foge** dele. Foi o que um refazer às cegas (F4.T2 do P198) mais precisou adivinhar.

| Assunto | Padrão |
| --- | --- |
| Perfis | A permissão do domínio é concedida só ao perfil `ADMIN`, salvo `perfis` |
| Erro de regra | HTTP do critério (`http`), corpo `{ "code": <erro>, "message": <texto> }` |
| Campo ausente, nulo ou fora do limite | O `erro` do campo; sem `erro`, o do critério da regra daquele campo |
| Várias violações | Só a primeira é informada, na ordem em que os campos aparecem em `campos`; o erro de unicidade vem depois dos de formato |
| Espaços | Os das pontas de todo campo `texto` são removidos antes de validar e gravar |
| Atualização (`PUT`) | Substitui todos os campos (todos os obrigatórios continuam obrigatórios) e vale toda regra da criação; campo `somente-leitura` enviado é ignorado |
| Registro inexistente (obter, atualizar, excluir, passo de fluxo) | 404, `code` `NAO_ENCONTRADO` |
| JSON malformado ou de tipo errado | Resposta padrão da plataforma; a spec não garante o formato |
| Listagem | Página `{ items, total, page, size }` (não lista simples); os parâmetros (`page`, `size`, `sortField`, `sortOrder`, `q`, `<campo>PublicId`) e o comportamento da tela (ordenar, paginar no servidor, busca reativa) são das skills `sg-crud-back` e `sg-crud-front`, não da spec; ordem de `api.ordenacao`, empate pelo id interno |
| Identificador exposto | `publicId`; referência a outra entidade vai como `<ref>PublicId` (ex.: `autorPublicId`) e a saída traz também `<ref>Descricao` (o nome da entidade referida: a lista de livros mostra o autor sem buscá-lo à parte) |
| Migração de correção | Quando uma correção muda dado já gravado, a decisão diz como os dados existentes são tratados; em banco novo a migração não tem efeito |

O que a IA decidir fora destas convenções e da spec é **decisão** (`origem: ia`, `revisada: false`, regra 3), e a regra entra na spec.

## Registro de decisões (`decisoes.md`)

Cabeçalho com `tipo: decisoes`, `aidlc` e a lista `decisoes`. Cada decisão:

| Chave | Obrigatória | Conteúdo |
| --- | --- | --- |
| `id` | sim | `D-0001`, `D-0002`... (sequencial, nunca reaproveitado) ou `E-<chave>` (resposta da entrevista do scaffold) |
| `data` | sim | `AAAA-MM-DD` |
| `origem` | sim | `dono` (o dono respondeu) ou `ia` (a IA decidiu sem perguntar) |
| `tipo` | sim | `escolha-scaffold`, `regra`, `correcao`, `mudanca-de-tela`, `validacao`, `mensagem`, `ordenacao` ou `outro` |
| `status` | sim | `aberta` (dúvida sem resposta), `fechada` ou `substituida` |
| `pergunta` | sim | a dúvida, como foi feita |
| `resposta` | se `fechada` | a resposta, repetida em uma frase |
| `afetados` | sim, salvo `aberta` | ids afetados: entidade, fluxo, regra, critério, tela, permissão ou `respostas:<chave>` |
| `revisada` | só `ia` | `false` até o dono rever; `true` depois |
| `substituida-por` | se `substituida` | o `id` da decisão que a trocou |

Uma decisão **fechada** só vale com `resposta` e com os `afetados` já atualizados na spec. Troca de decisão não apaga a antiga: marque-a `substituida` e crie outra. Nada de segredo, token ou dado pessoal.

Para criar uma decisão com número certo: `node .ai/skills/sg-validate-change/scripts/spec-decisao.mjs --origem dono --tipo regra --pergunta "..." --resposta "..." --afeta LIVRO-R2`.

## Vínculo teste e regra

Cada critério tem um teste que carrega o id num comentário `sg-spec: <id do critério>` na linha logo acima do método de teste (vale em Java, TypeScript e qualquer linguagem com comentário de linha):

```java
// sg-spec: LIVRO-R2-C1
@Test
void isbnDuplicadoEhRecusado() { ... }
```

Um teste pode cobrir mais de um critério (`sg-spec: LIVRO-R2-C1, LIVRO-R2-C2`), mas cada critério precisa de pelo menos um. O comentário cita **só o id**: o dado, o quando e o então ficam na spec, para não haver duas cópias.

## Estados e o que o check confere

`status` do arquivo anda assim: `rascunho` → `aprovada` (o dono aprovou a spec) → `implementada` (código e testes prontos). O `check-spec.mjs` (`.ai/skills/sg-validate-change/scripts/`) confere:

- **Formato:** chave desconhecida, chave faltando, tipo errado, id repetido, referência para entidade, regra, tela, permissão ou decisão que não existe.
- **Regra sem critério** e critério sem `dado`, `quando` ou `entao`.
- **Critério sem teste** (arquivos `implementada`): nenhum teste cita o id; e **teste que cita um critério que não existe**.
- **Entidade só de um lado:** `@Entity` no backend sem arquivo na spec; arquivo `implementada` sem a classe no código.
- **Tela `implementada`** (arquivo `implementada` e tela sem `status: planejada`) sem a página no front (Next: `frontend/app/<rota>/page.tsx`).
- **Decisão aberta** (só com `--fechamento`) e decisão da IA ainda não revisada (aviso).

O que o check **não** prova, e imprime como "não verificado": se o teste de fato exercita o `dado/quando/entao`, se a API tem o caminho declarado, se a tela tem os campos listados, e qualquer entidade fora de Java.

## Exemplos completos

O conjunto abaixo é coerente entre si (as referências se resolvem) e o `check-spec.mjs --formato` o aceita: o teste do toolkit extrai estes blocos e os confere. Cada bloco é um arquivo, e o título do bloco diz o nome.

O fluxo de ativação de dispositivo vem de uma feature real do Display (`ActivationCodeService`); os valores (6 caracteres, 15 minutos, 50 tentativas) são os do código. A decisão `D-0001` é a do dono registrada na ADR do produto; as demais são decisões da IA ainda sem revisão.

**docs/ai/spec/decisoes.md**

```yaml
---
tipo: decisoes
aidlc: 0.8.5
decisoes:
  - id: E-modelo
    data: 2026-12-02
    origem: dono
    tipo: escolha-scaffold
    status: fechada
    pergunta: "Qual modelo de produto?"
    resposta: "modular"
    afetados: ["respostas:modelo"]
  - id: D-0001
    data: 2026-11-06
    origem: dono
    tipo: regra
    status: fechada
    pergunta: "O QR de ativação leva a chave do dispositivo ou um código curto?"
    resposta: "O QR leva o código de ativação curto, nunca a chave."
    afetados: [GERAR-CODIGO-ATIVACAO-R1, GERAR-CODIGO-ATIVACAO-R2]
  - id: D-0002
    data: 2026-11-06
    origem: ia
    tipo: validacao
    status: fechada
    pergunta: "Por quanto tempo o código de ativação vale?"
    resposta: "15 minutos, configurável; um código novo revoga o anterior."
    afetados: [GERAR-CODIGO-ATIVACAO-R3]
    revisada: false
  - id: D-0003
    data: 2026-12-02
    origem: dono
    tipo: regra
    status: fechada
    pergunta: "Autor com livros pode ser excluído?"
    resposta: "Não. Autor com livros não pode ser excluído."
    afetados: [AUTOR-R2]
  - id: D-0004
    data: 2026-12-02
    origem: ia
    tipo: validacao
    status: fechada
    pergunta: "Como tratar o e-mail do autor repetido?"
    resposta: "O e-mail é único sem diferenciar maiúsculas de minúsculas."
    afetados: [AUTOR-R1]
    revisada: false
  - id: D-0005
    data: 2026-12-02
    origem: dono
    tipo: mudanca-de-tela
    status: fechada
    pergunta: "A lista de autores precisa de busca?"
    resposta: "Sim, um campo de busca por nome."
    afetados: [autor-lista]
  - id: D-0006
    data: 2026-12-02
    origem: dono
    tipo: regra
    status: fechada
    pergunta: "Qual o formato do ISBN?"
    resposta: "Exatamente 13 dígitos numéricos."
    afetados: [LIVRO-R1]
---
```

**docs/ai/spec/entidade-autor.md**

```yaml
---
tipo: entidade
id: autor
nome: Autor
descricao: "Pessoa que escreve livros do acervo."
status: implementada
aidlc: 0.8.5
classe: Autor
extensions: [security]
campos:
  - nome: nome
    tipo: texto
    obrigatorio: true
    tamanho-min: 3
    tamanho-max: 100
    descricao: "Nome do autor, sem contar espaços nas pontas"
  - nome: email
    tipo: texto
    obrigatorio: true
    unico: true
    tamanho-max: 120
    formato: "e-mail"
api:
  base: /api/autores
  operacoes: [listar, obter, criar, atualizar, excluir]
  ordenacao: nome
permissoes:
  - codigo: AUTOR_READ
    descricao: "Consultar autores"
  - codigo: AUTOR_CREATE
    descricao: "Criar autores"
  - codigo: AUTOR_UPDATE
    descricao: "Alterar autores"
  - codigo: AUTOR_DELETE
    descricao: "Excluir autores"
regras:
  - id: AUTOR-R1
    descricao: "O e-mail do autor é único, sem diferenciar maiúsculas de minúsculas."
    decisao: D-0004
    criterios:
      - id: AUTOR-R1-C1
        dado: "existe o autor Ana com o e-mail ana@exemplo.com"
        quando: "se cria outro autor com o e-mail ANA@exemplo.com"
        entao: "o produto recusa a criação"
        http: 409
        erro: AUTOR_EMAIL_DUPLICADO
  - id: AUTOR-R2
    descricao: "Autor que tem livros não pode ser excluído."
    decisao: D-0003
    criterios:
      - id: AUTOR-R2-C1
        dado: "o autor Ana tem o livro Dom Casmurro"
        quando: "se exclui a autora Ana"
        entao: "o produto recusa a exclusão e a autora continua cadastrada"
        http: 409
        erro: AUTOR_COM_LIVROS
      - id: AUTOR-R2-C2
        dado: "o autor Bruno não tem livros"
        quando: "se exclui o autor Bruno"
        entao: "o autor é excluído"
        http: 204
telas:
  - id: autor-lista
    rota: /autores
    titulo: Autores
    tipo: lista
    permissao: AUTOR_READ
    campos: [nome, email]
    rotulos:
      email: "E-mail"
    estados:
      vazio: "Nenhum autor cadastrado"
    mensagens:
      excluir-confirmacao: "Excluir este autor?"
    decisao: D-0005
    acoes:
      - nome: Buscar por nome
        efeito: "filtra a lista pelo início do nome"
      - nome: Novo autor
        permissao: AUTOR_CREATE
        efeito: "abre o formulário em branco"
---

Cadastro simples de autores. O e-mail identifica o autor e por isso é único.
```

**docs/ai/spec/entidade-livro.md**

```yaml
---
tipo: entidade
id: livro
nome: Livro
descricao: "Obra do acervo; tem um autor e pode estar emprestada."
status: aprovada
aidlc: 0.8.5
classe: Livro
campos:
  - nome: titulo
    tipo: texto
    obrigatorio: true
    tamanho-max: 150
  - nome: isbn
    tipo: texto
    obrigatorio: true
    unico: true
    formato: "13 dígitos numéricos"
  - nome: paginas
    tipo: inteiro
    obrigatorio: true
    minimo: 1
  - nome: status
    tipo: enum
    valores: [DISPONIVEL, EMPRESTADO]
    padrao: DISPONIVEL
    somente-leitura: true
  - nome: autor
    tipo: referencia
    ref: autor
    obrigatorio: true
api:
  base: /api/livros
  operacoes: [listar, obter, criar, atualizar, excluir]
permissoes:
  - codigo: LIVRO_READ
    descricao: "Consultar livros"
  - codigo: LIVRO_CREATE
    descricao: "Criar livros"
regras:
  - id: LIVRO-R1
    descricao: "O ISBN tem exatamente 13 dígitos numéricos."
    decisao: D-0006
    criterios:
      - id: LIVRO-R1-C1
        dado: "o ISBN informado é 123"
        quando: "se cria o livro"
        entao: "o produto recusa a criação"
        http: 422
        erro: LIVRO_ISBN_INVALIDO
telas: []
---
```

**docs/ai/spec/fluxo-gerar-codigo-ativacao.md**

```yaml
---
tipo: fluxo
id: gerar-codigo-ativacao
nome: Gerar código de ativação do dispositivo
descricao: "O administrador gera um código curto e temporário que o aparelho digita (ou lê no QR) para ser ativado."
status: implementada
aidlc: 0.8.5
extensions: [apikeys]
atores: [administrador-do-tenant]
passos:
  - ordem: 1
    ator: administrador-do-tenant
    acao: "pede um código de ativação para um dispositivo cadastrado"
    resultado: "o produto devolve o código em claro uma única vez, a validade e o texto do QR"
  - ordem: 2
    ator: administrador-do-tenant
    acao: "pede outro código para o mesmo dispositivo"
    resultado: "o código anterior e a chave pendente dele deixam de valer"
api:
  endpoints:
    - metodo: POST
      caminho: /devices/{publicId}/activation-codes
      permissao: DISPLAY_DEVICE_ACTIVATE
      status: 201
      descricao: "gera o código; a resposta nunca é guardada em cache (Cache-Control: no-store)"
permissoes:
  - codigo: DISPLAY_DEVICE_ACTIVATE
    descricao: "Gerar e revogar código de ativação"
regras:
  - id: GERAR-CODIGO-ATIVACAO-R1
    descricao: "O QR leva o host da empresa (sem porta) e o código curto, nunca a chave do dispositivo."
    decisao: D-0001
    criterios:
      - id: GERAR-CODIGO-ATIVACAO-R1-C1
        dado: "o dispositivo existe e a empresa acessa por acme.display.local:3000"
        quando: "o administrador gera o código ABC234"
        entao: "o QR é sgdisplay://activate?v=1&host=acme.display.local&code=ABC234"
        http: 201
  - id: GERAR-CODIGO-ATIVACAO-R2
    descricao: "O código tem 6 caracteres do alfabeto ABCDEFGHJKMNPQRSTUVWXYZ23456789 e o produto só guarda o HMAC dele."
    decisao: D-0001
    criterios:
      - id: GERAR-CODIGO-ATIVACAO-R2-C1
        dado: "o administrador gerou um código"
        quando: "se lê a linha de ativação do dispositivo no banco"
        entao: "ela tem o hash do código e nenhuma coluna com o código em claro"
  - id: GERAR-CODIGO-ATIVACAO-R3
    descricao: "O código vale 15 minutos (configurável) e um código novo revoga o vigente do mesmo dispositivo."
    decisao: D-0002
    criterios:
      - id: GERAR-CODIGO-ATIVACAO-R3-C1
        dado: "o dispositivo tem o código vigente ABC234"
        quando: "o administrador gera outro código"
        entao: "o código ABC234 deixa de ser aceito e o novo expira em 15 minutos"
        http: 201
---
```

Os campos `extensions: [apikeys]` e `extension` só citam o nome: o que a extension faz (emitir a chave do dispositivo) não é descrito aqui.

## Modelos para copiar

`templates/spec-entidade.md` e `templates/spec-fluxo.md` (no produto, `.ai/templates/`). Para o registro de decisões, o scaffold já cria o `decisoes.md`.
## Do critério ao teste de aceite

Cada critério (`dado`, `quando`, `entao`) vira **um teste executável que só fala HTTP**: é o que sobrevive à troca da implementação e o que prova que um produto refeito é equivalente. Regra de derivação, no backend:

| Parte do critério | Vira, no teste |
| --- | --- |
| `dado` | Montagem do estado **só pela API pública** (criar o autor, criar o livro), com os valores concretos do critério (ou valores únicos gerados, quando o critério pede "um autor" e a unicidade atrapalha). Nunca por repositório, SQL ou classe do produto |
| `quando` | Uma chamada HTTP (método e caminho da `api` da entidade ou do fluxo) |
| `entao` | Asserção do status (`http`), do `code` do corpo (`erro`) e, quando o critério fala de estado ("o autor continua cadastrado"), de uma **consulta posterior** pela API |
| permissão do critério | `@TestSecurity(permissions = {...})` com exatamente as permissões do `dado` (e sem login, para o 401) |

Teste de integração (`@QuarkusTest`, RestAssured, Postgres real por Testcontainers) é o padrão. Regra que é função pura (um cálculo, um formato) pode ter também teste unitário, mas o teste HTTP do critério continua sendo o de aceite. Critério de tela vira teste de componente ou e2e do front (`*.test.tsx`, `e2e/*.spec.ts`), com o mesmo comentário `sg-spec`; o `check-spec` só confere o vínculo, não o conteúdo.

Os testes de aceite ficam em um pacote próprio (`aceite`) e **não importam classe do produto**: só HTTP e um apoio com métodos como `criarAutor()`. Assim eles podem ser entregues sozinhos, junto da spec, a quem vai refazer o produto.

**Autenticação no teste HTTP (backend com `seedgrid-security`).** O filtro do security exige um JWT de verdade e o `@TestSecurity` do Quarkus não o substitui. O apoio faz: (1) uma classe de recursos de teste que estende o `BootPostgresResource` do boilerplate e acrescenta `seedgrid.security.first-admin-user.*` e `quarkus.mailer.mock=true` (não use um `application.properties` de teste: ele esconde o do produto e quebra o teste de nível de log do boilerplate); (2) uma classe base de teste que, antes de cada teste, emite um token com o `TokenService` para esse administrador (`clearChangePasswordRequired()` antes, porque o primeiro administrador nasce com troca de senha pendente) e o põe no cabeçalho `Authorization: Bearer`; (3) para um critério de permissão, cria um perfil de teste com só aquelas permissões e emite o token com ele; para o 401, não manda cabeçalho. O apoio só usa classes da plataforma, nunca do domínio.

Exemplo (critério `AUTOR-R2-C1` da spec acima):

```java
// sg-spec: AUTOR-R2-C1
@Test
void autorComLivrosNaoEhExcluido() {
    String autor = criarAutor();                 // dado: o autor tem um livro
    criarLivro(autor);
    delete("/api/autores/" + autor)              // quando: se exclui o autor
        .statusCode(409)                         // entao: recusa (http: 409)
        .body("code", equalTo("AUTOR_COM_LIVROS")); //       com o erro do criterio
    get("/api/autores/" + autor).statusCode(200);   //       e o autor continua cadastrado
}
```

**O teste tem de falhar quando o código viola a regra.** O `qa` prova isso com um mutante: desfaz a regra no código (por exemplo, remove o `if` que lança `AUTOR_COM_LIVROS`), roda o teste do critério, **vê falhar**, restaura e vê passar; as duas saídas entram no relatório de validação. Teste que passa com a regra desfeita é fraco e volta ao implementador.

