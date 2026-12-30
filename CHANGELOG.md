# Changelog

Formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). A versão do pacote (`package.json`) é a mesma do conteúdo (`seedgridKB/manifest.json`). Atualize este arquivo no mesmo commit do bump.

## [Não lançado]

## [0.11.4] — 2026-12-30

> Release 0.11.4 (ressalvas do revisor sobre a skill `sg-status-plan`). Só script, teste e SKILL.md; sem comando nem flag novos (patch).

### Corrigido
- **`sg-status-plan`: "Ações manuais suas" só com responsável dono, e a resposta cola o quadro completo.** "Ação manual do dono" continua casando sempre; "teste real do dono" só casa quando o responsável da nota (`Quem resolve`) inclui "dono". Tarefa de outro papel que apenas espera o teste do dono (ex.: P246.F12.T5, responsáveis `documentador e extension-java`) sai do bloco; F12.T2 e F12.T3 ficam. Critério registrado na `SKILL.md`. Novos testes em `tests/status-plan.test.ts`: tarefa `[?]` só em "Perguntas abertas" (sem duplicar), pergunta longa cortada em fim de palavra com `…` sem parêntese ou crase aberto, e o caso do "teste real do dono" com e sem dono. A linha da 0.11.3 não citava a regra do passo 4 da `SKILL.md`: a resposta final deve colar o quadro completo (todas as fases, situação geral e "O que precisa do dono") no texto, porque a saída do comando pode não chegar ao usuário.

## [0.11.3] — 2026-12-30

> Release 0.11.3 (skill `sg-status-plan` e correção do mailer da `security`, regra BE-80). Sem comando nem flag novos (patch).

### Adicionado
- **Skill `sg-status-plan` (pedido do dono em 2026-12-29).** Lista o status de um plano por fase em quadro (`## Fase Fn: título (x de y ✅)` e tabela `Tarefa | Descrição | Status | Impedimento`), com situação geral e a seção "O que precisa do dono" em três blocos (perguntas abertas, aguardando o "pode", ações manuais; tarefas dentro da fase em ordem numérica; cortes de texto em fim de palavra, sem parêntese aberto). O script `status-quadro.mjs` (sem dependência, reaproveita o parser do `sg-plan-goal/scripts/controle.mjs`) é determinístico: o impedimento vem do estado real do `depende-de` e a linha `Pendencia:` entra só como nota secundária (marcada como possivelmente velha quando o que ela aguarda já está ✅). Só lê o texto do plano; não confere evidência. Vale no host e na plataforma (a plataforma recebe a skill pela base, sem registro no overlay). Aceita número do plano ou caminho do `.md`.

### Corrigido
- **Regra `BE-80` do AIDLC: mailer da `security` e `dev.env` por bloco (pedido do dono em 2026-12-29).** A varredura (`sg-auditar-produto` e o check do `seedgrid-ai update`) acusa produto já gerado com: (a) `seedgrid.security.mailer.*=${...}` no `application.properties`; (b) `SECURITY_MAILER_*` sem o prefixo `SEEDGRID_` em env, `run.sh`, docs e workflows; (c) chave duplicada no `dev.env`/`dev.env.example` (a última vence e esconde o valor certo; causa do 535 no cadastro do `odontocloud`); (d) variável de mailer (security, subdomain-tenancy, backup) fora do bloco `# ===== ... =====` da sua extension. Check `sg-diagnostico/scripts/checks/check-mailer-env.mjs`, entrada no `regras-por-versao.json` (entra na 0.11.3), regra `BE-80` em `backend-seedgrid.md` e casos ruim/bom em `tests/varredura-casos.ts`. A correção do (c)/(d) é rodar `node .ai/skills/sg-new-product/scripts/agrupar-env.mjs backend/dev.env`.
- **`dev.env` e `dev.env.example` do produto saem agrupados por bloco comentado (pedido do dono em 2026-12-29).** O gerador acrescentava as variáveis que faltavam numa seção `# --- Adicionado pelo sg-new-product ---` no fim, o que espalhava as chaves de cada mailer; ao reescrever à mão no `odontocloud` surgiu chave duplicada e a última valeu (erro 535 no cadastro). Novo módulo `sg-new-product/scripts/agrupar-env.mjs` (também CLI: `node agrupar-env.mjs <arquivo> [--check]`): um bloco `# ===== Título (extension) =====` por extension/finalidade (e-mail de boas-vindas e recuperação de senha (security), e-mail de confirmação do subdomínio (subdomain-tenancy), e-mail do backup (backup), JWT, avatar, 2FA, auditoria, billing etc.), os comentários acompanham a variável, chave duplicada vale a última e é reportada, e o número de chaves é conferido. O `scaffold` roda o agrupamento ao final e a `reconfigurar` o roda no `backend/dev.env`, então o produto nunca mais tem a seção "Adicionado" nem chave espalhada. Os `dev.env.example` dos 4 boilerplates foram reagrupados. O `dev.env.example` também não leva mais nada de produção: o agrupador descarta os comentários (ou trechos de comentários seguidos) que falam de produção, `openssl`, Stripe live, `PRD` etc. (o passo a passo fica em `docs/publicar-em-producao.md`) e reduz variável comentada a `# NOME=`; o banner "NUNCA USE ESTES VALORES EM PRODUCAO" e os "# SO PARA TESTE" ficam. Guardião novo em `scaffold-produto.test.ts` (duplicata, variável fora de bloco, seção "Adicionado", produção no exemplo).
- **Produto gerado não mapeia mais o mailer da extension `security` (pedido do dono em 2026-12-29).** Os 4 boilerplates (`login-tenancy-b2b`, `login-tenancy-b2c`, `modular`, `subdomain-tenancy`) gravavam `seedgrid.security.mailer.{from,host,port,start-tls,username,password,auth-methods}=${SECURITY_MAILER_*}` no `application.properties` e usavam `SECURITY_MAILER_*` no `dev.env.example`, `run.sh`, README e `docs/publicar-em-producao.md`. A extension lê `${SEEDGRID_SECURITY_MAILER_*}` direto do ambiente (como já faziam `SEEDGRID_SUBDOMAIN_TENANCY_MAILER_*` e `SEEDGRID_BACKUP_MAILER_*`), então o nome curto fazia o e-mail (cadastro, reset de senha) cair no padrão e não chegar. Agora o mapeamento sai e as variáveis passam a `SEEDGRID_SECURITY_MAILER_*` (também na `matriz-produto.json` e na KB `Mailpit-uso`/`Propriedades-para-subir`). Novo guardião em `scaffold-produto.test.ts` falha se o mapeamento ou o nome curto reaparecer. Produtos já gerados precisam da correção à mão (remover as linhas `seedgrid.security.mailer.*` e renomear as variáveis no `dev.env`/segredos de produção).

## [0.11.2] — 2026-12-29

> Release 0.11.2 (pós-P211). Correção do `seedgrid-ai update` e ajuste de KB; sem comando, flag nem regra nova (patch).

### Corrigido
- **`seedgrid-ai update` sobe os pins literais da `matriz-produto.json`.** Antes só lia boilerplates e catálogo; o `seedgrid-apikeys` do produto `modular` antigo (2026.12.1) não subia. Agora o `update` lê também `pom_adicionar` ("br.com.seedgrid:artefato:versão") e leva o `seedgrid-apikeys` de 2026.12.1 para 2026.12.5; produto já na 2026.12.5 (ou mais novo) não muda, e nunca rebaixa. Pelo mesmo caminho, `cities` e os provedores `cache-redis`, `cache-valkey` e `cache-dragonfly` (2026.11.0) também passam a ser levados à versão da matriz quando o produto está atrás. Testes em `tests/update-pin-apikeys.test.ts` (caso e controle). Resolve a ressalva da 0.11.1.
- **`branch-status.test.ts` não trava mais sem dizer o comando**: os ajudantes de `git` do teste ganham timeout (120 s por `git`, 180 s para o `node branch-status.mjs`) e a falha cita o comando e a pasta. O script da skill `sg-branch-status` não muda.

### Alterado
- **KB de host da `audit`** (`Extensions/audit/Visao-geral.md`): removidos os dois "a confirmar" de "Como sair da versão ruim" (o toolkit 0.11.1 com a audit 2026.12.3 já está publicado; produto novo vem certo; `update` sobe os pins) e a ressalva do `apikeys` do `modular` antigo agora diz que a 0.11.2 o sobe.
- **Flutter `SgAvatar`: `semanticLabel` renomeada para `ariaLabel` (breaking, sem apelido).** A prop passa a ter o nome do React (no React a prop pública é o atributo `aria-label`). Vale a partir da `main` (adf9314) do repositório Flutter, consumido por git, sem número de versão pub. `SgBadge.semanticLabel` já havia sido renomeada antes e não muda. Atualizados `feedback-e-exibicao/API.md` e `Visao-geral.md`.

## [0.11.1] — 2026-12-28

> Release 0.11.1 (P211, cascata da audit 2026.12.3). Só pins e KB; sem comando nem regra nova.

### Alterado
- **Pins das extensions levados às versões finais da cascata do P211 (audit 2026.12.3).** Boilerplates (`backend/pom.xml`): `login-tenancy` 2026.12.1 → 2026.12.3 (b2b e b2c), `subdomain-tenancy` 2026.12.1 → 2026.12.3, `security-social` (b2c) 2026.12.1 → 2026.12.5; modular: `security` 2026.12.1 → 2026.12.4, `audit` 2026.12.0 → 2026.12.3, `user-notifications` 2026.12.0 → 2026.12.3. `matriz-produto.json`: `seedgrid-apikeys` 2026.12.1 → 2026.12.5. Nenhum pin do catálogo apontava para versão queimada; os modelos de tenancy 2026.12.1 puxavam a audit queimada pelo BOM. Não fixar audit 2026.12.1 e 2026.12.2 nem backup 2026.12.4. O `seedgrid-ai update` sobe só os pins que o catálogo e os boilerplates citam: o `seedgrid-apikeys` de um produto modular antigo (2026.12.1) não sobe sozinho; suba à mão para 2026.12.5.
- **KB de host da `audit` 2026.12.3 (P211.F4.T1/T4).** `audit`: contrato do "antes" na camada A (`before` nulo com `beforeUnavailable=true` quando a linha não estava na sessão do chamador, e o que não está provado), edição concorrente e auditoria com bloqueio, exemplos, SPIs e enums; versões `audit` 2026.12.1 e 2026.12.2 queimadas e **como sair da versão ruim** (produto novo já vem certo; produto existente: `seedgrid-ai update` sobe os pins, ou suba à mão no `pom.xml`; conferir com `mvn dependency:tree`). `login-tenancy` e `subdomain-tenancy`: carimbo `companyPublicId` e 403 no `subdomain-tenancy`. `backup`, `billing` e `apikeys`: aviso de versões queimadas e qual usar. `Versoes.md` e `Catalogo-de-enums.md` regerados.

## [0.11.0] — 2026-12-28

