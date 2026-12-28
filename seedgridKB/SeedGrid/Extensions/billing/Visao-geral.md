---
tags: [seedgrid, extension, billing, quarkus]
fonte: java/seedgrid-quarkus-ext-billing
branch: main
commit: e00008e
analisado-em: 2026-11-02
---

# Billing (Quarkus): visão geral

> **Versões queimadas, a não usar: `billing` 2026.12.2 a 2026.12.5. Use a 2026.12.6.** A 2026.12.2 e a 2026.12.4 trazem o `seedgrid-audit` 2026.12.1 e a 2026.12.5 traz o 2026.12.2, ambos defeituosos (a trilha podia vazar o estado anterior entre empresas); a 2026.12.2, a 2026.12.3 e a 2026.12.4 ficaram, além disso, publicadas só em parte no Nexus. A 2026.12.6 traz o `seedgrid-audit` 2026.12.3. Detalhes em [[SeedGrid/Extensions/audit/Visao-geral|audit]].

Assinaturas prontas para hosts Quarkus. Cobre planos, condições comerciais (terms), trial, checkout, portal do cliente, troca de plano, cancelamento, ciclo de cobrança, contadores de uso (franquia e excedente por contador) e webhook. Tudo é exposto em endpoints REST da própria extension. O gateway de pagamento fica atrás da SPI `BillingProvider`, e há um provider pronto para **Stripe**.

- Configuração: [[SeedGrid/Extensions/billing/Configuracao|Configuração do billing]]
- Exemplos: [[SeedGrid/Extensions/billing/Exemplos|Exemplos do billing]]
- Como criar um contador de uso (passo a passo, com o caso do report): [[SeedGrid/Extensions/billing/Contadores-de-uso|Contadores de uso]]
- Enums: [[SeedGrid/Extensions/billing/Enums|Enums do billing]]
- Porte Rust: [[SeedGrid/Extensions/billing/Rust|Porte Rust]]

> Segundo o README, "o host não conhece billing": ele adiciona a dependência e configura `seedgrid.billing.*`. Não escreve controller, entity, migration nem handler de webhook. Se cobra por uso, declara os contadores (`UsageMeterContributor`) e marca onde contar (`@SgConsumesUsage`). **Confirmado** (README e `integration-tests`, que sobem um app sem nenhuma classe de billing própria).

## Módulos Maven e coordenadas

Agregador: `br.com.seedgrid:seedgrid-billing:2026.10.14-1` (parent `br.com.seedgrid:seedgrid-parent:2026.07.02`).

| Submódulo | Parent | Artefatos | Papel |
|---|---|---|---|
| `seedgrid-billing-core` | `seedgrid-billing-parent:2026.10.14-1` | runtime `seedgrid-billing-core`, deployment `seedgrid-billing-core-deployment`, `integration-tests` (não publicado) | modelo, REST, regras, SPIs, migrations |
| `seedgrid-billing-stripe` | `seedgrid-billing-stripe-parent:2026.10.14-1` | runtime `seedgrid-billing-stripe`, deployment `seedgrid-billing-stripe-deployment`, `integration-tests` | `StripeBillingProvider` (stripe-java `26.12.0`) e `StripeProductBootstrap` |

O groupId é sempre `br.com.seedgrid`. As features Quarkus são `seedgrid-billing-core` e `seedgrid-billing-stripe`, declaradas em `SeedgridBillingProcessor` e `SeedgridBillingStripeProcessor`.

### Dependências SeedGrid (runtime do core)

| Artefato | Versão no pom | Para quê |
|---|---|---|
| `seedgrid-security` | 2026.10.08 | `Company`, `User`, `Permission`, `@SgPlatformScope`, `UserService.deactivateUserInCompany` |
| `seedgrid-commons` | 2026.10.08 | `BusinessException`/`SystemSeedGridException` (base `SeedGridException`), `ProblemType`, `BaseEntity` |
| `seedgrid-audit-core` | 2026.09.25 | `@SgAudit` em serviços administrativos |
| `seedgrid-privacy` | 2026.07.27 | dependência declarada (uso específico não investigado) |
| `seedgrid-resilience-core` | 2026.07.08 | `@SgRateLimit` no webhook, checkout e portal |
| `seedgrid-notification-api` | 2026.10.08 (`seedgrid.notification.version`) | catálogo e publicação dos eventos `billing.*` |

