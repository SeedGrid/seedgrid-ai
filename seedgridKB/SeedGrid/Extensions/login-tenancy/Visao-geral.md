---
tags: [seedgrid, extension, login-tenancy]
fonte: java/seedgrid-quarkus-ext-login-tenancy
branch: main
commit: efc13c9
analisado-em: 2026-12-26
---

# Login-tenancy (Quarkus) — visão geral

Foundation **orquestradora** para aplicações **banco único, multi-empresa (pooled)**: um só PostgreSQL compartilhado por N companies, com isolamento **lógico** (escopo do token + providers SPI). Uma única dependência traz e "fia" os módulos de foundation da v1 (security, audit, billing-core, backup, apikeys, filemanagement, user-notifications, privacy, resilience e a realtime, esta desligada até configurar o Pulse). **`ai-pricing`, `exchange` e `business-days` não vêm mais transitivas (opcionais desde a 2026.11.05)**, orquestra as migrations por módulo, coordena o bootstrap, expõe signup institucional (empresa + usuário root), status técnico e readiness. Não existe `seedgrid.login-tenancy.enabled`: a presença da dependência ativa o baseline.

- Configuração: [[SeedGrid/Extensions/login-tenancy/Configuracao|Configuração do login-tenancy]]
- Exemplos: [[SeedGrid/Extensions/login-tenancy/Exemplos|Exemplos do login-tenancy]]
- Enums: [[SeedGrid/Extensions/login-tenancy/Enums|Enums do login-tenancy]]
- Porte Rust (crate `seedgrid-rust-crate-login-tenancy`): [[SeedGrid/Extensions/login-tenancy/Rust|Porte Rust]]
- Alternativa com isolamento físico por tenant: [[SeedGrid/Extensions/subdomain-tenancy/Visao-geral|subdomain-tenancy]] (mutuamente exclusivas, segundo o README).

> **Publicado na 2026.10.22:** mudanças de escopo e acesso (isolamento de RBAC entre tenants, `isolation`, permissões somente leitura, cadastro por `publicId`, `@QUERY`) em [[SeedGrid/Extensions/security/Escopo-e-acesso|Escopo e acesso]].

> **Todo tenant sempre tem um ADMIN.** A extension `security` não deixa remover nem rebaixar o último ADMIN ativo (invariante "mínimo 1 ADMIN ativo"): a resposta é HTTP 409 `LAST_ADMIN_PROTECTED` (escopo `seedgrid.security.admin-guard.scope`: `company` em `shared-database`, `database` em `dedicated-database`). O host não precisa reimplementar essa regra. Detalhes em [[SeedGrid/Extensions/security/Escopo-e-acesso|Escopo e acesso]].
>
> **Atenção com API keys:** a chave pertence a quem a emitiu. O guarda só impede remover o ÚLTIMO admin; remover qualquer outro admin (ou tirá-lo da empresa) derruba as chaves dele: o dono fora da empresa da chave dá falha de autenticação (fail closed), e apagar o usuário apaga as chaves (`ON DELETE CASCADE`). Prática recomendada (decisão do dono): a chave é emitida por um admin do tenant; antes de remover um admin que emitiu chaves, avisar quem administra e reemitir as chaves por outro admin. Veja [[SeedGrid/Extensions/apikeys/Visao-geral|apikeys]].