### Adicionado
- **`sg-review` confere o campo SeedGrid sem formulário (pedido do dono em 2026-12-19).** Nova busca mecânica: Flutter, arquivo `.dart` com `SgInputCPF`, `SgInputCNPJ`, `SgInputCPFCNPJ`, `SgInputPhone`, `SgInputPostalCode` ou `SgInputEmail` sem `SgForm`/`handleSubmit` é reportado como `FE-52`; React, validação própria de dígito verificador de CPF/CNPJ fora do componente é reportada como `FE-28`. Sem id novo nesta busca (usa `FE-28` e `FE-52`); trata showcase e testes como falso positivo.
- **Regra `FE-59` (id novo, P210): componente novo nasce com papéis ARIA, teclado e teste de ARIA.** Vale para o componente local que o produto cria quando não existe um SeedGrid equivalente (FE-02, HO-10). `frontend-seedgrid.md` (linha 10) passa a dizer "`FE-55` a `FE-59`" nas regras comuns a React e Flutter.
- **KB de acessibilidade dos componentes de entrada (P210), React `@seedgrid/fe-components` 2026.12.3.** Notas `API.md` de `inputs-texto`, `inputs-selecao`, `inputs-midia`, `editor`, `navegacao-e-overlay` e `datatable` descrevem a semântica ARIA real: `combobox` do `SgAutocomplete`/`SgCombobox`, `aria-invalid`/`aria-describedby` e erro com `role="alert"`, grupos com `aria-describedby`, `SgRating` como `slider`, barra do `SgTextEditor` como `toolbar`, regiões `role="status"` na câmera e no upload, nome do diálogo; a nota provisória "não use `getByRole('option')`" foi trocada pela versão corrigida.
- **Campos validados (React 2026.12.3; Flutter `main` `b8c9a52`, consumida por git).** CPF, CNPJ, CPF/CNPJ, telefone, CEP e e-mail: `validateOnBlur` (erro novo só ao sair do campo; no Flutter, `onExit`), bloqueio do envio de valor inválido dentro do formulário (React: `react-hook-form`; Flutter: `SgForm` + `handleSubmit`, `skipFormValidationWhenReadOnly` interno), com exemplos em `Exemplos.md` de `inputs-texto` (React e Flutter).
- **Listas e seleção (React e Flutter).** `inputs-selecao`: `openOnFocus` do `SgAutocomplete`, teclado do combobox, `radiogroup`/`checkbox` em grupo, `SgMultiSelect`, `SgOrderList`/`SgPickList` com `aria-label`, `SgStepperInput` e `SgRating`; nota Flutter de `inputs-selecao` alinhada.
- **`SgDatatable.ariaLabel` (React).** Nome acessível da lista de cartões selecionáveis (`role="listbox"`, só com `selectionMode` e no modo cartões); omitida, usa o título da tabela. Documentado em `datatable/API.md` e `Visao-geral.md` e em `skills/sg-componente/data/props.json`.
- **`SgInputOTP.autoFocus` (React 2026.12.3, padrão `false`).** Foca o primeiro slot ao montar; documentado em `inputs-texto/API.md`.

### Alterado
- **KB de host dos campos de entrada (P243.F5.T3, autorizado pelo dono em 2026-12-26).** React: `defaultValue` (direto e tardio), `required`/`aria-required`, `ariaLabel` (BREAKING, antes `aria-label`), `ariaDescribedBy`, `aria-expanded`, `source` com texto solto e valor externo no `SgAutocomplete`, botão de senha fora do Tab, com a versão publicada `@seedgrid/fe-components` 2026.12.4 (a atual é a 2026.12.5). Flutter: `defaultValue` preenche sempre, rótulo uma só vez na semântica, botões do campo, `SgBadge.ariaLabel`, `initialValue` removido, na `main` `b8c9a52` do `seedgrid-fe-flutter` (consumido por git, sem número de versão pub).
- **Formulário com campo SeedGrid (P210.T1s/T1t, pedido do dono em 2026-12-19).** `FE-28` (React) e `FE-52` (Flutter) passam a dizer que o campo mascarado só impede o envio de valor inválido dentro de um formulário: no Flutter, `SgForm` + `handleSubmit` (ADR 49; fora do `SgForm` só mostra o erro no blur, sem bloquear); no React, `react-hook-form` (a partir da 2026.12.3 do `@seedgrid/fe-components`). As skills `sg-crud-front-flutter`, `sg-crud-front` (com o checklist) e `sg-componente` repetem a exigência em texto curto.

## [0.10.1] — 2026-12-25

### Adicionado
- **`sg-custo`: o `INDEX.md` de custos lista a planilha.** Quando `resumo-custos.xlsx` existe na pasta dos relatórios, o índice ganha, depois da tabela, a seção `## Planilha` com o link `./resumo-custos.xlsx`. Sem o arquivo o índice fica idêntico ao anterior. O `seedgrid-ai custo consolidar` também regrava o `INDEX.md` quando grava a planilha dentro de uma pasta de `--custos` (reusa a mesma função do `custo.mjs`); com `--saida` fora dessa pasta o índice não é tocado.

## [0.10.0] — 2026-12-22

> Release 0.10.0 (P236). Custo por tarefa, papel, fase e plano; cobrança do custo e das marcas de estado nos planos; planilha consolidada; uma sessão de coordenação por plano, com trava. Boilerplates inalterados nesta versão. Sem dependência nova (a planilha é escrita com `node:zlib`).

### Adicionado
- **`sg-custo` por tarefa, papel, fase e plano (F1):** `custo.mjs` ganha `tarefa <id>`, `--curto` (a linha `Custo:` e os blocos da fase e do plano), a soma **por papel**, `--coordenacao` (custo da sessão principal), `--destino <pasta>` (grava o relatório e o `INDEX.md` na pasta indicada), `--transcritos` repetível com deduplicação por id entre pastas e o preço de cache (lido, criado 5m e 1h) lido da tabela oficial. Sem preço, mostra os tokens e marca o valor como parcial.
- **Cobrança no plano (F2):** o `controle.mjs` cobra a linha `Custo:` por tarefa e o custo por fase e do plano, e as três marcas `Dev:`, `Revisor:` e `QA:` por tarefa de código, só em plano com `aidlc` 0.10.0 ou maior (planos antigos continuam passando). Novos subcomandos `fila`, `fila --aguardar` e `marcar` (o `--na` só para revisor e QA, com motivo; a evidência do QA exige comando e saída, e o revisor nunca é o dev); `migrar-marcas.mjs` leva os planos antigos às marcas (`--dry-run` só mostra). Template e `SKILL.md` da `sg-plan-goal` com as marcas e a linha `Custo:`, relatório padrão de agente (`relatorio-de-agente.md`) e passos 7d e 8 da regra `coordenacao.md`.
- **Planilha de custos (F8):** novo comando `seedgrid-ai custo consolidar` gera `resumo-custos.xlsx` (abas Resumo, Dados e Agente x Módulo) a partir dos `.json` do `custo.mjs`, escrita sem biblioteca de planilha (`src/core/xlsx.ts`, `node:zlib`, zip sem compressão). `--custos`, `--planos`, `--perfil host|plataforma`, `--produto` e `--saida`. Mapa de papel para linguagem e de caminho para módulo em `sg-custo/assets/mapa-custo.json` (override em `.ai/local/mapa-custo.json`). O `controle.mjs` avisa quando uma tarefa escreve em dois módulos de código (a `sg-plan-goal` manda quebrá-la, uma por módulo; exceção: bump em cascata).
- **Uma sessão de coordenação por plano (F9):** campo `sessoes-coordenacao` no cabeçalho do plano, gravado sozinho; `sessao-plano.mjs`; hook `PreToolUse` `trava-sessao.mjs`, que **nega** a sessão de agir em dois planos (sessões "gerais" e a liberação do dono ficam livres), e hook `SubagentStop` `fila-ao-parar.mjs`, que roda a fila ao fim de cada agente. O `init` e o `update` instalam os hooks no Claude (`.claude/settings.json`) e no Codex (bloco entre marcadores em `.codex/config.toml`, a menos que o projeto tenha `.codex/hooks.json`). A trava lê o patch do `apply_patch` e o `task_name` no Codex (o `apply_patch` dentro de um comando Bash não é lido), e acha o work pela pasta irmã `seedgrid-platform-work` (ou `SEEDGRID_WORK`). O `controle.mjs` avisa quando o mesmo id de sessão está em dois planos abertos. O `custo.mjs` lê `sessoes-coordenacao`, deixa a sessão geral fora do total e desempata de forma determinística.
- **`init` grava a confiança do projeto no Codex (F9.T4b):** `trust_level = "trusted"` em `~/.codex/config.toml` (ou `$CODEX_HOME`), sem perguntar, com cópia antes, idempotente, sem sobrepor um projeto `untrusted`; o `remove` desfaz. **Limite:** a confiança dos **hooks** no Codex não é gravada; o usuário confia neles em `/hooks` (o `init` avisa). Sem isso o Codex não roda a trava, e valem a regra escrita (passo 7e) e o aviso do `controle.mjs`.
- **KB de host:** `sg-custo`, `custo-por-fase.md`, `indice-de-ferramentas.md`, `documentos.md` e a regra `coordenacao.md` (passos 7d, 7e e 8) descrevem o custo, a planilha, a fila, a trava de sessão e o que vale no Codex.

### Alterado
- **Padrão de gravação do custo:** o relatório continua indo para `docs/ai/custos/` sem `--destino`. A linha `Custo:` deixa de ser opcional em plano com `aidlc` 0.10.0 ou maior.
- **Trava de sessão:** nega em vez de perguntar (sem `ask`), e o modo `--apos` foi cortado.
- **`documentos.md`:** a gravação do relatório de custo deixa de citar `--gravar` (é o padrão).
- **Guardrails:** o matcher do Codex casa `collaborationspawn_agent`.

## [0.9.4] — 2026-12-11

### Corrigido
- **Dockerfiles do admin e do frontend usam pnpm com lock travado (P240, demanda `P1.FIM.DEM25-2026-12-11`).** O `admin/Dockerfile` gerado fazia `COPY package.json package-lock.json` e `npm ci`, e o frontend fazia `npm install` com um comentário errado, mas os produtos são pnpm e não têm `package-lock.json`: o build da imagem falhava com `"/package-lock.json": not found`. Agora os 3 admins, os 3 frontends, o `modular/frontend` e os templates `admin.Dockerfile.tpl` e `frontend.Dockerfile.tpl` do `sg-new-product` fazem `corepack enable`, copiam `package.json`, `pnpm-lock.yaml` e `pnpm-workspace.yaml`, e rodam `pnpm install --frozen-lockfile` (falha se o lock divergir do `package.json`) e `pnpm run build`; a versão do pnpm vem do `packageManager`. Os 7 `.dockerignore` deixam de excluir `pnpm-lock.yaml`. O teste `modelos-produto` agora exige `pnpm install --frozen-lockfile` e proíbe `npm ci`/`npm install` nos Dockerfiles renderizados.

### Alterado
- **KB de `SgCameraCapture.zoomable` (P218, `54f9c8d`).** React e Flutter: o recorte do zoom é o que aparece na prévia (antes a KB dizia centro do quadro inteiro), regra de uma câmera ativa por vez (botão "Ligar câmera", chave i18n `components.inputs.camera.activate`) e o aviso de "não testado com câmera real" sai (teste em aparelho real confirmado pelo dono em 2026-12-09).
- **KB de `SgInputNumber` e `SgInputCurrency` (P233.DOC.T1, `06a20c2`).** React (2026.12.2) e Flutter (main, `3f02527`): `_` troca o sinal, `-` no meio do texto torna o valor negativo, edição que não muda o valor não emite mudança, Backspace no começo e Delete no fim não têm efeito, e o colar segue o idioma (pt-BR e en-US).

## [0.9.3] — 2026-12-09

> Release 0.9.3 (P231 e BE-75). Boilerplates inalterados nesta versão.

### Adicionado
- **Preço de modelo Claude vem do toolkit**: `seedgrid-ai init`/`update` buscam a tabela oficial de preços (sempre em USD) e gravam `.ai/cache/precos-sugeridos.json`, sem precisar de passo manual. `sg-custo` busca o preço primeiro em `.ai/local/precos-de-modelo.json` (override opcional por modelo) e, sem ele, usa o cache do toolkit. `seedgrid-ai doctor` avisa quando o cache está ausente.
- **Relatório de custo gravado por padrão**: `custo.mjs` grava em `docs/ai/custos/` mesmo sem `--gravar` (agora é o padrão; use `--sem-gravar` para só ver na tela) e reconstrói `docs/ai/custos/INDEX.md` a cada gravação.

### Corrigido
- **Regra `BE-75`**: reescrita para deixar explícito que `@JsonIgnore` no lado filho de uma relação bidirecional é regra geral, válida independente de passar por `@SgAudit` ou não (a serialização JSON recursa igual).

## [0.9.2] — 2026-12-08

> Release 0.9.2 (P216 e P215). Acompanha as correções de segurança da `security` (publicadas na 2026.11.22 e contidas na 2026.12.0) e a cascata Java 2026.12.x (P215). Boilerplates sincronizados com a `main` `df525cc`.

### Adicionado
- **Regra `BE-78`** (rota pública se declara pelo prefixo `/public/` ou `/q/`, nunca pelo meio do caminho). `BE-77` fica reservada (foi proposta no P215 e revertida).
- **KB das extensions:** seção "Correções de segurança do P216" em `security/Escopo-e-acesso.md` (rota pública por prefixo, token de reset por índice e hash com a migration `V201`, `actorType` na auditoria); seção "Host vazio e domínio raiz" em `subdomain-tenancy/Visao-geral.md` (domínio raiz sem subdomínio cair em `master` é por desenho); nota de repin em `login-tenancy/Visao-geral.md`.