Também depende do Quarkus: `arc`, `hibernate-orm`, `jdbc-postgresql`, `flyway`, `rest-jackson`, `hibernate-validator` e `smallrye-openapi`.

**Quem depende do billing:** `login-tenancy` e `subdomain-tenancy` (o billing não conhece nenhum deles). Ver [[SeedGrid/Extensions/login-tenancy/Visao-geral|login-tenancy]] e [[SeedGrid/Extensions/subdomain-tenancy/Visao-geral|subdomain-tenancy]].

## Arquitetura

```mermaid
flowchart LR
    Client -->|/me/*, /admin/*| REST[Controllers do core]
    REST --> SVC[Services: Plan, Trial, Checkout, SubscriptionChange, Usage...]
    SVC --> BS[BillingService]
    BS --> SPI{{BillingProvider SPI}}
    SPI --> STRIPE[StripeBillingProvider]
    Stripe((Stripe)) -->|POST /public/billing/webhook| WH[BillingWebhookController]
    WH --> SPI
    WH --> H[SubscriptionBillingEventHandler]
    SVC --> DB[(tabelas billing via BillingEntityManager)]
    SVC -. eventos CDI .-> OBS[Observers do host / notification]
```

Pacotes de `br.com.seedgrid.billing`:

| Pacote | Conteúdo |
|---|---|
| `annotations` | `@SgConsumesUsage`, `@SgRequiresPlanFeature` |
| `configs` | `BillingConfig`, mais um `@ConfigMapping` por grupo e `BusinessTimeZone` |
| `controllers` | `AdminPlan`, `AdminSubscription`, `AdminAccount`, `AdminBilling`, `Subscription`, `PlanCatalog`, `Usage`, `MeBilling`, `BillingWebhook`, `RestControllerPath` |
| `filters` | `BillingApiToggleFilter` (api.enabled), `AccessGateFilter` (bloqueio geral), `BillingApiOpenApiFilter` |
| `interceptors` | interceptors das duas anotações |
| `repositories` | JPA puro sobre `BillingEntityManager` |
| `services` | regras de negócio |
| `spis` (+`impl`) | pontos de extensão |
| `notifications` | `BillingNotificationCatalog`, `BillingLifecycleNotificationObserver`, `UserAccessEmailObserver` |

No **build**, o deployment coleta todo `@SgConsumesUsage` e cria o bean sintético `ConsumesUsageSites`. No **startup**, `UsageMeterCatalog` recusa um contador não declarado e informa o método na mensagem. **Confirmado** (`SeedgridBillingProcessor#consumesUsageSites`).

Modelo: `Plan` 1:N `PlanTerm` 1:N `PlanTermMeter`. `Account` 1:N `Subscription` (N:1 `PlanTerm`) 1:N `BillingCycle` 1:N `BillingCycleMeter`. `Account` 1:N `Purchase`. **Confirmado** (`entities/`).

## APIs públicas e pontos de integração

### Anotações

_Fonte: código de `seedgrid-quarkus-ext-billing` (versão 2026.10.22, publicada no Maven Central)._

| Anotação | Pacote | Onde se aplica | Atributos (padrão) | Para que serve |
|---|---|---|---|---|
| `@SgConsumesUsage` | `br.com.seedgrid.billing.annotations` | `METHOD`, `TYPE` | `meter`, `units` (`1`) | O metodo consome `#units()` unidades do contador `#meter()` da conta corrente. |
| `@SgRequiresPlanFeature` | `br.com.seedgrid.billing.annotations` | `METHOD`, `TYPE` | `value` (`""`), `message` (`""`) | O plano vigente da conta corrente precisa incluir a permissao `#value()`; senao 402 `FEATURE_NOT_IN_PLAN` (ou `TRIAL_EXPIRED`, se o trial venceu). |

**Detalhes já documentados:**

- `@SgConsumesUsage(meter = "...", units = 1)`: checa antes da execução e contabiliza só se o método retornar normalmente. O `meter` é obrigatório.
- `@SgRequiresPlanFeature(value = "PERMISSAO", message = "")`: responde 402 `FEATURE_NOT_IN_PLAN` (ou `TRIAL_EXPIRED`).

### SPIs

Detalhes de cada SPI (assinaturas, o que o padrão faz, implementações reais e exemplos): [[SeedGrid/Extensions/billing/SPIs|SPIs]].