> **Publicado em 2026-11-05 (`login-tenancy` 2026.11.05, plano P147, commit `478421c`, no Maven Central):**
> - **`ai-pricing`, `exchange` e `business-days` passaram a opcionais** (`<optional>true</optional>` no runtime e no deployment). O host que usa IA, câmbio ou dias úteis **declara a extension no `pom`**; as versões continuam no BOM (`seedgrid-login-tenancy-parent`), então o host declara sem `<version>`. Sem elas no classpath: nenhuma migration, nenhuma tabela (`sg_ai_*`, câmbio, dias úteis), nenhum `NoClassDefFoundError`, e `activeModules` só lista o que está presente (checagem por nome de classe, sem inicializá-la). **Quebra** para quem usava as três de graça: declare a extension (CHANGELOG da extension).
> - **`seedgrid-realtime` virou dependência normal** (versão `2026.10.22`). Continua **desligada** (`seedgrid.realtime.enabled=false`) e a subida não falha sem Pulse. É ela quem repassa os `SgUserEvent` (disparados por `backup` e `user-notifications`) ao Pulse; sem a realtime ligada o aviso em tempo real não chega ao navegador. Ver [[SeedGrid/Extensions/realtime/Visao-geral|realtime]].
> - **`quarkus-mongodb-client`** continua obrigatório em host que tem só a `login-tenancy`, por causa do `LoginTenancyMongoAuditDatabaseProducer` (o `login-tenancy-example` já declara).

## Módulos Maven e coordenadas (Confirmado — `pom.xml`)

| Módulo | groupId | artifactId | Versão |
|---|---|---|---|
| parent | `br.com.seedgrid` | `seedgrid-login-tenancy-parent` | `2026.11.05` |
| runtime | `br.com.seedgrid` | `seedgrid-login-tenancy` | `2026.11.05` |
| deployment | `br.com.seedgrid` | `seedgrid-login-tenancy-deployment` | `2026.11.05` |

Parent: `br.com.seedgrid:seedgrid-parent:2026.07.02`. Status `preview`.

## Dependências SeedGrid (versões do `pom.xml` do parent)

| Artefato | Versão | Papel |
|---|---|---|
| `seedgrid-commons` | `2026.10.22` | embeddable `Contact`, `SeedGridException`/`BusinessException` (o `Address` agora é da `cities`) |
| `seedgrid-security` (+ `-deployment`) | `2026.10.22` | `Company`, `User`, `Role`, JWT, `EmailServiceInterface`, SPIs de escopo — ver [[SeedGrid/Extensions/security/Visao-geral|security]] |
| `seedgrid-audit-core`, `seedgrid-audit-postgresql` (`seedgrid-audit-mongodb` só gerenciado) | `2026.10.22` | auditoria e SPIs `AuditMetadataContributor`/`AuditReadScopeProvider` |
| `seedgrid-backup` (+ `-deployment`) | `2026.11.03` | backup |
| `seedgrid-billing-core` (+ `-deployment`) | `2026.10.22` | cobrança agnóstica; `AccountProvisioningService` |
| `seedgrid-apikeys` (+ `-deployment`) | `2026.10.22` | ver [[SeedGrid/Extensions/apikeys/Visao-geral|apikeys]] |
| `seedgrid-notification` (+ `-deployment`) | `2026.10.22` | catálogo de eventos, regras, outbox e envio por e-mail/WhatsApp; vem transitivamente, o host não precisa declará-la — ver [[SeedGrid/Extensions/notification/Visao-geral|notification]] |
| `seedgrid-cities` | `2026.10.22` | cidades e estados do Brasil (código IBGE); **vem transitivamente pela `security`** (`Address.city`) e o signup usa o `StateEnum` dela, então o produto login-tenancy já tem a `cities` no classpath e as migrations V1200-V1299 rodam sozinhas. No `sg-new-product` a `cities` já é parte do modelo de tenancy (não é mais oferecida como opção; só o modelo modular a oferece, declarando a dependência **direta** para o código do host usar `BrazilGeo` sem depender do transitivo) — ver [[SeedGrid/Extensions/cities/Visao-geral|cities]] |
| `seedgrid-filemanagement` | `2026.11.01` | arquivos |
| `seedgrid-privacy` | `2026.10.22` | mascaramento/criptografia de PII |
| `seedgrid-resilience-core` | `2026.10.22` | `@SgRateLimit` |
| `seedgrid-user-notifications` (+ `-deployment`) | `2026.11.03` | caixa de notificações do usuário (V1400, `LoginTenancyNotificationAccountProvider`); **sempre** vem — ver [[SeedGrid/Extensions/user-notifications/Visao-geral|user-notifications]] |
| `seedgrid-realtime` | `2026.10.22` | **vem por padrão desde a 2026.11.05**, desligada (`seedgrid.realtime.enabled=false`); repassa `SgUserEvent` ao Pulse — ver [[SeedGrid/Extensions/realtime/Visao-geral|realtime]] |
| `seedgrid-ai-pricing` | `2026.10.22` (só no BOM) | **opcional** (`<optional>true</optional>`): o host declara; ver [[SeedGrid/Extensions/ai-pricing/Visao-geral|ai-pricing]] |
| `seedgrid-exchange` | `2026.10.22` (só no BOM) | **opcional**: o host declara; ver [[SeedGrid/Extensions/exchange/Visao-geral|exchange]] |
| `seedgrid-business-days` | `2026.10.22` (só no BOM) | **opcional**: o host declara; ver [[SeedGrid/Extensions/business-days/Visao-geral|business-days]] |