### Alterado
- **Boilerplates:** os 4 modelos pinam a cascata 2026.12.x (`login-tenancy` e `subdomain-tenancy` 2026.12.1); no catálogo `cities` vai para 2026.12.0 e os provedores `cache-redis`, `cache-valkey` e `cache-dragonfly` também; na matriz `apikeys` vai para 2026.12.1. A sonda pública de teste do `subdomain-tenancy` saiu de `/probe/public/...` para `/public/probe/...` (a `security` nova decide rota pública pelo prefixo). `mvn verify` dos 4 modelos verde.

## [0.9.1] — 2026-12-06

> Release 0.9.1 (P209). Reduz o retrabalho do AIDLC de produto sem cortar nenhuma etapa. Boilerplates sincronizados com a `main` `c12c411`. Medido numa rodada nova da Biblioteca (R214): resultado consistente, **não provado** (uma rodada só, sem revisão do dono na hora da medição).

### Adicionado
- **Regras novas.** `BE-76` (concorrência é decidida na spec: toda restrição única vira 409 com `code`, escrita sobre linha existente usa lock de linha, registro excluído por outra pessoa devolve 404; o `arquiteto` escreve a matriz de operações concorrentes e o `qa` a converte em teste de integração com duas requisições), `FE-57` (lista `lazy` fixa `mobileMode`) e `FE-58` (ler a limitação do componente na KB antes de usá-lo e registrar como o produto convive com ela). A coordenação ganha o item "prova e ambiente combinados antes de declarar pronto", e o `arquiteto` ganha o item 00 (bordas de entrada: decimal, negativo, nulo, só espaços, colar, tamanho mínimo da busca contra o do dado, limite de resultados, sessão expirada).
- **`docs/publicar-em-producao.md`** gerado em todo produto novo (passo a passo para quem não é técnico).
- **Aviso do registry** no resumo final do `sg-new-product` quando o registry ainda é `change-me`.
- **Limitações na KB** de `SgAutocomplete` (sem ARIA, lista que passa da borda em 360 px), `SgInputNumber` (milhar) e `SgDatatable` (lista no celular).

### Alterado
- **Boilerplates sincronizados** com a `main` do boilerplate até `c12c411`: a tela de auditoria e as telas de segurança (3 admins) fixam `mobileMode="scroll"` e deixam de repetir o pedido da página em tela estreita; `dev.env.example` com aviso "só para teste" e chaves de teste só no boilerplate; produto novo gera as próprias chaves (aviso no `dev.env`); `docs/publicar-em-producao.md` nos 4 modelos.
- **`sg-crud-back` e `sg-crud-front`**: pedem teste de duas requisições por linha da matriz de concorrência e leem `FE-57`/`FE-58`; `arquiteto`, `qa` e `revisor` leem as regras novas; data de nascimento fora da `BE-61` (fica em claro, salvo pedido do dono).
- **Teste do ambiente** (`medicao.test`) sorteia portas livres em vez de fixar 5440 e 8025, que podiam estar ocupadas por outro produto na máquina.

### Corrigido
- Mensagem do registry sem o marcador provisório (o teste de reconfiguração a lia como vazamento).

### Conhecido (fora desta versão)
- A busca textual dos CRUDs gerados diferencia acento e não tem índice de busca; a correção é o plano P215 (normalização e busca) e **não entra** nesta versão.

## [0.9.0] — 2026-12-04

### Adicionado
- **Guardrails do AIDLC (P207).** Regra `rules/guardrails.md` (lista fechada em 2026-12-04: `rm -rf`/`Remove-Item -Recurse` fora do produto, `git reset --hard`, `git clean -fd`, `git push --force`, `taskkill` por nome, `DROP`/`TRUNCATE` fora do banco de teste, rede com arquivo do projeto) referenciada no `AGENTS.md`. O `init`/`update` gravam em `.claude/settings.json` as permissões `deny`/`ask` da lista e o hook de início de sessão, sem apagar nada do dono; Codex e demais seguem pela regra escrita até haver adaptador.
- **Hook de pre-commit desligado**: `ativar-hook.mjs` (início de sessão) liga o `core.hooksPath` quando vazio e só avisa quando aponta para outra pasta; o `status` avisa, o `init`/`update` corrigem.
- **Varredura de credenciais**: o e2e varre a saída de cada rodada e o `docs/ai` do produto antes de guardá-las (`check-secrets --linhas-longas`); teste com segredo plantado em relatório, handoff e log.
- **Testes de backend dos boilerplates (P196.F4.T6)**: um Postgres por execução do Maven e um banco por classe (`SharedPostgres`, com `BootPostgresResource` e `E2ePostgresResource` ajustados nos 4 modelos; no subdomain, cada classe apaga os bancos de tenant que criou). Medido: `mvn verify` do `login-tenancy-b2b` de 279 s para 180 s (14 contêineres para 1), b2c 176 s para 152 s, subdomain 350 s para 316 s; mesma cobertura, memória igual. Regras `BE-43` (um Postgres por execução; teste de entidade nova usa o `E2ePostgresResource`) e `BE-44` (todo teste prepara o próprio ambiente); `coordenacao.md` ganha "um `mvn verify` por onda".
- **`sg-crud-back` e `sg-crud-front` (P198)**: todo endpoint nasce documentado no OpenAPI (`@Tag`, `@Operation`, `@Parameter`, `@APIResponse`, texto da spec); contrato da lista (`q`, `page` base 0, `size`, `sortField`, `sortOrder`, `<campo>PublicId`; resposta `{ items, total, page, size }`, que a tela passa ao `totalRecords` do `SgDatatable`). A spec do front ganha `<ref>Descricao`, textos padrão, rótulo da busca e permissão parcial.

## [0.8.5] — 2026-12-02

> Release 0.8.5 (P180.FIM.T1). Só registra o que já está commitado desde a 0.8.4. Boilerplates sincronizados com a `main` `7e89a63`; `npm test` 363/363, `check-catalogo-pins` ok e 0 pacotes atrasados.

### Adicionado
- **Regras de front**: `FE-43` (`enabled`, nunca `disabled`, com `check-sg-enabled`), `FE-44` (Empresas e Segurança por último no menu), `FE-45` (Configurações no `sgUserMenu`), `FE-46` (botão que grava devolve a Promise; gravação só pelo botão), `FE-47` (nunca imprimir requisição, cabeçalho, corpo, token ou senha no console), `FE-48` (ação do sino registrada pelo módulo dono do tipo) e `FE-49` (Salvar só habilitado quando válido na criação ou alterado na edição, `saveReady`).
- **`check-padroes-tela`** com as regras: campo mascarado, menu de segurança solto, instrução de admin no cliente, contador `requests` por padrão, `botao-grava-com-void`, `form-onsubmit-grava`, `console-log-sensivel` (corrigido o `\b` da expressão), `menu-ordem`, `configuracao-duplicada-no-menu`, `sino-despacha-por-tipo`, `nome-do-produto-fixo`, `token-de-tema-inexistente` e `salvar-sem-gate`, todas com teste e controle negativo.
- **Toolkit**: roteiro de prova de comportamento (12 passos), `check-sobras` (branches e worktrees esquecidos, só leitura) e script sob demanda de prova de receita.

### Alterado
- **Boilerplates sincronizados** com a `main` do boilerplate até `7e89a63` (sync de 2026-12-01: 4 testes de business-days removidos do host, repin login-tenancy .31 e subdomain-tenancy .32, modular com security .21 e commons .5, `@seedgrid/fe-theme` 2026.11.17 nos 7 apps, spec 23 de 2FA ligado no e2e-web do subdomain-tenancy): 353 handlers devolvem a Promise (P190), tokens do tema em `rgb(var(--sg-x))` (P194), CNPJ alfanumérico no cadastro e specs 16/17 (P180.F2.T22), marca do produto em `PRODUCT_NAME` (P180.F2.T17), fila de export (P191).
- **`sg-new-product`**: o host gerado nunca traz testes de business-days (com ou sem a opção; teste do gerador atualizado); sem `business-days`, apaga os 4 testes do host e tira o pacote de entidade do Hibernate (P180.F2.T6); receitas do backup no frontend com linhas opcionais.
- **KB** (37 commits): sino com `actionable` (user-notifications 2026.11.6, backup 2026.11.12), `audit` 2026.11.16 (`AuditGateway` em transação própria), pasta por tenant do export (backup 2026.11.21) e do avatar (security 2026.11.21), `filemanagement` 2026.11.7 sem prefixo-raiz (bucket por tipo mais pasta do tenant) e CNPJ alfanumérico (security .21, login-tenancy .31, subdomain-tenancy .32; validado em produção no Display); enum `TenantLoginEligibility.Status` documentado e `Catalogo-de-enums` regenerado.

## [0.8.4] — 2026-11-19

### Alterado
- **Boilerplates sincronizados com `SeedGrid/boilerplate` `dfc997e` (P176, P178, P180).**
  - P178 (backup self-service por empresa): `login-tenancy` 2026.11.15 (b2b e b2c), `subdomain-tenancy` 2026.11.17 e `backup` 2026.11.10 (via BOM), `commons` 2026.11.3 no modular. O ADMIN de cada empresa-cliente exporta o próprio backup (permissões `BACKUP_*` com audience NULL), escolhendo uma, várias ou todas as suas empresas; o backup da plataforma sai sem segredo nem 2FA e o limite de criar export é por usuário. Telas de backup no front e no admin dos três modelos.
  - P176: acentuação no calendário da empresa.
- **KB do backup (P178)**: visão geral, configuração, SPIs e catálogo com o backup self-service, as regras `ExportCompanyTableRule`, as propriedades `seedgrid.backup.scoped-*` e `platform-*` e o limite por usuário; catálogo com `seedgrid.persistence.digits-only`.
- **Regras (P180)**: `FE-39` a `FE-42` (empresa só PJ com `SgInput*`, menu Segurança, contadores só do domínio, assinatura sem instrução de admin) e `BE-74`; `FE-38` só com `business-days` marcado (`modulos-front.json`) e a skill `sg-new-product` grava as respostas.
- Skills `sg-bump` e `sg-release` (P175): `sg-bump` aceita a atualização de versões dos boilerplates (exceção) e `sg-release` avisa que a release do toolkit tem procedimento próprio.
- Catálogo da skill `sg-new-product` fixa `seedgrid-cities` 2026.11.1.

## [0.8.3] — 2026-11-19

### Alterado
- **Boilerplates sincronizados com `SeedGrid/boilerplate` `ec6d108` (P174, P175, P176).**
  - P174: `PublicIdCell` único (ID curto com os 5 últimos do `publicId`) e listas por `publicId` (boilerplates BE-30, FE-36 e FE-37); ações de linha só com Edit3 e Trash2.
  - P175: pins nas últimas versões publicadas. `login-tenancy` 2026.11.12 (b2b e b2c, com `security`/`audit` 2026.11.12, `commons` 2026.11.3, `cities` 2026.11.1), `subdomain-tenancy` 2026.11.14, `backup` 2026.11.7 (corrige o vazamento de dados entre empresas no export, P169), `@seedgrid/fe-core`, `fe-theme` e `fe-components` 2026.11.15 (`enabled` no lugar de `disabled`).
  - P176: o calendário da empresa passa a ser uma tela única, no lugar das 7 telas de dias úteis (regra FE-38; skill `sg-crud-front` e notas da `business-days` atualizadas).

### Adicionado
- `scripts/check-boilerplate-versions.mjs` (P175): AVISA (sai 0) quando um boilerplate fixa uma extension (pom.xml, inclusive o que vem do BOM do modelo) ou um `@seedgrid/*` (package.json) atrás da última publicada (Nexus e npm). `--fixture` roda offline, `--json` devolve a tabela, `--strict` reprova. Passo não-bloqueante no CI; o Nexus pede `SEEDGRID_NEXUS_USER`/`SEEDGRID_NEXUS_PASSWORD` (sem elas avisa que não conferiu). Teste: `tests/check-boilerplate-versions.test.ts`.