_Fonte: código de `seedgrid-quarkus-ext-billing` (versão 2026.10.22, publicada no Maven Central)._

| SPI | Pacote | Implementação padrão (`@DefaultBean`) | Para que serve |
|---|---|---|---|
| `AccountCompaniesGateway` | `br.com.seedgrid.billing.spis` | `CompanyAccountCompaniesGateway` | As empresas de uma conta de billing, no banco onde elas moram. |
| `AccountMembersGateway` | `br.com.seedgrid.billing.spis` | `CompanyAccountMembersGateway` | Os usuarios de uma conta de billing, no banco onde eles moram. |
| `BillingAccountScope` | `br.com.seedgrid.billing.spis` | `UnrestrictedBillingAccountScope` | Implementado pelo host para restringir as contas que o usuario logado enxerga nas telas administrativas (`/admin/accounts`, `/admin/subscriptions` e os agregados de `/admin/billing/overview`). |
| `BillingCatalogProvider` | `br.com.seedgrid.billing.spis` | sem padrão | Capacidade OPCIONAL de gestão de catálogo (produtos/preços) no provider. |
| `BillingEventHandler` | `br.com.seedgrid.billing.spis` | `SubscriptionBillingEventHandler` | SPI que o host/aplicação deve implementar para processar eventos de billing. |
| `BillingProvider` | `br.com.seedgrid.billing.spis` | sem padrão | SPI principal que cada provider de billing deve implementar. |
| `BillingUsageProvider` | `br.com.seedgrid.billing.spis` | sem padrão | Capacidade OPCIONAL de cobrança por uso (meters/metered prices) no provider. |
| `CurrentAccountResolver` | `br.com.seedgrid.billing.spis` | `DefaultCurrentAccountResolver` | Quem esta chamando: usuario, empresa e conta de billing da requisicao corrente. |
| `PlanTermAdditionalFieldsValidator` | `br.com.seedgrid.billing.spis` | `DefaultPlanTermAdditionalFieldsValidator` | Regras do PRODUTO sobre os `additionalAttributes` de um term (ex.: `monthlyRequests` inteiro positivo). |
| `PlanTermUsageChecker` | `br.com.seedgrid.billing.spis` | `DefaultPlanTermUsageChecker` | "Este plano tem movimento?" alem das assinaturas, que o billing ja conta sozinho. |
| `UsageMeterContributor` | `br.com.seedgrid.billing.spis` | sem padrão | Os CONTADORES de uso do produto (requisicoes, MB armazenados, notas emitidas...). |

**Como substituir:** declare um bean CDI (`@ApplicationScoped`) que implemente a interface, **sem** `@Alternative` nem `@Priority`; a implementação padrão (`@DefaultBean`) cede. SPI "sem padrão" precisa de uma implementação do host (ou de outro módulo) para o recurso funcionar.

```java
@ApplicationScoped
public class MeuAccountCompaniesGateway implements AccountCompaniesGateway {
    // implemente os métodos da interface
}
```

**Detalhes já documentados:**

| SPI | Default | Assinatura principal |
|---|---|---|
| `BillingProvider` | — (fornecido por `seedgrid-billing-stripe`) | `createCheckout`, `createPortal`, `parseAndVerifyWebhook`, `changeSubscriptionPlan(..., List<String> newMeteredPriceIds)`, ... |
| `BillingCatalogProvider` | — (opcional; Stripe implementa) | `createPrice`, `ensureProduct`, `archivePrice`, ... |
| `BillingUsageProvider` | — (opcional; Stripe implementa) | `ensureMeter`, `createMeteredPrice`, `reportUsage` |
| `UsageMeterContributor` | nenhum contador | `List<UsageMeterDefinition> meters()` (`record UsageMeterDefinition(String code, String label)`) |
| `PlanTermAdditionalFieldsValidator` | `DefaultPlanTermAdditionalFieldsValidator` | `validate(PlanTerm, Map<String, JsonNode>)` |
| `PlanTermUsageChecker` | `DefaultPlanTermUsageChecker` | `isInUse(Collection<Long>)` |
| `CurrentAccountResolver` | `DefaultCurrentAccountResolver` | `requireCurrentUser()`, `requireCurrentAccount()`, `billingContactEmail()` |
| `AccountMembersGateway` | `CompanyAccountMembersGateway` | `activeUsers`, `isResponsible`, `deactivate`, `findByPublicIds` |
| `BillingAccountScope` | `UnrestrictedBillingAccountScope` | `Optional<Set<Long>> visibleCompanyIds()` |
| `BillingEventHandler` | `SubscriptionBillingEventHandler` | `handle(BillingEvent)` |