O **provider de billing** concreto (`BillingProvider`) não vem embarcado: o host precisa fornecer (ex.: `seedgrid-billing-stripe`) ou o boot falha (README; o teste usa `NoopBillingProvider`). Também empacota `quarkus-mongodb-client` como dependência opcional (README) para a auditoria MongoDB.

## Arquitetura

### Ordem de inicialização (Confirmado)

| Prioridade | Componente | O que faz |
|---|---|---|
| 2000 (`APPLICATION`) | `LoginTenancyMigrationService#onStart` | Flyway por módulo no datasource único (Flyway nativo do Quarkus desligado) |
| 2100 | `LoginTenancyBootstrapService#onStart` | Só coordena/loga o bootstrap de admin (delegado ao security) e os módulos ativos |
| 2500 (padrão) | `FirstAdminBootstrapService` (security) | company default + primeiro admin |

### Migrations orquestradas (Confirmado — `LoginTenancyMigrationService`)

```mermaid
flowchart LR
    C[cities<br/>sg_cities] --> S[security<br/>sg_flyway_schema_history_security]
    S --> A{audit strategy = jpa?}
    A -- sim --> AU[audit]
    A -- não --> B
    AU --> B{modules.backup}
    B -- on --> BK[backup] --> F
    B -- off --> F{filemanagement<br/>registry-table.enabled}
    F -- on --> FM[filemanagement V1300] --> BI
    F -- off --> BI{modules.billing}
    BI -- on --> BL[billing] --> AK
    BI -- off --> AK{modules.apikeys}
    AK -- on --> AP[apikeys] --> X
    AK -- off --> X{ai-pricing / exchange / business-days<br/>só se a extension está no classpath<br/>e modules.*.enabled}
    X --> UN[user-notifications V1400<br/>salvo user-notifications.enabled=false]
    UN --> LT[login-tenancy<br/>V700] --> APP["app (database.locations)<br/>flyway_schema_history"]
```

**`ai-pricing`, `exchange` e `business-days` só migram quando a extension está no classpath do host** (`OptionalDomainModules`, checagem por nome de classe) **e** `modules.<x>.enabled=true` (padrão). Cada módulo usa `classpath:db/migration/<modulo>` e a tabela `sg_flyway_schema_history_<modulo>` (`ai-pricing` → `sg_flyway_schema_history_ai_pricing`; `login-tenancy` → `sg_flyway_schema_history_login_tenancy`); a aplicação usa `seedgrid.login-tenancy.database.locations` (padrão `classpath:db/migration/app`) e `flyway_schema_history`. Falha em qualquer módulo lança `MigrationExecutionException` e derruba o startup.

### Isolamento lógico por company