## [0.8.2] — 2026-11-18

### Alterado
- **KB de componentes: os grupos React mudam de pasta (P164).** `SeedGrid/SeedGrid-components/<grupo>/` passa a ser `SeedGrid/SeedGrid-components/react/<grupo>/` (`buttons`, `datatable`, `digits`, `editor`, `feedback-e-exibicao`, `fundamentos`, `gadgets`, `inputs-midia`, `inputs-selecao`, `inputs-texto`, `layout`, `navegacao-e-overlay`, `providers`), lado a lado com `flutter/`. Na raiz ficam as páginas comuns (`Catalogo`, `Indice`, `Plataformas`, `Preciso-de`, `Nao-existe-no-catalogo`, `showcase`) e `modulos/` e `pacotes/`. Só mudou o lugar e os links (89 arquivos, 500 ocorrências); nenhum texto de componente foi reescrito.
  - **Migração:** `seedgrid-ai update` (ou `sgr update`) troca as pastas sozinho: as antigas saem, as novas entram e o `.ai/backups/` guarda o que foi trocado. Quem tem notas ou instruções próprias citando `SeedGrid-components/<grupo>/` deve passar a citar `SeedGrid-components/react/<grupo>/`; o MCP de componentes não muda.
  - `scripts/kb-catalogs.mjs`, `scripts/kb-componentes-vs-codigo.mjs` e o teste leem os grupos em `react/`; o catálogo e o índice regerados saem idênticos aos reescritos.

### Corrigido
- Skill `sg-docs-index`: o `--check` agora reprova um `docs/ai/INDEX.md` com a codificação quebrada (acentos como `DecisÃµes` e `â€”`, de UTF-8 lido como Windows-1252 ou UTF-16 do PowerShell) e diz como consertar; o `SKILL.md` e o cabeçalho do script avisam para nunca redirecionar a saída (`--stdout > INDEX.md`, `Out-File`, `Set-Content`) nem escrever o índice à mão. Teste novo em `tests/docs-index.test.ts`.

## [0.8.1] — 2026-11-18

### Alterado
- KB de componentes, tema: `pacotes/fe-theme` ganha a seção "Contraste do vermelho de erro, do `info` e da cor de destaque": texto BRANCO com razão >= 4,5:1 sobre o vermelho de erro (claro `#E7200D`, escuro `#E62514`) e sobre o `info` e o botão `danger`, por `darkenForWhiteText` (`MAX_WHITE_TEXT_STEPS` 45), contraste garantido da cor de destaque, mesmo valor no React e no Flutter; `flutter/fundamentos/API` aponta para ela.
- KB de componentes, formulários: `required` e `requiredMessage` saem de `SgInputNumber` e `SgInputCurrency` (React e Flutter; use `minValue` e `minValueMessage`), o zero conta como valor em `minValue`/`maxValue`; `SgMultiSelect` e `SgMultiSelectChips` ganham `requiredMessage` e o comportamento de obrigatório fora de formulário.
- `Catalogo-de-propriedades` regenerado (`subdomain-tenancy` com 64 propriedades; total 881).
- Regra `branches.md` (HO-02): a mensagem do squash começa pelo id da tarefa, `P<plano>.F<fase>.T<tarefa>: <tipo>(<escopo>): <resumo>` (ou `sem-plano: ...` para tarefa sem plano numerado), para a listagem de commits e o `git bisect` apontarem a tarefa que introduziu um defeito; o histórico antigo não é reescrito. Pronta e ainda sem versão: sai no 0.8.1, quando o dono mandar.

## [0.8.0] — 2026-11-16

### Adicionado
- Skill `sg-custo` (`scripts/custo.mjs`): custo de um plano em tokens (entrada, saída, cache lido e criado) e em valor, por tarefa, fase e plano, lido dos transcritos do Claude Code (só campos de uso, deduplicado por `message.id`); preço vem de `.ai/local/precos-de-modelo.json`, nunca fixo no código (P163.F3.T3).
- `sg-custo` multi-LLM (`scripts/leitores.mjs`): leitores `claude-code`, `codex` (sessões `.jsonl.zst` ou `.jsonl`, diferença entre totais acumulados, filtradas pelo `cwd` do projeto, marca da tarefa no título da sessão) e genérico por JSON ou CSV; soma as ferramentas no mesmo plano, fase e tarefa, com ferramenta e modelo no relatório, moeda por linha de preço, `--fonte`, `--sessao`, `--projeto` e `--codex` (P163.F3.T6).
- Papéis `a11y-i18n`, `dados-migracao`, `documentador`, `frontend-flutter`, `frontend-tester`, `seguranca` e `ux-design` registrados (shared e native) e cobertos pelos testes (P163.F1.T8).
- KB de host: página `Extensions/commons/Filtros-paginacao-e-patch` (assinaturas de `PageFilter`, `QueryFilter`, `QueryConditions`, `PageReq`, `PageResult` e `PatchApplier`, conferidas no jar `seedgrid-commons` 2026.11.2); fecha a lacuna achada pelo piloto "cadastro de clientes" (P163.F4.T3).

### Alterado
- `coordenacao.md`, passo 8 "Consolidar": o coordenador roda `sg-custo` ao fechar cada fase e na consolidação, anexa o resumo, registra o relatório em `docs/ai/custos/` e leva custo anormal ao usuário como pendência com fase, número e causa provável (P163.F3.T5). Validado no piloto: o `sg-custo` mediu as 7 fases do plano P1 pela marca `P<plano>.F<fase>.T<tarefa>` no `description` do subagente (P163.F5.T1).
- Pins do `sg-new-product` (catálogo, matriz e boilerplates) em 2026.11.x, `<repositories>` do Nexus nos boilerplates (ADR 64) e `check-catalogo-pins.mjs` passa a conferir também as propriedades dos boilerplates.

## [0.7.11] — 2026-11-09

