---
tags: [seedgrid, component, frontend, react, datatable]
fonte: front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs/SgDatatable.tsx
branch: main
commit: 557bc16
analisado-em: 2026-11-07
description: "Tabela de dados em React (@seedgrid/fe-components): quando usar e para que serve cada símbolo do grupo, composição, testes e limitações. Plataforma React; o equivalente Flutter está em flutter/ com o mesmo nome de grupo."
plataforma: react
---

# SgDatatable — React

> **Plataforma: React** (`@seedgrid/fe-components`). Equivalente em **Flutter**: [[SeedGrid/SeedGrid-components/flutter/datatable/Visao-geral|Visão geral — Tabela de dados (Flutter)]]. Escolha entre as duas plataformas e placar de paridade: [[SeedGrid/SeedGrid-components/Plataformas|Plataformas: React × Flutter]].

O `SgDatatable` é a tabela de dados do pacote `@seedgrid/fe-components` (`package.json` em `2026.7.1`; o modo cartões vale a partir da publicação 2026.11.1 no npm). O arquivo fica em `src/inputs/` e é exportado pela raiz do pacote. Referência completa: [[SeedGrid/SeedGrid-components/react/datatable/API|API do SgDatatable]]. Código: [[SeedGrid/SeedGrid-components/react/datatable/Exemplos|Exemplos do SgDatatable]].

## Objetivo e funcionalidades

Mostra coleções tabulares com as funções abaixo, todas **Confirmado** em `SgDatatable.tsx`:
- **Paginação** com seletor de linhas por página e relatório "x–y de n". O número de botões de página se adapta à largura, via `ResizeObserver`.
- **Ordenação** por coluna, com ciclo asc → desc → sem ordem e comparador customizável.
- **Filtros:** um global (`contains`) e um por coluna (`contains`, `startsWith`, `endsWith`, `equals`), com botão "limpar filtros".
- **Seleção** de linha `single` ou `multiple` por clique. Botões e links dentro da célula não selecionam.
- **Templates** de célula (`body`) e de rodapé (`footer`), além de classes por linha e por célula.
- **Gerenciador de colunas** (padrão ligado): ocultar e reordenar por arrastar.
  - Com `SgEnvironmentProvider` e `id`, persiste a ordem e a visibilidade.