> **Inferência:** um host precisa de **exatamente um** bean `BillingProvider`. `BillingService` o injeta direto, e os testes usam dublês (`NoopBillingProvider`, `FakeBillingProvider`). Sem o módulo Stripe nem provider próprio, a injeção ficaria insatisfeita. Não executei para confirmar.

### Serviço programático
`UsageService#assertCanConsume(Account, String meter, int units)` e `UsageService#consume(Account, String meter, int units, String idempotencyKey)`. O `consume` é `@Transactional` e retorna `UsageConsumedEvent`.

### Endpoints REST (`RestControllerPath`)
| Método | Caminho | Acesso |
|---|---|---|
| GET/POST | `/admin/plans` | plataforma + `PLAN_READ`/`PLAN_CREATE` |
| GET/PUT/DELETE | `/admin/plans/{planId}` | plataforma + `PLAN_*` |
| GET/POST | `/admin/plans/{planId}/terms` | plataforma + `PLAN_TERM_*` |
| PATCH/DELETE | `/admin/plans/{planId}/terms/{termId}` | plataforma + `PLAN_TERM_*` |
| POST | `/admin/plans/{planId}/terms/{termId}/publish`, `/archive` | plataforma + `PLAN_TERM_*` |
| GET/PATCH | `/admin/plans/trial` | plataforma + `PLAN_TERM_*` |
| GET/POST | `/admin/subscriptions` | plataforma + `SUBSCRIPTION_*` |
| GET | `/admin/accounts`, `/admin/accounts/{accountId}`, `/admin/accounts/options`, `/admin/accounts/{accountId}/history` | plataforma + `ACCOUNT_READ`/`ACCOUNT_OPTIONS_READ` |
| POST | `/admin/accounts/{accountId}/grant-units`, `/grant-trial-days` | plataforma + `ACCOUNT_GRANT_USAGE` |
| GET | `/admin/billing/meters`, `/admin/billing/overview` | plataforma |
| GET | `/me/subscription`, `/me/plans`, `/me/usage` | autenticado |
| GET/POST | `/me/billing/checkout`, `/me/billing/checkout/preview` | autenticado |
| POST | `/me/billing/portal`, `/change-plan`, `/cancel`, `/reactivate`, `/cancel-scheduled-change`, `/trial-ended` | autenticado |
| GET | `/me/billing/change-preview`, `/invoices`, `/upcoming` | autenticado |
| GET/PUT | `/me/billing/downgrade-user-selection` | autenticado |
| POST | `/public/billing/webhook` | pública (assinatura do provider) |

#### Term (condição comercial): campos e regras (Confirmado em `PlanTermRequest`, `PlanTermPatchRequest`, `PlanTermService` e `AdminPlanController`, 2026.10.22; P2.F0.DEM9 do display)