- `LoginTenancyAllowedCompaniesResolver` (SPI do security): memberships reais em `allowedCompanies`; membros da **default company** recebem super-leitura (`seeAll`) — usada no audit.
- `LoginTenancyLoginScopeResolver` e `LoginTenancyJwtTokenCustomizer` (SPIs do security): escopo do login e claim `audience` = `platform` se a empresa corrente é a default company (comparação por CNPJ via `DefaultCompanyConfig`), senão `client`.
- `CompanyAuditMetadataContributor` carimba `companyPublicId` na escrita do audit; `LoginTenancyAuditReadScopeProvider` força o filtro na leitura (sem contexto ⇒ nega).
- `LoginTenancyAccountUserActivationMailer` (SPI `AccountUserActivationMailer` do security): e-mail de ativação quando admin de empresa cria usuário em `/me/security/users`.
- `LoginTenancyBillingProvisioner`: ao `SignupConfirmedEvent` (AFTER_SUCCESS, `REQUIRES_NEW`) garante conta de billing com trial, se `modules.billing.enabled`.

## API pública

### REST (Confirmado — `RestControllerPath`)

| Método | Path | Rate limit (`configKey`, padrão) | Descrição |
|---|---|---|---|
| `POST` | `/public/signup` | `signup`, 10/min | Cadastro institucional → `202 {status, signupRequestId, emailDelivered}`. Reaproveita solicitação pendente do mesmo CNPJ+e-mail; outro e-mail no mesmo CNPJ → `409`. E-mail existente = vinculação de nova empresa (senha ignorada). |
| `GET` | `/public/signup/email-exists?email=` | `signup-email-exists`, 10/min | `{exists}` |
| `GET` | `/public/signup/document-status?cpfCnpj=` | `signup-document-status`, 10/min | `{status: AVAILABLE\|REGISTERED\|PENDING_CONFIRMATION, pendingEmailMasked}` |
| `POST` | `/public/signup/confirm-email` | `signup-confirm-email`, 10/min | `{token}` (6 dígitos, com ou sem traço) → cria `Company` + usuário root com role `ADMIN` por conta, envia boas-vindas, dispara `SignupConfirmedEvent` |
| `POST` | `/public/signup/resend-email` | `signup-resend-email`, 5/h | Gera novo código e reenvia |
| `GET` | `/public/login-tenancy/status` | — | `app`, `activeModules`, `bootstrap`, `security.jwtIssuer`, `security.firstAdminConfigured`; `404` se `foundation.status.enabled=false` |
| health | readiness `login-tenancy-foundation` | — | `Connection.isValid(2)` no datasource; UP sem tocar o banco se `foundation.health.enabled=false` |

O código de verificação **não** volta na resposta do signup (`SignupResponse`): só chega pelo e-mail.

### Eventos, SPIs e beans

| Símbolo | Tipo | Uso |
|---|---|---|
| `br.com.seedgrid.logintenancy.dtos.SignupConfirmedEvent(personType, cpfCnpj, companyPublicId, corporateName, tradeName, rootEmail, representativeName)` | evento CDI | Pós-processamento de domínio no host |
| `br.com.seedgrid.logintenancy.spis.LoginTenancyTemplateProvider` | SPI (`DefaultLoginTenancyTemplateProvider` é `@DefaultBean`) | `signupConfirmation`, `signupWelcome`, `userActivation`. Override por bean ou por arquivo em `templates/logintenancy/<nome>.html` (fallback `templates/logintenancy-default/html/`) |
| `LoginTenancyConfig` / `LoginTenancyFoundationConfig` | `@ConfigMapping` / fachada CDI | ver [[SeedGrid/Extensions/login-tenancy/Configuracao|Configuração]] |
| `LoginTenancyModuleRegistry` | bean | `isActive(FoundationModule)`, `activeModules()` |
| `LoginTenancyMongoAuditDatabaseProducer` | producer `@DefaultBean` de `MongoDatabase` | registrado só se `com.mongodb.client.MongoClient` estiver no classpath (`LoginTenancyProcessor#registerMongoAuditDatabaseProducer`) |
| Exceptions da extension (`exceptions/`) | `BusinessException` / `SystemSeedGridException` | `SignupRequestNotFoundException`→404, `SignupRequestPendingException`→409, `RequiredRoleMissingException`→500, `MigrationExecutionException` e `TemplateProcessingException`→500 (antes sem mapeamento); todas com `code` e `application/problem+json`; guardião BE-42. A `LoginTenancyApiExceptionExtension` foi removida. |