- **Modo `lazy`** para paginação, ordenação e filtro no servidor.
- **Estados** `loading` e vazio.
- **Modo cartões no celular** (`mobileMode`; P127 + P137, desde a 2026.11.1): omitido = automático: abaixo de 600 px de **contêiner** (`SG_DATATABLE_MOBILE_BREAKPOINT`) cada linha vira um cartão "rótulo: valor" com **rolagem infinita** (`infiniteScroll`, padrão ligado nos cartões; exige `paginator`); acima, tabela. `mobileMode="cards"` força cartões em qualquer largura e `mobileMode="scroll"` força a tabela. Detalhes em [[SeedGrid/SeedGrid-components/react/datatable/API#Modo cartões no celular (`mobileMode`)|API]] e [[SeedGrid/SeedGrid-components/react/datatable/API#Rolagem infinita (`infiniteScroll`)|rolagem infinita]].
- **Ref imperativo:** `getProcessedRows`, `getPagedRows`, `clearFilters`, `clearSelection`, `resetSort`, `resetPage` e `goToPage`.

## Quando usar

- **Use para:** listagens de cadastros (CRUD), consultas e relatórios em tela, com até algumas centenas de linhas em memória. Para volume maior, use `lazy` e faça o trabalho no backend.
- **Não use para:**
  - edição inline: não há edição de célula no componente;
  - árvores: veja `SgTreeView` (outro grupo);
  - escolher itens para um formulário: prefira [[SeedGrid/SeedGrid-components/react/inputs-selecao/Visao-geral|inputs de seleção]] como `SgPickList`/`SgMultiSelect`.

  Essas recomendações são **Inferência**, a partir das props existentes.
- **Formulário:** não há integração com react-hook-form. A seleção é controlada por `selection`/`onSelectionChange`. **Confirmado**.

## Composição e dependências

- **Componentes internos:**
  - `SgGroupBox`: moldura e título (`groupBoxProps`);
  - `SgButton`: paginação e ações;
  - `createPortal` do `react-dom`: painel do gerenciador de colunas.
- **Ícones** do `lucide-react`: setas, chevrons, `GripVertical`, `SlidersHorizontal` e outros.
- **Persistência:** `useHasSgEnvironmentProvider` e `useSgPersistence` (`src/environment/SgEnvironmentProvider.tsx`). Sem provider, nada é persistido.
- **Peers:** `react`, `lucide-react`. Diferente dos inputs, o arquivo do SgDatatable não importa `react-hook-form`; mesmo assim, ele continua peer obrigatório do pacote.

**Confirmado**.

## Tema e estilos

- **Variáveis CSS do tema:**
  - linha selecionada/hover: `--sg-primary-100`;
  - zebra: `--sg-primary-50`;
  - texto secundário: `--sg-muted`.
- **Customização:** `className`, `style`, `tableClassName`, `rowClassName` (string ou função), além de `className`/`headerClassName`/`bodyClassName` por coluna. Flags visuais: `stripedRows`, `showGridlines`, `hoverableRows`.
- O CSS é injetado na importação do pacote (ver [[SeedGrid/SeedGrid-components/react/inputs-texto/Visao-geral#Tema e estilos|Tema e estilos]]).

**Confirmado**.

## Internacionalização

Os textos usam as chaves `components.datatable.*` (ver [[SeedGrid/SeedGrid-components/react/datatable/API#Internacionalização|API]]), resolvidas pelo `SgComponentsI18nProvider`. Sem provider, o locale padrão é `en-US`. **Confirmado**.

## Testes (lidos, **não executados**)

O modo cartões e a rolagem infinita têm testes próprios: `tests/datatable-cards-dom.test.mjs`, `tests/datatable-cards-vectors.test.mjs` (compara com vetores do repositório Flutter) e `tests/datatable-infinite-scroll.test.mjs`. `tests/datatable-dom.test.mjs` cobre:
- no modo `lazy`, não ordena nem pagina localmente;
- com `columns` instável (nova identidade a cada render), um render do pai causa um render do corpo e não toca na persistência de colunas.

## Limitações e pontos de atenção

- Não há `aria-sort`. No modo tabela não há navegação de linhas por teclado; no modo cartões com `selectionMode` há (listbox/option, setas, Home/End, Enter e Espaço; prop `ariaLabel` para nomear a lista; ver a seção "Acessibilidade comprovável" da `API`). **Confirmado**.
- `rows` só define o valor inicial de linhas por página; não existe prop controlada para isso. **Confirmado**.
- O `id` serve também de chave de persistência: duas tabelas com o mesmo `id` dentro do mesmo `SgEnvironmentProvider` compartilham o layout de colunas. **Inferência**, pela chave `datatable:<id>:columns`.
- Para o gerenciador de colunas e a persistência, dê `columnId` ou `field` estáveis. Colunas sem nenhum dos dois usam o índice como chave. **Confirmado**.
- **Celular:** sem escrever nada, abaixo de 600 px (medido no contêiner, não na janela) a tabela vira cartões com ordenação, seleção, ações, rodapé e rolagem infinita; **com `paginator`, o paginador some nessa largura** e `rows` vira o tamanho de cada página carregada. Para manter o paginador, `infiniteScroll={false}`; para nunca virar cartões, `mobileMode="scroll"`; para sempre ser cartões, `mobileMode="cards"`. **Não é preciso criar componente local do produto** (a antiga lacuna HO-10 foi resolvida pelo P127). Até a 2026.11.0, o padrão era `scroll` (só rolava na horizontal).
- No modo cartões a coluna marcada `cardTitle` vira o título; `cardHidden` esconde a coluna só no cartão (ela continua na tabela larga). Sem coluna `cardTitle`, o cartão não tem título e todas as colunas viram "rótulo: valor". **Confirmado** em `SgDatatable.tsx` (commit `055aa39`).