- **Criar** (`POST /admin/plans/{planId}/terms`, `PLAN_TERM_CREATE`): só `monthlyPrice` é obrigatório (decimal ≥ 0). Opcionais: `maxUsers`, `maxCompanies`, `maxReadOnlyCompanies`, `pastDueReadOnlyAfterDays`, `pastDueDisableAfterDays` (inteiros ≥ 0), `featuresJson` (texto; os admins guardam um array JSON de strings), `effectiveFrom`, `permissionPublicIds` (lista; id desconhecido = 400), `additionalAttributes` (mapa) e `meters` (lista de `{meter, includedUnits ≥ 0, overagePrice ≥ 0}`, os três obrigatórios; ausente = nenhum contador). Não vale para o plano de trial (use `PATCH /admin/plans/trial`). Resposta 201 com o term; o sistema **já tenta publicar no provider**: se falhar, o term fica salvo e a resposta traz `publishError`; retente com `POST .../terms/{termId}/publish`.
- **`effectiveFrom`**: data-hora com offset (ISO-8601, ex.: `2026-12-01T00:00:00-03:00`). A vigência começa às 00:00 do **dia civil** no fuso do negócio (`America/Sao_Paulo`), seja qual for a hora enviada. **Ausente = hoje 00:00, ou seja, o term já nasce vigente e não pode mais ser editado.** Para ter um term editável, envie uma data futura.
- **Só term AGENDADO muda.** `PATCH` e `DELETE` em `/admin/plans/{planId}/terms/{termId}` só valem se `effectiveFrom` ainda está no futuro; term vigente ou encerrado responde **409** (`OPERACAO_NAO_PERMITIDA`, "Apenas condicoes comerciais agendadas podem ser alteradas."). O vigente e os encerrados são histórico de cobrança. Para encerrar um vigente: `POST .../archive` (arquiva o preço no provider e fecha a vigência agora).
- **`PATCH`** (`PLAN_TERM_UPDATE`) é parcial: campo ausente não muda. `meters` e `permissionPublicIds` presentes **substituem a lista inteira**. `additionalAttributes` segue JSON Merge Patch (RFC 7386): chave ausente preserva, objeto mescla, array substitui, `null` remove. Em `maxCompanies`/`maxReadOnlyCompanies`, `0` = sem limite; em `pastDue*AfterDays`, `0` = não aplica o passo e ausente (no criar) = usa a propriedade `seedgrid.billing.past-due.*`. O validador do host (`PlanTermAdditionalFieldsValidator`) roda sobre o term montado e uma rejeição não deixa nada salvo.
- **Status** na resposta: `SCHEDULED` (editável), `CURRENT` (vigente), `ENDED`; mais `published` (preço criado no provider) e `providerPriceId`. O front deve mostrar editar/excluir só em `SCHEDULED`.
- **Salvar já publica, fora da transação** (billing 2026.11.20): `POST /admin/plans/{planId}/terms` salva o term e **confirma a transação antes** de chamar o provider (`PlanTermService#create`, depois `callProvider` fora de transação e `recordPublication` em transação curta). Falha do provider na criação: o term fica salvo, `published=false` e vem `publishError`; o `POST .../publish` explícito propaga o erro. Os controllers `createTerm` e `publish` **não são** `@Transactional`; o `PlanTermService#publish(termId, planId)` foi removido. Os timeouts do Stripe são `seedgrid.billing.stripe.connect-timeout-ms` (5 s) e `read-timeout-ms` (20 s); ver [[SeedGrid/Extensions/billing/Configuracao]]. Antes da 2026.11.20 o Stripe lento pendurava a requisição até o limite de 60 s da transação e o proxy devolvia 524; versões 2026.11.19 e anteriores devem ser evitadas para salvar term com Stripe lento. **Auditoria e relações:** as entidades `Plan`/`PlanTerm`/`PlanTermMeter` têm o lado filho (`PlanTerm.plan`, `PlanTermMeter.term`) com `@JsonIgnore` desde a 2026.11.21; sem isso o snapshot do `@SgAudit` recursava (Plan.terms ↔ PlanTerm.plan) até `StackOverflowError` dentro da transação. Evite 2026.11.20 e anteriores para salvar condição quando a auditoria estiver ligada (ver regra BE-75).
- **`GET /admin/plans`** (`PLAN_READ`; sem o trial) devolve uma página `{items, totalRecords, page, size, sortField, sortOrder, query}` (parâmetros `q`, `page` base 0, `size` até 100, `sortField` padrão `name`, `sortOrder` `asc`/`desc`). Cada item: `publicId`, `code`, `name`, `description`, `active`, `upgradePromptThresholdPercent`, `quotaWarningRemainingPercent`, `quotaCriticalRemainingPercent`, `trialDays`, `createdAt` e `currentTerm` (resumo do term vigente: `publicId`, `monthlyPrice`, `meters`, limites, `featuresJson`, `effectiveFrom/To`, `published`, `additionalAttributes`; `null` se não houver). `GET .../{planId}/terms` devolve a mesma página de `PlanTermResponse`, vigência mais recente primeiro, com `size` padrão 10.

Os caminhos são **Confirmados** em `RestControllerPath`. As permissões vêm do README. Com `seedgrid.billing.api.enabled=false`, todos os prefixos exceto o webhook respondem 404 e somem do OpenAPI (`RestControllerPath.API_PREFIXES`).

Rate limit via resilience (**Confirmado**, `@SgRateLimit`):

| configKey | Endpoint | Limite |
|---|---|---|
| `billing-webhook` | webhook | 300/min |
| `billing-checkout` | `POST /me/billing/checkout` | 30/min |
| `billing-portal` | `POST /me/billing/portal` | 30/min |