## Anotações

_Fonte: código de `seedgrid-quarkus-ext-login-tenancy` (versão 2026.10.22, publicada no Maven Central)._

Nenhuma.

## SPIs

Detalhes de cada SPI (assinaturas, o que o padrão faz, implementações reais e exemplos): [[SeedGrid/Extensions/login-tenancy/SPIs|SPIs]].

_Fonte: código de `seedgrid-quarkus-ext-login-tenancy` (versão 2026.10.22, publicada no Maven Central)._

| SPI | Pacote | Implementação padrão (`@DefaultBean`) | Para que serve |
|---|---|---|---|
| `LoginTenancyTemplateProvider` | `br.com.seedgrid.logintenancy.spis` | `DefaultLoginTenancyTemplateProvider` | SPI de templates da foundation login-tenancy. |

**Como substituir:** declare um bean CDI (`@ApplicationScoped`) que implemente a interface, **sem** `@Alternative` nem `@Priority`; a implementação padrão (`@DefaultBean`) cede. SPI "sem padrão" precisa de uma implementação do host (ou de outro módulo) para o recurso funcionar.

```java
@ApplicationScoped
public class MeuLoginTenancyTemplateProvider implements LoginTenancyTemplateProvider {
    // implemente os métodos da interface
}
```

## Migrations próprias

`runtime/src/main/resources/db/migration/login-tenancy/V700__login-tenancy_ddl.sql` (faixa 700): a tabela `sg_signup_request` completa, já com os hashes de busca de privacy, as datas em `timestamptz`, o índice único parcial de solicitação pendente por CNPJ (que ignora linhas `CONFIRMED`), o tipo de pessoa (CPF/CNPJ), o aceite dos termos e a cidade. Sem seed. Veja [[SeedGrid/Extensions/login-tenancy/Cadastro-b2b-b2c-e-seletor-de-empresa|Cadastro B2B, B2C e seletor de empresa]].

**Compressão das migrations (2026-10-27):** o histórico anterior (V700 a V706) virou **uma migration de DDL** e, onde há dados iniciais, **um seed repetível** (`R__*.sql`, idempotente). **Sem retrocompatibilidade: banco criado com a versão anterior deve ser recriado** (os checksums mudaram). Estrutura nova depois disso = a próxima `V` da faixa; permissão ou dado inicial novo = uma linha no `R__`.

## Caixa de notificações do usuário (publicada em 2026-11-03, `login-tenancy` 2026.11.02)

> Plano P130 (`login-tenancy` 2026.11.02, commits `894f08b` e `d44696a`, no Maven Central). A extension passa a **depender sempre** da [[SeedGrid/Extensions/user-notifications/Visao-geral|user-notifications]]: o host que usa o login-tenancy já tem a caixa e as rotas `/user-notifications`. O login-tenancy migra a tabela `sg_user_notification` (V1400) no passo de migrations dele e traz o adaptador `LoginTenancyNotificationAccountProvider`, que implementa o SPI `NotificationAccountProvider` com a **empresa do token** como conta (BE-72). Isolamento por usuário e por empresa testado (`UserNotificationsAccountGuardianIT`). **Confirmado** (relato do dev-2).

## Testes existentes (não executados)