### Alterado
- `sg-new-product` e matriz: o `dominioAdmin` deixa de ser `admin.<domínio>` fixo e de ser pergunta: é sempre derivado como `<slug>-admin.<base>`, com `<base>` = `dominioFront` sem o primeiro rótulo (ex.: `display.seedgrid.com.br` com slug `display` gera `display-admin.seedgrid.com.br`). Não há override: um `dominioAdmin` explícito em respostas ou manifestos antigos é ignorado e rederivado (o admin gerado pode mudar ao reconfigurar). O toolkit não pergunta nada sobre certificado (infraestrutura). O front e o admin do `subdomain-tenancy` saem com `SEEDGRID_ADMIN_HOST` preenchido a partir do `dominioAdmin`. Novo `scripts/hosts.mjs` (com `--sim` e `--remover`): grava no arquivo hosts do sistema (Windows `%SystemRoot%`, Linux e macOS `/etc/hosts`), só com confirmação, um bloco `# seedgrid:<slug> inicio/fim` com front, admin e, no `subdomain-tenancy`, um tenant de exemplo, preservando o resto e o fim de linha e orientando a elevação quando falta permissão (P154.F2.T1)
- KB `Propriedades-para-subir`: novo checklist de produção do admin do subdomain-tenancy (host do admin, certificado wildcard de um nível — infraestrutura, o toolkit não o pergunta —, `SEEDGRID_ADMIN_HOST` no front do cliente e chave JWT em PKCS#8), conferido contra o `proxy.ts`, o `.env.example`, o README e o `RsaKeyProvider`; a nota de configuração do subdomain-tenancy deixa de dizer que o boilerplate não tem a variável nem o redirect (P154.F2.T2).
- `sg-crud-front-flutter`: orienta o host a não usar `setState` de página (ADR 63): `SgFormController` com `handleSubmit`/`watch`, `ListenableBuilder` para reagir e `ValueNotifier` com `ValueListenableBuilder` para valor solto (P156.F3.T5). Sem release.
- KB de componentes alinhada ao código da main (P156): tabelas de API sem `disabled`/`rules`/`SgRules` (agora `enabled` e props diretas de validação), props novas do manifesto e do `generated-props.json`, seção do `SgColorPicker`, exemplos sem API que não compila, skill `sg-crud-front-flutter` sem `SgRules`; novo `scripts/kb-componentes-vs-codigo.mjs` (compara a KB com o manifesto, o `generated-props.json` e o construtor Dart). Sem release.
- `sg-plan-goal`: todo plano (modelo, `/goal` e esqueleto do `sg-diagnostico`) diz que o goal vai até o fim sem parar entre fases para perguntar, que durante o plano só há commit e que o push é um só, no fim, com o "pode" do dono; as perguntas que sobrarem vêm na FIM.T2. Sem release.
- KB do `subdomain-tenancy`: aviso de que até a 2026.11.09 o pool do tenant fecha por ociosidade e não volta (`This pool is closed` até reiniciar), contorno (subir `cache.idle-eviction`) e correção na 2026.11.10; o relógio e o motivo `closed` das métricas descritos na tabela de propriedades (P158). Sem release.
- `rules/documentos.md`: o INDEX do work ganha as colunas "Progresso" (fases, tarefas e decisões concluídas) e "Depende de" (ids `P<n>.F<f>.T<m>`/`D<m>` citados em `depende-de` e o campo opcional `depende-de-planos`). Sem release.

## [0.7.10] — 2026-11-07

### Alterado
- `sg-plan-goal` (`controle.mjs`) ganha o comando `fechamento` (lista o que foi pulado e imprime a tabela Item | Motivo | Quem resolve) e passa a aceitar `Pendencia:` com `Quem resolve:` em tarefas e na coluna opcional da varredura; `sg-diagnostico` acusa plano sem o campo `goal`, sem Ferramentas, sem ondas, sem Fase FIM com 3 tarefas e `Pendencia:` sem responsável, e o esqueleto já nasce nesse formato (P157).
- **Todo plano novo nasce no formato completo** (P157): o modelo `sg-plan-goal/assets/plano-de-tarefas.md` agora traz o `/goal` no quadro do topo (campo `goal` logo abaixo de `origem`), a tabela de ferramentas (consultar antes de criar), as ondas em série e em paralelo (Gantt), a varredura com checklist por tarefa para plano transversal e a Fase FIM (conferir todos os checklists, repassar pendências ao dono com motivo, fechar). Nova referência `references/indice-de-ferramentas.md` (o que já existe antes de criar um script); `SKILL.md` do `sg-plan-goal` ganhou a seção "Formato obrigatório de todo plano" e `rules/documentos.md` aponta o modelo. Sem release (a release do toolkit depende do "pode" do dono).
- sg-docs-index: o INDEX.md divide os **planos por estado** (em andamento, propostos, concluídos, abandonados ou superados; os quatro grupos sempre aparecem) e mantém todas as tabelas em **ordem numérica crescente do id** (P2 antes de P10), a ordem de criação; decisão do dono em 2026-11-06 (o índice do repositório de trabalho segue a mesma ordem); sem release
- **Aviso para quem gerou projeto com a 0.7.8** (P145.F1.T4): o `backend/pom.xml` saiu com `seedgrid-ai-pricing` fixa em **2026.10.13** (e `seedgrid-cities` repetida), e uma versão escrita no `pom` do produto vence a do BOM do `login-tenancy`. A 2026.10.13 cria as tabelas `ai_*`; da 2026.10.22 em diante a extension cria `sg_ai_*` (migrations reescritas no lugar, sem retrocompatibilidade). Para corrigir: subir `seedgrid.login-tenancy.version`, apagar os blocos `seedgrid-ai-pricing` e `seedgrid-cities` do fim do `pom`, declarar `seedgrid-ai-pricing` **sem `<version>`** (a versão vem do BOM da tenancy) e, em desenvolvimento, **recriar o banco** (`docker compose down -v`). Se for rodar `--reconfigurar`, tire `cities`, `realtime` e `whatsapp` de `extensoes` e informe `provedorWhatsapp`.
- `sg-new-product`: a recusa de resposta antiga (gerada por toolkit <= 0.7.8) agora diz o que fazer: extension que o modelo já traz ("já vem com o modelo ... tire da lista") e `whatsapp` ("agora é a pergunta 3c ... informe provedorWhatsapp"). O pendente do `realtime` não diz mais "dependência explícita no pom".
- `check-catalogo-pins` também confere as versões de `pom_adicionar` da matriz (antes só as do catálogo).
- `sg-plan-goal` (`varredura-componentes.mjs`): a fonte `paridade` passa a incluir os componentes que só existem no Flutter (lista `somenteFlutter` do `paridade.json`, ex.: `SgColorPicker`), com `n/a` na coluna do React; antes esses componentes ficavam fora da tabela.
- `rules/documentos.md` e `sg-plan-goal`: citar **sempre** o id completo da tarefa com o título (ex.: "P152.F2.T1 (Corrigir o agendador do backup)"), mesmo repetido no mesmo parágrafo, nas mensagens a outros agentes e nas listas de pendências; o exemplo errado ("a F2.T1") ficou explícito.

### Adicionado
- KB de componentes: `SgNotificationBell` (sino de notificações do usuário; P129.F5.T1) nas notas de feedback e exibição do React e do Flutter (Visão geral, API, Exemplos), em `Preciso-de.md`, nos índices/catálogo (regerados) e no `props.json` da skill `sg-componente`. Documenta ETag/304, o teto de 100 por usuário (saem primeiro as lidas mais antigas), o interruptor "Não lidas", `connectionFactory` no Flutter, o SDK público do Pulse pelo git e que o Pulse é serviço pago (chave de projeto). Conferido contra fe-components 40d8340 e fe-flutter 74c3189; sem release.
- `sg-crud-front` e `sg-crud-front-flutter`: regra mínima para aviso persistente ao usuário logado usar o `SgNotificationBell` (não `toast`, não sino feito à mão); sem release.

## [0.7.9] — 2026-11-05

### Alterado
- `sg-new-product`: o catálogo passa a refletir o modelo novo (P145, P147). `cities`, `notification`, `cache-core` (com `resilience-core`) e `realtime` **vêm com o modelo**; o **provedor de WhatsApp é obrigatório** (`evolution` padrão ou `whatsapp-cloud`, pergunta 3c) e o **provedor de cache é opcional** (memória padrão, `redis`, `valkey` ou `dragonfly`, pergunta 3d); `ai-pricing`, `exchange` e `business-days` são **opcionais de verdade** nas tenancies (`<optional>` no pom, sem migration, tabela nem erro de subida quando ausentes); `realtime` é dependência normal e fica desligada por `seedgrid.realtime.enabled=false`. Pins do catálogo atualizados (`ai-pricing`, `exchange`, `business-days`, `cache-core` em 2026.10.22) e `check-catalogo-pins` no `npm test`.
- Boilerplates ressincronizados (`login-tenancy-b2b`, `login-tenancy-b2c`, `modular`, `subdomain-tenancy`) com o repositório `boilerplate` em `476e179`: `login-tenancy` 2026.11.06 e `subdomain-tenancy` 2026.11.07.
- KB das extensions `login-tenancy` e `subdomain-tenancy`: módulos de domínio opcionais, `realtime` por padrão e o aviso de `SgUserEvent` sem ouvinte (`SgUserEvents.fire` no `commons` 2026.11.01); `Versoes.md` e catálogo de enums regenerados.
- `sg-docs-index`: o `docs/ai/INDEX.md` passa a ter **layout fixo** em todo produto (Resumo, Demandas abertas, Planos, Decisões (ADR), Handoffs, Relatórios, Especificações, Análises, Demandas respondidas e Outros); toda seção sempre aparece e a que não tem documento diz `_Nenhum._`. Antes as seções só apareciam com conteúdo e cada produto saía com uma ordem diferente. Rode o script de novo nos produtos já gerados para atualizar o índice.

### Adicionado
- KB: `Extensions/Propriedades-para-subir` explica `SEEDGRID_APP_API_TOKEN` e `SEEDGRID_APP_API_COMPANY_ID` do front (serviço-a-serviço; vazias em produção; a empresa vem do token escopado e o header é só fallback) e diz onde mudar tema e idioma padrão do boilerplate (sem variável de ambiente); a pedido da sessão display
- `sg-plan-goal`: **modelo de plano de varredura de componentes** (`assets/plano-varredura.md`) para quando é preciso resolver ou verificar algo em todos os componentes SeedGrid (React e Flutter) sem esquecer nenhum. O novo `scripts/varredura-componentes.mjs` (`gerar`, `atualizar`, `conferir [--completa]`) lê a lista de uma fonte única do `seedgrid-platform` (`paridade.json` ou as páginas dos dois showcases), então componente novo aparece sozinho e o plano reprova enquanto algum ficar sem linha, sem marca ou sem evidência; colunas `Componente`, `React`, `Flutter`, `Feito React`, `Feito Flutter`, `Quem conferiu`, `Evidencia`. O `controle.mjs <plano> varredura` confere as regras de qualquer tabela de varredura (serve também para extensions e telas).

## [0.7.8] — 2026-11-04

### Alterado
- KB do React do `SgFileUpload` e do novo `SgImageUpload` (por composição, valor sempre lista): visão geral, API e exemplos 1:1 com o showcase; `props.json`, catálogos, `Preciso-de.md` e `Nao-existe-no-catalogo.md` (P141). `@seedgrid/fe-components` **2026.11.2** publicado no npm (inclui `SgFileUpload`, `SgInputDateTime`, `SgImageUpload` refeito e `SgCameraCapture`); MCP de componentes implantado. Flutter na `main` do `fe-flutter` (`80aa5cb`); pub.dev não publicado (P138). Retirado o aviso "a API do `SgImageUpload` vai mudar".
- Exemplos do Flutter e do React de `inputs-midia` regerados dos snippets e samples do showcase (conferência achou exemplos defasados de câmera, data e hora e imagem).

## [0.7.7] — 2026-11-04

### Adicionado
- KB do grupo `inputs-midia` ("Data e hora, imagem e câmera"): `SgInputDateTime`, `SgImageUpload` e `SgCameraCapture` em React e Flutter (visão geral, API, exemplos), catálogos, `Preciso-de.md`, `Nao-existe-no-catalogo.md` e `props.json` (P132, P133, P134). React ainda não publicado (commits locais); Flutter na `main` do `fe-flutter`, pub.dev não publicado.
- KB do Flutter: `SgFileUpload` (componente base de arquivos, vários arquivos, `maxFiles`, `maxSizePerFile`/`maxSizeTotal` com unidades, `SgMediaType`, validação do tipo pela assinatura) e `SgImageUpload` por composição dele (P141, `fe-flutter` 00e893c). Nas notas do React, aviso de que a API do `SgImageUpload` vai mudar na rodada do React.
- Regra de documentos (P142.F1.T1): o `status:` do plano acompanha a execução (`proposto` → `em-andamento` na primeira tarefa iniciada → `concluido` quando todas fecham).
- `sg-docs-index --check` (P142.F2.T1) reprova plano `proposto` com tarefa `[~]` ou `[x]`; plano `concluido` com tarefa aberta só avisa. Produtos existentes se corrigem uma vez, ao rodar o `update`.

## [0.7.6] — 2026-11-03

### Adicionado
- KB da extension `user-notifications` (P130.F3.T1): visão geral, configuração (6 propriedades) e exemplos; caixa de notificações por usuário, rotas, `UserNotifier`, retenção, isolamento entre usuários e regra "só login → `@Authenticated`, sem seed de permissão". Extension ainda não publicada (2026.11.01, commits locais).

### Alterado
- KB `user-notifications` (P136, publicada na 2026.11.02, commit `bd80a8a`): seção Auditoria (opcional, com a extension `audit`; criação, exclusão pelo usuário e exclusão em lote; sem `title`, `message` nem `payload`; varredura diária e poda automática não auditadas), exemplo de consulta da trilha e nota em Configuração; `backup` 2026.11.03, `login-tenancy` 2026.11.03 e `subdomain-tenancy` 2026.11.04 publicados só para alinhar a versão.
- KB: `user-notifications` 2026.11.01, `backup` 2026.11.02, `login-tenancy` 2026.11.02 e `subdomain-tenancy` 2026.11.03 publicadas no Maven Central em 2026-11-03 (P130); notas sem o aviso de "não publicada", `Versoes.md` e `Mapa-dos-repositorios.md` atualizados.
- `sg-new-product` (P130.F3.T1): catálogo e matriz com a `user-notifications` (vem com `login-tenancy` e `subdomain-tenancy` e fica na base do modelo modular); notas de `login-tenancy`, `subdomain-tenancy` e `backup` com a caixa de notificações (alteração local, ainda não publicada); testes do modular ajustados.
- KB do `SgDatatable` (P127 + P137.F3.T1), regra decidida e **publicada no npm em 2026-11-03** (`@seedgrid/fe-components` 2026.11.1, commit `703acf6`; Flutter na `main` do `fe-flutter` em `5188e9e`, pacote Flutter ainda não publicado): `mobileMode` omitido = automático (cartões abaixo de 600 px, tabela acima), `cards` força cartões, `scroll` força a tabela, sem valor `auto`; `infiniteScroll` (padrão ligado nos cartões, exige `paginator`) e `onLoadMore`; mudança de comportamento (paginador some abaixo de 600 px, `infiniteScroll={false}` mantém); i18n `loadingMore` e `endOfList`; exemplo, Flutter, `props.json`, `Preciso-de.md` e skills `sg-crud-front*` (só SgDatatable).
- KB do `SgDatatable` (P127.F5.T1): modo cartões no celular (`mobileMode="cards"`, corte de 600 px medido no contêiner, `cardTitle`/`cardHidden`, ordenação em "Ordenar por", filtros em painel), em React e Flutter (visão geral, API, exemplo, chaves de i18n); `sg-crud-front` e `sg-crud-front-flutter` passam a mandar usar o modo cartões em listas de celular; `props.json` e `Preciso-de.md` atualizados só no SgDatatable. Código: componentes `055aa39` e `4da4e3c` (não publicado).
- Skill `sg-diagnostico` (P123.F3.T1): decide sozinha a pasta do diagnóstico (pasta atual quando o `init` já rodou) e testa o acesso ao repositório legado (`git ls-remote`/`gh`) antes de perguntar ao dono.
- KB `user-notifications`: Visão geral com as seções Anotações (nenhuma) e SPIs (`NotificationAccountProvider`, `NotificationAuditSink`), exigidas pela PL-21; teste da matriz do `sg-new-product` passa a esperar o `user-notifications` na base do modelo modular; catálogos de componentes regerados.

### Corrigido
- KB da `cities`: o `quarkus-security` é opcional (sem ele a REST administrativa responde 404) e a `cities` depende do `commons` (e não o contrário), conforme o código `aa7704f`; a nota dizia o oposto. Acrescentado o padrão de permissões de `billing` e `backup` (permissões declaradas e semeadas pela própria extension). Plano P130.

## [0.7.5] — 2026-11-03

### Alterado
- `sg-new-product`: a pergunta de billing da matriz agora pergunta o que diferencia um plano do outro (`diferencaPlanos`) e recomenda um plano de assinatura mais o trial, com os limites padrão de empresas e usuários. `planos` passa a ter padrão `Assinatura`; sem diferença declarada (padrão `nenhuma`) o `produto.json` mantém só o primeiro plano e a saída traz a pendência. Decisão do dono em 2026-11-02 (plano P125.F1.T5).
- KB do `realtime`: como o Pulse trata o usuário desconectado (mensagem `pending` gravada, replay na conexão pelo `subject`, TTL padrão de 1 dia, `DELIVERY_STORE_BACKEND` `memory` por padrão, modo `notification` at-most-once; o aviso é sinal e não histórico, então caixa de notificações precisa de tabela própria). Plano P128.
- KB, lacunas da demanda do presence (P1.F0.DEM1, plano P125.F1.T3): campo cifrado com dado binário (Base64 e tamanho da coluna do `privacy`); `StorageOptions.encrypt` do `filemanagement` não é lido por nenhum storage; `apikeys` como credencial de aparelho (sem pareamento; revogação vale online); `backup` não é exportação de relatório; `SgDatatable` React só rola na horizontal. Removido texto defasado de "não publicado" em `security/Escopo-e-acesso` e `billing/Inadimplencia-e-limites-do-plano`.
- KB do `audit`: como o lookup do `@SgAudit` funciona de fato (repository sempre derivado de `entityFqcn`; `lookupMethod` por posição e tipo, devolvendo `Optional`; `lookups` usa campo da entidade e exige `findBy<Campo>` ou `find(String,...)` do Panache; falha silenciosa; quando há before/after), exemplo para repositório por conta e para a auditoria manual com `AuditGateway`/`AuditEmitter` (o que ela não preenche nem mascara). Corrigido o texto de `@SgAuditLookup`, que repetia o Javadoc impreciso, e a limitação do `REQUIRES_NEW` (pedido do Finanças, P1.F3.DEM1).
- KB do `billing`: campos e regras do term (obrigatório só `monthlyPrice`; `effectiveFrom` e o dia civil; sem `effectiveFrom` o term já nasce vigente; só term agendado muda, senão 409; PATCH parcial; formato do `GET /admin/plans`), a pedido da P2.F0.DEM9 do display (plano P125.F1.T1).
- KB da `subdomain-tenancy`: o admin do master nasce com `change_password_required = true` e e-mail não confirmado; 401 `PASSWORD_CHANGE_REQUIRED` em toda rota autenticada; troca por `PUT /users/change-password` ou `PUT /me/profile/password`, que revoga a sessão (P2.F0.DEM10 do display, plano P125.F1.T2).

## [0.7.4] — 2026-11-01

### Adicionado
- Regras BE-70 (fuso `America/Sao_Paulo`, UTC no banco, "hoje" no servidor), BE-71 (plano que não inclui o recurso responde 402 `FEATURE_NOT_IN_PLAN`, nunca 403) e BE-72 (em `login-tenancy`, a conta vem só do contexto autenticado; `account_public_id` em toda tabela; filtro manual; 404 para outra conta; teste de isolamento) em `backend-seedgrid.md` e `backend-java-seedgrid.md` (decisão do dono, P123.F3.D1).

### Alterado
- KB da `subdomain-tenancy`: a 2026.11.02 (publicada no Maven Central) tem um padrão só de subdomínio no cadastro, no extractor do host e nos links de segurança (RFC 1123, 5 a 50 caracteres no cadastro, sem `_`) e recusa nomes reservados (`master`, `www`, `api`, `admin` etc., 400). A nota deixa de apontar a divergência do `_` como limitação aberta (plano P121); versões da tabela de artefatos atualizadas.
- A pasta das ADRs passa de `docs/ai/decisions/` para `docs/ai/adrs/` (decisão do dono, plano P124); o arquivo continua `ADR<n>-AAAA-MM-DD-slug.md`. `sg-new-product`, `sg-adr`, `sg-docs-index`, a regra `documentos.md`, o modelo de ADR, os agentes e o `AGENTS.md` gerado passam a dizer `adrs/`. **Sem retrocompatibilidade:** a pasta antiga deixa de ser lida; produto existente migra com `node .ai/skills/sg-adr/scripts/adr-index.mjs --migrar-pasta` (move a pasta e acerta os links `decisions/` nos documentos de `docs/ai`). Teste novo da migração.
- BE-61: valor monetário e descrição livre de lançamento não são dado pessoal por si e não se cifram nem se mascaram por LGPD; só os campos que identificam a pessoa (CPF, CNPJ, endereço etc.).

### Corrigido
- `sg-docs-index`: demanda que uma tarefa ainda não feita vai criar (`escreve`: ...) deixa de gerar o aviso "cita a demanda ... sem arquivo"; depois de a tarefa ser marcada como feita sem o arquivo, o aviso volta. Teste novo.

## [0.7.3] — 2026-11-01

### Adicionado
- Skill `sg-docs-index` (plano P122): gera e confere `docs/ai/INDEX.md`, o índice geral de planos, demandas, decisões (ADR), handoffs, relatórios, especificações e análises, com as **demandas abertas em destaque no topo**. Lê só nomes e cabeçalhos e tolera formatos antigos (título pelo primeiro `# `, id pelo nome do arquivo, avisos em vez de erro). Reprova id repetido e, com `--check`, índice desatualizado; avisa demanda citada em plano sem arquivo, demanda sem plano, documento sem `aidlc:` e status de demanda desconhecido. O `sg-new-product` gera o primeiro índice ao criar o produto; `sg-validate-change` e o `AGENTS.md` gerado mandam atualizá-lo; `rules/documentos.md` ganha a regra, a linha de `demands/` e a correção `handoff/` para `handoffs/` (a pasta que o scaffold cria; as duas são lidas). Testes em `tests/docs-index.test.ts`.
- KB, lacunas que o teste do AIDLC no Finanças revelou (plano P123): nota `login-tenancy/Escopo-e-exclusao-no-dominio-do-host` (bean, tipo do id e padrão de filtro para escopar as tabelas do host por conta; não existe fluxo de exclusão de conta; o export `DOMAIN` do backup não filtra por conta); seção "Atributos adicionais do usuário" no `security` (substitui na criação e na atualização completa, merge no PATCH); seção "Limite ou janela por plano: `PlanTerm.additionalAttributes`" no `billing` (como o host lê, onde se grava, atributo × feature); nota `SeedGrid-components/Nao-existe-no-catalogo` (upload de arquivo, gráficos e abas não existem; ação no toast existe).

### Alterado
- ADR com o número no nome (decisão do dono, 2026-11-01): `docs/ai/decisions/ADR<n>-AAAA-MM-DD-slug.md`, com `<n>` igual ao `numero:` do cabeçalho (a pasta continua `decisions/`). O `adr-index.mjs` confere o prefixo e a data do nome contra o cabeçalho; o nome antigo (`AAAA-MM-DD-slug.md`) ainda é aceito, **só com aviso**, para o `--check` de projetos existentes não quebrar no `update`. Comando novo `--renomear` (junto com `--numerar` quando faltar número): põe o prefixo, acerta `substitui`/`substituida-por` das outras ADRs, refaz o `INDEX.md` e lista os documentos de `docs/ai` que citam o nome antigo. O formato do `INDEX.md` não mudou. Primeiros testes do script (`tests/adr-index.test.ts`). Atualizados `sg-adr`, `rules/documentos.md` e o modelo `decisao-arquitetura.md`.

### Corrigido
- KB: `cities` vem transitiva no `login-tenancy` pela `security` (a opção do `sg-new-product` só declara a dependência direta; `catalogo.json` ganha `transitivas_na_base`); a recomendação da pergunta `modelo` passa a citar o B2C; a nota do boilerplate b2c deixa de afirmar uma tela de LGPD (exportar e excluir meus dados) que não existe; a nota `Propriedades-para-subir` deixa de dizer que o B2C não tem boilerplate; aviso de que o export do `backup` não filtra por conta.
- KB: três lacunas que o produto display registrou como demanda (`P1.F1.DEM1`, `P1.F1.DEM2`, `P1.F2.DEM4`) e que a KB não respondia. `apikeys`: criar e revogar chave por código Java (`ApiKeyManagementService`, assinaturas, regras e o que não foi verificado fora de uma requisição). `billing`: o contador de uso é por ciclo, só soma e não tem devolução. `Pulse`: a revogação em tempo real é só por chave ou conta, não por `subject`.

## [0.7.2] — 2026-11-01

### Alterado
- KB do `filemanagement` e da `subdomain-tenancy`: o registro de anexos (`registry-table.enabled`) passa a funcionar em tenancy a partir da 2026.11.01 das extensions (plano 120): a `V1300` é migrada por tenant na subdomain-tenancy e no startup da login-tenancy, com a mesma regra do gate (desligado não cria nada). Sai o contorno por configuração. Só o host que reescreve `quarkus.hibernate-orm.packages` precisa do pacote `br.com.seedgrid.filemanagement.domains` (o build falha avisando); tenant existente pede mudar `migration.target-version`. As versões anteriores seguem com a falha documentada.
- `sg-new-product`: o modelo `login-tenancy-b2c` (pessoa física, uma conta = uma pessoa) deixa de aparecer desligado e passa a ser aceito na matriz, com as mesmas extensions e efeitos do B2B (muda só o boilerplate e o público); a pergunta de extensions opcionais (3) vale também para ele. O boilerplate foi provado antes (backend 39 testes, E2E Playwright 15/15). Guardiões novos em `matriz-produto.test.ts` e `scaffold-produto.test.ts`; os testes de recusa passam a usar uma extension ainda não verificada no modelo modular.

## [0.7.1] — 2026-11-01

### Adicionado
- `sgr --version` (`-v`) mostra a versão do CLI e do AIDLC nesta máquina e, numa pasta com o toolkit instalado, a versão do AIDLC instalada nela, avisando quando está desatualizada (`sgr update`). `--project` aponta outra pasta e `--json` serve para scripts.
- HO-12 (decisão do dono, 2026-11-01): o host não invade o domínio da extension e o teste do host testa o host. Não reimplementa regra, tabela ou endpoint que a extension entrega, e não repete o comportamento interno dela nos testes; falha causada pela extension vira demanda (HO-08). Entra em `limites-do-host`, `arquiteto`, `qa` e no `AGENTS.md` gerado.

### Alterado
- Demanda leva o plano e a fase no nome: `docs/ai/demands/P<plano>.F<fase>.DEM<n>-AAAA-MM-DD-assunto.md` (`F0` = do plano todo), com `plano:` e `fase:` no cabeçalho; vale também para os demais arquivos que a IA grava em `docs/ai/` a partir de um plano (HO-08, `sg-new-product`, `documentos.md`, `identificadores-de-plano`, `AGENTS.md` gerado). A demanda identificada no plano vira arquivo na hora (o plano só cita o id), em HO-08, `arquiteto` e `sg-diagnostico`. Decisão do dono em 2026-11-01.

### Corrigido
- Visão geral do `filemanagement`: a tabela de registry (`registry-table.enabled`, `V1300`) e o modo `consent` do Google Drive (arquivo privado, sem link público) deixam de ser negados; só o modo `credentials` cria `anyone/reader`.
- KB de host conferida contra o código 2026.10.22 (P51/TP.4): pacotes `spi` → `spis` nas páginas que ainda citavam o singular; marcas "não publicado" retiradas das extensions (estão no Maven Central); login social ganha `apple` e os padrões de `social-login.*`; chave de rate limit `signup-document-status` (era `signup-cnpj-status`) e `signup-personal`; `/public/signup/config` completo; notas de termos e isolamento explicam que `V239`/`V704`/`V705` hoje estão dentro de `V200`/`V700`; catálogo de propriedades regenerado.

## [0.7.0] — 2026-10-31

### Adicionado
- Skill `sg-diagnostico` (modo “adequar plano”, P114.F1.T1): `diagnostico.mjs` diagnostica um plano livre contra o formato da `sg-plan-goal` e grava o esqueleto ao lado do original (ids `P<plano>.F<fase>.T<tarefa>`, `aidlc:` do lock, hipóteses viradas em tarefas de prova, decisões do dono como `.D<n>` com `Pergunta:`/`Recomendacao:`, decisões já resolvidas como `[x]`, blocos `/goal`), sem nunca sobrescrever. A `sg-plan-goal` ganha a seção “Modo adequar plano”. Testes com plano de exemplo. Cobre o caso do briefing escrito em outra ferramenta: o `arquiteto` classifica cada item (ecossistema já oferece, adaptar, domínio, componente novo) citando a nota da KB, e a divergência do briefing vira decisão do dono. `coordenacao.md`: o coordenador lê o plano entregue e roda o `controle.mjs status` antes de apresentá-lo.
- Atalho `sgr` para o `seedgrid-ai` (mesmo executável; o nome longo continua). Teste do `bin`.
- `scripts/e2e-goal-geral.mjs`: teste com agente real do goal do plano inteiro (`sg-plan-goal`): plano pronto com 3 tarefas independentes, uma decisão do dono não marcada de antemão e uma tarefa dependente; confere que o executor faz o que dá, marca `[?]` com `Pergunta:`/`Recomendacao:`, não inventa a política e pergunta no fim (P114.F1.T2).

### Alterado
- HO-11 (`limites-do-host`, `arquiteto`, `AGENTS.md` gerado): extensions são listadas pelo grafo de `Mapa-dos-repositorios.md`; o que vem transitivamente de `subdomain-tenancy`/`login-tenancy` não é declarado nem listado de novo (achado do `display`).
- HO-10 (decisão do dono, 2026-10-31): componente SeedGrid que não existe é criado **local** no produto, no padrão SeedGrid; no fim do plano o `arquiteto` só **sugere** a promoção à suíte de componentes, sem mover nada. `controle.mjs status` avisa tarefas com `<definir>` ainda por preencher (o coordenador precisa ler e completar o plano antes de apresentá-lo).
- Nome dos planos do produto: `P<n>-AAAA-MM-DD-assunto.md`, com `<n>` = próximo número livre de `docs/ai/plans/` e `numero: <n>` no cabeçalho (o mesmo `<n>` dos ids `P<n>.F<f>.T<t>`); handoff `H<n>-...`. Regra em `documentos.md` e no `arquiteto`.
- `sg-plan-goal`: o fluxo passa a ser único para toda tarefa não trivial (sem critério de "mudança grande"). Ganha o formato fixo do plano de tarefas (template `assets/plano-de-tarefas.md`; `depende-de` e `escreve` por tarefa, aceite, testes, `Evidencia:` e bloco `/goal` por fase), as regras de execução em paralelo (até 4 agentes, nunca dois no mesmo caminho, acima disso só em worktrees com merge em série e limpeza) e o script `scripts/controle.mjs` (`status`, `checklist <fase> [--completa]`, `proximas`). O `arquiteto`, a `sg-plan-change` e o fluxo de trabalho apontam para o mesmo formato.

### Corrigido
- Fluxo do AIDLC (achado do agente `display`, 2026-10-31): o `AGENTS.md` não manda mais “confirmar no código-fonte, no jar ou no pacote” da extension; vale HO-08 (extension só pela KB, lacuna vira demanda em `docs/ai/demands/`, e só se diz “a KB não responde” depois de esgotar a pasta da extension). `coordenacao.md`, `arquiteto` e `sg-plan-goal` dizem que **quem cria o plano é o `arquiteto`**, inclusive no pedido de “criar ou analisar um plano”; sem subagentes, o aviso ao usuário vem antes de começar; pedido só de plano de produto novo aciona `sg-new-product` ou pergunta. Testes com agente real: `scripts/e2e-kb-extension.mjs` (5/5, US$ 0,23) e `e2e-arquiteto-plano.mjs --pedido-analise` (US$ 0,49).
- `sg-new-product` (subdomain-tenancy): o boilerplate passa os pacotes `cities.embeddables`, `commons.persistence.embeddables` e `privacy` às duas unidades de persistência, e o `verificar-subida` deixa de reprovar o aviso do Hibernate quando só lista as bases abstratas do Panache e os listeners do commons (achado do E2E da T3b.6, PUB.2b item 6 do plano 51).
- KB `filemanagement`: a tabela de SPIs lista `AttachmentRegistry` e `StorageCredentialSource`.

### Adicionado
- Regra `documentos`, modelos (ADR, especificação, relatório), plano de tarefas e `sg-plan-goal`: todo documento gerado leva `aidlc: <contentVersion de .ai/toolkit-lock.json>` no cabeçalho, para saber com que versão do AIDLC foi escrito. O `controle.mjs status` avisa quando o plano não tem o campo e o `adr-index.mjs` valida o formato.
- `sg-new-product`: auditoria em PostgreSQL desliga o health do cliente MongoDB no produto gerado (efeito `props_acrescentar` da matriz), achado do E2E.
- KB dos componentes: `SeedGrid-components/flutter/` com Visão geral, API e Exemplos por grupo (89 componentes), `Plataformas.md` e Índice e Catálogo com seções React e Flutter.
- `sg-plan-goal` e `sg-plan-change`: **identificador falante** nos planos novos: `P<plano>.F<fase>.T<tarefa>` (tarefa) e `P<plano>.F<fase>.D<n>` (decisão do dono), por exemplo `P24.F3b.T6` e `P111.F2.D1`; `F0` = plano inteiro, `FIM` = fase final. O dono sabe de qual plano e fase é cada item sem perguntar; o template usa `P000.*`, que o `controle.mjs` já lê. Planos antigos mantêm `T3b.6`.
- Referência `identificadores-de-plano` (e verbete no glossário e na regra `documentos`): formato do identificador, como pesquisar por plano, fase, tarefa e decisão, e como citar para o dono.
- `sg-plan-goal`: **goal do plano inteiro** no template, com a regra de decisão (o executor não decide pelo dono: marca `[?]` com `Pergunta:` e `Recomendacao:`, faz tudo o que não depende dela e pergunta tudo de uma vez ao final). O `controle.mjs` ganha `pendencias` e `checklist --completa --exceto-decisoes`.

## [0.6.1] — 2026-10-29

### Corrigido
- A tag v0.6.0 não foi publicada no npm: o CI do release falhou nos testes (clone do teste do `sg-release` sem `init.defaultBranch` e `check-pack` reprovando `.env.example` dos boilerplates). O conteúdo é o mesmo da 0.6.0; esta versão traz só as correções.

## [0.6.0] — 2026-10-29

### Adicionado
- `init` e `update` registram o MCP de componentes (`seedgrid-components`, `/mcp/all`) em `.mcp.json` (Claude Code) e `.codex/config.toml` (Codex), de forma aditiva e idempotente, e o bloco do `AGENTS.md`/`CLAUDE.md` manda passar `platform` (`react` ou `flutter`); `SEEDGRID_AI_SKIP_MCP=1` desliga.
- Skill `sg-release` (versão `YYYY.M.N` em todos os serviços, branch `release/`, commit e tag locais; para antes do merge, push e deploy) e skill `sg-check-secrets`; o `init` cria o hook de pre-commit de credenciais e o CI do produto confere segredos antes de publicar.
- Skill `sg-new-product`: opção **cities (cidades e estados do Brasil)** na pergunta de extensions opcionais dos modelos login-tenancy-b2b, subdomain-tenancy e modular, e entrada `cities` no `data/catalogo.json`. Declara a dependência direta `seedgrid-cities` (2026.10.22) no `pom.xml` do produto; a security já a traz de forma transitiva (`Address.city`), e a extension migra sozinha ao subir, então o host não copia migration. Provado com `mvn test-compile` em produtos gerados dos três modelos, com a cadeia instalada localmente (a cities ainda não está no Maven Central); teste de scaffold por modelo e de determinismo em `tests/scaffold-produto.test.ts`.
- Skill `sg-new-product`: modelo **modular** (boilerplate `modular`): base `seedgrid-security` + `seedgrid-audit-postgresql`, sem tenancy, billing nem admin web, com opcionais escolhidos na pergunta 3b. Front com as telas da base (Usuários, Perfis, Auditoria, Meu perfil com foto, senha e 2FA, Temas), menu do usuário com Meu perfil, Temas e Sair, e telas de API Keys e de convite (self-enter, config do security) só quando escolhidos. `apikeys`, `privacy` e `resilience` já liberados (os demais opcionais seguem indisponíveis até provar a subida). O `apikeys` traz um perfil de integração de exemplo (migrations V3001/V3002), necessário para criar chaves.
- Skill `sg-new-product`: efeito `hibernate_packages` na matriz (acrescenta pacotes a `quarkus.hibernate-orm.packages`; o pacote `privacy` entra sempre no modular). Sem isso a subida avisava "Could not find a suitable persistence unit".
- Skill `sg-new-product`: `verificar-subida.mjs` usa projeto de compose próprio (`sgv-<slug>-<hash>`), recusa portas já ocupadas e só derruba o que subiu; trata o aviso de persistence unit como erro.
- Skill `sg-new-product`: a IA sobe o produto e prova o fluxo de negócio sozinha (portas livres quando as padrão estão ocupadas, banco próprio da prova, sem tocar em processos ou contêineres alheios), registra o que passou, falhou e não foi provado em `docs/ai/reports/`, e limpa processos filhos, contêineres e volumes ao final, conferindo `ps` e `netstat`. Lacuna da extension (prefixo de chave, chave por produto, consentimento) vira ADR e demanda, sem alterar a extension. A pergunta do uso de apikeys cobre a organização das chaves (por conta, por usuário ou por usuário e produto) e o prefixo.
- Script `scripts/e2e-aidlc-app.mjs` (só para quem desenvolve o seedgrid-ai): conduz uma sessão `claude -p` com o AIDLC instalado até uma aplicação completa a partir de um requisito, responde como o dono, registra lacunas e custo; pedido e respostas em `scripts/e2e/`.
- Skill `sg-new-product`: reconfiguração a qualquer tempo (`--reconfigurar`, depois `--aplicar`). O scaffold grava `.seedgrid/manifesto.json` (respostas e hash de cada arquivo versionado, sem segredo); a reconfiguração regera a árvore numa pasta temporária com os mesmos segredos e aplica só a diferença em três vias (arquivo ou variável que o dev editou vira conflito e é preservado). Adicionar, remover e trocar escopo ou provider deixam a árvore idêntica à de criar já assim.
- Skill `sg-new-product`: escopo por módulo. Self-enter pergunta em quais telas vale (front, admin ou ambos); receitas de remoção das telas (`data/modulos-front.json`, cada uma provada com `pnpm build` nos dois boilerplates) para self-enter, api-keys, audit, backup, ai-pricing e exchange; extension ausente tira as telas do admin; pergunta opcional de telas dispensadas. Billing, realtime e whatsapp não têm receita (entrelaçados em código das telas).
- Skill `sg-new-product`: armazenamento por finalidade, avatar e backup separados, com os sete providers (filesystem, minio, s3, azure-blob, gcs, google-drive, onedrive); credencial externa vira pendência com guia (`assets/guia-credenciais.md`, procedimento do fornecedor); a dependência e o serviço do MinIO só entram se alguém o usa.
- Skill `sg-new-product`: subdomain-tenancy pergunta os tenants de exemplo (padrão acme,beta) e gera `tenants-exemplo.hosts` e a pendência com os endereços (`http://acme.localhost:3000`); a skill não altera o `hosts` do sistema.
- Skill `sg-new-product`: o `pom.xml` do produto declara o SDK do provider de nuvem escolhido para avatar e backup (S3, Azure Blob, GCS, Google Drive, OneDrive), porque a `seedgrid-filemanagement` os deixa `optional`; antes só compilava e faltaria a classe em execução. Efeito novo da matriz `pom_adicionar` (`grupo:artefato:versão`, versões da lib). Provado com `mvn test-compile` e `quarkus:build` em produtos gerados.
- KB: nota `Extensions/Mailpit-uso.md`, o uso do Mailpit local em perguntas e respostas: ver o e-mail (8025/8026), apontar o SMTP dos mailers `security`, `subdomaintenancy` e `backup`, por que `START_TLS=DISABLED` e `mock=false`, consulta pela API v1 em teste automatizado (cliente Java e Awaitility), diagnóstico de e-mail que não chega e aviso de que é só desenvolvimento. Exemplos executados contra `axllent/mailpit:v1.31.6`; o que não foi provado está marcado `[não verificado]`.
- Script `scripts/e2e-gatilho-skill.mjs` (só para quem desenvolve o seedgrid-ai): mede se pedidos de produto novo acionam a skill, só o primeiro turno. E2E de produto novo cobre manifesto, idempotência da reconfiguração, Mailpit e mudança depois de pronto.
- Skill `sg-new-product`: o compose gerado sobe o Mailpit local (`axllent/mailpit:v1.31.6`, SMTP sem autenticação) no lugar do Mailhog; o `dev.env` traz um remetente por extension em `eu-dev.com.br` (security, backup, subdomain.tenancy).
- Skill `sg-branch-status`: lista branches e worktrees já mergeados (inclusive por squash, comparando conteúdo) ou sem dono e limpa, com confirmação, branch local, remota e worktree das mergeadas; recusa `main`, `develop` e branch não mergeada. A `coordenacao.md` manda rodá-la no início de toda tarefa não trivial. Versão do pacote inalterada: a release é única e adiada.
- Regra `branches.md` (HO-01 a HO-07): `main` e `develop`, uma branch por tarefa, squash na `develop`, release por merge normal, limpeza de branch e worktree e autorização pelo ato irreversível; o `sg-review` reporta como HO-04 a branch ou o worktree que sobrou depois do merge.
- Modelos de publicação de produto novo em `seedgridKB/SeedGrid/Toolkit/skills/sg-new-product/assets/` (T1.3): Dockerfile de backend (Quarkus), frontend e admin (Next.js) e workflow GitHub Actions de publicação no EasyPanel (webhook em secret), parametrizados por `produto.json` via `render.mjs` (placeholders `{{nome}}`, sem dependências). Registrados com a skill `sg-new-product`; versão inalterada.

- KB: notas `Extensions/Propriedades-para-subir.md` (variáveis do `dev.env` e geração de segredos), `Extensions/Servicos-de-apoio.md` (serviços do compose) e `SeedGrid-components/modulos/Composicao-do-admin.md` (módulos do front: o que adicionar e remover).

- Trava de credenciais no empacotamento: `scripts/check-secrets.mjs` (copiado do boilerplate, com `--dir` e `--kb-dir` repetíveis) confere nome e conteúdo de `seedgridKB/SeedGrid/Toolkit/boilerplates/` e de `seedgridKB/` inteiro; falha com arquivo de ambiente, backup ou segredo sob qualquer nome (`_dev.env`, `dev.env.bak`, `.pem`) e com token ou atribuição literal. Roda em `npm run check-secrets`, no `prepack` (antes do build) e no `npm test`. Única folga, só em `--kb-dir` e só em `*.md`: atribuição e valor longo (as notas citam variáveis) e marcador de chave privada citado entre crases; `.env`, `.txt`, `.ts`, `.json` e demais tipos não são relaxados. Pasta de boilerplates ainda inexistente: aviso e segue. Versão do pacote inalterada.
- Boilerplates embutidos (T1.1 do fluxo de produto novo): novo tipo de componente `boilerplates` no manifesto (`names`: `login-tenancy`, `subdomain-tenancy`). O `init` e o `update` copiam `seedgridKB/SeedGrid/Toolkit/boilerplates/<modelo>/` para `.ai/boilerplates/<modelo>/` (gerenciado, no lock); o `update` troca só o modelo e nunca toca a pasta de um produto já criado; o `remove` retira o que o `init` instalou. Fonte: `origin/main` do repositório `boilerplate` (via `git archive`), 795 arquivos, **3,93 MB** (login-tenancy 2,06 MB, subdomain-tenancy 1,86 MB; abaixo de ~10 MB, então cópia direta, sem `.tgz`). `check-secrets.mjs` do boilerplate (`--dir`) passou limpo. O `validate` recusa arquivo de ambiente, chave, backup, `node_modules`, `target`, `.git`, `infra`, pasta fora de `names` e `.gitignore` literal; `.gitignore`/`.gitattributes` entram como `*.template` e o PNG do logo como `*.png.b64` (o pacote só carrega texto UTF-8). O detector de chave Stripe passa a aceitar o valor-modelo `sk_test_placeholder`.

- Regra `limites-do-host.md` (HO-08, HO-09): host nunca altera extension da plataforma, lacuna vira demanda em `docs/ai/demands/` e documentos do produto ficam no produto; o `sg-review` reporta a violação. O bloco do `AGENTS.md` passa a dizer que a sessão principal é o coordenador.

- Skill `sg-new-product` (T2.1 a T2.4 do fluxo de produto novo): cria um produto SeedGrid na pasta corrente. `data/matriz-produto.json` (11 perguntas em ordem fixa, com condições e o efeito de cada opção), `data/catalogo.json` (extensions, o que cada modelo traz e dependências) e o schema; `scripts/scaffold-produto.mjs` valida as respostas contra a matriz (recusa o que está fora dela, sem gravar nada), copia o boilerplate (`login-tenancy` ou `subdomain-tenancy`), renomeia o pacote Java, ajusta o `pom.xml` às extensions escolhidas e gera `produto.json`, `backend/dev.env` (segredos novos por produto, par RSA do JWT em `keys/*.pem`), `dev.env.example`, `.env`/`.env.example` do compose, `docker-compose.yml` modular (postgres, mailhog, minio, mongodb), `.env.example` do frontend e do admin, o workflow do EasyPanel e `docs/ai/{plans,decisions,handoffs,reports,demands}/`. A mesma resposta gera sempre a mesma árvore versionada. O `AGENTS.md`, `coordenacao.md` e o `arquiteto` mandam acionar a skill antes do arquiteto em pedido de produto novo. B2C aparece desligado até existir o boilerplate; o modelo "outro" gera só a configuração, sem esqueleto. Guardiões em `tests/guardioes-produto-novo.test.ts`. Não verificado aqui: build do backend gerado (Maven) e `docker build`/`docker compose config` (sem Docker nesta máquina).

- Ferramenta de quem desenvolve o `seedgrid-ai` (fora do pacote e do conteúdo instalado): `npm run sync-boilerplates` (ou `make sync`) copia do `origin/main` do repositório `boilerplate` só o que está versionado (binário vira `.b64`, `.gitignore`/`.gitattributes` viram `.template`), registra a origem em `scripts/boilerplates-origem.json` e roda a trava de credenciais; `npm run check-boilerplates` (no `prepack`) reprova a publicação se a cópia estiver atrás do `origin/main` e só avisa se o repositório não estiver acessível. `make publicar` sincroniza, testa e mostra o que falta comitar, sem commit nem push.

### Alterado
- Boilerplates renomeados: `login-tenancy` vira `login-tenancy-b2b` (empresas) e `login-tenancy-b2c` (pessoa física, ainda indisponível na matriz até provar a subida); o modelo `outro` vira `modular`. Matriz, catálogo, manifesto e testes seguem os novos nomes. `subdomain-tenancy` não terá versão pessoa física.
- A saída do `init`/`update` mostra cada modelo de boilerplate em uma linha (`.ai/boilerplates/<modelo>/ (N arquivo(s))`) em vez de uma por arquivo.
- O commit inicial do `init` passa a enviar os caminhos ao `git add` por stdin (`--pathspec-from-file`): com os boilerplates a lista estoura o limite da linha de comando do Windows.
- `init` em pasta que ainda não é repositório faz `git init -b main`, um commit inicial só com o que instalou e cria a `develop` (branch atual). Em repositório existente não altera branches. `--no-develop` cria só a `main` (o `seedgrid-ai-plt` a passa sempre, sem opção própria); `SEEDGRID_AI_SKIP_GIT=1` desliga.

## [0.5.0] — 2026-10-19

### Adicionado
- Skill `sg-componente`: escolhe o componente pela nota `Preciso-de.md` ("preciso de X, use Y", gerada dos manifestos de IA, ~12 KB) e valida props com `scripts/validate-props.mjs` contra os tipos reais (`data/props.json`): prop inexistente com sugestão, obrigatória ausente, valor fora do enum, tipo errado. Substitui `find_by_semantic`/`suggest_for_field`/`validate_props` do MCP com poucos tokens.

## [0.4.4] — 2026-10-19

### Alterado
- Economia de tokens: `SeedGrid-components/Indice.md` cai de 38 KB para ~10 KB (nomes por grupo); o resumo de cada símbolo foi para a nova nota `Catalogo.md`, lida só quando preciso escolher. O índice ensina a abrir só a seção do componente (`Grep "^## SgNome"` + faixa). As notas grandes (catálogos de propriedades e de enums) avisam para usar `Grep`.
- `scripts/kb-catalogs.mjs`: novo alvo `catalogo`.

## [0.4.3] — 2026-10-19

### Alterado
- Regra `documentos.md`: exceção para o aviso de modo de trabalho no `AGENTS.md` (ex. `MODO PLATAFORMA`), que passa a prevalecer sobre `docs/ai/` e elimina a contradição no `seedgrid-ai-plt`.

## [0.4.2] — 2026-10-18

### Adicionado
- Manifesto: `agentsNotes` (opcional), até 10 linhas curtas que o bloco do `AGENTS.md` mostra no topo. Serve para uma camada adicional (como a de plataforma) avisar o modo de trabalho a quem abre a sessão.

## [0.4.1] — 2026-10-18

### Adicionado
- ADR: campo `numero` (sequencial, dado na criação, nunca alterado) no cabeçalho e no índice, para falar de "a ADR #7"; o script valida unicidade e ausência de lacunas e ganhou `--proximo` e `--numerar` (numera só as ADRs sem número).
- ADR: status `implementada` (confirmada pelo dono e já no código); o que já foi implementado não fica `proposta`.

## [0.4.0] — 2026-10-18

### Adicionado
- Skill `sg-adr`: registra decisões como ADR em `docs/ai/decisions/` (cabeçalho com `decidido-por`, `data`, `consultados`, `dominio`, `status`), com índice gerado da mais nova para a mais antiga (`scripts/adr-index.mjs`) e domínios controlados por `dominios.txt`.
- Skill `sg-plan-goal`: método de 12 etapas do pedido solto até o plano pronto para execução autônoma (hipóteses provadas por testes, rodadas de perguntas ao dono, contratos, tarefas com critério de aceite, guardiões, governança de execução, preparação do `/goal`).

### Alterado
- **Pasta dos documentos da IA: `.ai/docs/<tipo>/` passa a ser `docs/ai/<tipo>/`** (fixa, visível e versionada; `docs/ai/decisions/` sempre versionada). A rule `documentos.md` proíbe `.md` de trabalho fora dela. Projetos com documentos em `.ai/docs/` devem movê-los (`git mv .ai/docs docs/ai`).
- `arquiteto`: só entrega o plano com **zero dúvida aberta** e premissas aprovadas; indica as ADRs e onde o plano é salvo. `revisor` confere onde os documentos foram parar e se há ADR para decisão que mudou comportamento.
- Modelo `decisao-arquitetura.md` passa a ser o modelo de ADR.
- BE-21: usar ou não o Panache em hosts é opcional (a `sg-crud-back` acompanha).

## [0.3.4] — 2026-10-18

### Adicionado
- Rule `backend-seedgrid.md` com o que vale em qualquer linguagem de back-end: BE-11, 22, 24, 25, 30, 32, 40, 42, 50 e 60 a 65.
- BE-42: testes-guardiões (classe `...GuardianIT`/`...GuardianTest`, aviso no topo, cobertura de todos os caminhos; se falhar, o defeito é do código de produção).

### Alterado
- `backend-java-seedgrid.md` ficou só com o que é do Java; BE-21: usar ou não o Panache em hosts é opcional; BE-23: `BaseEntityPanache` ou `BaseEntity` conforme o host.
- `backend-java`, `backend-rust`, `qa`, `sg-review` e `sg-crud-back` apontam para as regras comuns.

### Removido
- Do texto público saíram as regras de quem constrói extensions/libs (BE-06 e as partes de lib de BE-11, BE-20, BE-21 e BE-23), que passam para a KB de plataforma (`seedgrid-ai-dev`).

## [0.3.3] — 2026-10-16

### Adicionado
- BE-05: DTOs com sufixo `DTOReq`/`DTORes` (Req só com chaves estrangeiras por `publicId`; Res plano).
- `Toolkit-mapa.md` na raiz do vault, ligando papéis, regras, skills e modelos no grafo do Obsidian.
- KB do Pulse: exemplos de publisher (Dart, Rust, Delphi), `deliveryPolicy` campo a campo, TTL, DLQ, as duas funções (mensagens e tarefas) e o prazo de execução `resultTimeoutSeconds` (Pulse 0.3.0).

### Alterado
- `sg-new-skill` passa a criar **e alterar** skills.
- Arquivos de referência das skills renomeados com o nome da skill (`crud-front-*`, `new-screen-*`, `code-review-checklist`).
- A configuração local do Obsidian deixou de ser versionada.

## [0.3.2] — 2026-10-15

### Adicionado
- Skills com prefixo `sg-` (do toolkit, sobrescritas no `update`), cópia canônica em `.ai/skills` e a skill `sg-new-skill`.
- Regra `documentos.md`: documentos gerados pela IA ficam em `.ai/docs/<tipo>/`.

## [0.3.1] — 2026-10-15

### Adicionado
- Comando `install` (`npm install -g`) para usar `seedgrid-ai` sem `npx`.

### Corrigido
- Testes tolerantes a checkout com CRLF (CI no Windows).

## [0.3.0] — 2026-10-15

### Adicionado
- Primeira versão do CLI `seedgrid-ai` (`init`, `update`, `status`, `doctor`, `remove`, `validate`, `review`), do conteúdo (papéis, regras, skills, modelos) e da base de conhecimento SeedGrid.