### Eventos CDI
| Evento | Tipos | Observação |
|---|---|---|
| `SubscriptionLifecycleEvent` | `ACTIVATED, UPGRADED, DOWNGRADE_SCHEDULED, DOWNGRADE_CANCELED, CANCELLATION_REQUESTED, CANCELED, REACTIVATED, PAST_DUE, TRIAL_ENDED` | Disparado dentro da transação. Após o commit, a extension publica `billing.*` no notification. |
| `UserAccessEvent` | `LOSS_SCHEDULED, LOSS_APPLIED, RESTORED` | A extension envia o e-mail (templates `templates/billing-default/`, sobrescrevíveis em `templates/billing/`). |
| `UsageConsumedEvent` | — | Um por consumo contabilizado, com o `meter`. |

### Stripe (`seedgrid-billing-stripe`)
- `StripeBillingProvider` implementa `BillingProvider`, `BillingCatalogProvider` e `BillingUsageProvider`.
- Mapeia os eventos Stripe para `BillingEventType`: `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.created/updated/deleted`, `charge.refunded`, `charge.dispute.created`.
- Com chave `sk_test*`, cria customers presos a um Test Clock (desligável).
- `StripeProductBootstrap` garante o produto base no startup (best-effort).

### Limite ou janela por plano: `PlanTerm.additionalAttributes`

Quando o produto precisa de um valor que muda por plano (ex.: "meses à frente na projeção do fluxo de caixa", Free = 1, Premium = sem limite), use `additionalAttributes` do term em vez de código fixo. O que existe (conferido no código em 2026-11-01):

- **O que é:** `Map<String, JsonNode>` no `PlanTerm`, coluna `additional_attributes` (jsonb). Valor livre por term; sem schema nem rótulos declarados.
- **Como o host lê, em Java:** `SubscriptionResolutionService#findCurrent(Account, Instant)` devolve a assinatura vigente (`Optional`); então `getPlanTerm().getAdditionalAttributes().get("projectionMonthsAhead")` (um `JsonNode`; `asInt()` etc.). É o mesmo caminho que o `PlanFeatureGate` usa para as features. Não há serviço pronto "me dê o atributo X": o host encapsula a leitura num serviço seu. Sem assinatura vigente o `Optional` vem vazio — decida o padrão do produto (a postura do gate de features é não bloquear).
- **Como o front lê:** `GET /me/subscription` traz `planTerm.additionalAttributes`; o catálogo de planos (`/me/subscription/catalog`) traz o mesmo campo por plano.
- **Como se grava:** só pela API admin do billing (`PlanTermRequest` na criação; `PlanTermPatchRequest` no PATCH, que segue o RFC 7386: `null` remove a chave, objetos fazem merge). A tela `plans/plan_terms` do boilerplate b2b **não** edita esse campo (o código diz que ele não é tocado ali): quem quiser editar pela tela precisa construir a UI no host. Os limites e o `PlanTermAdditionalFieldsValidator` do host (ver `Configuracao.md` §2.5 e `SPIs.md`) rodam antes de gravar, e uma violação devolve 400.
- **Atributo × feature:** feature (`@SgRequiresPlanFeature`, permissão do term) é liga/desliga e o bloqueio já é automático (402 `FEATURE_NOT_IN_PLAN`). Atributo é um valor: nada bloqueia sozinho, quem lê decide e devolve o erro do produto. Para "Free até M+1, Premium sem limite": atributo numérico (ausente = sem limite) e a recusa no código do host. Para "só o Premium tem exportação": feature. Franquia e excedente por uso **não** vão em atributo: são contadores do term (ver Limitações abaixo e `Inadimplencia-e-limites-do-plano.md`).

Não verificado: a validação de tipo dos valores (o validador padrão só aplica os limites de tamanho, profundidade e chaves), a sincronização do atributo com o plano do Stripe (não há; o Stripe só vê preço) e a tela de admin de outro boilerplate além do b2b.

## Migrations

`db/migration/billing`, faixa **V500–V599** (tabela de histórico default `sg_flyway_schema_history_billing`):