| Teste | Cobertura |
|---|---|
| `runtime/src/test/.../LoginTenancyFoundationIT` | config com defaults, migrations por schema, company default, endpoint de status, readiness (PostgreSQL via Dev Services) |
| `.../controllers/SignupAccountRootIT` | confirmação torna o dono root da conta, não root global |
| `.../controllers/SignupBillingAccountIT` | confirmação cria conta de billing com trial |
| `.../controllers/SignupDedupIT` | reaproveitamento de pendente, conflito com outro e-mail, `emailDelivered`, `document-status` |
| `.../spis/*Test` | metadata/escopo de audit, resolvedor de escopo de login, defaults de gestão de conta |
| `.../unit/LoginTenancyFoundationConfigTest`, `LoginTenancyModuleRegistryTest` | lógica da fachada e do registry |

## Limitações

- `modules.apikeys.enabled`, `modules.backup.enabled` e `modules.filemanagement.enabled` controlam só migrations e/ou o que aparece no status — **não** removem beans/endpoints desses módulos (Confirmado: não há outro consumo). Só `modules.billing.enabled` também alimenta `seedgrid.billing.api.enabled` e o provisionamento.
- `bootstrap.admin.enabled=false` não impede o security de criar o admin se `seedgrid.security.first-admin-user.email` estiver preenchido (só gera WARN).
- Company default é sempre garantida (sem flag).
- `seeAll` é global para membros da default company.

## CNPJ alfanumérico no cadastro (login-tenancy 2026.11.31)

O `InstitutionalSignupRequest` do `POST /public/signup` valida `cpfCnpj` com `@CNPJ(format=ALPHANUMERIC)` (Hibernate Validator 9): aceita CNPJ com letras e só com dígitos, com ou sem máscara, e recusa dígito verificador errado. A normalização para gravar fica no security 2026.11.21 (ver `security/Escopo-e-acesso.md`). Provado por leitura de bytecode e por teste num consumidor limpo (2026-12-01); o cadastro ponta a ponta com letras foi provado em produção no Display (subdomain-tenancy), não no login-tenancy.

## Repin da security 2026.11.22 (login-tenancy 2026.11.32, plano P216)

Nenhum código próprio mudou: o BOM passa a trazer a `security` 2026.11.22 (rota pública por prefixo, token de reset por índice e hash com a migration `V201`, `actorType` na auditoria). Detalhes em `Extensions/security/Escopo-e-acesso.md`. Produto com rota pública que tenha `public` fora do início do caminho precisa movê-la (BE-78).

## Auditoria: audit 2026.12.3 e a empresa na trilha (login-tenancy 2026.12.3)

Use o `login-tenancy` **2026.12.3**, que pina `seedgrid-audit` 2026.12.3. A `seedgrid-audit` 2026.12.1 e a 2026.12.2 estão **queimadas** (a 2026.12.2 podia gravar na trilha o "antes" de uma linha de outra empresa, por id forjado ou serviço que não achou a linha); não use versões do `login-tenancy` que as pinem. Sem mudança de código nesta extension: o `CompanyAuditMetadataContributor` segue carimbando `companyPublicId`.
- **O que muda para quem lê a trilha:** o "antes" só entra se o método carregou a linha; senão `beforeState` nulo com `beforeUnavailable=true`. `UPDATE`/`DELETE` em massa e `StatelessSession` perdem o "antes". Detalhes e limites: [[SeedGrid/Extensions/audit/Visao-geral|audit]].
- **Quem garante o isolamento por empresa é o serviço do host:** serviço sem filtro de empresa que carrega a linha de outra empresa é bug do host; escreva o teste de isolamento do produto ([[SeedGrid/Extensions/login-tenancy/Escopo-e-exclusao-no-dominio-do-host|Escopo e exclusão]]).
- Os testes da extension cobrem HTTP real com duas empresas (usuário de uma empresa e de várias). **Não provado:** `@SgMonoCompany` com token sem claim `companyId` por HTTP; `@TenantId`; schema por tenant; Mongo; native. O teste de escopo "por dono" prova o descarte do "antes", não isolamento por empresa.
