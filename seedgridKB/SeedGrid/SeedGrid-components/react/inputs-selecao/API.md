---
tags: [seedgrid, component, frontend, react, inputs-selecao, api]
fonte: front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs
branch: main
commit: 0f304bb
analisado-em: 2026-11-09
description: "API React de Inputs de seleção e valores (@seedgrid/fe-components): props completas com tipo e padrão, eventos e acessibilidade. Plataforma React; a API Flutter equivalente está em flutter/ com o mesmo nome de grupo."
plataforma: react
---

# Inputs de seleção: API — React

> **Plataforma: React** (`@seedgrid/fe-components`). Equivalente em **Flutter**: [[SeedGrid/SeedGrid-components/flutter/inputs-selecao/API|API — Inputs de seleção e valores (Flutter)]]. Escolha entre as duas plataformas e placar de paridade: [[SeedGrid/SeedGrid-components/Plataformas|Plataformas: React × Flutter]].

Pacote `@seedgrid/fe-components` v`2026.7.1`. Contexto: [[SeedGrid/SeedGrid-components/react/inputs-selecao/Visao-geral|Visão geral dos inputs de seleção]]. Exemplos: [[SeedGrid/SeedGrid-components/react/inputs-selecao/Exemplos|Exemplos dos inputs de seleção]].

