---
tags: [seedgrid, component, frontend, react, inputs-texto, api]
fonte: front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs
branch: main
commit: 0f304bb
analisado-em: 2026-11-09
description: "API React de Inputs de texto e documentos (@seedgrid/fe-components): props completas com tipo e padrão, eventos e acessibilidade. Plataforma React; a API Flutter equivalente está em flutter/ com o mesmo nome de grupo."
plataforma: react
---

# Inputs de texto: API — React

> **Plataforma: React** (`@seedgrid/fe-components`). Equivalente em **Flutter**: [[SeedGrid/SeedGrid-components/flutter/inputs-texto/API|API — Inputs de texto e documentos (Flutter)]]. Escolha entre as duas plataformas e placar de paridade: [[SeedGrid/SeedGrid-components/Plataformas|Plataformas: React × Flutter]].

Pacote `@seedgrid/fe-components` versão `2026.7.1` (`packages/seedgrid-fe-components/package.json`). Visão geral: [[SeedGrid/SeedGrid-components/react/inputs-texto/Visao-geral|Visão geral dos inputs de texto]]. Exemplos: [[SeedGrid/SeedGrid-components/react/inputs-texto/Exemplos|Exemplos dos inputs de texto]].

> **Atualização de 2026-11-12.** As seções `SgInputNumber` e `SgInputCurrency` foram reescritas e conferidas contra o código atual do `fe-components` (commits locais ainda sem push: `8642e19`, `5c497c3`, `019a253`; árvore em `4b150cc`), com arquivo e linha citados em cada ponto. **Mudanças que quebram** (também no `CHANGELOG.md` do pacote, seção "Nao publicado"): `onChange` e o valor do formulário passam a ser **número** (antes, texto como `"37.00"`); a prop `emptyValue` foi **removida, sem alias**, e entra `emptyValueIsNull`; `validation` recebe `number | null` (antes, `string`). As demais seções seguem conferidas em `0f304bb`; o contrato de valor das máscaras (CPF, CNPJ, CPFCNPJ, Telefone, CEP) está na seção [[#Campos com máscara: contrato de valor]].

## Como as tabelas foram montadas

- **Tipo** e **Obrigatória** vêm do tipo TypeScript `<Componente>Props`, lido com o type checker do próprio pacote (mesma técnica de `scripts/extract-props.mjs`, só que **sem** a lista `IGNORED_PROPS` daquele script). Por isso as tabelas incluem `control`, `register`, `rules`, `inputProps`, `className`, `labelClassName`, `elevation` e `borderRadius`, que o `src/ai-meta/generated-props.json` deixa de fora de propósito. **Confirmado**.
- **Padrão** e **Descrição** foram lidos no corpo de cada componente (desestruturação com default, `??` e uso). **Confirmado**, a menos que a célula diga outra coisa.
- Nenhum `*Props` estende `HTMLAttributes`: atributos DOM só entram por `inputProps`/`textareaProps`. **Confirmado** (contagem de props por tipo: 25 a 72, nunca as centenas de um `HTMLAttributes`).
- Componentes que embrulham o `SgInputText` só listam na tabela as props que **declaram ou redeclaram**. As demais aparecem na linha "Herdadas", que é completa, e seguem o [[#Contrato base SgInputText]].
- `\|` dentro das células é um `|` escapado.

## Importação e exportação pública

Entrada única: `import { … } from "@seedgrid/fe-components"`. O `exports` do `package.json` só expõe `"."` (`dist/index.js` + `dist/index.d.ts`) e `"./style.css"`. Não há subpath por componente. **Confirmado**.

| Componente | Exportado em `src/index.ts` | Tipos públicos exportados |
|---|---|---|
| `SgInputText` | sim | `SgInputTextProps` |
| `SgInputTextArea` | sim | `SgInputTextAreaProps` |
| `SgInputTextSearch` | sim | `SgInputTextSearchProps` |
| `SgInputEmail` | sim | nenhum (`SgInputEmailProps` existe no arquivo mas não é reexportado) |
| `SgInputPassword` | sim | nenhum (`SgInputPasswordProps` não reexportado) |
| `SgInputPhone` | sim | `SgInputPhoneProps` |
| `SgInputCPF` | sim | `SgInputCPFProps` |
| `SgInputCNPJ` | sim | `SgInputCNPJProps` |
| `SgInputCPFCNPJ` | sim | `SgInputCPFCNPJProps` |
| `SgInputPostalCode` | sim | `SgInputPostalCodeProps`, `PostalCodeCountry`, `ViaCepResponse` |
| `SgInputBirthDate` | sim | nenhum (`SgInputBirthDateProps` não reexportado; `BirthDatePolicy` sim, via `validators`) |
| `SgInputDate` | sim | nenhum (`SgInputDateProps` não reexportado) |
| `SgInputNumber` | sim | `SgInputNumberProps` |
| `SgInputCurrency` | sim | `SgInputCurrencyProps` |
| `SgInputOTP` | sim | `SgInputOTPProps`, `SgInputOTPRef` |

Para obter o tipo de props que não é reexportado, use `React.ComponentProps<typeof SgInputEmail>`. Isso é **Inferência** (TypeScript padrão), não um padrão documentado pelo pacote.

Utilitários puros relacionados, também exportados: `onlyDigits`, `maskCpf`, `maskCnpj`, `maskCpfCnpj`, `maskCep`, `maskPostalCodeBR/PT/US/ES/UY/AR/PY`, `maskPhone` (`src/masks.ts`), além de `isValidCpf`, `isValidCnpj`, `isValidEmail`, `isBlockedEmailDomain`, `getBlockedEmailDomains`, `DEFAULT_BLOCKED_EMAIL_DOMAINS`, `validatePassword`, `validateBirthDate`, `isDateAfter`, `isDateBefore` e os tipos `PasswordPolicy`/`BirthDatePolicy` (`src/validators.ts`). **Confirmado** em `src/index.ts`.

## Contrato RhfFieldProps (react-hook-form)

Origem: `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/rhf.ts`, tipo `RhfFieldProps`. Ele é misturado (`&` ou `extends`) nos props de quase todos os inputs, inclusive nos dos grupos [[SeedGrid/SeedGrid-components/react/inputs-selecao/API|inputs de seleção]] e [[SeedGrid/SeedGrid-components/react/editor/API|editor]].

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no formulário. Sozinho não faz nada. |
| `control` | `any` | — | Não | `control` do `useForm()`. Com `name`, o componente se envolve em `<Controller>`. Tipado como `any` de propósito, para aceitar o `Control` de qualquer formulário tipado (comentário no próprio arquivo). |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`. Com `name`, chama `register(name, rules)` e liga `onChange`/`onBlur`/`ref` ao elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras do RHF. |
| `error` | `string` | — | Não | Erro externo exibido pelo componente. |

Regras comuns, todas **Confirmado** no código de cada componente:
- **Precedência:** quando `name` + `register` **e** `control` são passados juntos, o `register` vence em `SgInputText`, `SgInputTextArea`, `SgInputNumber`, `SgInputCurrency` e `SgInputOTP` (o `if (name && register)` vem antes).
- **`mergeRequiredRule(rules, required, message)`:** com `required={true}`, injeta `required: <mensagem i18n>` nas `rules`, a menos que já exista uma regra `required` explícita. É usado por `SgInputText`, `SgInputTextArea`, `SgInputNumber`, `SgInputCurrency` e `SgInputOTP` (e, no outro grupo, por `SgAutocomplete`, `SgCheckboxGroup`, `SgRadioGroup`, `SgToggleSwitch` e `SgRating`).
- **`resolveFieldError(...erros)`:** devolve o primeiro erro não vazio. No caminho `control`, a ordem é `error` (prop) e depois `fieldState.error.message`.
- **Valor gravado no formulário:**
  - `SgInputText` e derivados gravam a string do input, já com `prefixText`/`suffixText`.
  - `SgInputNumber`/`SgInputCurrency` gravam **número** (`1234.5`) quando o usuário digita, cola ou limpa (`null` só com `emptyValueIsNull` e campo vazio). O que o host **atribui** (`defaultValues`, `setValue`, `reset`) fica no formulário **como foi atribuído** (número ou texto como `"37,5"`); o campo mostra o valor normalizado, mas o formulário só passa a guardar número depois da primeira edição. Atribua número para ler número. Ver [[#SgInputNumber]].
  - Os campos com máscara (`SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone`, `SgInputPostalCode`) gravam SEMPRE o texto **mascarado** (`000.000.000-00`), com `control`, com `register` e em uso avulso. Ver [[#Campos com máscara: contrato de valor]].
  - `SgInputOTP` grava o valor **bruto** (sem separadores da máscara).
- Os wrappers que não fazem a integração sozinhos (Email, Password, Phone, CPF, CNPJ, CPFCNPJ, PostalCode, Date, BirthDate, TextSearch) repassam `name`/`control`/`register`/`rules` ao `SgInputText`, que faz a ligação. Exceção: o `SgInputPassword` também repassa, mas não está coberto por teste de RHF.

## Campos com máscara: contrato de valor

Vale para `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone` e `SgInputPostalCode`; o Flutter tem o mesmo contrato (ver [[SeedGrid/SeedGrid-components/flutter/inputs-texto/API#Campos com máscara: contrato de valor|API Flutter]]). **Confirmado** em `src/inputs/SgInputText.tsx` (`SgValueMaskContext`, `maskExternal`, `MaskSync`, `patchValueSetter`), em `src/masks.ts` e em cada wrapper (`SgValueMaskContext.Provider`).

1. **O valor do formulário é SEMPRE o mascarado**, em uso avulso (`onChange`), com `control` e com `register`. Com `control`, o `Controller` grava o texto mascarado e, se o host posta por código um texto diferente da forma mascarada, o componente regrava o mascarado no formulário. Com `register`, o `onChange` mascara antes de o RHF ler e o valor que o RHF escreve no `<input>` também passa pela máscara.
2. **A entrada pode ser crua (só dígitos) ou mascarada**: `"52998224725"` e `"529.982.247-25"` resultam no mesmo texto `529.982.247-25`.
3. **Valor que chega por código maior que a máscara é CORTADO na máscara**, igual a colar e a digitar. Vale para `defaultValue`, `setValue`, `reset` e `value` controlado:

| Campo | Valor posto por código | Resultado |
|---|---|---|
| `SgInputCPF` | `"529982247251234"` | `529.982.247-25` |
| `SgInputCNPJ` | `"112223330001819999"` | `11.222.333/0001-81` |
| `SgInputPostalCode` (BR) | `"045381329999"` | `04538-132` |
| `SgInputPhone` | `"11987654321999"` | `(11) 98765-4321` |

4. **Telefone com DDI do Brasil**: `+55` colado ou digitado perde o `55` (`"+5511987654321"` vira `(11) 98765-4321`). A regra vale para 12 ou 13 dígitos começados em `55` (`stripPhoneDdi`); ao digitar um dígito por vez o `55` não é tirado, porque também é um DDD válido.
5. **Com `register`**, o `defaultValue`/`defaultValues` segue como o react-hook-form o entrega, e `reset()` com `register` **não atualiza o DOM** (limite conhecido do RHF): para `reset` e `setValue` por código, use `control`.
6. **Para guardar só os dígitos**, tire a máscara na hora de salvar: `value.replace(/\D/g, "")`. O componente nunca entrega o valor cru ao formulário.

Particularidades: no `SgInputCPFCNPJ`, mais de 11 dígitos são lidos como CNPJ e cortados em 14 (`"529982247251234"` vira `52.998.224/7251-23`, não um CPF); o `SgInputCNPJ` e o `SgInputCPFCNPJ` aceitam letras (CNPJ alfanumérico, em maiúsculas); no `SgInputPostalCode` o corte e a máscara dependem de `country`.

## Campos validados: erro no blur e bloqueio do envio

Vale para `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone`, `SgInputPostalCode` e `SgInputEmail`. **A partir da versão 2026.12.3 de `@seedgrid/fe-components`.** Mudam o comportamento em produção; leia os dois itens antes de atualizar.

1. **Erro novo só no blur.** Com `validateOnBlur` (padrão `true`), o erro novo (incompleto, inválido ou obrigatório) só aparece ao sair do campo; o leitor de tela fala o erro inserido no blur, e não o de cada tecla. Erro já visível continua se atualizando e some a cada tecla; `onValidation` continua saindo a cada tecla. `validateOnBlur={false}` devolve o comportamento antigo (erro a cada tecla). **Teste e2e** que lê o erro durante a digitação precisa sair do campo (blur) antes. Fora de um `<form>`, Enter sem sair do campo não mostra o erro: valide no envio ou use `validateOnBlur={false}`. Em CPF, CNPJ, CPF/CNPJ, telefone e CEP o `onValidation` deixa de receber o `null` espúrio do `SgInputText` interno.
2. **Valor inválido bloqueia o envio.** Dentro de um `<form>` com react-hook-form, o campo com valor inválido, **incompleto inclusive** (CPF com 8 dígitos, CEP com 3, telefone com 7), não envia o formulário, nem por clique nem por Enter, inclusive com `<form noValidate>` (a validade entra no `rules.validate` do campo, junto da regra `validate` do consumidor, e o `handleSubmit` cai em `onInvalid`). Sem react-hook-form, o navegador bloqueia (`setCustomValidity`); com `noValidate` e sem react-hook-form, quem valida no envio é o consumidor. Ao tentar enviar, o erro do campo aparece (`role="alert"`, `aria-invalid`) e o foco vai ao primeiro campo inválido. **Campo desabilitado (`enabled={false}`), `readOnly` ou dentro de `<fieldset disabled>` não bloqueia.** `required` agora bloqueia o vazio também em CPF, CNPJ, CPF/CNPJ e CEP (telefone e e-mail já bloqueavam) e considera `onlyDigits` (valor sem dígitos, como "abc" no telefone, conta como vazio). A `validation` do consumidor também passa a bloquear. Consulta externa (`validateWithPublicaCnpj`, `validateWithViaCep`): enquanto a resposta não chega o campo não bloqueia (falha de rede também não); "não encontrado" bloqueia depois da resposta.
3. **Limitação conhecida.** A validação roda na digitação e ao sair do campo. Valor posto por código, `reset()` do formulário ou registro carregado para edição **não** revalida nem consulta serviços externos, e um erro já visível permanece até o próximo blur ou tecla.

Exemplo no showcase: "Erro no blur e o caminho de volta" (ver [[SeedGrid/SeedGrid-components/react/inputs-texto/Exemplos|Exemplos]]).

## Valor padrão e obrigatório nos campos de texto

Vale para os campos de texto e herdeiros deste grupo (a partir da versão 2026.12.4 de `@seedgrid/fe-components`). Texto de eventos: `onEnter`/`onExit`.

- **`defaultValue` como prop direta nos 14 campos:** `SgInputText`, `SgInputEmail`, `SgInputPassword`, `SgInputTextArea`, `SgInputTextSearch`, `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone`, `SgInputPostalCode`, `SgInputDate`, `SgInputBirthDate`, `SgInputNumber` e `SgInputCurrency` (nestes dois, `number | string | null`). É o mesmo nome do Flutter. **Precedência nestes 14: `inputProps.defaultValue` VENCE o `defaultValue` direto** se vierem os dois. O `SgAutocomplete` tem a precedência **oposta** (o direto vence; ver [[SeedGrid/SeedGrid-components/react/inputs-selecao/API|API de seleção]]). Com `value` controlado a prop direta não é injetada (sem o aviso "controlled and uncontrolled").
- **O `defaultValue` preenche sempre.** Valor imediato ou que chega depois da montagem (estado assíncrono: vazio na 1ª renderização e o valor depois, sem remontar) entra no campo **enquanto ele está intocado**; depois da primeira edição (digitar, colar, setas, limpar, escolher arquivo, arrastar) não sobrescreve o digitado. Reenviar o mesmo valor não reaplica e o default tardio **nunca dispara `onChange`**; nos campos mascarados a máscara é aplicada. **O formulário manda:** com `register`/`control` (react-hook-form) ou `value` controlado, o default tardio fica desligado. Sem prop nova nem mudança de assinatura.
- **Quais componentes acompanham o default tardio:** `SgInputText` e os que o envolvem (e-mail, CPF, CNPJ, CPF/CNPJ, telefone, CEP, senha, data), `SgInputTextSearch`, `SgInputTextArea`, `SgInputNumber`, `SgInputCurrency`, `SgInputDateTime`, `SgAutocomplete`, `SgSlider`, `SgStepperInput`, `SgInputOTP`, `SgFileUpload`, `SgTextEditor` ("Carregar HTML" conta como edição) e `SgToggleSwitch`. No `SgInputNumber` nunca acompanhou antes (nem na versão 2026.11.15). Limite: com erro visível, um default tardio ou a troca de `required` de `true` para `false` mantém a mensagem até o próximo `onExit` ou digitação.
- **`required` e `aria-required`:** todo campo com `required` põe `aria-required="true"` no `<input>`, **sem `required` nativo** (sem balão do navegador), com o asterisco visível mantido; `required` vence um `aria-required` vindo em `inputProps`; o nome acessível não inclui o asterisco. `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPostalCode`, `SgInputBirthDate`, `SgInputDate` e `SgInputDateTime` passam a repassar `required`/`requiredMessage` (asterisco, `aria-required` e, com `register`/react-hook-form, a regra `required`). `SgInputNumber` e `SgInputCurrency` ganham `required`/`requiredMessage` (ver a tabela de cada um).
- **Erro "obrigatório" some ao digitar:** o `SgInputText` limpa o erro de obrigatório ao digitar valor válido, só quando o erro é exatamente a mensagem de obrigatório (corrige `SgInputPhone` e `SgInputEmail`; vale também para CPF, CNPJ, CPF/CNPJ, CEP e data de nascimento). **Limites conhecidos:** uma `validation` própria com texto igual ao de obrigatório também some ao digitar; trocar o idioma entre o erro e a digitação pode deixar a mensagem antiga.
- **Um só rótulo no `SgInputDate` e no `SgInputDateTime`:** há um único `<label for>` ligado ao `<input>` (antes eram dois e o nome acessível do `SgInputDate` saía "Data Data"); o rótulo visível não muda em `float`, `top` e `left`.
- **`SgInputPassword`:** o botão mostrar/ocultar fica fora do Tab e escondido do leitor (detalhes na seção do componente).
- **Testes:** `tests/input-heirs-characterization-dom.test.mjs` fixa o comportamento dos herdeiros; os guardiões novos cobrem o default tardio, o `defaultValue` direto, o `aria-required` e o rótulo único.

## Contrato base SgInputText

Fonte: `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs/SgInputText.tsx` → `SgInputText`, `SgInputTextBase`. Import: `import { SgInputText, type SgInputTextProps } from "@seedgrid/fe-components";`. São 47 props, incluindo as 5 do contrato RHF e o `defaultValue` direto.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro externo; tem precedência sobre o erro interno (com `control`, combinado com `fieldState.error` via `resolveFieldError`). |
| `id` | `string` | — | Sim | `id` do `<input>`; também usado no `htmlFor` do rótulo. |
| `label` | `string` | — | Não | Rótulo (usado quando `labelText` não é informado). |
| `labelText` | `string` | — | Não | Rótulo; precedência sobre `label`. |
| `labelPosition` | `"float" \| "top" \| "left"` | `"float"` | Não | Rótulo flutuante dentro do campo, acima (`top`) ou à esquerda (`left`, grid a partir de `sm`). |
| `labelWidth` | `string \| number` | `"11rem"` | Não | Largura da coluna do rótulo com `labelPosition="left"` (número = px). |
| `labelAlign` | `"start" \| "center" \| "end"` | `"start"` | Não | Alinhamento do texto do rótulo com `labelPosition="left"`. |
| `elevation` | `"none" \| "sm" \| "md" \| "lg"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `hintText` | `string` | — | Não | Placeholder alternativo (usado quando `placeholder` está ausente). |
| `prefixText` | `string` | — | Não | Afixo fixo à esquerda. O valor emitido (`onChange`/RHF) é `prefixText + digitado + suffixText`; ao exibir, o afixo é removido. |
| `suffixText` | `string` | — | Não | Afixo fixo à direita (mesma regra de `prefixText`). |
| `type` | `HTMLInputTypeAttribute` | `"text"` | Não | Atributo `type` do `<input>`. |
| `placeholder` | `string` | rótulo (float) / `""` | Não | Placeholder. Com rótulo flutuante: `placeholder ?? hintText ?? rótulo` (fica transparente); senão `placeholder ?? hintText ?? ""`. |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `maxLength` | `number` | — | Não | Atributo `maxLength` e validação (`components.inputs.maxLength`). |
| `maxLengthMessage` | `string` | i18n | Não | Mensagem de `maxLength`. |
| `minLength` | `number` | — | Não | Validação de tamanho mínimo (`components.inputs.minLength`). |
| `minLengthMessage` | `string` | i18n | Não | Mensagem de `minLength`. |
| `minNumberOfWords` | `number` | — | Não | Mínimo de palavras (separadas por espaço) (`components.inputs.minWords`). |
| `minNumberOfWordsMessage` | `string` | i18n | Não | Mensagem de `minNumberOfWords`. |
| `prefixIcon` | `ReactNode` | — | Não | Ícone à esquerda dentro do campo. |
| `width` | `string \| number` | `"100%"` | Não | Largura do wrapper (`style.width`). |
| `clearButton` | `boolean` | `true` | Não | Exibe botão limpar (X); oculto com `enabled={false}` ou `readOnly`. |
| `filled` | `boolean` | `false` | Não | Fundo preenchido (`bg-muted/40`). |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` desabilita o `<input>` (`disabled`). |
| `textInputType` | `"none" \| "email" \| "search" \| "tel" \| "text" \| "url" \| "numeric" \| "decimal"` | — | Não | `inputMode` do `<input>` (precedência sobre `inputProps.inputMode`). |
| `onEnter` | `(() => void)` | — | Não | Chamado ao receber foco. |
| `onExit` | `(() => void)` | — | Não | Chamado ao perder o foco (após a validação). |
| `onChange` | `((value: string) => void)` | — | Não | `(value: string) => void` a cada alteração; valor inclui afixos; `""` ao limpar. |
| `onClear` | `(() => void)` | — | Não | Chamado ao clicar no botão limpar. |
| `withBorder` | `boolean` | `true` | Não | Exibe borda; com erro a borda vermelha aparece mesmo com `false`. |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `required` | `boolean` | `false` | Não | Valida vazio, exibe `*` e injeta `required` nas `rules` do RHF (`mergeRequiredRule`). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `showCharCounter` | `boolean` | `false` | Não | Contador `n` ou `n/maxLength` abaixo do campo. |
| `iconButtons` | `ReactNode[]` | — | Não | Nós extras à direita (após o X). |
| `readOnly` | `boolean` | `false` | Não | Somente leitura (também oculta o X). |
| `validation` | `((value: string) => string \| null)` | — | Não | Validador executado por último (após required/maxLength/minLength/minNumberOfWords); retorna mensagem ou `null`. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |

**Ordem de validação interna** (`runValidation`): `required` → `maxLength` → `minLength` → `minNumberOfWords` → `validation`. A primeira falha vira o erro interno e é enviada a `onValidation`. A validação roda no blur (padrão) ou a cada alteração com `validateOnBlur={false}`. **Confirmado**.

**Eventos**: `onChange(value: string)` (valor completo com afixos), `onEnter()` no foco, `onExit()` no blur, `onClear()` no botão X e `onValidation(msg | null)`. Não há `ref`/`forwardRef` no componente: para acessar o `<input>`, use `inputProps.ref`, que é mesclado com o ref do RHF. **Confirmado**.

**Controlado vs. não controlado**: o modo é controlado quando há `inputProps.value` ou `control`. Sem eles, o campo é não controlado (DOM). O teste `tests/inputs-dom.test.mjs` cobre o modo controlado ("keeps the typed value when controlled through inputProps.value / react-hook-form"). **Confirmado**.

**Acessibilidade comprovável**:
- `<label htmlFor={id}>` em todas as posições de rótulo.
- O botão limpar tem `aria-label` = i18n `components.actions.clear` e `tabIndex={-1}`.
- O asterisco de obrigatório usa `aria-hidden`.

- O `<label>` visível (posições float, top e left) tem `id` estável `<id>-label` (a partir da versão 2026.12.3; é o que o `SgAutocomplete` usa para nomear o listbox).
- **Erro de validação acessível** (a partir da versão 2026.12.3): com erro (prop `error` ou validação interna), o `<input>` ganha `aria-invalid="true"` e `aria-describedby` apontando para o texto de erro, que tem `id` estável `<id>-error` e `role="alert"`. O `aria-describedby` passado em `inputProps` é **combinado** (sem sobrescrever nem repetir id); sem erro, fica só o do consumidor e nada muda no DOM. Vale, sem código próprio, para todos os herdeiros (`SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputEmail`, `SgInputPhone`, `SgInputPostalCode`, `SgInputTextSearch`, `SgInputDate`, `SgInputDateTime`, `SgAutocomplete`). Até a 2026.12.2 **não há** `aria-invalid` nem `aria-describedby`: o erro era só um `<p data-sg-error>`.

**Foco (`inputProps.onFocus`)**: a partir da versão 2026.12.3, o `SgInputText` **chama** o `inputProps.onFocus` do chamador e segue com a sincronia do estado preenchido e o `onEnter`. Até a 2026.12.2 ele era sobrescrito pelo handler interno (que vinha depois do spread no JSX) e só `onEnter` reagia ao foco; era por isso que o `openOnFocus` do `SgAutocomplete`/`SgCombobox` não abria nada. **Confirmado** pelo código e por teste.

## SgInputTextArea

Fonte: `src/inputs/SgInputTextArea.tsx` → `SgInputTextArea`. Não deriva do `SgInputText`: é uma implementação paralela sobre `<textarea>`, com o mesmo estilo de props. Import: `import { SgInputTextArea } from "@seedgrid/fe-components";`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `id` | `string` | — | Sim | `id` do `<textarea>`. |
| `label` | `string` | — | Não | Rótulo (fallback de `labelText`). |
| `labelText` | `string` | — | Não | Rótulo; precedência sobre `label`. |
| `labelPosition` | `"float" \| "top" \| "left"` | `"float"` | Não | `float`, `top` ou `left`. |
| `labelWidth` | `string \| number` | `"11rem"` | Não | Largura do rótulo em `left` (número = px). |
| `labelAlign` | `"start" \| "center" \| "end"` | `"start"` | Não | Alinhamento do rótulo em `left`. |
| `elevation` | `"none" \| "sm" \| "md" \| "lg"` | sombra `sm` | Não | `none`, `md`, `lg`; demais valores → `shadow-sm`. |
| `hintText` | `string` | — | Não | Placeholder (em float, fallback para o rótulo). |
| `error` | `string` | — | Não | Mensagem de erro externa exibida abaixo do campo. |
| `className` | `string` | classes internas | Não | Substitui a classe padrão do `<textarea>`. |
| `labelClassName` | `string` | — | Não | Classes extras no rótulo. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `textareaProps` | `(TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement>; })` | — | Não | Atributos do `<textarea>` nativo (inclui `ref`, `value`, `onChange`, `onBlur`). |
| `maxLength` | `number` | — | Não | Atributo e validação (`components.inputs.textarea.maxLength`). |
| `maxLengthMessage` | `string` | i18n | Não | Mensagem de `maxLength`. |
| `maxLines` | `number` | `2` (rows) | Não | Usado como atributo `rows` do `<textarea>` (não limita linhas digitadas). |
| `minLines` | `number` | — | Não | Mínimo de linhas (`components.inputs.textarea.minLines`). |
| `minLinesMessage` | `string` | i18n | Não | Mensagem de `minLines`. |
| `minLength` | `number` | — | Não | Tamanho mínimo (`components.inputs.textarea.minLength`). |
| `minLengthMessage` | `string` | i18n | Não | Mensagem de `minLength`. |
| `minNumberOfWords` | `number` | — | Não | Mínimo de palavras (`components.inputs.textarea.minWords`). |
| `minNumberOfWordsMessage` | `string` | i18n | Não | Mensagem de `minNumberOfWords`. |
| `required` | `boolean` | `false` | Não | Valida vazio (`components.inputs.textarea.required`) e injeta `required` nas rules RHF. |
| `requiredMessage` | `string` | i18n `components.inputs.textarea.required` | Não | Mensagem de obrigatório. |
| `prefixIcon` | `ReactNode` | — | Não | Ícone à esquerda. |
| `width` | `string \| number` | `"100%"` | Não | Largura do wrapper. |
| `height` | `string \| number` | — | Não | Altura do `<textarea>` (número = px). |
| `clearButton` | `boolean` | `true` | Não | Botão limpar (oculto quando desabilitado/readOnly). |
| `filled` | `boolean` | `false` | Não | Fundo preenchido. |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` → `disabled` + `readOnly`. |
| `showCharCounter` | `boolean` | `false` | Não | Contador de caracteres. |
| `onEnter` | `(() => void)` | — | Não | Chamado ao receber foco. |
| `onExit` | `(() => void)` | — | Não | Chamado ao perder o foco (após a validação). |
| `onChange` | `((value: string) => void)` | — | Não | `(value: string) => void` a cada alteração; `""` ao limpar. |
| `onClear` | `(() => void)` | — | Não | Chamado ao limpar. |
| `withBorder` | `boolean` | `true` | Não | Exibe borda (forçada em erro). |
| `borderRadius` | `string \| number` | — | Não | Raio da borda. |
| `validation` | `((value: string) => string \| null)` | — | Não | Validador final; mensagem ou `null`. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

- **Validação:** `required` → `maxLength` → `minLength` → `minNumberOfWords` → `minLines` → `validation`. Usa chaves i18n próprias (`components.inputs.textarea.*`).
- **RHF:** `register` ou `control`, com `mergeRequiredRule` (o teste `tests/rhf-components-contract.test.mjs` verifica que ambos os caminhos existem).
- **Ref:** sem `forwardRef`; use `textareaProps.ref`.
- `maxLines` só define `rows`.
- **Erro acessível** (a partir da versão 2026.12.3): com erro, o `<textarea>` ganha `aria-invalid="true"` e `aria-describedby` para o texto de erro (`id="<id>-error"`, `role="alert"`), combinado com o `aria-describedby` de `textareaProps`; sem erro, só o do consumidor (mesmo padrão do `SgInputText`).

Tudo **Confirmado**.

## SgInputTextSearch

Fonte: `src/inputs/SgInputTextSearch.tsx`. Envolve o `SgInputText` e acrescenta um debounce feito com `setTimeout` (o comentário do arquivo diz que substitui a versão antiga, que usava rxjs).

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `minChars` | `number` | `3` | Não | Tamanho mínimo (após `trim`) para emitir `onSearchChange`; string vazia sempre é emitida. |
| `debounceMs` | `number` | `350` | Não | Atraso do debounce em ms. |
| `onChange` | `((value: string) => void)` | — | Não | Disparado imediatamente a cada digitação, com o valor cru. |
| `onSearchChange` | `(value: string) => void` | — | Sim | Disparado após o debounce com o valor normalizado (`trim`), respeitando `minChars` e sem repetir o último valor emitido (distinct). Não dispara na montagem. |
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
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (45):** `required`, `maxLength`, `minLength`, `name`, `control`, `register`, `rules`, `error`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onEnter`, `onExit`, `onClear`, `withBorder`, `borderRadius`, `requiredMessage`, `showCharCounter`, `iconButtons`, `readOnly`, `validation`, `validateOnBlur`, `onValidation`.

**Removidas do contrato base:** nenhuma.

- O valor exibido é estado interno: o componente injeta `inputProps.value`, então um `inputProps.value` externo é sobrescrito. **Confirmado**.
- O teste `tests/inputs-dom.test.mjs` cobre: `onChange` imediato, `onSearchChange` só depois do debounce, `minChars` padrão 3 com `trim`, a regra "distinct" (não repete o último valor) e o debounce de digitação rápida. **Confirmado**.

## SgInputEmail

Fonte: `src/inputs/SgInputEmail.tsx`. Fixa `type="email"` e usa `textInputType` padrão `"email"`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida campo vazio e exibe `*` no rótulo. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `iconButtons` | `ReactNode[]` | — | Não | Nós extras à direita. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado; roda ANTES da checagem de formato. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `invalidMessage` | `string` | i18n `components.inputs.email.invalid` | Não | Mensagem de formato inválido (regex `/.+@.+\..+/`). |
| `blockFakeMail` | `boolean` | `true` | Não | Rejeita domínios de e-mail temporário (mensagem fixa i18n `components.inputs.email.tempInvalid`). |
| `blockedEmailDomains` | `string[]` | — | Não | Domínios extras a bloquear; somados à lista padrão `DEFAULT_BLOCKED_EMAIL_DOMAINS` e a `globalThis.__seedgridBlockedEmailDomains`. |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `onEnter` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `placeholder`, `className`, `labelClassName`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onEnter`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `readOnly`.

**Removidas do contrato base (`Omit`) (1):** `type`.

- **Ordem de validação:** `required` → `validation` → formato (`isValidEmail`) → domínio bloqueado (`isBlockedEmailDomain`, quando `blockFakeMail` está ligado).
- Chaves i18n: `components.inputs.required`, `components.inputs.email.invalid`, `components.inputs.email.tempInvalid`.

**Confirmado**.

## SgInputPassword

Fonte: `src/inputs/SgInputPassword.tsx`. Usa `type="password"` ou `"text"` conforme o botão de olho, e inclui barra de força, lista de requisitos e gerador de senha.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `maxLength` | `number` | `15` | Não | Repassado ao `SgInputText` como `maxLength` (padrão 15 — atenção para frases-senha); também teto da senha gerada. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a 1ª regra não atendida (ou `null`). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `required` | `boolean` | `false` | Não | Valida campo vazio e exibe `*` no rótulo. |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `hidePassword` | `boolean` | `true` | Não | Estado inicial do olho (senha oculta). Há botão para alternar. |
| `validation` | `((value: string) => string \| null)` | — | Não | Regra extra; a mensagem entra na lista de requisitos não atendidos. |
| `createNewPasswordButton` | `boolean` | `false` | Não | Mostra botão que gera senha aleatória (via `crypto.getRandomValues`) respeitando a política. |
| `newPasswordLength` | `number` | `minSize` | Não | Tamanho da senha gerada (limitado por `maxLength`). |
| `showStrengthBar` | `boolean` | `true` | Não | Barra de força (5 segmentos). |
| `commonPasswordCheck` | `boolean` | `true` | Não | Rejeita senhas comuns (lista interna, limitada a 1000 entradas). |
| `commonPasswordMessage` | `string` | i18n `components.password.common` | Não | Mensagem de senha comum. |
| `commonPasswordList` | `string[]` | — | Não | Senhas comuns extras, acrescentadas ao fim da lista interna (o conjunto é truncado em 1000 itens). |
| `upperRequired` | `boolean` | `true` | Não | Exige maiúscula. |
| `lowerRequired` | `boolean` | `true` | Não | Exige minúscula. |
| `numberRequired` | `boolean` | `true` | Não | Exige dígito. |
| `specialCharacterRequired` | `boolean` | `true` | Não | Exige caractere especial do conjunto ``!@#$%^&*()_+-=[]{};':"\|,.<>/?``. |
| `prohibitsRepeatedCharactersInSequence` | `boolean` | `true` | Não | Proíbe dois caracteres iguais seguidos (`/(.)\1/`). |
| `prohibitsSequentialAscCharacters` | `boolean` | `true` | Não | Proíbe sequência crescente de 3 (`abc`, `123`). |
| `prohibitsSequentialDescCharacters` | `boolean` | `true` | Não | Proíbe sequência decrescente de 3 (`cba`, `321`). |
| `minSize` | `number` | `8` | Não | Tamanho mínimo. |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
| `filled` | `boolean` | — | Não | — |
| `hintText` | `string` | — | Não | — |
| `iconButtons` | `ReactNode[]` | — | Não | — |
| `id` | `string` | — | Sim | — |
| `label` | `string` | — | Não | — |
| `labelAlign` | `"start" \| "center" \| "end"` | — | Não | — |
| `labelPosition` | `"top" \| "left" \| "float"` | — | Não | — |
| `labelText` | `string` | — | Não | — |
| `labelWidth` | `string \| number` | — | Não | — |
| `maxLengthMessage` | `string` | — | Não | — |
| `minLength` | `number` | — | Não | — |
| `minLengthMessage` | `string` | — | Não | — |
| `minNumberOfWords` | `number` | — | Não | — |
| `minNumberOfWordsMessage` | `string` | — | Não | — |
| `name` | `string` | — | Não | — |
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (36):** `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `placeholder`, `className`, `labelClassName`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base (`Omit`) (1):** `type`.

- **`onChange(value)`:** declarado no `SgInputText` e consumido aqui. É chamado a cada digitação e também quando a senha é gerada. O teste "SgInputPassword calls the top-level onChange(value) while typing" cobre isso. **Confirmado**.
- **Senha gerada:**
  - Tamanho: `max(minSize, newPasswordLength ?? minSize, nº de grupos exigidos)`, limitado por `maxLength`.
  - Tenta até 50 vezes até cumprir a política.
  - Os testes "generates a password with minSize length, not maxLength" e "honours newPasswordLength" cobrem isso.

  **Confirmado**.
- **Força:** número de regras ativas menos o número de regras não cumpridas, mostrado em 5 segmentos.
- **i18n:** `components.password.{minSize,upper,lower,number,special,noRepeat,noSeqAsc,noSeqDesc,common,show,hide,generate}`.
- **Acessibilidade:** o botão de gerar tem `aria-label` traduzido; o de olho é escondido do leitor (`aria-hidden`), ver abaixo. O ícone de revelar nativo do Edge é escondido via `[data-sg-password]::-ms-reveal`.
  - A partir da versão 2026.12.3: região `role="status"`/`aria-live="polite"` (`sr-only`, sempre no DOM) com um resumo curto ("Força da senha: média. Requisitos pendentes: 2."); o texto só muda quando o nível de força ou o conjunto de requisitos pendentes muda (digitar sem mudar nada não anuncia). A barra de força é `role="meter"` com `aria-valuenow`/`aria-valuemax`/`aria-valuetext`. A lista de requisitos tem `id` `<id>-requirements` e entra no `aria-describedby` do campo (junto do erro herdado). Chaves i18n novas `components.password.strength.*`, `pendingCount` e `allMet` (5 idiomas).
  - O botão **mostrar/ocultar fica FORA da ordem de Tab** (`tabIndex={-1}`) e **escondido do leitor de tela** (`aria-hidden="true"`): só mouse ou toque o alcançam; a senha não é falada nem lida, e não há região `aria-live` que sopre os caracteres (por segurança de quem usa leitor de tela; a partir da versão 2026.12.4 de `@seedgrid/fe-components`; antes entrava no Tab, sem `aria-pressed`). A região de força, a lista de requisitos e o `aria-describedby` do campo continuam visíveis ao leitor. O botão **gerar senha** também segue com `tabIndex={-1}`.
  - **Para quem escreve teste:** não compare o `aria-describedby` exato do campo (com requisitos pendentes ele contém `<id>-requirements`); a barra de força passa a ser `role="meter"`.

**Confirmado**.

## SgInputPhone

Fonte: `src/inputs/SgInputPhone.tsx`. Aplica a máscara `maskPhone` a cada digitação e aceita 10 ou 11 dígitos (BR). Usa `textInputType="numeric"` como padrão.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida campo vazio e exibe `*` no rótulo. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado, roda antes da checagem de dígitos. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `inputMode` padrão `numeric`. `onChange`/`onBlur` são encadeados após a máscara/validação. |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `lengthMessage` | `string` | i18n `components.inputs.phone.invalid` | Não | Mensagem quando não há 10 ou 11 dígitos. |
| `invalidMessage` | `string` | i18n `components.inputs.phone.invalid` | Não | Fallback de `lengthMessage`. |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. O valor que o react-hook-form entrega (`watch`, `getValues`, `handleSubmit`) é SEMPRE o texto mascarado; para guardar só dígitos, tire na hora de salvar com `value.replace(/\D/g, "")`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo (`register(name, rules)`). O valor do formulário é o texto mascarado do `<input>`; `defaultValue` segue como o react-hook-form o entrega, e `reset()` com `register` não atualiza o DOM (limite conhecido do RHF): para `reset`/`setValue` por código, use `control`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base:** nenhuma.

Teste: "SgInputPhone shows the required asterisk when required is true". **Confirmado**.

**Acessibilidade** (a partir da versão 2026.12.3): dica de formato **só para leitor de tela** (`sr-only`, id `<id>-format`) ligada ao campo por `aria-describedby`; ela cobre **celular e fixo** (`(00) 00000-0000` e `(00) 0000-0000`) pela chave i18n nova `components.inputs.phoneFormatHint` (5 idiomas). O erro acessível vem do `SgInputText`.

Contrato de valor: o formulário guarda sempre o texto mascarado (`(11) 98765-4321`), aceita entrada crua ou mascarada, corta o excesso na máscara (`"11987654321999"` vira `(11) 98765-4321`) e tira o `55` de um número com DDI (`"+5511987654321"` vira `(11) 98765-4321`), inclusive em `defaultValue`, `setValue`, `reset` e `value`. Ver [[#Campos com máscara: contrato de valor]]. **Confirmado** (`stripPhoneDdi`, `maskPhoneInput` e `SgValueMaskContext` em `SgInputPhone.tsx`).

## SgInputCPF

Fonte: `src/inputs/SgInputCPF.tsx`. Aplica `maskCpf`, exige 11 dígitos e valida com `isValidCpf`. Particularidade: o `maxLength` passado ao `SgInputText` tem padrão **`18`**, embora o CPF mascarado tenha 14 caracteres. **Confirmado** (`maxLength={rest.maxLength ?? 18}`).

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida vazio (validação interna do wrapper). **Não** é repassado ao `SgInputText`: o rótulo não mostra `*` e nenhuma regra `required` é injetada no RHF. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado, roda antes das checagens de tamanho/dígito. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `inputMode` padrão `numeric`. |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `lengthMessage` | `string` | i18n `components.inputs.cpf.length` | Não | Mensagem quando não há 11 dígitos. |
| `invalidMessage` | `string` | i18n `components.inputs.cpf.invalid` | Não | Mensagem de dígito verificador inválido (`isValidCpf`). |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. O valor que o react-hook-form entrega (`watch`, `getValues`, `handleSubmit`) é SEMPRE o texto mascarado; para guardar só dígitos, tire na hora de salvar com `value.replace(/\D/g, "")`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo (`register(name, rules)`). O valor do formulário é o texto mascarado do `<input>`; `defaultValue` segue como o react-hook-form o entrega, e `reset()` com `register` não atualiza o DOM (limite conhecido do RHF): para `reset`/`setValue` por código, use `control`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base:** nenhuma.

O valor emitido em `onChange` e no RHF é a string **mascarada** (`000.000.000-00`), seja a entrada crua ou mascarada, e vale também para o que o host posta por código: `"529982247251234"` (`defaultValue`, `setValue`, `reset`, `value`) vira `529.982.247-25`, cortado na máscara como ao colar. Com `register`, `reset()` não atualiza o DOM (use `control`). Para só os dígitos, `value.replace(/\D/g, "")` ao salvar. Ver [[#Campos com máscara: contrato de valor]]. **Confirmado**: a máscara é aplicada ao `event.target.value` antes de propagar e ao valor externo (`maskExternal`).

## SgInputCNPJ

Fonte: `src/inputs/SgInputCNPJ.tsx`. Aplica `maskCnpj` e aceita CNPJ **alfanumérico**: 14 caracteres `[0-9A-Z]`, em maiúsculas. Valida com `isValidCnpj`. O `maxLength` padrão é `18`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida vazio (validação interna do wrapper). **Não** é repassado ao `SgInputText`: o rótulo não mostra `*` e nenhuma regra `required` é injetada no RHF. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado, roda antes das checagens. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `inputMode` padrão `text` (CNPJ alfanumérico). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `lengthMessage` | `string` | i18n `components.inputs.cnpj.length` | Não | Mensagem quando não há 14 caracteres alfanuméricos. |
| `invalidMessage` | `string` | i18n `components.inputs.cnpj.invalid` | Não | Mensagem de CNPJ inválido (`isValidCnpj`). |
| `validateWithPublicaCnpj` | `boolean` | `false` (falsy) | Não | Consulta o CNPJ (somente numérico) em serviço externo; sem dados → erro. Resultado cacheado para o último CNPJ. |
| `publicaCnpjErrorMessage` | `string` | `invalidMessage` / i18n | Não | Mensagem quando a consulta não retorna dados. |
| `publicaCnpjFetch` | `((cnpj: string) => Promise<unknown>)` | `fetch("https://publica.cnpj.ws/cnpj/<cnpj>")` | Não | Função de consulta substituível; retorna dados ou `null`. |
| `onPublicaCnpjResult` | `((data: unknown) => void)` | — | Não | Recebe o retorno da consulta (ou `null`). |
| `onPublicaCnpjError` | `((error: unknown) => void)` | — | Não | Recebe exceções da consulta (a validação então passa). |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. O valor que o react-hook-form entrega (`watch`, `getValues`, `handleSubmit`) é SEMPRE o texto mascarado; para guardar só dígitos, tire na hora de salvar com `value.replace(/\D/g, "")`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo (`register(name, rules)`). O valor do formulário é o texto mascarado do `<input>`; `defaultValue` segue como o react-hook-form o entrega, e `reset()` com `register` não atualiza o DOM (limite conhecido do RHF): para `reset`/`setValue` por código, use `control`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base:** nenhuma.

- A consulta externa só acontece para CNPJ totalmente numérico (`!/[A-Z]/.test(raw)`). É uma chamada de rede ao vivo para `https://publica.cnpj.ws/cnpj/<cnpj>`, salvo quando `publicaCnpjFetch` é passado.
- A validação é `async`. O erro é atualizado quando a promise resolve.
- **Contrato de valor:** o formulário guarda sempre o texto mascarado (`11.222.333/0001-81`); entrada crua ou mascarada; valor por código maior que a máscara é cortado (`"112223330001819999"` vira `11.222.333/0001-81`). Com `register`, `reset()` não atualiza o DOM (use `control`). Para só os dígitos, `value.replace(/\D/g, "")` ao salvar. Ver [[#Campos com máscara: contrato de valor]].
**Confirmado**.

## SgInputCPFCNPJ

Fonte: `src/inputs/SgInputCPFCNPJ.tsx`. Aplica `maskCpfCnpj`. Trata o valor como CNPJ quando há letra ou mais de 11 caracteres; caso contrário, como CPF. O `maxLength` padrão é `18`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida vazio (validação interna do wrapper). **Não** é repassado ao `SgInputText`: o rótulo não mostra `*` e nenhuma regra `required` é injetada no RHF. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado, roda antes das checagens. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `inputMode` padrão `text`. |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `lengthMessage` | `string` | i18n (`cpf.length` / `cnpj.length`) | Não | Mensagem de tamanho (vale para os dois tipos). |
| `invalidMessage` | `string` | i18n (`cpf.invalid` / `cnpj.invalid`) | Não | Mensagem de inválido (vale para os dois tipos). |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `onPublicaCnpjError` | `((error: unknown) => void)` | — | Não | Chamado quando a consulta falha (rede ou limite da API); a validacao passa. |
| `onPublicaCnpjResult` | `((data: unknown) => void)` | — | Não | Recebe o resultado da consulta (`null` quando nao achou). |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `publicaCnpjErrorMessage` | `string` | — | Não | Mensagem quando a base publica nao encontra o CNPJ. |
| `publicaCnpjFetch` | `((cnpj: string) => Promise<unknown>)` | — | Não | Consulta injetavel (testes sem rede). Padrao: https://publica.cnpj.ws. |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `validateWithPublicaCnpj` | `boolean` | — | Não | Quando o documento e um CNPJ numerico valido, confirma na base publica (publica.cnpj.ws) que ele existe. |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. O valor que o react-hook-form entrega (`watch`, `getValues`, `handleSubmit`) é SEMPRE o texto mascarado; para guardar só dígitos, tire na hora de salvar com `value.replace(/\D/g, "")`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo (`register(name, rules)`). O valor do formulário é o texto mascarado do `<input>`; `defaultValue` segue como o react-hook-form o entrega, e `reset()` com `register` não atualiza o DOM (limite conhecido do RHF): para `reset`/`setValue` por código, use `control`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base:** nenhuma.

- **Contrato de valor:** o formulário guarda sempre o texto mascarado; entrada crua ou mascarada; valor por código maior que a máscara é cortado, e com mais de 11 dígitos o valor é lido como CNPJ (`"529982247251234"` vira `52.998.224/7251-23`). Com `register`, `reset()` não atualiza o DOM (use `control`). Para só os dígitos, `value.replace(/\D/g, "")` ao salvar. Ver [[#Campos com máscara: contrato de valor]].

## SgInputPostalCode

Fonte: `src/inputs/SgInputPostalCode.tsx` → `COUNTRY_CONFIGS`. A máscara, o tamanho e o `inputMode` dependem de `country`.

| País | Máscara | Tamanho bruto aceito | `maxLength` padrão | `inputMode` |
|---|---|---|---|---|
| BR | `maskPostalCodeBR` | 8 | 10 | numeric |
| PT | `maskPostalCodePT` | 7 | 8 | numeric |
| US | `maskPostalCodeUS` | 5 ou 9 | 10 | numeric |
| ES | `maskPostalCodeES` | 5 | 5 | numeric |
| UY | `maskPostalCodeUY` | 5 | 5 | numeric |
| AR | `maskPostalCodeAR` | 4 ou 8 (alfanumérico) | 8 | text |
| PY | `maskPostalCodePY` | 6 | 6 | numeric |

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida vazio (validação interna do wrapper). **Não** é repassado ao `SgInputText`: o rótulo não mostra `*` e nenhuma regra `required` é injetada no RHF. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `(value: string) => string \| null` | — | Não | Validador customizado, roda antes da checagem de tamanho. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: o erro NOVO só aparece ao sair do campo (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes, a cada tecla); erro já visível acompanha cada tecla e `onValidation` sai a cada tecla. `false`: o erro aparece a cada tecla. Ver [[#Campos validados: erro no blur e bloqueio do envio]]. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `inputMode` padrão por país. |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `country` | `PostalCodeCountry` | `"BR"` | Não | País da máscara/validação: `BR`, `PT`, `US`, `ES`, `UY`, `AR`, `PY`. |
| `lengthMessage` | `string` | i18n `components.inputs.postalCode.<país>.length` | Não | Mensagem de tamanho. Tamanhos: BR 8, PT 7, US 5 ou 9, ES 5, UY 5, AR 4 ou 8 (alfanumérico), PY 6. |
| `invalidMessage` | `string` | i18n `components.inputs.postalCode.<país>.invalid` | Não | Mensagem de CEP inexistente (só usada com ViaCEP). |
| `validateWithViaCep` | `boolean` | `false` (falsy) | Não | Só para `country="BR"`: consulta o CEP; `erro: true` → inválido. Último CEP consultado é cacheado. |
| `viaCepErrorMessage` | `string` | `invalidMessage` / i18n | Não | Mensagem para CEP não encontrado. |
| `viaCepFetch` | `((cep: string) => Promise<ViaCepResponse>)` | `fetch("https://viacep.com.br/ws/<cep>/json/")` | Não | Função de consulta substituível. |
| `onViaCepResult` | `((data: ViaCepResponse) => void)` | — | Não | Recebe o `ViaCepResponse`. |
| `onViaCepError` | `((error: unknown) => void)` | — | Não | Recebe exceções da consulta (a validação passa). |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `type` | `HTMLInputTypeAttribute` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. O valor que o react-hook-form entrega (`watch`, `getValues`, `handleSubmit`) é SEMPRE o texto mascarado; para guardar só dígitos, tire na hora de salvar com `value.replace(/\D/g, "")`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo (`register(name, rules)`). O valor do formulário é o texto mascarado do `<input>`; `defaultValue` segue como o react-hook-form o entrega, e `reset()` com `register` não atualiza o DOM (limite conhecido do RHF): para `reset`/`setValue` por código, use `control`. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `hintText`, `prefixText`, `suffixText`, `type`, `placeholder`, `className`, `labelClassName`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `filled`, `enabled`, `textInputType`, `onClear`, `withBorder`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`.

**Removidas do contrato base:** nenhuma.

- `ViaCepResponse` (exportado) tem os campos `{cep?, logradouro?, complemento?, bairro?, localidade?, uf?, ibge?, gia?, ddd?, siafi?, erro?}`.
- A configuração de cada país tem um campo `placeholder` (por exemplo `"00000-000"`), mas ele **não é enviado ao `<input>`**: o placeholder visível continua sendo o do consumidor (ou o rótulo no modo flutuante). O formato vai ao leitor de tela por outra via (abaixo).
- **Acessibilidade** (a partir da versão 2026.12.3): dica de formato **só para leitor de tela** (`sr-only`, id `<id>-format`) ligada ao campo por `aria-describedby`, pela chave i18n nova `components.inputs.formatHint` (formato único do país; 5 idiomas). O erro acessível vem do `SgInputText`.

**Confirmado**.

- **Contrato de valor:** o formulário guarda sempre o texto mascarado do país (BR: `04538-132`); entrada crua ou mascarada; valor por código maior que a máscara é cortado (`"045381329999"` em `country="br"` vira `04538-132`). Com `register`, `reset()` não atualiza o DOM (use `control`). Para só os dígitos, `value.replace(/\D/g, "")` ao salvar. Ver [[#Campos com máscara: contrato de valor]].

## SgInputDate

Fonte: `src/inputs/SgInputDate.tsx`. Envolve um `SgInputText` com `type="date"` (widget nativo do navegador).

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `minDate` | `string \| Date` | — | Não | Data mínima (`"yyyy-MM-dd"` ou `Date`): atributo `min` e validação (`components.inputs.date.min`/`range`). |
| `maxDate` | `string \| Date` | — (atributo HTML `9999-12-31`) | Não | Data máxima: atributo `max` e validação. Sem valor, só o atributo recebe `9999-12-31` para conter o ano em 4 dígitos. |
| `alwaysFloat` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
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
| `validateOnBlur` | `boolean` | — | Não | — |
| `validation` | `((value: string) => string \| null)` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (37):** `required`, `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `error`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `prefixText`, `suffixText`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `enabled`, `textInputType`, `onClear`, `borderRadius`, `requiredMessage`, `showCharCounter`, `iconButtons`, `readOnly`, `validation`, `validateOnBlur`, `onValidation`.

**Removidas do contrato base (`Omit`) (1):** `type`.

- O rótulo é sempre estático, no topo da borda. O rótulo interno do `SgInputText` vira `sr-only`.
- O estilo do input é calculado pelo próprio `SgInputDate`. Para trocar a classe do `<input>`, use `inputProps.className`.
- `required`/`requiredMessage` **são repassados** ao `SgInputText` (a partir da versão 2026.12.4 de `@seedgrid/fe-components`; antes não eram): aparece `*` no rótulo, o `<input>` ganha `aria-required="true"` e, com `register`/react-hook-form, a regra `required`. `onValidation` não é repassado.
- O valor é a string ISO do input nativo (`yyyy-MM-dd`).
- O tema claro/escuro do picker vem de `color-scheme`, via `useDarkFlag()`.
- **Mensagens de erro:**
  - Chaves: `components.inputs.date.{invalid,min,max,range}`.
  - As datas aparecem como `dd/MM/yyyy`, exceto no locale `en-US`, que mantém o ISO.

**Confirmado**.

## SgInputBirthDate

Fonte: `src/inputs/SgInputBirthDate.tsx`. Envolve o `SgInputDate` e acrescenta a política de idade (`BirthDatePolicy` de `src/validators.ts`).

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `required` | `boolean` | `false` | Não | Valida vazio (`components.inputs.birthdate.required`). Não é repassado ao `SgInputText` (sem `*` e sem regra RHF automática). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `onEnter` | `() => void` | — | Não | Chamado ao receber foco. |
| `onExit` | `() => void` | — | Não | Chamado ao perder o foco (após a validação). |
| `requiredMessage` | `string` | i18n `components.inputs.birthdate.required` | Não | Mensagem de obrigatório. |
| `validateOnBlur` | `boolean` | `true` | Não | Valida idade no blur. |
| `onValidation` | `(message: string \| null) => void` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `minAge` | `number` | — | Não | Idade mínima: deriva `maxDate` (hoje − minAge anos) e valida via `validateBirthDate`. |
| `maxAge` | `number` | — | Não | Idade máxima: deriva `minDate` (hoje − maxAge anos). **Sem `minAge` nem `maxAge`, qualquer data preenchida gera o erro `components.validators.birthdate.configMissing`.** |
| `maxDate` | `string \| Date` | minAge derivado ou hoje | Não | Sobrescreve a data máxima derivada. |
| `minDate` | `string \| Date` | maxAge derivado | Não | Sobrescreve a data mínima derivada. |
| `alwaysFloat` | `boolean` | — | Não | — |
| `clearButton` | `boolean` | — | Não | — |
| `enabled` | `boolean` | — | Não | — |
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
| `onChange` | `((value: string) => void)` | — | Não | — |
| `onClear` | `(() => void)` | — | Não | — |
| `placeholder` | `string` | — | Não | — |
| `prefixIcon` | `ReactNode` | — | Não | — |
| `prefixText` | `string` | — | Não | — |
| `readOnly` | `boolean` | — | Não | — |
| `showCharCounter` | `boolean` | — | Não | — |
| `suffixText` | `string` | — | Não | — |
| `textInputType` | `"none" \| "text" \| "email" \| "search" \| "tel" \| "url" \| "numeric" \| "decimal"` | — | Não | — |
| `validation` | `((value: string) => string \| null)` | — | Não | — |
| `width` | `string \| number` | — | Não | — |
| `withBorder` | `boolean` | — | Não | — |
| `borderRadius` | `string \| number` | — | Não | Raio da borda (número = px). |
| `className` | `string` | classes internas | Não | SUBSTITUI toda a classe padrão do `<input>` (não concatena). Repassada ao `SgInputText`. |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `elevation` | `"sm" \| "md" \| "lg" \| "none"` | sombra `sm` | Não | Sombra: `none`, `md`, `lg`; qualquer outro valor (inclusive ausente) aplica `shadow-sm`. |
| `defaultValue` | `string` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>` nativo, espalhados depois dos atributos calculados (podem sobrescrevê-los). `ref`, `onChange` e `onBlur` são encadeados; `onFocus` de `inputProps` é chamado antes do tratamento interno (a partir da versão 2026.12.3 de `@seedgrid/fe-components`; antes não era: use `onEnter`). `value` torna o campo controlado. |
| `labelClassName` | `string` | — | Não | Classes extras no `<label>`. Repassada ao `SgInputText`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |

**Herdadas de `SgInputText` (tipo inalterado; ver contrato base) (32):** `maxLength`, `minLength`, `onChange`, `name`, `control`, `register`, `rules`, `id`, `label`, `labelText`, `labelPosition`, `labelWidth`, `labelAlign`, `elevation`, `prefixText`, `suffixText`, `inputProps`, `maxLengthMessage`, `minLengthMessage`, `minNumberOfWords`, `minNumberOfWordsMessage`, `prefixIcon`, `width`, `clearButton`, `enabled`, `textInputType`, `onClear`, `borderRadius`, `showCharCounter`, `iconButtons`, `readOnly`, `validation`.

**Removidas do contrato base (`Omit`) (1):** `type`.

Pegadinha (**Confirmado** em `validateBirthDate`): sem `minAge` nem `maxAge`, ao preencher qualquer data o componente mostra "Configuração inválida: informe minAge e/ou maxAge." (`components.validators.birthdate.configMissing`). Os exemplos do showcase sempre passam `minAge`/`maxAge`.

## SgInputNumber

Fonte: `src/inputs/SgInputNumber.tsx`. Versão: `@seedgrid/fe-components` 2026.12.2. Implementação própria, não deriva do `SgInputText`. A digitação é tratada tecla a tecla, em estado `{negative, intDigits, decDigits, hasDecimal}`; a edição no meio do texto e o colar são lidos pelo idioma (ver Teclas, Edição no meio e Colar). Os separadores vêm de `Intl.NumberFormat(i18n.locale)`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `id` | `string` | — | Sim | `id` do `<input>`. |
| `label` | `string` | — | Não | Rótulo. |
| `labelText` | `string` | — | Não | Rótulo; precedência sobre `label`. |
| `labelPosition` | `"float" \| "top" \| "left"` | `"float"` | Não | `float`, `top` ou `left`. |
| `labelWidth` | `string \| number` | `"11rem"` | Não | Largura do rótulo em `left`. |
| `labelAlign` | `"start" \| "center" \| "end"` | `"start"` | Não | Alinhamento do rótulo em `left`. |
| `elevation` | `"none" \| "sm" \| "md" \| "lg"` | sombra `sm` | Não | `none`, `md`, `lg`; demais → `shadow-sm`. |
| `hintText` | `string` | — | Não | Placeholder alternativo. |
| `prefixText` | `string` | — | Não | Afixo visual à esquerda (não entra no valor emitido). |
| `suffixText` | `string` | — | Não | Afixo visual à direita. |
| `decimals` | `number` | `2` | Não | Casas decimais (0 = inteiro; o milhar continua agrupado). |
| `allowNegative` | `boolean` | `true` | Não | Permite negativo (tecla `-` alterna o sinal). |
| `emptyValueIsNull` | `boolean` | `false` | Não | `false`: campo vazio vale `0` (o campo mostra `0,00`). `true`: vazio vale `null` (campo realmente vazio). Vale para `onChange`, formulário, botão limpar e `validation`. Substitui a antiga `emptyValue` (removida, sem alias). |
| `type` | `HTMLInputTypeAttribute` | `"text"` | Não | Atributo `type`. |
| `placeholder` | `string` | rótulo (float) | Não | Placeholder. |
| `className` | `string` | classes internas | Não | Substitui a classe padrão do `<input>`. |
| `labelClassName` | `string` | — | Não | Classes do rótulo. |
| `defaultValue` | `number \| string \| null` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `value`/`defaultValue` de `inputProps` servem como valor externo/inicial (número ou texto, ex.: `37.5` ou `"37,5"`); o `onChange` de `inputProps` recebe evento sintético cujo `value` é o texto com ponto e casas completas (`"37.50"`). |
| `maxValue` | `number` | — | Não | Máximo (`components.inputs.number.max`). |
| `minValue` | `number` | — | Não | Mínimo (`components.inputs.number.min`). |
| `required` | `boolean` | `false` | Não | Marca o campo como obrigatório: asterisco no rótulo, `aria-required` e mensagem ao sair do campo vazio (`onExit`). O vazio é `null` e só existe com `emptyValueIsNull`; o `0` é válido; sem `emptyValueIsNull` o vazio vale `0` e `required` só marca o asterisco. Vence `minValue`/`maxValue`/`validation` na ordem. (a partir da versão 2026.12.4 de `@seedgrid/fe-components`) |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem do obrigatório. |
| `minValueMessage` | `string` | i18n | Não | Mensagem de mínimo. |
| `maxValueMessage` | `string` | i18n | Não | Mensagem de máximo. |
| `prefixIcon` | `ReactNode` | — | Não | Ícone à esquerda. |
| `width` | `string \| number` | `"100%"` | Não | Largura do wrapper. |
| `clearButton` | `boolean` | `true` | Não | Botão limpar (volta a `0` ou, com `emptyValueIsNull`, a vazio/`null`). |
| `filled` | `boolean` | `false` | Não | Fundo preenchido. |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` desabilita. |
| `textInputType` | `"none" \| "email" \| "search" \| "tel" \| "text" \| "url" \| "numeric" \| "decimal"` | `"decimal"` | Não | `inputMode` do `<input>`. |
| `onEnter` | `(() => void)` | — | Não | Chamado ao receber foco. |
| `onExit` | `(() => void)` | — | Não | Chamado ao perder o foco (após a validação). |
| `onChange` | `((value: number \| null) => void)` | — | Não | Número a cada tecla, colagem ou limpeza (ex.: `1234.5`, `-3`); `null` somente com `emptyValueIsNull` e campo vazio. É o mesmo valor que vai para o formulário. |
| `onClear` | `(() => void)` | — | Não | Chamado ao limpar. |
| `withBorder` | `boolean` | `true` | Não | Exibe borda. |
| `borderRadius` | `string \| number` | — | Não | Raio da borda. |
| `iconButtons` | `ReactNode[]` | — | Não | Nós extras à direita. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura (ignora teclas/cola). |
| `validation` | `((value: number \| null) => string \| null)` | — | Não | Validador final; recebe o **mesmo número** do `onChange`. Roda também com o campo vazio: recebe `0` (padrão) ou `null` (com `emptyValueIsNull`). `minValue`/`maxValue` rodam antes. **Mudança que quebra:** antes recebia `string`. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |

- **Valor emitido (`onChange`, `onExternalChange` e formulário):** sempre **número** (`double`), nunca texto. `commitState` (`SgInputNumber.tsx`) converte o estado digitado com `Number(...)` (`stateToNumber`, em `numberParse.ts`) e entrega o mesmo número a `onChange` e ao formulário. Vazio: `0` (padrão) ou `null` com `emptyValueIsNull`.
- **Valor atribuído (`defaultValues`, `setValue`, `reset`, `inputProps.value`/`defaultValue`):** aceita número ou texto (`37.5`, `"37.5"`, `"37,5"`). O campo lê o valor (`parseCanonicalNumber`, em `numberParse.ts`; a prop canônica usa ponto decimal e não tem milhar: `1234.5` mostra `1.234,50` em pt-BR e `1,234.50` em en-US) e **corta** as casas além de `decimals` (não arredonda). O formulário guarda o que foi atribuído, sem converter; só a edição do usuário grava número. **Inferência** pelo código (nenhum ponto normaliza ao atribuir); o teste `tests/inputs-value-contract-dom.test.mjs` prova o que o campo exibe, não o tipo guardado no formulário.
- **Precisão:** o número é um `double`. Com muitas casas (ex.: 20 dígitos) o valor **emitido** perde precisão, embora o campo mantenha os dígitos digitados (CHANGELOG). Uma prop explícita para texto fica para uma versão futura.
- **Valor vazio:** o botão limpar e Backspace/Delete até apagar tudo levam a `0` (padrão) ou a `null` (`emptyValueIsNull`; `handleClear` e `handleKeyDown` em `SgInputNumber.tsx`). `onClear` não mudou.
- **Validação com o campo vazio:** `validation` é chamada com `0` ou `null` (`runValidation` em `SgInputNumber.tsx`), mas para exigir um valor use `required` (e `requiredMessage`), que roda antes e vence `minValue`, `maxValue` e `validation`. O zero conta como valor: `minValue` e `maxValue` valem também para o `0`; só o vazio de verdade (`null`, com `emptyValueIsNull`) fica sem erro de limite. `required` e `requiredMessage` tinham saído deste campo e **voltaram** (a partir da versão 2026.12.4 de `@seedgrid/fe-components`).
- **`externalValue`:** é a entrada interna que o `<Controller>` usa (`string | number | null`); **não** é prop pública (o tipo de base não é exportado). Para dar valor por código use `defaultValues`/`setValue`/`reset` do formulário ou `inputProps.value`.
- **Teclas** (teclado físico; o teclado virtual do celular chega como diferença de texto, que vira a tecla equivalente, então vale o mesmo):
  - `-` com o cursor no fim alterna o sinal; com o cursor no meio ou sobre uma seleção, `-` torna o número **negativo** (não alterna), respeitando `allowNegative`.
  - `_`: no meio do texto ou sobre uma seleção parcial, troca o sinal sem entrar no texto, respeitando `allowNegative`. Com **tudo selecionado**, a tecla substitui o valor e ele vira zero negativo (`-0`).
  - `.`, `,` e o separador do locale abrem a parte decimal.
  - Backspace/Delete apagam da direita para a esquerda no fim do texto; Backspace com o cursor no começo e Delete com o cursor no fim **não fazem nada**.
  - Ctrl/Meta/Alt e as teclas de navegação passam direto.
  - Com `decimals={0}` as teclas `.` e `,` são ignoradas; com decimais, as casas além de `decimals` são ignoradas (`handleKeyDown` e `applyNumberKey`).
  - Uma edição que **não muda o valor** (tecla não numérica no meio, apagar um separador de milhar) não dispara `onChange`, não grava no formulário e não marca o campo como interagido.
- **Erro acessível** (a partir da versão 2026.12.3): com erro, o `<input>` ganha `aria-invalid="true"` e `aria-describedby` (combinado com o do consumidor) para o texto de erro (`id="<id>-error"`, `role="alert"`). `SgInputDate` e `SgInputDateTime` já herdavam isto do `SgInputText`; `SgInputCurrency` e `SgStepperInput` seguem o mesmo padrão.
- **Edição no meio do texto** (cursor no meio ou trecho selecionado trocado por no máximo 1 caractere): o texto resultante é lido **estritamente pelo idioma**: em pt-BR `.` é milhar e `,` é decimal (en-US espelhado). Exemplo: campo `1.234` com `decimals={0}`, apagar o `2` dá `134`. Digitar no fim segue a máquina de teclas.
- **Inteiro também mostra separador de milhar.** O agrupamento é sempre aplicado, com `decimals={0}` inclusive: o ano `1984` aparece `1.984` em pt-BR (`1,984` em en-US). Só a exibição agrupa; `onChange` entrega o número puro (`1984`). **Não há prop** para desligar (`useGrouping`, `thousandSeparator` e `mask` não existem). Para ano, código ou número de documento use `SgInputText` com `textInputType="numeric"` e deixe só dígitos no `onChange` (`value.replace(/\D/g, "")`); `SgInputNumber` serve para quantidades. **Confirmado** (`formatWithGroup` e `stateToDisplay` em `numberParse.ts`).
- **Colar e autopreencher** (também colar sobre a seleção, Ctrl+A + Ctrl+V, e a troca do texto inteiro pelo autopreenchimento): só contam dígitos, `.`, `,` e `-`; `-` em qualquer posição torna o valor negativo se `allowNegative` (senão é ignorado). O separador decimal é descoberto assim: se há `.` e `,`, o **último** é o decimal; se há só um tipo e ele é o milhar do idioma, é milhar quando todos os grupos depois do primeiro têm 3 dígitos, senão é decimal; se há só um tipo e ele é o decimal do idioma, o último é o decimal. Resultado: em pt-BR, colar `1234.98` e `1.234,98` dão `1.234,98`; em en-US, colar `1234,98` e `1,234.98` dão `1,234.98`. Com `decimals={0}` a parte decimal é **descartada sem arredondar** (`12,7` vira `12`); `1.984` colado em pt-BR vira `1984` (grupos de 3 = milhar). **Confirmado** (`parseLocaleNumberText` em `numberParse.ts` e `handlePaste`).
- **RHF:** com `register`, o número é enviado como evento sintético `{target: {name, value}}`; com `control`, por `field.onChange(numero)`. Leitura: `getValues("campo")` devolve `number` depois da edição. Exemplo completo (carregar da API, editar, salvar): [[SeedGrid/SeedGrid-components/react/inputs-texto/Exemplos#CRUD com valores da API (número, moeda e data/hora)|CRUD com valores da API]].

**Confirmado**.

## SgInputCurrency

Fonte: `src/inputs/SgInputCurrency.tsx`. Versão: `@seedgrid/fe-components` 2026.12.2. Mesma mecânica do `SgInputNumber`. O símbolo, a posição dele e os separadores vêm de `Intl.NumberFormat(locale, {style: "currency", currency})`. **Diferença**: não tem `labelPosition`, `labelWidth`, `labelAlign` nem `elevation`, então o rótulo é sempre flutuante. **Confirmado** pelo tipo.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `id` | `string` | — | Sim | `id` do `<input>`. |
| `label` | `string` | — | Não | Rótulo. |
| `labelText` | `string` | — | Não | Rótulo; precedência sobre `label`. |
| `hintText` | `string` | — | Não | Placeholder alternativo. |
| `prefixText` | `string` | — | Não | Afixo visual extra, combinado com o símbolo quando este fica à esquerda. |
| `suffixText` | `string` | — | Não | Afixo visual extra, combinado com o símbolo quando este fica à direita. |
| `decimals` | `number` | casas da moeda (`Intl`) | Não | Casas decimais; padrão = `maximumFractionDigits` da moeda (BRL 2, JPY 0). |
| `allowNegative` | `boolean` | `true` | Não | Permite negativo (tecla `-` alterna o sinal). |
| `emptyValueIsNull` | `boolean` | `false` | Não | `false`: campo vazio vale `0` (o campo mostra `0,00`). `true`: vazio vale `null` (campo realmente vazio). Vale para `onChange`, formulário, botão limpar e `validation`. Substitui a antiga `emptyValue` (removida, sem alias). |
| `currency` | `string` | `"BRL"` | Não | Código ISO 4217 (convertido para maiúsculas). |
| `locale` | `string` | locale do i18n | Não | Locale para separadores/posição do símbolo. |
| `currencyDisplay` | `"symbol" \| "name" \| "narrowSymbol" \| "code"` | `"symbol"` | Não | `symbol`, `narrowSymbol`, `code`, `name` (`Intl.NumberFormat`). |
| `currencySymbolOverride` | `string` | — | Não | Símbolo customizado. |
| `currencySymbolPlacement` | `"auto" \| "prefix" \| "suffix"` | `"auto"` | Não | `auto` (pelo locale), `prefix`, `suffix`. |
| `showCurrencySymbol` | `boolean` | `true` | Não | Exibe o símbolo. |
| `useGrouping` | `boolean` | `true` | Não | Separador de milhar. |
| `type` | `HTMLInputTypeAttribute` | `"text"` | Não | Atributo `type`. |
| `placeholder` | `string` | rótulo (float) | Não | Placeholder. |
| `className` | `string` | classes internas | Não | Substitui a classe padrão do `<input>`. |
| `labelClassName` | `string` | — | Não | Classes do rótulo. |
| `defaultValue` | `number \| string \| null` | — | Não | Valor padrão não controlado, com o mesmo nome do Flutter (se vier também `inputProps.defaultValue`, o de `inputProps` **vence**). Preenche também o valor que chega depois da montagem, enquanto o campo está intocado; o formulário e o `value` mandam. Ver "Valor padrão e obrigatório nos campos de texto". |
| `inputProps` | `(InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos do `<input>`; `value`/`defaultValue` de `inputProps` servem como valor externo/inicial (número ou texto, ex.: `37.5` ou `"37,5"`); o `onChange` de `inputProps` recebe evento sintético cujo `value` é o texto com ponto e casas completas (`"37.50"`). |
| `maxValue` | `number` | — | Não | Máximo (`components.inputs.number.max`). |
| `minValue` | `number` | — | Não | Mínimo (`components.inputs.number.min`). |
| `required` | `boolean` | `false` | Não | Marca o campo como obrigatório: asterisco no rótulo, `aria-required` e mensagem ao sair do campo vazio (`onExit`). O vazio é `null` e só existe com `emptyValueIsNull`; o `0` é válido; sem `emptyValueIsNull` o vazio vale `0` e `required` só marca o asterisco. Vence `minValue`/`maxValue`/`validation` na ordem. (a partir da versão 2026.12.4 de `@seedgrid/fe-components`) |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem do obrigatório. |
| `minValueMessage` | `string` | i18n | Não | Mensagem de mínimo. |
| `maxValueMessage` | `string` | i18n | Não | Mensagem de máximo. |
| `prefixIcon` | `ReactNode` | — | Não | Ícone à esquerda. |
| `width` | `string \| number` | `"100%"` | Não | Largura do wrapper. |
| `clearButton` | `boolean` | `true` | Não | Botão limpar (volta a `0` ou, com `emptyValueIsNull`, a vazio/`null`). |
| `filled` | `boolean` | `false` | Não | Fundo preenchido. |
| `enabled` | `boolean` | `true` (efetivo) | Não | `false` desabilita. |
| `textInputType` | `"none" \| "email" \| "search" \| "tel" \| "text" \| "url" \| "numeric" \| "decimal"` | `"decimal"` | Não | `inputMode` do `<input>`. |
| `onEnter` | `(() => void)` | — | Não | Chamado ao receber foco. |
| `onExit` | `(() => void)` | — | Não | Chamado ao perder o foco (após a validação). |
| `onChange` | `((value: number \| null) => void)` | — | Não | Número a cada tecla, colagem ou limpeza (ex.: `1234.56`, sem símbolo nem separador de milhar); `null` somente com `emptyValueIsNull` e campo vazio. É o mesmo valor que vai para o formulário. |
| `onClear` | `(() => void)` | — | Não | Chamado ao limpar. |
| `withBorder` | `boolean` | `true` | Não | Exibe borda. |
| `borderRadius` | `string \| number` | — | Não | Raio da borda. |
| `iconButtons` | `ReactNode[]` | — | Não | Nós extras à direita. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura (ignora teclas/cola). |
| `validation` | `((value: number \| null) => string \| null)` | — | Não | Validador final; recebe o **mesmo número** do `onChange`. Roda também com o campo vazio: recebe `0` (padrão) ou `null` (com `emptyValueIsNull`). `minValue`/`maxValue` rodam antes. **Mudança que quebra:** antes recebia `string`. |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida no blur (e na digitação após interação); `false`: valida a cada alteração. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |

- **Mesmo contrato do `SgInputNumber`** (`SgInputCurrency.tsx`): `onChange` e o valor do formulário são **número** (`1234.56`), `emptyValueIsNull` (padrão `false`) escolhe `0` ou `null` para o vazio, e `validation` recebe `number | null` e roda também com o campo vazio. `emptyValue` foi removida, sem alias.
- **Atribuir valor:** `defaultValues`, `setValue`, `reset` e `inputProps.value`/`defaultValue` aceitam número ou texto (`1234.56`, `"1234,56"`); o formulário guarda o que foi atribuído e só a edição grava número. Casas além de `decimals` são cortadas no campo. Muitas casas (ex.: 20 dígitos) perdem precisão no valor emitido (`double`).
- **`externalValue`** é interno, como no `SgInputNumber` (não é prop pública).
- **Teclas, edição no meio e colar:** iguais às do `SgInputNumber` (`-` e `_`, Backspace no começo e Delete no fim sem efeito, edição que não muda o valor sem `onChange`, leitura pelo idioma). Os separadores vêm da prop `locale` (padrão: o do provider); colar `1234.98` em pt-BR dá `1.234,98` (com o símbolo).

**Confirmado** no código.

## SgInputOTP

Fonte: `src/inputs/SgInputOTP.tsx`. Usa um `<input>` por slot e um `<input type="hidden" name>` com o valor bruto, que serve para formulários nativos e para o `register`. É o único do grupo com `forwardRef`.

| Prop | Tipo | Padrão | Obrigatória | Descrição |
|---|---|---|---|---|
| `name` | `string` | — | Não | Nome do campo no react-hook-form. Só tem efeito junto com `control` ou `register` (ver contrato RHF). |
| `control` | `any` | — | Não | `Control` do `useForm()`; com `name`, envolve o componente em `<Controller>`. |
| `register` | `UseFormRegister<any>` | — | Não | `register` do `useForm()`; com `name`, registra o elemento nativo. |
| `rules` | `RegisterOptions<any>` | — | Não | Regras de validação do RHF (`RegisterOptions`). |
| `error` | `string` | — | Não | Erro externo; precedência sobre o interno. |
| `id` | `string` | — | Sim | Base dos ids dos slots. |
| `label` | `string` | — | Não | Rótulo; também prefixo do `aria-label` de cada slot. |
| `hintText` | `string` | — | Não | Texto de ajuda abaixo dos slots. |
| `mask` | `string` | `"999999"` | Não | Máscara: `9` = dígito, `#` = alfanumérico, qualquer outro caractere = separador fixo. Máscara sem slots cai no padrão. |
| `value` | `string` | — | Não | Valor controlado (bruto ou mascarado; caracteres são distribuídos nos slots). |
| `defaultValue` | `string` | — | Não | Valor inicial não controlado. |
| `className` | `string` | — | Não | Classes do wrapper externo. |
| `groupClassName` | `string` | — | Não | Classes do grupo de slots (`role="group"`). |
| `slotClassName` | `string` | — | Não | Classes de cada slot. |
| `separatorClassName` | `string` | — | Não | Classes dos separadores. |
| `inputProps` | `(Omit<InputHTMLAttributes<HTMLInputElement>, "value" \| "defaultValue"> & { ref?: Ref<HTMLInputElement>; })` | — | Não | Atributos aplicados aos `<input>` de slot (exceto `value`/`defaultValue`); `autoComplete` padrão `one-time-code` no 1º slot. |
| `width` | `string \| number` | `fit-content` | Não | Largura do wrapper (número = px). |
| `enabled` | `boolean` | `true` | Não | `false` desabilita os slots. |
| `readOnly` | `boolean` | `false` | Não | Somente leitura. |
| `required` | `boolean` | `false` | Não | Valida vazio e injeta `required` nas rules RHF. |
| `requiredMessage` | `string` | i18n `components.inputs.required` | Não | Mensagem para campo obrigatório vazio. |
| `validation` | `((rawValue: string, maskedValue: string) => string \| null)` | — | Não | `(rawValue, maskedValue) => string \| null`. |
| `autoFocus` | `boolean` | `false` | Não | A partir da versão 2026.12.3 de `@seedgrid/fe-components`: ao montar, foca o primeiro slot vazio (o último, se já completo); não foca se estiver desabilitado ou `readOnly`. O foco é decidido uma vez, na montagem: valor controlado que chega depois não o reposiciona. Quem usava `inputProps.autoFocus` passa a cair no primeiro slot vazio (antes, no slot 0). |
| `validateOnBlur` | `boolean` | `true` | Não | `true`: valida ao sair do grupo; `false`: valida a cada alteração. |
| `onValidation` | `((message: string \| null) => void)` | — | Não | Recebe a mensagem de erro corrente ou `null` a cada validação. |
| `onChange` | `((maskedValue: string) => void)` | — | Não | Valor MASCARADO a cada alteração (ex.: `"AB1-2C3-45"`). |
| `onRawChange` | `((rawValue: string) => void)` | — | Não | Valor BRUTO (só os caracteres dos slots). |
| `onComplete` | `((value: string) => void)` | — | Não | Disparado quando todos os slots estão preenchidos; recebe o valor mascarado. |
| `onEnter` | `(() => void)` | — | Não | Foco entra no grupo de slots. |
| `onExit` | `(() => void)` | — | Não | Foco sai do grupo de slots. |
| `onClear` | `(() => void)` | — | Não | Chamado quando o valor passa de não vazio para vazio. |

**Ref (`SgInputOTPRef`, exportado)**:

| Método | Assinatura | Efeito |
|---|---|---|
| `focus` | `(slotIndex?: number) => void` | Foca e seleciona o slot. O padrão é `0`. |
| `clear` | `() => void` | Esvazia os slots e foca o primeiro. |
| `getRawValue` | `() => string` | Valor bruto. |
| `getMaskedValue` | `() => string` | Valor com separadores. |

- **Acessibilidade:**
  - O container tem `role="group"`, com `aria-label` igual ao rótulo ou ao i18n `components.inputs.otp.group`, e `aria-invalid` quando há erro.
  - Cada slot tem `aria-label` = `"<rótulo> N"` ou i18n `components.inputs.otp.slot`.
  - O primeiro slot usa `autoComplete="one-time-code"`.
  - O teste `tests/inputs-i18n.test.mjs` cobre os rótulos traduzidos.
  - A partir da versão 2026.12.3: o grupo ganha `aria-describedby` para a dica (`<id>-hint`) e o erro (`<id>-error`, agora com `role="alert"`); uma região `aria-live="polite"` não verbosa anuncia "código completo" ao completar e "faltam N" apenas na primeira interação e ao sair do campo incompleto (nada a cada tecla nem no carregamento). Chaves i18n novas `components.inputs.otp.remaining` e `components.inputs.otp.complete` (5 idiomas).
- **Comportamento:** colar distribui os caracteres aceitos a partir do slot atual. Caracteres que não combinam com o tipo do slot são ignorados.
- **`autoFocus`** (a partir da versão 2026.12.3 de `@seedgrid/fe-components`): use na tela cujo único propósito é digitar o código (por exemplo, a verificação em dois fatores), para o usuário não precisar clicar. Não use em tela com outros campos antes do código (cadastro, entrada por código de convite). O scaffold de 2FA do `seedgrid-fe-security` já usa `autoFocus`; sai na versão 2026.12.3 de `@seedgrid/fe-components`. As telas de cadastro e de entrada com código não usam.

**Confirmado**.

## Cuidados de uso

- **Idioma padrão:** sem `SgComponentsI18nProvider`, as mensagens de validação saem em `en-US`, o padrão do i18n global; para português, envolva a aplicação com o provider em `pt-BR`. **Confirmado** (`src/i18n/index.ts`, `DEFAULT_I18N.locale = "en-US"`; `SgComponentsI18nProvider.meta.ts`).
- **`SgInputBirthDate`, `minAge`/`maxAge`:** informe `minAge` e/ou `maxAge`. Sem nenhum dos dois, qualquer data preenchida gera a mensagem de erro de configuração (`components.validators.birthdate.configMissing`); `minAge > maxAge` também gera erro de configuração. Campo vazio e não obrigatório não valida. **Confirmado** (`src/validators.ts`, `validateBirthDate`; `src/inputs/SgInputBirthDate.tsx`, `runValidation`).
- **`SgInputCNPJ`, consulta pública:** com `validateWithPublicaCnpj`, o componente faz uma chamada HTTP real a `https://publica.cnpj.ws/cnpj/<14 dígitos>` (resposta não 2xx conta como "não encontrado"). A consulta só ocorre depois que o dígito verificador é válido e quando o CNPJ não é alfanumérico, e o resultado do último CNPJ consultado fica em cache no componente. Em testes, injete `publicaCnpjFetch={async () => ({ ok: true })}` (qualquer retorno verdadeiro vale como "encontrado"; `null` vale como "não encontrado"). Erro de rede ou exceção do fetch chama `onPublicaCnpjError` e não bloqueia a validação. **Confirmado** (`src/inputs/SgInputCNPJ.tsx`; `src/inputs/publicaCnpj.ts`, `defaultPublicaCnpjFetch`).
- **`SgInputPassword`, `maxLength` padrão:** o campo limita a entrada a 15 caracteres quando `maxLength` não é informado. Em política de senha mais longa (por exemplo `minSize` acima de 15), informe `maxLength` explicitamente. **Confirmado** (`src/inputs/SgInputPassword.tsx`, `maxLength={maxLength ?? 15}`).
- **`SgInputPassword`, gerador de senha:** `createNewPasswordButton` exibe o botão que gera uma senha aleatória respeitando a política; o tamanho vem de `newPasswordLength` (padrão `minSize`) e nunca de `maxLength`, que só serve de teto. `onValidation` recebe a primeira regra pendente ou `null`. **Confirmado** (`SgInputPassword.tsx`, comentário de `newPasswordLength` e cálculo do alvo).
- **Campos com máscara (CPF, CNPJ, CPFCNPJ, Telefone, CEP), valor do formulário:** é sempre o texto **mascarado**, com `control`, com `register` e em uso avulso; aceita entrada crua ou mascarada; valor por código (`defaultValue`, `setValue`, `reset`, `value`) maior que a máscara é cortado, igual a colar e a digitar; telefone com DDI `+55` perde o `55`. Com `register`, `reset()` não atualiza o DOM (limite do RHF; use `control`). Quem quer só dígitos tira na hora de salvar com `value.replace(/\D/g, "")`. Detalhes em [[#Campos com máscara: contrato de valor]]. **Confirmado** (`SgInputText.tsx`, `masks.ts`).
- **`SgInputOTP`, três saídas:** `onChange` entrega o valor mascarado, `onRawChange` o valor bruto, e `onComplete` (com o valor mascarado) dispara quando todos os slots estão preenchidos. **Confirmado** (`src/inputs/SgInputOTP.tsx`; exemplo `sg-input-otp/samples/colagem-on-complete.tsx.sample`).
- **`SgInputCurrency` e `SgInputNumber`, valor emitido ao formulário:** `onChange` e o valor gravado pelo usuário no `react-hook-form` são **número** (`37.5`), com `0` ou `null` (`emptyValueIsNull`) para o vazio. Mudança que quebra em relação ao texto `"37.00"` de antes: backends que esperavam texto devem aceitar número no JSON. O valor **atribuído** pelo host (`defaultValues`, `setValue`, `reset`) fica como foi atribuído (número ou texto), então atribua número. Números com muitas casas viram `double` e perdem precisão. **Confirmado** (`SgInputNumber.tsx`, `SgInputCurrency.tsx`, `CHANGELOG.md`).
- **`SgInputCurrency` e `SgInputNumber`, `validation`:** o tipo é `(value: number | null) => string | null`; é chamada também com o campo vazio (`0` ou `null`). Quem escreveu `validation` com `value: string` precisa ajustar. **Confirmado**.

## Fontes

- `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/inputs/*.tsx` (componentes) e `*.meta.ts` (metadados de IA)
- `front/seedgrid-fe-components/packages/seedgrid-fe-components/src/rhf.ts`, `src/validators.ts`, `src/masks.ts`, `src/i18n/*.ts`
- `front/seedgrid-fe-components/packages/seedgrid-fe-components/tests/inputs-dom.test.mjs`, `inputs-i18n.test.mjs`, `rhf.test.mjs`, `rhf-components-contract.test.mjs` (lidos; **não executados**)