| Arquivo | Conteúdo |
|---|---|
| `V500__billing_ddl.sql` | as 12 tabelas: `sg_billing_events`, `sg_accounts`, `sg_billing_account_history`, `sg_plans`, `sg_plan_terms`, `sg_plan_term_permissions`, `sg_plan_term_meters`, `sg_tenant_subscriptions`, `sg_subscription_billing_cycles`, `sg_billing_cycle_meters`, `sg_billing_purchases` e `sg_billing_checkout_selections` |
| `R__billing_seed.sql` | permissões (`BILLING_CHECKOUT_CREATE`, `BILLING_PORTAL_CREATE`, `BILLING_OVERVIEW_READ`, `PLAN_*`, `PLAN_TERM_*`, `SUBSCRIPTION_*`, `ACCOUNT_*`), vínculo à role `ADMIN` e o plano e term TRIAL com IDs fixos (term `00000000-0000-0000-0000-0000000000a2`). Checkout e portal são `audience 'client'`; o resto é da plataforma (`'platform'`) |

A `BillingMigrations` migra a security antes (o seed usa `sg_permissions` e `sg_roles`). `sg_plan_term_permissions.permission_id` e `sg_accounts.company_id` não têm FK, de propósito. As colunas antigas de excedente continuam na tabela, **inertes** (o código não lê nem grava).

**Compressão das migrations (2026-10-27):** o histórico anterior (V500 a V516) virou **uma migration de DDL** e, onde há dados iniciais, **um seed repetível** (`R__*.sql`, idempotente). **Sem retrocompatibilidade: banco criado com a versão anterior deve ser recriado** (os checksums mudaram). Estrutura nova depois disso = a próxima `V` da faixa; permissão ou dado inicial novo = uma linha no `R__`.

**Confirmado** (arquivos SQL).

## Testes (não executados)
- `seedgrid-billing-core/runtime/src/test`: unitários Mockito sem Quarkus. Cobrem services (`UsageServiceTest`, `SeatServiceTest`, `TrialEndedNotifierTest`, `PlanPublicationServiceTest`...), filtros (`AccessGateFilterTest`, `BillingApiToggleFilterTest`, `BillingPathsTest`), `BillingEntityManagerTest` e notificações.
- `seedgrid-billing-core/integration-tests`: PostgreSQL via Testcontainers. Cobrem `SubscriptionFlowTest`, `UsageTest`, `FeatureGateTest`, `AccessGateEnabledTest`, `ApiDisabledTest`, `AdminAccountTest`, `AdminAccountScopeTest`, `AdminPlanTest`, `BillingOverviewTest`, `LegacyHostSchemaMigrationTest`, entre outros.
- `deployment/src/test`: smoke (`SeedgridBillingTest`, `SeedgridBillingDevModeTest`, `SeedgridBillingStripeTest`...).
- `seedgrid-billing-stripe/runtime/src/test`: `StripeBillingProviderTest`.

## Limitações
- Colunas antigas (`sg_plan_terms.overage_price`, `provider_overage_price_id`, `sg_subscription_billing_cycles.*_units`) continuam no banco, **inertes**, até o seedgrid-report migrar os dados (CHANGELOG 2026.10.08).
- O billing depende da security. A security migra antes (`BillingMigrations` chama `SecurityMigrations`) e o host não lista `db/migration/security` nem `db/migration/billing`.
- O `microprofile-config.properties` do core redefine `quarkus.flyway.*` com ordinal 100. Ver [[SeedGrid/Extensions/billing/Configuracao|Configuração]], seção de frameworks.
- Os assuntos dos e-mails de acesso estão fixos em código, com "SeedGrid App" (`UserAccessEmails`). Não há propriedade para mudá-los.
- Não há job de expiração de trial: a verificação acontece a cada chamada.
- **O contador de uso é por ciclo e só soma; não há devolução** (**Confirmado** em `UsageService#consume`, `f315c72`, leitura de 2026-11-01). `consume(Account, meter, units, idempotencyKey)` acrescenta `units` ao `usedUnits` do saldo do **ciclo de cobrança vigente**, sob lock desse saldo; o excedente é `max(0, units − saldo anterior)` e é reportado ao provider só depois do commit. Quando o ciclo vira, o saldo do contador começa de novo. **Não existe estorno, devolução nem contador de estoque** (recurso que sobe e desce, como armazenamento em uso). `consume` com `units` negativo **não é validado nem testado**: não use para devolver. Quem precisa de cota de estoque hoje mede por conta própria (por exemplo, somando a tabela do produto); o display pretende guardar o limite em `PlanTerm.additionalAttributes`, o que não foi verificado aqui. Pedido em aberto no produto display, `P1.F2.DEM4`.