As tabelas seguem a metodologia descrita em [[SeedGrid/SeedGrid-components/react/inputs-texto/API#Como as tabelas foram montadas|Como as tabelas foram montadas]]:
- tipos e obrigatoriedade vêm do type checker;
- padrões e descrições foram lidos no código;
- elas são completas.

Props `name`/`control`/`register`/`rules`/`error` seguem o [[SeedGrid/SeedGrid-components/react/inputs-texto/API#Contrato RhfFieldProps (react-hook-form)|contrato RhfFieldProps]]. Desvios desse contrato estão anotados na descrição de cada prop. `SgAutocomplete`, `SgCombobox` e `SgMultiSelect` herdam do [[SeedGrid/SeedGrid-components/react/inputs-texto/API#Contrato base SgInputText|contrato base SgInputText]].

## Importação e exportação pública

`import { … } from "@seedgrid/fe-components"`. Não existe outro subpath, só `"."` e `"./style.css"`. **Confirmado**.

| Componente | Exportado | Tipos/valores públicos associados |
|---|---|---|
| `SgAutocomplete` | sim | `SgAutocompleteProps`, `SgAutocompleteItem` (`SgAutocompleteSource` **não** é reexportado) |
| `SgCombobox` | sim | `SgComboboxProps`, `SgComboboxSource` |
| `SgCheckboxGroup` | sim | `SgCheckboxGroupProps`, `SgCheckboxGroupOption`, `SgCheckboxGroupOrientation`, `SgCheckboxGroupSelectionStyle`, `SgCheckboxGroupRef` |
| `SgRadioGroup` | sim | `SgRadioGroupProps`, `SgRadioGroupOption`, `SgRadioGroupOrientation`, `SgRadioGroupSelectionStyle` |
| `SgMultiSelect` | sim | `SgMultiSelectProps`, `SgMultiSelectOption`, `SgMultiSelectOptionValue` |
| `SgMultiSelectChips` | sim | `SgMultiSelectChipsProps` |
| `SgMultiSelectDropdown` | **não** (interno) | Dropdown compartilhado; `SgMultiSelectDropdownProps` não exportado |
| `useSgMultiSelect` | **não** (interno) | Hook compartilhado por `SgMultiSelect`/`SgMultiSelectChips` |
| `SgOrderList` | sim | `SgOrderListProps`, `SgOrderListItem`, `SgOrderListSelectionMode`, `SgOrderListControlsPosition`, `SgOrderListRef` |
| `SgPickList` | sim | `SgPickListProps`, `SgPickListItem`, `SgPickListListName`, `SgPickListSelectionMode`, `SgPickListFilterMatchMode`, `SgPickListChangeType`, `SgPickListValue`, `SgPickListChangeEvent`, `SgPickListRef` |
| `SgPeriodSelector` | sim | `SgPeriodSelectorProps`, `ResolvedPeriod`, `ResolvePeriodOptions`; valores `PeriodPreset` (enum), `resolvePeriod`, `periodPresetLabel`, `buildPeriodOptions` |
| `SgYearPartSelector` | sim | `SgYearPartSelectorProps`; de `yearPart.ts`: enum `YearPartKind`, tipos `YearPartValue`, `ResolvedYearPart`, funções `resolveYearPart`, `yearPartOptions`, `yearPartLabel`, `yearPartKindLabel`, `yearPartCount`, `yearPartMonths`, `isValidYearPart`, `clampYearPart`, `yearPartOf` |
| `SgToggleSwitch` | sim | `SgToggleSwitchProps`. O arquivo também define os aliases `SgSwitch`/`SgSwitchProps`, que **não** são reexportados pelo `index.ts`. |
| `SgRating` | sim | `SgRatingProps`, `SgRatingSize` |
| `SgSlider` | sim | `SgSliderProps` |
| `SgStepperInput` | sim | `SgStepperInputProps` |

## Tipos de item

| Tipo | Forma | Fonte |
|---|---|---|
| `SgAutocompleteItem` | `{ id: string \| number; label: string; value?: string; group?: string; enabled?: boolean; data?: unknown }` | `SgAutocomplete.tsx` |
| `SgComboboxSource<T>` | `T[] \| ((query: string) => Promise<T[]> \| T[])` | `SgCombobox.tsx` |
| `SgCheckboxGroupOption` | `{ label: string; value: string \| number; checked?: boolean; icon?: ReactNode; enabled?: boolean }` | `SgCheckboxGroup.tsx` |
| `SgRadioGroupOption` | `{ label: string; value: string \| number; icon?: ReactNode; enabled?: boolean }` | `SgRadioGroup.tsx` |
| `SgMultiSelectOption` | `{ label: string; value: string \| number; chipLabel?: string; enabled?: boolean }` | `useSgMultiSelect.ts` |
| `SgOrderListItem` / `SgPickListItem` | `{ label: string; value: string \| number; enabled?: boolean; icon?: ReactNode; data?: unknown }` | `SgOrderList.tsx` / `SgPickList.tsx` |
| `SgPickListChangeType` | `"moveToTarget" \| "moveAllToTarget" \| "moveToSource" \| "moveAllToSource" \| "reorderSource" \| "reorderTarget" \| "dragdrop"` | `SgPickList.tsx` |
| `ResolvedPeriod` | `{ preset: PeriodPreset; label: string; startDate: Date \| null; endDate: Date \| null }` | `SgPeriodSelector.tsx` |
| `YearPartValue` / `ResolvedYearPart` | `{ year; kind: YearPartKind; part }` / `{ value; label; startDate: Date; endDate: Date }` | `yearPart.ts` |

## SgAutocomplete

Fonte: `src/inputs/SgAutocomplete.tsx`. É um componente genérico, `SgAutocomplete<T = SgAutocompleteItem>`. O input é um `SgInputText`, e a lista é renderizada por portal em `document.body` (`position: fixed`, `z-[1100]`).

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `value` | `string` | — | Não | Texto exibido (controlado); vence o `inputProps.defaultValue`. Um `value` novo que vem de fora (por exemplo `form.setValue`) é aplicado ao texto mesmo com o campo ativo (entre `onEnter` e `onExit`); só o eco do próprio `onChange` é ignorado (a partir da versão 2026.12.4 de `@seedgrid/fe-components`; ver "Valor externo com o campo ativo"). |
| `defaultValue` | `string \| number` | — | Não | Texto inicial (prop direta, a partir da versão 2026.12.4 de `@seedgrid/fe-components`): mesma semântica do `inputProps.defaultValue` (inicial, tardio enquanto o campo está intocado, valor já aceito no primeiro `onExit`, nunca chama `onChange`). **Se vierem os dois, o `defaultValue` direto VENCE o `inputProps.defaultValue`** (`defaultValue=""` direto deixa o campo vazio mesmo com `inputProps.defaultValue="IP"`): precedência **oposta** à dos 14 campos de texto, onde `inputProps.defaultValue` vence. `value` controlado e `control`/`Controller` mandam. |
| `onChange` | `((value: string) => void)` | — | Não | Texto confirmado: label (ou `formatSelection`) ao selecionar; durante digitação emite `""` (ou o texto, se `allowCustomValue`). |
| `source` | `SgAutocompleteSource<T>` | — | Sim | `(query) => T[] \| Promise<T[]>`. |
| `mapItem` | `((raw: T) => SgAutocompleteItem)` | mapeamento padrão (ver descrição) | Não | Converte o item cru `T` em `SgAutocompleteItem` (`{id, label, value?, group?, enabled?, data?}`). Com `mapItem`, só o que ele devolve conta. **Sem `mapItem`** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`), a `source` pode devolver: **texto ou número** (viram `{id, label}` com o próprio valor); **objeto que já é item** (`id` texto ou número e `label` texto), repassado **inalterado** (campos extras, como `icon` e `description`, chegam ao `renderItem`, ao `onSelect` e ao `renderValue`); **outros objetos**, pelo mapeamento padrão do `SgCombobox`: `id` = `id ?? value ?? key ?? label`, `label` = `label ?? name ?? description ?? title ?? id`, e `value`/`group` (texto), `enabled` e `data` quando presentes. No mapeamento padrão `disabled: true` vira `enabled: false`; num objeto que já é item só `enabled` vale (`disabled` é ignorado: use `enabled: false` ou `mapItem`). |
| `minLengthForSearch` | `number` | `2` | Não | Caracteres mínimos para buscar. |
| `delay` | `number` | `300` | Não | Debounce da busca em ms. |
| `maxResult` | `number` | `50` | Não | Máximo de itens exibidos. |
| `cacheEnabled` | `boolean` | `true` | Não | Cache em memória por query. |
| `cacheTTL` | `number` | `300000` (5 min) | Não | Validade do cache em ms. |
| `showDropDownButton` | `boolean` | `false` | Não | Botão chevron que lista o catálogo inteiro. |
| `openOnFocus` | `boolean` | `false` | Não | Abre a lista ao receber o foco (clique ou Tab), sem esperar `minLengthForSearch`; com o campo vazio a `source` é chamada com `""`. Funciona a partir da versão 2026.12.3 (antes, o `onFocus` era sobrescrito e a opção não abria nada ao focar). |
| `clearOnSelect` | `boolean` | `false` | Não | Limpa o texto após selecionar (emite `""`). |
| `allowCustomValue` | `boolean` | `false` | Não | Aceita texto livre; se `false`, texto não selecionado é revertido para a última seleção (ou `""`) ao sair. |
| `grouped` | `boolean` | `false` | Não | Agrupa por `item.group`. |
| `groupped` | `boolean` | `false` | Não | Alias legado (grafia antiga) de `grouped`. |
| `placeholderEmpty` | `string` | i18n `components.autocomplete.empty` | Não | Texto de lista vazia. |
| `loadingText` | `string` | i18n `components.autocomplete.loading` | Não | Texto de carregamento. |
| `onSelect` | `((item: SgAutocompleteItem) => void)` | — | Não | Recebe o `SgAutocompleteItem` selecionado. |
| `onSearch` | `((query: string) => void)` | — | Não | Recebe a query pesquisada. |
| `onOpenChange` | `((open: boolean) => void)` | — | Não | Abertura/fechamento da lista. |
| `renderItem` | `((item: SgAutocompleteItem, isActive: boolean) => ReactNode)` | — | Não | Render customizado do item. |
| `renderGroupHeader` | `((group: string) => ReactNode)` | — | Não | Render do cabeçalho de grupo. |
| `renderFooter` | `((query: string, hasResults: boolean) => ReactNode)` | — | Não | Rodapé da lista `(query, hasResults)`. |
| `renderEmpty` | `((query: string) => ReactNode)` | — | Não | Render de lista vazia. |
| `formatSelection` | `((item: SgAutocompleteItem) => string)` | `item.label` | Não | Texto colocado no input ao selecionar. |
| `renderValue` | `((item: SgAutocompleteItem \| null) => ReactNode)` | — | Não | Render sobreposto do item selecionado (texto do input fica transparente). |
| `itemTooltip` | `((item: SgAutocompleteItem) => ReactNode)` | — | Não | Tooltip à direita do item no hover. |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
| `error` | `string` | — | Não | — |
| `filled` | `boolean` | — | Não | — |
| `hintText` | `string` | — | Não | — |
| `iconButtons` | `ReactNode[]` | — | Não | — |
| `id` | `string` | — | Sim | — |
| `label` | `string` | — | Não | — |
| `labelAlign` | `"start" \| "center" \| "end"` | — | Não | — |
| `labelPosition` | `"top" \| "left" \| "float"` | — | Não | — |
| `labelText` | `string` | — | Não | — |
| `labelWidth` | `string \| number` | — | Não | — |
| `maxLength` | `number` | — | Não | — |
| `maxLengthMessage` | `string` | — | Não | — |
| `minLength` | `number` | — | Não | — |
| `minLengthMessage` | `string` | — | Não | — |
| `minNumberOfWords` | `number` | — | Não | — |
| `minNumberOfWordsMessage` | `string` | — | Não | — |
| `name` | `string` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `onEnter` | `(() => void)` | — | Não | — |
| `onExit` | `(() => void)` | — | Não | — |
| `onValidation` | `((message: string \| null) => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `required` | `boolean` | — | Não | — |
| `requiredMessage` | `string` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `validateOnBlur` | `boolean` | — | Não | — |
| `validation` | `((value: string) => string \| null)` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `defaultValue` (texto ou número) é o **texto inicial** do campo (ver "`defaultValue`" abaixo) e não chega ao `<input>`. `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (45):** `required`, `maxLength`, `minLength`, `name`, `control`, `register`, `rules`, `error`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onEnter`, `onExit`, `onClear`, `withBorder`, `borderRadius`, `requiredMessage`, `showCharCounter`, `iconButtons`, `readOnly`, `validation`, `validateOnBlur`, `onValidation`.

**Removidas do contrato base:** nenhuma.

- **A `source` filtra; o componente não refiltra.** O que a `source` devolve vai direto para a lista (só corta em `maxResult`, padrão 50). Filtre ou pagine no servidor ou dentro da `source`. Com `showDropDownButton`/`openOnFocus` e texto não digitado, a `source` é chamada com `""` e deve devolver o catálogo. **Confirmado** (`SgAutocomplete.tsx:245-252, 288-294`).
- **Quando busca:** só com ao menos `minLengthForSearch` caracteres (padrão 2) e depois de `delay` ms sem digitar (padrão 300); respostas antigas são descartadas e a mesma consulta fica em cache por `cacheTTL` (5 min; use `cacheEnabled={false}` se os dados mudam). **Confirmado** (`:108-112, 221-227, 273-283`).
- **Editar o texto depois de selecionar apaga o valor:** sem `allowCustomValue`, cada tecla emite `onChange("")` e a seleção interna é descartada (`onSelect` não é chamado com `null`; zere o id guardado no seu estado em `onChange("")`). Ao sair do campo com texto que não foi selecionado, o texto volta à última seleção (ou fica vazio). Com `allowCustomValue`, o texto livre é mantido e emitido. **Confirmado** (`:321-333, 348-377`).
- **Valor:** é **texto**, não id. O `onChange` e o campo RHF recebem o label selecionado, ou o retorno de `formatSelection`. Para obter o objeto, use `onSelect(item)`. **Confirmado**.
- **RHF:**
  - `control`: usa `Controller`, com `value = field.value ?? ""` e `mergeRequiredRule`.
  - `register`: repassa `name`/`register`/`rules` ao `SgInputText`, que registra o input de texto.
  - O teste `tests/rhf-components-contract.test.mjs` cobre os dois caminhos.
- **`openOnFocus` abre a lista ao focar** (a partir da versão 2026.12.3). Antes, o `SgInputText` sobrescrevia o `inputProps.onFocus` e a opção não abria nada ao focar (clique ou Tab). Agora o `SgInputText` chama o `inputProps.onFocus` do chamador antes de seguir com o seu próprio tratamento; a mesma correção vale para `SgCombobox`, `SgPeriodSelector`, `SgYearPartSelector` e `SgMenu` (busca) e faz o `onEnter` do `SgMultiSelect` disparar ao focar. **Mudança de comportamento:** lista com `openOnFocus` já ligado passa a abrir ao focar.
- **`defaultValue` (texto inicial)** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`): `defaultValue="Curitiba"` direto (texto ou número; é o jeito recomendado) ou `inputProps={{ defaultValue: "Curitiba" }}` define o texto inicial; **se vierem os dois, o direto vence** (no resto dos campos de texto é o `inputProps` que vence). O texto inicial e já conta como valor aceito: o primeiro `onExit` sem edição não limpa o campo nem chama `onChange("")`. Um `value` explícito vence. O campo é sempre controlado pelo componente, por isso o `defaultValue` não é repassado ao `<input>` (antes o campo aparecia vazio). **Com `control`/`Controller` o valor do formulário manda:** sem valor inicial nele, `field.value ?? ""` vence o `defaultValue` e o campo fica vazio; ponha o valor inicial em `defaultValues` do `useForm`.
- **`source` com texto solto** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`): `source={(q) => ["Alfa", "Beta"]}` funciona sem `mapItem` (ver a prop `mapItem`); a opção mostra o texto e o console não mostra aviso de `key`. **Mudança de comportamento:** antes, texto, número ou objeto sem `id`+`label` geravam opções sem texto e o aviso de `key`; quem passava `mapItem` não muda.
- **Valor externo com o campo ativo** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`): um `value` que chega de fora (por exemplo `form.setValue("campo", "Gama")`) é aplicado ao texto mesmo entre `onEnter` e `onExit`; antes era ignorado e o campo ficava diferente do formulário. O componente guarda o que ele próprio emitiu pelo `onChange` e ignora só esse eco, para não sobrescrever o que o usuário digita. **Limites aceitos:** (i) com o campo ativo, um valor que o pai normaliza (`trim`, caixa alta, máscara) é aplicado, porque o componente nunca o emitiu (vale para normalização síncrona; a posição do cursor não foi medida); (ii) pai assíncrono que devolve ecos fora de ordem (a, ab, a) faz o eco "ab" tardio ser aplicado como externo (o texto pisca ou o cursor se move); com pai síncrono, como o react-hook-form, não acontece; (iii) eco que chega depois do `onExit` é aplicado como externo.
- **Teclado** (padrão WAI-ARIA APG "Editable Combobox With List Autocomplete"; a partir da versão 2026.12.3):
  - Com a lista **fechada**: ↓ abre e destaca a primeira opção habilitada; ↑ abre e destaca a última habilitada; Alt+↓ abre sem destacar. Só abre com o texto no `minLengthForSearch` ou acima (abaixo dele a tecla segue nativa e a `source` não é chamada); o botão dropdown continua abrindo abaixo do mínimo. Com `source` assíncrona, o destaque entra quando os itens chegam.
  - Com a lista **aberta**: ↓/↑ movem o destaque, Enter seleciona, Esc fecha. Em `grouped`, as setas seguem a **ordem exibida** (por grupo na tela), não a ordem do array de dados (dados fora da ordem dos grupos não fazem a seta pular entre grupos). As setas **pulam** itens desabilitados (`enabled === false`) e seguem a ordem exibida, em `grouped` e sem grupo; o item desabilitado fica na lista, com `aria-disabled`, mas nunca é o destaque (`aria-activedescendant`), e hover, clique e Enter **não** o selecionam; com todos desabilitados nada é destacado; nas pontas a seta não circula (**mudança de comportamento**: a partir da versão 2026.12.4 de `@seedgrid/fe-components`, as setas deixam de parar nos itens desabilitados).
  - Home/End e ←/→ com uma opção destacada tiram o destaque e movem o cursor no texto.
- **Acessibilidade** (a partir da versão 2026.12.3):
  - O `<input>` é `role="combobox"` com `aria-expanded`, `aria-autocomplete="list"`, `aria-controls` (só com a lista aberta; aponta para `<id>-listbox`) e `aria-activedescendant` (opção destacada).
  - O popup (em portal) é `role="listbox"` com id `<id>-listbox` e nome igual ao do campo: `aria-labelledby` para o rótulo visível (`<id>-label`), ou o `aria-labelledby`/`aria-label` passado em `inputProps`, ou o `placeholder`/`hintText` quando não há rótulo. Cada sugestão é `role="option"` com id `<id>-option-<índice>`, `aria-selected` (a destacada) e `aria-disabled` quando `enabled === false`; em `grouped`, cada grupo é `role="group"` rotulado pelo cabeçalho (`<id>-group-<n>`).
  - "Carregando" e "vazio" são anunciados numa região `role="status"` (`aria-live="polite"`, só para leitor de tela); o texto visual padrão fica fora do listbox e com `aria-hidden`. Um `renderEmpty` do consumidor não é escondido.
  - Erro de validação: `aria-invalid` e `aria-describedby` apontando para `<id>-error` (`role="alert"`), combinado com o `aria-describedby` do consumidor (herdado do `SgInputText`).
  - O botão dropdown tem `aria-label` = i18n `components.actions.openList`.
  - **Para quem escreve teste:** o campo passa a ter `role="combobox"`: troque `getByRole('textbox')` por `getByRole('combobox')`; `getByRole('listbox')` e `getByRole('option')` (com a lista aberta) passam a funcionar. Não assuma o contrário: versões até a 2026.12.2 **não** têm esses papéis.
- **Testes DOM:**
  - texto digitado preservado;
  - texto arbitrário não confirmado sem `allowCustomValue`;
  - botão dropdown lista tudo após uma seleção;
  - botão dropdown mantém o filtro digitado.

**Confirmado**.

## SgCombobox

Fonte: `src/inputs/SgCombobox.tsx`. É um componente genérico, `SgCombobox<T = SgAutocompleteItem>`. Funciona como um select: o `SgInputText` fica sempre `readOnly`, com `clearButton={false}` e um chevron.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `source` | `SgComboboxSource<T>` | — | Sim | Array de `T` ou função `(query) => T[] \| Promise<T[]>` (chamada com `""`). |
| `value` | `ComboboxValue` | — | Não | `id` selecionado (`string \| number \| null`); controlado quando definido. |
| `onValueChange` | `((value: ComboboxValue) => void)` | — | Não | Recebe o `id` do item selecionado. |
| `mapItem` | `((raw: T) => SgAutocompleteItem)` | mapeador padrão | Não | Padrão: strings/números viram `{id,label}`; objetos usam `id ?? value ?? key ?? label` e `label ?? name ?? description ?? title`. |
| `grouped` | `boolean` | `false` | Não | Agrupa por `group`. |
| `groupped` | `boolean` | `false` | Não | Alias legado de `grouped`. |
| `loadingText` | `string` | i18n `components.autocomplete.loading` | Não | Texto de carregamento. |
| `emptyText` | `string` | i18n `components.autocomplete.empty` | Não | Texto de lista vazia. |
| `onSelect` | `((value: T) => void)` | — | Não | Recebe o item CRU `T` selecionado (inclusive por type-ahead). |
| `renderItem` | `((item: SgAutocompleteItem, isActive: boolean) => ReactNode)` | — | Não | Render do item. |
| `renderValue` | `((item: SgAutocompleteItem \| null) => ReactNode)` | — | Não | Render sobreposto do valor. |
| `renderGroupHeader` | `((group: string) => ReactNode)` | — | Não | Render de cabeçalho de grupo. |
| `renderFooter` | `((query: string, hasResults: boolean) => ReactNode)` | — | Não | Rodapé (`query` sempre `""`). |
| `itemTooltip` | `((item: SgAutocompleteItem) => ReactNode)` | — | Não | Tooltip do item. |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` (somente leitura) interno. |
| `enabled` | `boolean` | — | Não | — |
| `error` | `string` | — | Não | — |
| `filled` | `boolean` | — | Não | — |
| `hintText` | `string` | — | Não | — |
| `id` | `string` | — | Sim | — |
| `label` | `string` | — | Não | — |
| `labelAlign` | `"start" \| "center" \| "end"` | — | Não | — |
| `labelPosition` | `"top" \| "left" \| "float"` | — | Não | — |
| `labelText` | `string` | — | Não | — |
| `labelWidth` | `string \| number` | — | Não | — |
| `maxLength` | `number` | — | Não | — |
| `maxLengthMessage` | `string` | — | Não | — |
| `minLength` | `number` | — | Não | — |
| `minLengthMessage` | `string` | — | Não | — |
| `minNumberOfWords` | `number` | — | Não | — |
| `minNumberOfWordsMessage` | `string` | — | Não | — |
| `name` | `string` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `onEnter` | `(() => void)` | — | Não | — |
| `onExit` | `(() => void)` | — | Não | — |
| `onValidation` | `((message: string \| null) => void)` | — | Não | — |
| `openOnFocus` | `boolean` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `required` | `boolean` | — | Não | — |
| `requiredMessage` | `string` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `validateOnBlur` | `boolean` | — | Não | — |
| `validation` | `((value: string) => string \| null)` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (39):** `required`, `maxLength`, `minLength`, `name`, `control`, `rules`, `error`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `filled`, `enabled`, `textInputType`, `onEnter`, `onExit`, `onClear`, `withBorder`, `borderRadius`, `requiredMessage`, `showCharCounter`, `validation`, `validateOnBlur`, `onValidation`.

**Removidas do contrato base (`Omit`) (5):** `type`, `clearButton`, `onChange`, `iconButtons`, `readOnly`.

- **Valor:** é o **`id`** do item (`string | number | null`). `onSelect` entrega o objeto cru `T`. **Confirmado**.
- **Type-ahead:** com o campo focado, digitar seleciona o primeiro label que começa com o texto acumulado. O buffer zera depois de 700 ms (`TYPEAHEAD_RESET_MS`). **Confirmado**.
- **Teclado:**
  - ↓/↑ abrem a lista ou navegam nela.
  - Enter/Espaço abrem a lista ou selecionam.
  - Esc e Tab fecham.

  **Confirmado** (`onKeyDown` em `SgCombobox.tsx`).
- **RHF:**
  - Só `control`+`name` integram. O `field.value` é o id.
  - `rules` são repassadas **sem** `mergeRequiredRule`: `required` não vira regra automaticamente.
  - Para formulário, use `control` + `name`.

  **Confirmado**.
- **Acessibilidade** (a partir da versão 2026.12.3; padrão APG "Select-Only Combobox"):
  - O `<input>` (somente leitura) é `role="combobox"` com `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls` (só com a lista aberta; aponta para `<id>-listbox`, que existe no DOM mesmo em portal) e `aria-activedescendant` (opção destacada). O botão de abrir a lista também tem `aria-expanded` (a partir da versão 2026.12.4 de `@seedgrid/fe-components`).
  - O popup é `role="listbox"` com nome igual ao do campo; cada item é `role="option"` com id `<id>-option-<índice>`, `aria-selected` (a destacada) e `aria-disabled` quando `enabled === false`; em `grouped`, cada grupo é `role="group"` rotulado pelo cabeçalho (`<id>-group-<n>`). "Carregando" e "vazio" vão numa região `role="status"`/`aria-live="polite"`.
  - Teclado: Home/End com a lista aberta destacam a primeira/última opção; setas, Enter, Espaço, Esc, Tab e a busca por prefixo não mudaram. Itens desabilitados são alcançados pelas setas, mas não são selecionáveis por clique nem por Enter. `openOnFocus` abre a lista ao focar (ver o `SgAutocomplete`).
  - `SgPeriodSelector` e `SgYearPartSelector` herdam tudo isto (usam o `SgCombobox`).
  - O `mapItem` **padrão** agora lê `disabled: true` ou `enabled: false` do item (e repassa `enabled`): um item `{ disabled: true }` sem `mapItem` próprio fica desabilitado; antes ficava selecionável (**mudança de comportamento**).
  - O chevron tem `aria-label` traduzido.
  - **Para quem escreve teste:** troque `getByRole('textbox')` por `getByRole('combobox')` (vale também para `SgPeriodSelector`/`SgYearPartSelector`).

## SgCheckboxGroup

Fonte: `src/inputs/SgCheckboxGroup.tsx`. O grupo é renderizado dentro de um `SgGroupBox`. Usa `forwardRef<SgCheckboxGroupRef>`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | — | Não | Usado como `name` dos checkboxes quando `name` ausente. |
| `title` | `string` | — | Não | Título do `SgGroupBox` (ganha ` *` se `required`). |
| `source` | `SgCheckboxGroupOption[]` | — | Sim | Opções `{label, value, checked?, icon?, enabled?}`; `checked` define o valor inicial não controlado. |
| `value` | `(string \| number)[]` | — | Não | Valores marcados (controlado). |
| `orientation` | `SgCheckboxGroupOrientation` | `"vertical"` | Não | `vertical` ou `horizontal`. |
| `selectionStyle` | `SgCheckboxGroupSelectionStyle` | `"checkbox"` | Não | `checkbox` ou `highlight` (lista com destaque). |
| `iconOnly` | `boolean` | `false` | Não | Mostra só o ícone. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `required` | `boolean` | `false` | Não | Asterisco no título, `aria-required` e regra `required` no RHF. |
| `onChange` | `((value: (string \| number)[]) => void)` | — | Não | Recebe o array de valores marcados. |
| `showCheckAll` | `boolean` | `false` | Não | Mostra "selecionar todos" (só opções habilitadas). |
| `checkAllLabel` | `string` | i18n `components.checkboxgroup.checkAll` | Não | Rótulo do selecionar todos. |
| `checkAllIcon` | `ReactNode` | — | Não | Ícone do selecionar todos. |
| `className` | `string` | `""` | Não | Classes do wrapper. |
| `style` | `CSSProperties` | — | Não | Estilo do wrapper. |
| `optionClassName` | `string` | `""` | Não | Classes de cada opção. |
| `groupBoxProps` | `(Omit<Partial<SgGroupBoxProps>, "title" \| "children"> & { title?: string; })` | `{}` | Não | Props repassadas ao `SgGroupBox` (`title` aqui tem precedência sobre `title`). |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro exibido abaixo do grupo (com `control`, combinado com `fieldState.error`). |
| `enabled` | `boolean` | — | Não | — |

**Ref (`SgCheckboxGroupRef`)**:

| Método | Efeito |
|---|---|
| `getChecked(): (string \| number)[]` | Valores marcados. |
| `setChecked(values)` | Define os marcados e dispara `onChange`. |
| `checkAll()` | Marca todas as opções habilitadas. |
| `clearAll()` | Desmarca tudo. |

- **RHF:** `control` tem precedência sobre `register` e usa `mergeRequiredRule`.
  - **No caminho `control`, o ref imperativo não é ligado**: o componente base é chamado com `imperativeRef` `undefined`.
  - Com `register`, cada `<input type="checkbox">` recebe o `registration`.

  **Confirmado**.
- **Acessibilidade:** container com `role="group"` e `aria-disabled`, sobre inputs nativos. `aria-readonly` e `aria-required` **saíram** do grupo (a partir da versão 2026.12.3: o papel `group` não os suporta). Com erro, o texto de erro tem `id` `<id|name>-error` e `role="alert"`, ligado ao grupo por `aria-describedby`.

## SgRadioGroup

Fonte: `src/inputs/SgRadioGroup.tsx`. Usa `SgGroupBox` e **não** tem ref.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | — | Não | Usado como `name` dos radios quando `name` ausente. |
| `title` | `string` | — | Não | Título do `SgGroupBox` (` *` se `required`). |
| `source` | `SgRadioGroupOption[]` | — | Sim | Opções `{label, value, icon?, enabled?}`. |
| `value` | `string \| number` | — | Não | Valor selecionado (controlado). |
| `orientation` | `SgRadioGroupOrientation` | `"vertical"` | Não | `vertical` ou `horizontal`. |
| `selectionStyle` | `SgRadioGroupSelectionStyle` | `"radio"` | Não | `radio` ou `highlight`. |
| `iconOnly` | `boolean` | `false` | Não | Só ícone. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `required` | `boolean` | `false` | Não | Asterisco, `aria-required` e regra `required` no RHF. |
| `onChange` | `((value: string \| number \| null) => void)` | — | Não | Recebe o valor selecionado (`string \| number \| null`). |
| `className` | `string` | `""` | Não | Classes do wrapper. |
| `style` | `CSSProperties` | — | Não | Estilo do wrapper. |
| `optionClassName` | `string` | `""` | Não | Classes de cada opção. |
| `groupBoxProps` | `(Omit<Partial<SgGroupBoxProps>, "title" \| "children"> & { title?: string; })` | `{}` | Não | Props do `SgGroupBox`. |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro exibido abaixo do grupo. |
| `enabled` | `boolean` | — | Não | — |

- **RHF:** `control` tem precedência, com `mergeRequiredRule`. Com `register`, os `<input type="radio">` recebem o `registration`.
- **Acessibilidade:** `role="radiogroup"`, `aria-disabled`, `aria-readonly`, `aria-required`. A partir da versão 2026.12.3, com erro o grupo ganha `aria-invalid` e `aria-describedby` para o texto de erro (`id` `<id|name>-error`, `role="alert"`).

**Confirmado**.

## SgMultiSelect

Fonte: `src/inputs/SgMultiSelect.tsx`, `useSgMultiSelect.ts` e `SgMultiSelectDropdown.tsx`. O gatilho é um `SgInputText` `readOnly`. O texto exibido junta os rótulos selecionados até `summaryThreshold`; acima disso mostra o resumo i18n `components.inputs.multiSelect.summary`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `onExit` | `() => void` | — | Não | Disparado no blur, exceto quando o foco vai para o dropdown/wrapper. |
| `options` | `SgMultiSelectOption[]` | — | Sim | `{label, value, chipLabel?, enabled?}`. |
| `value` | `SgMultiSelectOptionValue[]` | — | Não | Valores selecionados (controlado). |
| `ariaDescribedBy` | `string` | — | Não | Id de outro elemento que descreve o campo (a partir da versão 2026.12.4 de `@seedgrid/fe-components`; prop nova, não é `aria-describedby`): o valor chega ao campo combinado com o id do erro, sem repetir id. |
| `onChange` | `((value: SgMultiSelectOptionValue[]) => void)` | — | Não | Recebe o array de valores selecionados. |
| `searchable` | `boolean` | `false` | Não | Campo de busca no dropdown. |
| `searchPlaceholder` | `string` | — | Não | Placeholder da busca. |
| `clearable` | `boolean` | `false` | Não | Botão limpar seleção. |
| `maxSelected` | `number` | — | Não | Limite de seleção (opções extras ficam bloqueadas). |
| `emptyText` | `string` | i18n `components.autocomplete.empty` | Não | Texto sem opções. |
| `summaryThreshold` | `number` | `2` | Não | Quantos rótulos exibir antes do resumo "N selecionadas" (`components.inputs.multiSelect.summary`). |
| `enabled` | `boolean` | — | Não | — |
| `error` | `string` | — | Não | — |
| `filled` | `boolean` | — | Não | — |
| `hintText` | `string` | — | Não | — |
| `id` | `string` | — | Sim | — |
| `label` | `string` | — | Não | — |
| `labelAlign` | `"start" \| "center" \| "end"` | — | Não | — |
| `labelPosition` | `"top" \| "left" \| "float"` | — | Não | — |
| `labelText` | `string` | — | Não | — |
| `labelWidth` | `string \| number` | — | Não | — |
| `maxLengthMessage` | `string` | — | Não | — |
| `minLengthMessage` | `string` | — | Não | — |
| `minNumberOfWords` | `number` | — | Não | — |
| `minNumberOfWordsMessage` | `string` | — | Não | — |
| `name` | `string` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `onEnter` | `((() => void) & (() => void))` | — | Não | — |
| `onValidation` | `((message: string \| null) => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `required` | `boolean` | — | Não | — |
| `requiredMessage` | `string` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `validateOnBlur` | `boolean` | — | Não | — |
| `validation` | `((value: string) => string \| null)` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (34):** `required`, `name`, `control`, `rules`, `error`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `requiredMessage`, `validation`, `validateOnBlur`, `onValidation`.

**Removidas do contrato base (`Omit`) (8):** `type`, `inputProps`, `maxLength`, `minLength`, `clearButton`, `showCharCounter`, `iconButtons`, `readOnly`.

- **Valor:** `(string | number)[]`. Comparação por `String(a) === String(b)`.
- **RHF:** via `control`+`name`, com `field.value ?? []`. `rules` sem `mergeRequiredRule`.
- **Teclado:**
  - No gatilho: Esc fecha; ↓/Enter/Espaço abrem ou navegam; ↑ também funciona a partir do campo (a partir da versão 2026.12.3; antes só com o foco na lista).
  - No dropdown (`useSgMultiSelect`): Esc, Tab, ↑/↓, Enter/Espaço alternam a seleção.
  - O `onEnter` agora dispara ao focar o campo (a partir da versão 2026.12.3; antes era sobrescrito e nunca disparava).
- **Acessibilidade:**
  - Gatilho com `role="combobox"`, `aria-expanded`, `aria-haspopup="listbox"`.
  - O botão de abrir a lista tem `aria-expanded` (`true`/`false` conforme a lista; a partir da versão 2026.12.4 de `@seedgrid/fe-components`).
  - Dropdown com `role="listbox"` e `aria-multiselectable`; opções com `role="option"` e `aria-selected`.
  - A partir da versão 2026.12.3: o gatilho ganha `aria-controls` (só com a lista aberta, apontando para o listbox no portal) e `aria-activedescendant` (opção destacada pelas setas; com `searchable`, quem carrega os dois é a caixa de busca); as opções têm `id` e `aria-disabled` quando desabilitadas ou ao atingir `maxSelected`; o listbox tem nome acessível: `aria-labelledby` para o rótulo visível (`<id>-label`) ou, sem rótulo, `aria-label` com o `placeholder`/`hintText`.
- **Testes DOM:**
  - abre no clique;
  - mantém aberto ao alternar;
  - busca;
  - limpar;
  - `chipLabel` no resumo.

**Confirmado**.

## SgMultiSelectChips

Fonte: `src/inputs/SgMultiSelectChips.tsx`. Mesma lógica e dropdown do `SgMultiSelect`, mas mostra um chip removível por seleção. **Não** herda de `SgInputText`: o tipo é próprio, com `RhfFieldProps`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro abaixo do campo. |
| `id` | `string` | — | Sim | `id` do gatilho. |
| `label` | `string` | — | Não | Rótulo. |
| `labelText` | `string` | — | Não | Rótulo; precedência sobre `label`. |
| `className` | `string` | — | Não | Classes do wrapper. |
| `labelClassName` | `string` | — | Não | Classes do rótulo. |
| `width` | `string \| number` | — | Não | Largura. |
| `borderRadius` | `string \| number` | — | Não | Raio da borda. |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` desabilita. |
| `required` | `boolean` | — | Não | Exibe `*` e, fora de formulário, mostra a mensagem de obrigatório ao sair sem seleção (a limpa com seleção); no RHF, a regra vem de `rules`. |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem do campo obrigatório vazio; sem ela, usa o texto padrão do idioma ("Campo obrigatório.", "Required field."). |
| `options` | `SgMultiSelectOption[]` | — | Sim | `{label, value, chipLabel?, enabled?}`; o chip mostra `chipLabel ?? label`. |
| `value` | `SgMultiSelectOptionValue[]` | — | Não | Valores selecionados (controlado). |
| `onChange` | `((value: SgMultiSelectOptionValue[]) => void)` | — | Não | Recebe o array de valores. |
| `searchable` | `boolean` | `false` | Não | Busca no dropdown. |
| `searchPlaceholder` | `string` | — | Não | Placeholder da busca. |
| `clearable` | `boolean` | `false` | Não | Botão limpar seleção. |
| `maxSelected` | `number` | — | Não | Limite de seleção. |
| `emptyText` | `string` | i18n `components.autocomplete.empty` | Não | Texto sem opções. |
| `placeholder` | `string` | i18n `components.inputs.select.placeholder` | Não | Texto sem seleção. |
| `onEnter` | `(() => void)` | — | Não | Chamado ao receber foco. |
| `onExit` | `(() => void)` | — | Não | Chamado ao perder o foco (após a validação). |
| `register` | `UseFormRegister<any>` | — | Não | Declarada pelo contrato RHF, mas o componente não a usa: só `control` + `name` liga ao formulário. |

- **Acessibilidade:**
  - Gatilho com `role="combobox"`, `aria-expanded`, `aria-haspopup="listbox"`.
  - O botão de abrir a lista tem `aria-expanded` (`true`/`false` conforme a lista; a partir da versão 2026.12.4 de `@seedgrid/fe-components`).
  - Remover chip tem `aria-label` = i18n `components.inputs.multiSelect.removeChip`.
  - A partir da versão 2026.12.3, valem as mesmas melhorias do `SgMultiSelect` (`aria-controls` só aberto, `aria-activedescendant`, ids e `aria-disabled` nas opções, listbox nomeado); o `<label>` visível do Chips ganha o id `<id>-label`.
  - Limpar e abrir usam as chaves `components.actions.*`.
- **Testes DOM:** chip por seleção, remoção, limpar, busca, `chipLabel` no chip e `label` no `title`, abertura pelo chevron.

**Confirmado**.

## SgOrderList

Fonte: `src/inputs/SgOrderList.tsx`. Lista reordenável por botões, por teclado ou por arrastar e soltar. Usa `forwardRef<SgOrderListRef>`. Os botões são `SgButton`, dentro de um `SgGroupBox`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `error` | `string` | — | Não | Erro exibido acima da lista. |
| `id` | `string` | — | Não | Identificador. |
| `title` | `string` | — | Não | Título do `SgGroupBox`. |
| `source` | `SgOrderListItem[]` | — | Sim | Itens `{label, value, enabled?, icon?, data?}` (estado inicial e ressincronizado quando não controlado). |
| `value` | `SgOrderListItem[]` | — | Não | Ordem controlada. |
| `onChange` | `((items: SgOrderListItem[]) => void)` | — | Não | Recebe o array reordenado. |
| `selectedValues` | `(string \| number)[]` | — | Não | Seleção controlada (valores). |
| `onSelectionChange` | `((values: (string \| number)[]) => void)` | — | Não | Recebe os valores selecionados. |
| `selectionMode` | `SgOrderListSelectionMode` | `"multiple"` | Não | `single` ou `multiple`. |
| `showControls` | `boolean` | `true` | Não | Botões Topo/Subir/Descer/Base. |
| `controlsPosition` | `SgOrderListControlsPosition` | `"left"` | Não | `left` ou `right`. |
| `draggable` | `boolean` | `true` | Não | Arrastar e soltar. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `emptyMessage` | `string` | i18n `components.orderlist.empty` | Não | Texto de lista vazia. |
| `itemTemplate` | `((item: SgOrderListItem, state: { index: number; selected: boolean; enabled: boolean; }) => ReactNode)` | — | Não | Render do item `(item, {index, selected, enabled})`. |
| `className` | `string` | `""` | Não | Classes do wrapper. |
| `style` | `CSSProperties` | — | Não | Estilo do wrapper. |
| `listClassName` | `string` | `""` | Não | Classes da lista. |
| `itemClassName` | `string` | `""` | Não | Classes do item. |
| `groupBoxProps` | `(Omit<Partial<SgGroupBoxProps>, "title" \| "children"> & { title?: string; })` | `{}` | Não | Props do `SgGroupBox`. |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `enabled` | `boolean` | — | Não | — |
| `register` | `UseFormRegister<any>` | — | Não | Declarada pelo contrato RHF, mas o componente não a usa: só `control` + `name` liga ao formulário. |

**Ref (`SgOrderListRef`)**: `getItems()`, `setItems(items)`, `getSelection()`, `setSelection(values)`, `moveTop()`, `moveUp()`, `moveDown()`, `moveBottom()`, `clearSelection()`.

- **Teclado no item** (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; **roving tabindex**, padrão listbox do APG):
  - Um só Tab stop na lista (o item ativo: o último focado, senão o primeiro selecionado, senão o primeiro habilitado). Tab entra e sai da lista; as setas ↑/↓ percorrem os itens, Home/End vão ao primeiro e ao último (sem circular). Item desabilitado fica fora das setas e do Tab.
  - Com `selectionMode="single"` a seleção acompanha o foco: `onSelectionChange` (e `onChange`/valor do formulário, se ligados à seleção) dispara a cada seta, não só a cada clique ou Espaço. Com `multiple` as setas só movem o foco; Shift+↑/↓ estende a seleção (só no `SgOrderList`).
  - Espaço/Enter selecionam.
  - Ctrl/⌘+↑/↓ sobem ou descem; Ctrl/⌘+Home/End levam ao topo ou à base (o foco acompanha o item movido).
  - Antes dessa versão, cada item era um Tab stop próprio.
- **Acessibilidade:** `role="listbox"`, `aria-multiselectable`, botões com `aria-label` i18n `components.orderlist.move*`. **A partir da versão 2026.12.3 de `@seedgrid/fe-components`** o `listbox` ganha `aria-label` com o título e os itens são `<li role="option" aria-selected>` direto no `ul role="listbox"` (antes, `<li role="none"><button role="option">`); item desabilitado usa `aria-disabled="true"`, não o atributo `disabled`. **Teste e2e:** troque `button[role=option]`, `getByRole('button')` para itens e `[disabled]` por `[role=option]`, `getByRole('option')` e `[aria-disabled=true]`.
- **RHF:** só `control`+`name`. O campo guarda o **array de itens**, não os valores.

**Confirmado**.

## SgPickList

Fonte: `src/inputs/SgPickList.tsx`. Duas listas, origem e destino, com transferência, reordenação, filtro e arrastar e soltar. Usa `forwardRef<SgPickListRef>`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `error` | `string` | — | Não | Erro exibido. |
| `id` | `string` | — | Não | Identificador. |
| `title` | `string` | — | Não | Título do `SgGroupBox`. |
| `source` | `SgPickListItem[]` | — | Sim | Itens da lista de origem (estado inicial não controlado). |
| `target` | `SgPickListItem[]` | — | Sim | Itens da lista de destino. |
| `value` | `SgPickListValue` | — | Não | `{source, target}` controlado. |
| `onChange` | `((event: SgPickListChangeEvent) => void)` | — | Não | Recebe `SgPickListChangeEvent` = `{source, target, type}`. |
| `sourceSelection` | `(string \| number)[]` | — | Não | Seleção controlada da origem. |
| `targetSelection` | `(string \| number)[]` | — | Não | Seleção controlada do destino. |
| `onSourceSelectionChange` | `((values: (string \| number)[]) => void)` | — | Não | Seleção da origem mudou. |
| `onTargetSelectionChange` | `((values: (string \| number)[]) => void)` | — | Não | Seleção do destino mudou. |
| `selectionMode` | `SgPickListSelectionMode` | `"multiple"` | Não | `single` ou `multiple`. |
| `sourceHeader` | `string` | i18n `components.picklist.sourceHeader` | Não | Cabeçalho da origem. |
| `targetHeader` | `string` | i18n `components.picklist.targetHeader` | Não | Cabeçalho do destino. |
| `showTransferControls` | `boolean` | `true` | Não | Botões de transferência. |
| `showSourceControls` | `boolean` | `true` | Não | Botões de ordenação da origem. |
| `showTargetControls` | `boolean` | `true` | Não | Botões de ordenação do destino. |
| `showSourceFilter` | `boolean` | `false` | Não | Filtro na origem. |
| `showTargetFilter` | `boolean` | `false` | Não | Filtro no destino. |
| `sourceFilterPlaceholder` | `string` | i18n `components.picklist.sourceFilterPlaceholder` | Não | Placeholder do filtro de origem. |
| `targetFilterPlaceholder` | `string` | i18n `components.picklist.targetFilterPlaceholder` | Não | Placeholder do filtro de destino. |
| `filterMatchMode` | `SgPickListFilterMatchMode` | `"contains"` | Não | `contains`, `startsWith`, `endsWith`. |
| `draggable` | `boolean` | `true` | Não | Arrastar e soltar entre/dentro das listas. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `emptyMessage` | `string` | i18n `components.picklist.empty` | Não | Texto de lista vazia. |
| `itemTemplate` | `((item: SgPickListItem, state: { index: number; selected: boolean; enabled: boolean; list: SgPickListListName; }) => ReactNode)` | — | Não | Render `(item, {index, selected, enabled, list})`. |
| `className` | `string` | `""` | Não | Classes do wrapper. |
| `style` | `CSSProperties` | — | Não | Estilo. |
| `listClassName` | `string` | `""` | Não | Classes das listas. |
| `itemClassName` | `string` | `""` | Não | Classes dos itens. |
| `groupBoxProps` | `(Omit<Partial<SgGroupBoxProps>, "title" \| "children"> & { title?: string; })` | `{}` | Não | Props do `SgGroupBox`. |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `enabled` | `boolean` | — | Não | — |
| `register` | `UseFormRegister<any>` | — | Não | Declarada pelo contrato RHF, mas o componente não a usa: só `control` + `name` liga ao formulário. |

- **Ref (`SgPickListRef`):** `getValue()`, `setValue(value)` (emite `onChange` com `type: "dragdrop"`), `moveToTarget()`, `moveAllToTarget()`, `moveToSource()`, `moveAllToSource()`, `clearSelection()`.
- **Evento:** `onChange({ source, target, type })`. No RHF, `field.onChange({ source, target })`, sem o `type`.
- **Teclado nas listas** (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; **roving tabindex**): um só Tab stop por lista (o item ativo); Tab entra e sai, as setas ↑/↓ percorrem os itens, Home/End vão ao primeiro e ao último (sem circular); Espaço/Enter alternam a seleção; item desabilitado fica fora das setas e do Tab. Com `selectionMode="single"` a seleção acompanha o foco (o evento de seleção sai a cada seta). Não há Shift+seta no `SgPickList` (só no `SgOrderList`). Antes dessa versão cada item era um Tab stop e não havia setas.
- **Acessibilidade:** cada lista tem `role="listbox"`; **a partir da versão 2026.12.3 de `@seedgrid/fe-components`** os itens são `<li role="option" aria-selected>` direto no `ul role="listbox"` (antes, `<li role="none"><button role="option">`), com `aria-disabled="true"` nos desabilitados; testes e2e trocam `button[role=option]` por `[role=option]`. Os botões têm `aria-label` traduzido (`components.picklist.*`, `components.orderlist.*`). Os botões de mover/transferir seguem como antes. Na mesma versão, as **duas listas têm nome acessível** (`aria-label`): o `sourceHeader`/`targetHeader` do consumidor, quando informados, ou as chaves i18n novas `components.picklist.sourceListLabel` e `components.picklist.targetListLabel` (5 idiomas).

**Confirmado**.

## SgPeriodSelector

Fonte: `src/inputs/SgPeriodSelector.tsx`. É um `SgCombobox` agrupado com presets temporais. Com `CUSTOM` aparecem dois `SgInputDate`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | `"sg-period-selector"` | Não | Id do combo; datas customizadas usam `<id>-custom-start`/`-end`. |
| `label` | `string` | — | Não | Rótulo. |
| `value` | `PeriodPreset` | — | Não | Preset selecionado (`PeriodPreset`), controlado. |
| `onChange` | `((period: ResolvedPeriod) => void)` | — | Não | Recebe `ResolvedPeriod` `{preset, label, startDate, endDate}`. Não dispara na montagem. |
| `permitPast` | `boolean` | `true` | Não | Grupo LAST_*. |
| `permitCurrent` | `boolean` | `true` | Não | Grupo THIS_*, TODAY, YESTERDAY. |
| `permitFuture` | `boolean` | `true` | Não | Grupo TOMORROW, NEXT_*. |
| `permitAll` | `boolean` | `true` | Não | Opção ALL (datas nulas). |
| `allowCustomPeriod` | `boolean` | `true` | Não | Opção CUSTOM com dois `SgInputDate`. |
| `locale` | `string` | `"pt-BR"` | Não | Locale dos rótulos (independe do provider i18n). |
| `required` | `boolean` | — | Não | Repassado ao `SgCombobox` (asterisco). |
| `minDate` | `Date` | — | Não | Clamp do início do intervalo. |
| `maxDate` | `Date` | — | Não | Clamp do fim do intervalo. |
| `referenceDate` | `Date` | `new Date()` | Não | Data de referência dos presets. |
| `className` | `string` | — | Não | Classes do wrapper (`max-w-[18rem]`). |
| `error` | `string` | — | Não | Erro. |
| `control` | `Control<FieldValues>` | — | Não | RHF: o campo guarda o `preset` (string), não o intervalo. |
| `name` | `string` | — | Não | Nome RHF. |
| `rules` | `RegisterOptions` | — | Não | Regras RHF. |
| `enabled` | `boolean` | — | Não | — |

**Presets (`PeriodPreset`)**:
- `ALL`, `CUSTOM`;
- `TODAY`, `YESTERDAY`, `TOMORROW`;
- `THIS_` / `LAST_` / `NEXT_` combinados com `WEEK`, `QUINZENA`, `MONTH`, `QUARTER`, `SEMESTER` e `YEAR`.

Convenções do `resolvePeriod` (cobertas por `tests/period-resolver.test.mjs`; **Confirmado**):
- A semana começa na **segunda-feira**.
- A quinzena é de calendário: dias 1–15 e 16–fim do mês.
- `startDate` = 00:00:00.000 local; `endDate` = 23:59:59.999 local.
- `ALL`/`CUSTOM` devolvem datas `null`.
- `minDate`/`maxDate` fazem clamp.

Mais detalhes:
- **i18n:** os rótulos têm tabela própria, em ASCII e sem o provider: `pt-BR`, `en-US`, `es`, `pt-PT`, `fr`.
- **RHF:** só `control`. O campo guarda o **`PeriodPreset`**; o intervalo resolvido sai em `onChange`.
- **CUSTOM:** emite um novo `ResolvedPeriod` a cada mudança nas datas. Datas incompletas (ano < 1000) viram `null`.

**Confirmado**.

## SgYearPartSelector

Fonte: `src/inputs/SgYearPartSelector.tsx` + `yearPart.ts`. Tem três `SgCombobox` (ano, recorte, fatia) e responde a "o 1º semestre de 2024", enquanto o `SgPeriodSelector` responde a "este semestre". **Sem integração RHF**: o tipo não tem `control`/`name`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | `"sg-year-part-selector"` | Não | Prefixo dos ids dos três combos (`-year`, `-kind`, `-part`). |
| `label` | `string` | — | Não | Rótulo do grupo. |
| `value` | `YearPartValue` | — | Não | `YearPartValue` `{year, kind, part}` controlado. |
| `onChange` | `((resolved: ResolvedYearPart) => void)` | — | Não | Recebe `ResolvedYearPart` `{value, label, startDate, endDate}` (datas nunca nulas). Não dispara na montagem. |
| `allowedKinds` | `YearPartKind[]` | os três (`SEMESTER`, `QUARTER`, `BIMESTER`) | Não | Recortes oferecidos; com um só, o combo de recorte some. Array vazio → padrão. |
| `minYear` | `number` | ano atual − 30 | Não | Primeiro ano da lista. |
| `maxYear` | `number` | ano atual + 10 | Não | Último ano. |
| `locale` | `string` | `"pt-BR"` | Não | Locale dos rótulos. |
| `required` | `boolean` | — | Não | Asterisco no rótulo e nos combos. |
| `className` | `string` | — | Não | Classes do wrapper. |
| `enabled` | `boolean` | — | Não | — |

- **Estado inicial:** ano corrente, primeiro recorte permitido, fatia de hoje.
- **Normalização:** um `value` controlado inconsistente é ajustado com `clampYearPart`, e um recorte fora de `allowedKinds` vira o primeiro permitido.
- **Testes:** `tests/year-part-resolver.test.mjs` cobre fatias, ano bissexto, clamp, rótulos por locale e `yearPartOf`.

**Confirmado**.

## SgToggleSwitch

Fonte: `src/inputs/SgToggleSwitch.tsx`. É um `<input type="checkbox" role="switch">` estilizado.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro (ligado a `aria-describedby`). |
| `id` | `string` | — | Sim | `id` do `<input type="checkbox" role="switch">`. |
| `label` | `string` | — | Não | Rótulo visível; sem ele usa `aria-label` i18n `components.inputs.toggle.ariaLabel`. |
| `description` | `string` | — | Não | Texto secundário abaixo do rótulo. |
| `className` | `string` | — | Não | Classes do wrapper. |
| `labelClassName` | `string` | — | Não | Classes do rótulo. |
| `switchClassName` | `string` | — | Não | Classes do container do switch. |
| `trackClassName` | `string` | — | Não | Classes do trilho. |
| `thumbClassName` | `string` | — | Não | Classes do botão deslizante. |
| `onIcon` | `ReactNode` | — | Não | Ícone ligado. |
| `offIcon` | `ReactNode` | — | Não | Ícone desligado. |
| `checked` | `boolean` | — | Não | Controlado. |
| `defaultChecked` | `boolean` | `false` | Não | Valor inicial não controlado. |
| `width` | `string \| number` | — | Não | Largura do wrapper. |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` desabilita. |
| `readOnly` | `boolean` | — | Não | Impede alteração. |
| `required` | `boolean` | `false` | Não | Exige ligado (`true`); injeta `required` nas rules RHF. |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `validation` | `((checked: boolean) => string \| null)` | — | Não | `(checked) => string \| null`. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `onChange` | `((checked: boolean) => void)` | — | Não | Recebe `checked: boolean`. |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` (aceita `checked`/`defaultChecked` como alternativa). |

- **Valor:** `boolean`. O valor do RHF é convertido por `toBoolean`, que aceita `"true"`, `"1"`, `"on"`, `"yes"` e números ≠ 0.
- **RHF:** `register` ou `control`, com `mergeRequiredRule`.
- **Acessibilidade:** `role="switch"`, `aria-invalid`, `aria-describedby` apontando para `<id>-error`. Sem rótulo visível, usa o `aria-label` traduzido (coberto por `tests/inputs-i18n.test.mjs`).

**Confirmado**.

## SgRating

Fonte: `src/inputs/SgRating.tsx`. Estrelas em SVG, com meia estrela opcional.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `label` | `string` | — | Não | Rótulo. |
| `value` | `number` | `0` | Não | Valor (sincroniza o estado interno quando muda). |
| `stars` | `number` | `5` | Não | Quantidade de estrelas. |
| `allowHalf` | `boolean` | `false` | Não | Meia estrela. |
| `cancel` | `boolean` | `true` | Não | Botão para zerar. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `size` | `SgRatingSize` | `"md"` | Não | `sm`=16, `md`=24, `lg`=32, `xl`=40 px. |
| `className` | `string` | `""` | Não | Classes. |
| `style` | `CSSProperties` | — | Não | Estilo. |
| `onIcon` | `ReactNode` | — | Não | Ícone cheio. |
| `offIcon` | `ReactNode` | — | Não | Ícone vazio. |
| `cancelIcon` | `ReactNode` | — | Não | Ícone do cancelar. |
| `color` | `string` | `hsl(var(--primary))` | Não | Cor cheia. |
| `emptyColor` | `string` | `hsl(var(--muted-foreground))` | Não | Cor vazia. |
| `showTooltip` | `boolean` | `false` | Não | Tooltip com o valor no hover. |
| `onChange` | `((value: number) => void)` | — | Não | Recebe o número (0 ao cancelar). |
| `onHover` | `((value: number \| null) => void)` | — | Não | Recebe o valor em hover ou `null`. |
| `required` | `boolean` | `false` | Não | Valida 0 após interação (`components.rating.required`) e injeta regra RHF. |
| `requiredMessage` | `string` | i18n `components.rating.required` | Não | Mensagem. |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro. |
| `enabled` | `boolean` | — | Não | Disabled state |
| `id` | `string` | — | Não | Unique identifier |
| `register` | `UseFormRegister<any>` | — | Não | Aceita `register`, mas não registra nada: com `name` + `register` o componente é renderizado sem ligação ao formulário (e o `control` é ignorado). Use `control`. |

- **RHF:** via `control` + `name`, com `mergeRequiredRule`.
- **Validação:** a regra de obrigatório interna só é avaliada em clique ou cancelamento.
- **Acessibilidade:**
  - O botão cancelar tem `title` traduzido (`components.rating.cancel`).
  - Até a 2026.12.2, as estrelas são `div` clicáveis, sem `role`, `tabIndex` ou teclado (não acessíveis por teclado).
  - **A partir da versão 2026.12.3**, as estrelas formam um único `role="slider"` (um só foco): `aria-valuemin`/`aria-valuemax`/`aria-valuenow`, `aria-valuetext` "N de M" (chave i18n nova `components.rating.valueText`, 5 idiomas), `aria-labelledby` para o rótulo, `aria-readonly`, `aria-disabled`, `aria-required` e `aria-invalid`. Setas mudam o valor (passo 1, ou 0,5 com `allowHalf`), Home zera e End vai ao máximo. Sem mudança de props nem de visual.

**Confirmado** no código.

## SgSlider

Fonte: `src/inputs/SgSlider.tsx`. É um `<input type="range">` nativo.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | — | Sim | `id` do `<input type="range">`. |
| `minValue` | `number` | — | Sim | Mínimo (não finito → 0). |
| `maxValue` | `number` | — | Sim | Máximo (ajustado para ≥ min). |
| `value` | `number` | — | Não | Controlado (clamp em min..max). |
| `defaultValue` | `number` | `minValue` | Não | Inicial não controlado. |
| `step` | `number` | `1` | Não | Passo (≤ 0 → 1). |
| `onChange` | `((value: number) => void)` | — | Não | Recebe o número (clamp). |
| `ariaLabel` | `string` | — | Não | `aria-label` do range. |
| `className` | `string` | — | Não | Classes do `<input>`. |
| `width` | `string \| number` | — | Não | Largura do wrapper. |
| `error` | `string` | — | Não | Erro (`aria-invalid`). |
| `inputProps` | `SliderInputProps` | — | Não | Atributos do `<input>` (sem `type/id/min/max/step/value/defaultValue/disabled/aria-label`). O `onChange` daqui é **composto** com o handler interno: os dois são chamados (a partir da versão 2026.12.4 de `@seedgrid/fe-components`; antes o do consumidor substituía o interno). |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `enabled` | `boolean` | — | Não | — |

- **RHF:** `register` ou `control`, sem `mergeRequiredRule` (o tipo não tem `required`). Com `control`, `value = field.value`, convertido para número.
- **`inputProps.onChange` compõe com o interno** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`): o `onChange` do consumidor (inclusive o do `register`) é chamado junto com o handler interno, que continua atualizando o estado e a prop `onChange`.
- **Acessibilidade:** `aria-label` via `ariaLabel`, `aria-invalid` com erro. A partir da versão 2026.12.3, o texto de erro tem `id` e `role="alert"` e é ligado ao `<input>` por `aria-describedby`.

## SgStepperInput

Fonte: `src/inputs/SgStepperInput.tsx`. Usa `<input type="number">` e dois botões, aumentar e diminuir.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | — | Sim | `id` do `<input type="number">`. |
| `minValue` | `number` | — | Sim | Mínimo. |
| `maxValue` | `number` | — | Sim | Máximo. |
| `step` | `number` | `1` | Não | Passo dos botões. |
| `value` | `number` | — | Não | Controlado. |
| `defaultValue` | `number` | `minValue` | Não | Inicial não controlado. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura (botões desativados). |
| `onChange` | `((value: number) => void)` | — | Não | Recebe o número (clamp). |
| `ariaLabel` | `string` | — | Não | `aria-label` do input. |
| `className` | `string` | — | Não | Classes do container. |
| `inputClassName` | `string` | — | Não | Classes do `<input>`. |
| `width` | `string \| number` | — | Não | Largura. |
| `error` | `string` | — | Não | Erro (`aria-invalid`, borda vermelha). |
| `inputProps` | `StepperInputProps` | — | Não | Atributos do `<input>`; espalhados por último (o `onChange` daqui é composto com o interno: os dois são chamados). |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `enabled` | `boolean` | — | Não | — |

- **RHF:** `register` ou `control`.
- **Ressalva com `register` (Inferência):**
  - Os botões chamam só `onChange` (a prop), não o `register`.
  - O `{...inputProps}` espalhado por último sobrescreve o `onChange` interno do `<input>`.
- **Acessibilidade:** botões com `aria-label` i18n `components.inputs.stepper.increase` e `components.inputs.stepper.decrease`; `aria-invalid` no input. A partir da versão 2026.12.3, com erro o campo ganha `aria-describedby` para o texto de erro (`id="<id>-error"`, `role="alert"`), combinado com o `aria-describedby` do `inputProps` do consumidor; sem erro, o valor do consumidor é preservado.

## Cuidados de uso

- **`SgAutocomplete`: `onSelect` entrega o item mapeado, não o objeto de origem.** O argumento é o `SgAutocompleteItem` devolvido por `mapItem` (`id`, `label`, `value?`, `group?`, `enabled?`, `data?`). Para ter o objeto completo no `onSelect`, ponha-o em `data` dentro do `mapItem`. O valor do formulário continua sendo o texto (label ou retorno de `formatSelection`). **Confirmado** em `src/inputs/SgAutocomplete.tsx` (`selectItem`: `onChange?.(selection)` e `onSelect?.(item)`).
- **`SgCombobox`: `value`/`onValueChange` usam o `id` do item; `onSelect` entrega o objeto cru `T`.** Com lista local, controle o `id` e guarde o objeto à parte, vindo do `onSelect`. **Confirmado** em `src/inputs/SgCombobox.tsx` (`selectIndex`: `setSelectedValue(entry.item.id)` e `onSelect?.(entry.raw)`).
- **`SgPeriodSelector` e `SgYearPartSelector` entregam o recorte já resolvido** (`startDate` à meia-noite local e `endDate` no último instante do dia). A mesma lógica serve sem componente: `resolvePeriod(preset, ref?, { locale })` e `resolveYearPart({ year, kind, part }, locale?)`, com `PeriodPreset` e `YearPartKind`, todos exportados do barrel; `locale` padrão `"pt-BR"`. `resolveYearPart` lança `RangeError` para ano não inteiro ou parte inválida. **Confirmado** em `src/inputs/SgPeriodSelector.tsx`, `src/inputs/yearPart.ts` e `src/index.ts`.

## Fontes

- `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs/{SgAutocomplete,SgCombobox,SgCheckboxGroup,SgRadioGroup,SgMultiSelect,SgMultiSelectChips,SgMultiSelectDropdown,SgOrderList,SgPickList,SgPeriodSelector,SgYearPartSelector,SgToggleSwitch,SgRating,SgSlider,SgStepperInput}.tsx`, `useSgMultiSelect.ts`, `yearPart.ts`
- `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/index.ts` (exportações)
- `front/seedgrid-fe-components/packages/seedgrid-fe-components/tests/{inputs-dom,inputs-i18n,rhf-components-contract,period-resolver,year-part-resolver}.test.mjs` (lidos; **não executados**)
