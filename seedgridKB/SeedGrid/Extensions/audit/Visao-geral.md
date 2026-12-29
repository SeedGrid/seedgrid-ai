---
tags: [seedgrid, extension, audit]
fonte: java/seedgrid-quarkus-ext-audit
branch: main
commit: 7ff44f3
analisado-em: 2026-12-26
---

# SeedGrid Audit (Quarkus) — Visão geral

Trilha de auditoria declarativa: um método (ou classe) anotado com `@SgAudit` é interceptado; a extensão registra quem, o quê, quando, de onde (origin/IP/User-Agent) e o estado **antes/depois** da entidade, com mascaramento de dados pessoais delegado à lib `seedgrid-privacy`. Persistência plugável em PostgreSQL (JPA) ou MongoDB e API REST de leitura. **Confirmado** (`AuditInterceptor`, `README.md`).

- Configuração: [[SeedGrid/Extensions/audit/Configuracao|Configuração do audit]]
- Exemplos: [[SeedGrid/Extensions/audit/Exemplos|Exemplos do audit]]
- Enums: [[SeedGrid/Extensions/audit/Enums|Enums do audit]]
- [[SeedGrid/Extensions/audit/Rust|Porte Rust]] (crate `seedgrid-rust-crate-audit`)

## Módulos Maven e coordenadas

Todos com `groupId` `br.com.seedgrid`. Agregador `seedgrid-audit` versão **`2026.12.3`** (parent `seedgrid-parent` 2026.11.0). **Confirmado** (`pom.xml`).

| Módulo (pasta) | artifactId | Tipo |
|---|---|---|
| `seedgrid-quarkus-ext-audit-core/runtime` | `seedgrid-audit-core` | biblioteca runtime (sem deployment próprio, sem `quarkus-extension.properties`) |
| `seedgrid-quarkus-ext-audit-postgresql/runtime` | `seedgrid-audit-postgresql` | extensão Quarkus (strategy `JPA`) |
| `seedgrid-quarkus-ext-audit-postgresql/deployment` | `seedgrid-audit-postgresql-deployment` | deployment |
| `seedgrid-quarkus-ext-audit-mongodb/runtime` | `seedgrid-audit-mongodb` | extensão Quarkus (strategy `MONGODB`) |
| `seedgrid-quarkus-ext-audit-mongodb/deployment` | `seedgrid-audit-mongodb-deployment` | deployment |

O host adiciona **apenas** o módulo da strategy (`seedgrid-audit-postgresql` ou `seedgrid-audit-mongodb`); ambos já dependem de `seedgrid-audit-core`.

### Dependências SeedGrid e de framework
- `seedgrid-commons` e `seedgrid-privacy` (core). Ver [[SeedGrid/Extensions/commons/Visao-geral|commons]] e [[SeedGrid/Extensions/privacy/Visao-geral|privacy]].
- Core: `quarkus-arc`, `quarkus-jackson`, `quarkus-rest-jackson`, `quarkus-smallrye-jwt`, `quarkus-hibernate-validator`, `quarkus-smallrye-openapi`.
- PostgreSQL: `quarkus-jdbc-postgresql`, `quarkus-flyway`. MongoDB: `quarkus-mongodb-panache`.
- Integração opcional (por SPI, sem dependência Maven): `seedgrid-security` / `seedgrid-login-tenancy` (usuário corrente, metadata `companyPublicId`, escopo de leitura). **Inferência** a partir de comentários/README.

## Arquitetura e fluxo

```mermaid
sequenceDiagram
    participant C as Chamador
    participant I as AuditInterceptor
    participant M as Método @SgAudit
    participant P as PersonalDataSanitizer (privacy)
    participant E as AuditEnricher
    participant S as AuditLogService (REQUIRED, mesma transação)
    C->>I: invoca
    I->>I: resolve entityFqcn, usuário (SecurityIdentity ou "anonymous")
    alt UPDATE/DELETE
        I->>I: lookup "antes" (repository derivado ou EntityManager; desde a 2026.12.2 o "antes" definitivo é o do banco ao gravar e, desde a 2026.12.3, só vale se a linha estava na sessão do chamador; ver a seção sobre a edição concorrente e o escopo da empresa)
        I->>P: sanitizeToJson(antes)
    end
    I->>M: ctx.proceed()
    alt CREATE/UPDATE
        I->>P: sanitizeToJson(depois)
    end
    I->>E: enrich (origin/IP/UA + metadata SPI)
    I->>S: persist(AuditLog)
```

- Interceptor: `@SgAudit` é `@InterceptorBinding`; `AuditInterceptor` tem `@Priority(APPLICATION + 200)`. Lê a anotação no método ou, em fallback, na classe. **Confirmado**.
- Resolução do repositório: `entityFqcn` com pacote `.entities` → `.repositories` + sufixo `Repository`. Plano de lookup: `lookupMethod` → `lookups` → `publicId` (se herda `br.com.seedgrid.commons.persistence.BaseEntity`/`BaseEntityPanache`) → `@Id` compatível com o 1º argumento. Sem repository derivável, usa `EntityManager` (active-record). **Confirmado** (`AuditInterceptor#resolveLookupPlan`, `#findViaActiveRecord`).
- Roteamento de persistência: `AuditPersistenceRouter` produz `AuditLogRepository`, `AuditLogUsersRepository`, `AuditLogEntitiesRepository` a partir do `AuditPersistenceProvider` cuja `strategy()` = `seedgrid.audit.persistence.strategy`. Sem provider → `IllegalStateException`. **Confirmado**.
- `PostgreSqlAuditPersistenceProvider`: usa o `EntityManager` CDI do host se resolvível; senão cria um `EntityManagerFactory` standalone (`audit-pu`, `PGSimpleDataSource`, dialeto PostgreSQL) a partir de `seedgrid.audit.jpa.*`. **Confirmado**.
- `MongoAuditPersistenceProvider`: usa `Instance<MongoDatabase>`; coleções `sg_audit_logs`, `sg_audit_log_users`, `sg_audit_log_entities` e `counters` (sequência `audit_log_sequence`); índices criados de forma lazy. **Confirmado**. A extensão **não produz** um bean `MongoDatabase`: ele vem de `seedgrid-login-tenancy` (`LoginTenancyMongoAuditDatabaseProducer`, banco único, registrado só com o driver Mongo no classpath), de `seedgrid-subdomain-tenancy` (`TenantAwareMongoProducer`, banco por tenant), ambos `@DefaultBean`, ou de um producer da aplicação. **Confirmado**.
- Validação em build (`AuditProcessor#validateAuditUsage`, idêntico nos dois deployments): falha o build se `entityFqcn` vazio/inexistente, se `lookupMethod` e `lookups` forem usados juntos, se um campo de `lookups` não existir, se houver mais lookups que parâmetros, ou se o lookup implícito por PK for incompatível; avisa (warn) quando o repository derivado não existe. **Confirmado**.

## APIs públicas e pontos de integração

| Tipo | Símbolo | Descrição |
|---|---|---|
| Anotação | `br.com.seedgrid.audit.core.annotations.SgAudit` | `operation` (`AuditOperationEnum`, padrão `OTHER`), `description`, `entityFqcn` (obrigatório), `lookupMethod`, `lookups` (`SgAuditLookup[]`), `options` (`SgMaskRule[]` do privacy) |
| Anotação | `SgAuditLookup` | `field()` |
| Enum | `AuditOperationEnum` | `CREATE, UPDATE, DELETE, READ, OTHER` |
| Enum | `AuditPersistenceStrategy` | `MONGODB, JPA` |
| SPI | `core.spis.AuditPersistenceProvider` | liga strategy aos repositórios (fornecido pelos módulos de store) |
| SPI | `core.services.AuditMetadataContributor` | `Map<String,String> contribute()` mesclado em `AuditLog.metadata` |
| SPI | `core.spis.AuditReadScopeProvider` | força filtro `metaKey/metaValue` na leitura; default `DefaultAuditReadScopeProvider` (`@DefaultBean`, irrestrito) |
| SPI | `core.services.AuditRequestContextProvider` | origin/IP/UA; default `HttpAuditRequestContextProvider` (`@DefaultBean`; usa `Origin`→`Referer`→`Host`, `X-Forwarded-For`) |
| Bean | `core.services.AuditGateway` / `AuditGatewayImpl` (`@DefaultBean`) | `persist(AuditLog)` para auditoria programática (enriquece e persiste) |
| Utilitário | `core.services.AuditEmitter#emit(AuditLog)` | estático, best-effort (nunca lança) via `AuditGateway` |

### Endpoints REST (`AuditLogController`, todos `@PermissionsAllowed("LOG_READ")`)

| Método | Path | Descrição |
|---|---|---|
| GET | `/audit-logs` | lista; paginada se `page`/`size` (padrão de página 0, tamanho 10). Filtros: `idFrom`, `idTo`, `entity`, `operation`, `description`, `operationDateFrom`, `operationDateTo`, `userName`, `metaKey`, `metaValue` |
| GET | `/audit-logs/{id}` | por id; 404 se fora do escopo do `AuditReadScopeProvider` |
| GET | `/audit-logs/entities` | nomes de entidades (escopados) |
| GET | `/audit-logs/users` | usuários (escopados) |

**Confirmado** (`RestControllerPath`, `AuditLogController`). Os paths são fixos (não configuráveis).

## Anotações

_Fonte: código de `seedgrid-quarkus-ext-audit` (versão 2026.12.3, publicada no Nexus SeedGrid)._

| Anotação | Pacote | Onde se aplica | Atributos (padrão) | Para que serve |
|---|---|---|---|---|
| `@SgAudit` | `br.com.seedgrid.audit.core.annotations` | `METHOD`, `TYPE` | `operation` (`AuditOperationEnum.OTHER`), `description` (`""`), `entityFqcn` (`""`), `lookupMethod` (`""`), `lookups` (`{}`), `options` (`{}`) | Audita a operação do método (ou de todos os métodos da classe) quando ele termina. |
| `@SgAuditLookup` | `br.com.seedgrid.audit.core.annotations` | `` | `field` | Um argumento da busca da entidade auditada: `field` é o nome de um **campo da entidade** e os valores são os primeiros argumentos do método anotado, por posição (o texto do Javadoc da classe, que fala em "campo do parâmetro" e em `lookupMethod`, não descreve o que o código faz; `lookups` e `lookupMethod` são excludentes). Ver Exemplos §3 e §9. |

## SPIs

Detalhes de cada SPI (assinaturas, o que o padrão faz, implementações reais e exemplos): [[SeedGrid/Extensions/audit/SPIs|SPIs]].

_Fonte: código de `seedgrid-quarkus-ext-audit` (versão 2026.12.3, publicada no Nexus SeedGrid)._

| SPI | Pacote | Implementação padrão (`@DefaultBean`) | Para que serve |
|---|---|---|---|
| `AuditPersistenceProvider` | `br.com.seedgrid.audit.core.spis` | sem padrão | Ponte entre o audit-core e um backend de persistência (PostgreSQL por JPA ou MongoDB). |
| `AuditReadScopeProvider` | `br.com.seedgrid.audit.core.spis` | `DefaultAuditReadScopeProvider` | SPI para o host FORCAR o escopo de leitura do audit (server-side), sem acoplar o audit-core a company/tenant. |

**Como substituir:** declare um bean CDI (`@ApplicationScoped`) que implemente a interface, **sem** `@Alternative` nem `@Priority`; a implementação padrão (`@DefaultBean`) cede. SPI "sem padrão" precisa de uma implementação do host (ou de outro módulo) para o recurso funcionar.

```java
@ApplicationScoped
public class MeuAuditPersistenceProvider implements AuditPersistenceProvider {
    // implemente os métodos da interface
}
```

## Migrations (PostgreSQL)

`seedgrid-quarkus-ext-audit-postgresql/runtime/src/main/resources/db/migration/audit/V300__audit_ddl.sql`: `sg_audit_log`, `sg_audit_log_metadata`, `sg_audit_log_entities` e `sg_audit_log_users` (as duas últimas com os índices de apoio aos combos da tela). Faixa **V300–V399**, tabela de histórico `sg_flyway_schema_history_audit`. Não há seed (`R__audit_seed.sql` só se vier a existir). A extension só migra com `seedgrid.audit.persistence.strategy=JPA`. **Confirmado**. MongoDB não tem migrations.

**Compressão das migrations (2026-10-27):** o histórico anterior (V300 a V303) virou **uma migration de DDL** e, onde há dados iniciais, **um seed repetível** (`R__*.sql`, idempotente). **Sem retrocompatibilidade: banco criado com a versão anterior deve ser recriado** (os checksums mudaram). Estrutura nova depois disso = a próxima `V` da faixa; permissão ou dado inicial novo = uma linha no `R__`.

## Testes (não executados)

| Local | Cobre |
|---|---|
| `audit-core/runtime/src/test/.../AuditInterceptorTest` | plano de lookup (publicId, lookups, lookupMethod, fallback por id) |
| `audit-core/.../HttpAuditRequestContextProviderTest` | comportamento sem requisição HTTP e `X-Forwarded-For` |
| `audit-core/.../AuditEnricherTest` | merge de metadata e tolerância a contribuidor com erro |
| `audit-postgresql/deployment/src/test/.../AuditProcessorTest` | validação de lookup implícito por PK e derivação de repository |
| `audit-postgresql/runtime/src/test/.../AuditMaskingTest` | mascaramento persistido no Postgres (Testcontainers) |
| `audit-postgresql/runtime/src/test/.../JpaAuditMetadataIT` | metadata, filtros e paginação JPA (Testcontainers) |
| `audit-mongodb/runtime/src/test/.../MongoAuditMetadataIT` | metadata em subdocumento e filtros (Testcontainers) |

## Limitações
- O standalone JPA só aceita URL `jdbc:postgresql:` (`IllegalArgumentException` caso contrário).
- Se ambos os módulos (postgresql e mongodb) estiverem no classpath, os dois `microprofile-config.properties` definem `seedgrid.audit.persistence.strategy` com mesmo ordinal — resultado não determinado. **Não confirmado**.
- Persistência em `REQUIRED` (mesma transação do negócio; ver "Mesma thread e mesma transação" abaixo): no Postgres o log participa da transação e é desfeito se o commit falhar depois; só é gravado se o método terminar sem exceção (a gravação é após o `proceed`). Lookup que falha resulta em log sem before/after, **sem erro** (só log `debug`/`warn`); com repository por conta, use `lookupMethod` (Exemplos §9).
- O repository do lookup é sempre o derivado de `entityFqcn`; não dá para escolher outro. `lookups` com mais de um campo ou sem `findBy<Campo>` exige repository Panache (`find(String, Object...)`).
- Não há API pronta de auditoria manual além de montar o `AuditLog` e chamar `AuditGateway#persist` ou `AuditEmitter#emit`; a gravação manual não preenche usuário/data nem mascara (Exemplos §9.2).

## Snapshot que nunca derruba a operação (audit 2026.11.13)

**Contrato:** a auditoria **nunca** derruba nem prende a operação auditada. O `AuditInterceptor` monta o snapshot antes e depois do método `@SgAudit` (`beforeState`/`afterState`) serializando a entidade inteira com o `PersonalDataSanitizer` (privacy), **dentro da transação** do método.

- **Entidade com ciclo** (relação bidirecional sem `@JsonIgnore` no lado filho, por exemplo `Plan.terms` ↔ `PlanTerm.plan`): até a 2026.11.12 o Jackson recursava até `StackOverflowError` e a thread travava até o Reaper cancelar a transação (visto em produção no Display como 524 no Cloudflare). Desde a **2026.11.13** o snapshot é protegido pelo chamador: em falha de serialização a operação auditada **segue normalmente**, `OutOfMemoryError` não é engolido, e a marca gravada no `after_state`/`before_state` é a do próprio `PersonalDataSanitizer` (privacy) — `<personal-data-sanitization-failed: ...>`, com o tipo do objeto — **não** `<snapshot-indisponivel>` como relatado antes (corrigido pelo P230/relatório 229: o sanitizador da 2026.11.1 já capturava o erro e devolvia a marca via `sanitizeToJson`, por isso o `AuditInterceptor.safeSnapshot` nunca recebia a exceção e nunca logava `WARN`). Desde a **privacy 2026.12.0** (P230), campos com `@SgMaskRule(remove = true)` no caminho do ciclo são removidos **antes** de percorrer a árvore, e a auditoria de uma entidade assim grava o snapshot real, não a marca de falha (prova: `CampaignAuditSnapshotIT` no display, P230).
- **A regra continua sendo corrigir a entidade, não só a auditoria:** o lado filho leva `@JsonIgnore` (regra **BE-75**, regras do backend) **sempre que a relação é bidirecional**, auditada ou não — a marca esconde o dado do snapshot e não conserta o ciclo, mas nenhuma marca de auditoria o faria. Teste de ciclo obrigatório na entidade com filhos (modelo: `EntityJsonCycleTest` do billing 2026.11.21).
- **Não coberto por teste de container:** o `around()` do interceptador com banco real e entidade cíclica (testado o `safeSnapshot` com o sanitizador real e com um que lança `StackOverflowError`).
- **Quem precisa subir:** todo produto que usa `@SgAudit` deve estar em `seedgrid-ext-audit` **2026.11.13** (core, postgresql e mongodb) e `seedgrid-quarkus-lib-privacy` **2026.11.1** (mínimo) ou, para a proteção na origem do ciclo (sem a marca de falha), **2026.12.0** (P230) com `@SgMaskRule(remove = true)` no caminho do ciclo; as tenancies 2026.11.22 já trazem o mínimo. Veja [[SeedGrid/Extensions/privacy/Visao-geral|privacy]] e os planos P187 e P230.


## A auditoria acompanha a transação do negócio (audit 2026.11.15, publicada)

**Regra do dono (2026-11-24):** se a transação do negócio falha, **nada é gravado**; se a auditoria falha, **a transação falha**. Sempre. O `audit` e o `backup` são **agnósticos de tenant**; o que depende de tenancy fica no host.

Defeito que motivou (P192, 2026-11-21): excluir um export no Display ficava em "Processando…" porque a gravação da auditoria, sem tempo limite, segurava a transação até o `Transaction Reaper` cancelá-la (60 s). O audit 2026.11.14 tentou resolver com uma fila em thread (`AuditDelivery`, `failure-policy`); isso foi **revertido** no 2026.11.15, porque a fila perdia o contexto da requisição (o tenant), descartava registros e falhava em silêncio. **Não use o 2026.11.14.**

- **Método auditado falha:** a exceção **propaga** e nada é auditado (nunca é engolida, senão o `@Transactional` confirmaria a operação).
- **`flush` antes de gravar:** depois do `proceed()` o interceptador força o `flush` de **todas** as unidades de persistência unidas à transação (inclusive host com vários bancos), para um erro de restrição ou de versão estourar **antes** da auditoria.
- **Mesma thread e mesma transação, sem fila:** o `AuditLogService.persist` é `REQUIRED`. No **Postgres** a linha participa da transação do negócio: se o commit falhar depois (por exemplo, restrição adiada), ela desfaz junto. As linhas de apoio (nome de entidade e de usuário) seguem em `REQUIRES_NEW` (sobrar uma é inofensivo).
- **Janela residual no MongoDB:** o Mongo não participa da transação JTA. O registro é gravado logo depois do `flush` e, se o commit do negócio falhar **depois** disso, o registro fica sem a operação. Fecha com a caixa de saída transacional (plano P195, estudo futuro).
- **Tempos limite do cliente Mongo** (`quarkus.mongodb.connect-timeout` 3 s, `read-timeout` 5 s, `server-selection-timeout` 3 s, definidos no `microprofile-config.properties` do `audit-mongodb`; sobrescreva por `SEEDGRID_AUDIT_MONGODB_*_TIMEOUT` ou em `quarkus.mongodb.*` do host). Valem para o cliente Mongo padrão do Quarkus: um host que usa o mesmo cliente para o negócio deve conferi-los. Com o store lento ou fora, a operação fica presa até esses limites e depois **falha** (efeito aceito).
- **Propriedades removidas** (existiam só no 2026.11.14): `seedgrid.audit.failure-policy`, `seedgrid.audit.on-rollback` e `seedgrid.audit.delivery-queue-size`. Quem as definiu deve **removê-las**: uma chave `seedgrid.audit.*` fora do mapeamento derruba o boot (`SRCFG00050`). As chaves `seedgrid.audit.mongodb.*-timeout` **nunca funcionaram**; use `quarkus.mongodb.*`.
- **Tenant:** como a gravação é na thread da requisição, o contexto de tenant resolvido pela requisição continua disponível; o `audit` não conhece tenancy. Provado nos guardiões do `subdomain-tenancy` (Mongo, 2 tenants: cada linha no banco do tenant certo, nada em `…null_audit_db`; Postgres, um banco por tenant: sem `IllegalProductException`), sem nenhuma configuração extra no host.
- **Provas no `audit`:** `AuditInterceptorSyncTest` (método falha, `flush` estoura, auditoria falha, ordem), `JpaAuditSameTransactionIT` (Postgres real: commit falha depois da auditoria → nenhuma linha), `JpaAuditTwoUnitsFlushIT` (dois bancos), `MongoAuditPausedTimeoutIT` (Mongo pausado falha pelos limites e volta) e os guardiões de configuração `MongoAuditConfigBootTest` e `PostgresAuditConfigBootTest`.
- **Quem precisa subir:** quem estava no 2026.11.14 ou em tenancies que o trazem; as tenancies **2026.11.27** já trazem o `audit` 2026.11.15 e o `backup` 2026.11.17.
- **Não coberto:** `@SgAudit` ponta a ponta com Mongo real num host com vários bancos; a janela residual do Mongo (acima).

## `AuditGateway` grava em transação própria (audit 2026.11.16; P203)

**Defeito que motivou (P203, 2026-11-25):** a trilha das notificações (`user-notifications`) é gravada **depois do commit**, num observador `AFTER_SUCCESS`, chamando `AuditGateway.persist`. O audit 2026.11.15 trocou o `persist` para `REQUIRED` (para o `@SgAudit` participar da transação do negócio) nos **dois** caminhos; fora de transação ativa o Hibernate lançava `InactiveTransactionException` e **nenhuma linha era gravada**, só um `WARN` em `NotificationAuditDispatcher` (a notificação chegava normalmente).

- **Correção (2026.11.16):** o `AuditLogService` ganhou `persistInNewTx` (`REQUIRES_NEW`), usado pelo `AuditGatewayImpl`. O `persist` (`REQUIRED`) fica só para o `AuditWriter` do interceptador `@SgAudit`, **sem mudança**: a regra do dono continua valendo (transação do negócio falha, nada é gravado; auditoria falha, a transação falha).
- **Quem usa o gateway:** o `user-notifications` (`AuditNotificationTrail`, depois do commit; falha de auditoria só vira log, de propósito) e o `subdomain-tenancy` (`TenantAuditLogger` → `AuditEmitter`, dentro de uma `REQUIRES_NEW` que passa a abrir outra aninhada, com guardião). Nenhum boilerplate nem o Display chama o gateway; eles auditam só por `@SgAudit`.
- **A linha do gateway fica mesmo se a transação do chamador desfizer:** é o comportamento do .13 e do .14, preservado de propósito (está no CHANGELOG).
- **Provas:** `mvn verify` do `audit` inteiro (core 28, postgresql 20, deployment 5, integration-tests 2, mongodb 7), os guardiões do P192 (`JpaAuditSameTransactionIT`, `JpaAuditTwoUnitsFlushIT`, `AuditInterceptorSyncTest`, `MongoAuditPausedTimeoutIT`) e o guardião `TenantCreationAuditNestedTxGuardianIT` do `subdomain-tenancy` (com mutação vermelha). **Produção (2026-11-30):** o dono conferiu o Display (que audita em **Mongo**): a linha `UserNotification` (`CREATE`, usuário `system`) aparece depois de um backup, além das de backup e de dispositivo. Isso mostra que **não houve regressão no caminho Mongo**, que nunca teve o defeito (o Mongo não participa da transação JTA, então não há `InactiveTransactionException`). **O caminho corrigido é o do Postgres (JPA)**, provado pelo guardião com Postgres real (vermelho no .15, verde no .16); **provado também num stack real com Postgres (boilerplate b2c, 2026-11-30)**: ao terminar ou falhar um backup, `sg_audit_log` recebe `UserNotification` (`CREATE`, `system`) e, ao limpar o sino, uma `DELETE` em lote, sem `InactiveTransactionException` nos logs; **conferido também em produção pelo dono (Display com a auditoria em JPA/Postgres, 2026-11-30):** o backup gerou o `CREATE` da notificação, e o download e a exclusão também foram registrados (boilerplates b2b, b2c e subdomain, por padrão `seedgrid.audit.persistence.strategy=jpa`).
- **Quem precisa subir:** quem usa o `user-notifications` com o `audit` e está no .15 deve ir para o **.16** (as tenancies **2026.11.29** já o trazem).
- **Não coberto:** `@SgAudit` ponta a ponta contra Mongo real; host multitenant com Hibernate multitenant real sobre o `TenantAuditLogger` aninhado fora do guardião.

## O "antes" da trilha: edição concorrente e escopo da empresa (audit 2026.12.3)

**Use a 2026.12.3 (ou a versão final publicada do `seedgrid-audit`) e nunca a 2026.12.1 nem a 2026.12.2: as duas estão QUEIMADAS.**
- **2026.12.1:** defeito ao carregar a entidade antes do método `@SgAudit` (`Detached entity passed to persist`, HTTP 500 com entidade que tem `@OneToMany(cascade = ALL)`).
- **2026.12.2:** **vazamento de dado entre empresas**. A leitura prévia por id numa `Session` filha não aplica o filtro de empresa do serviço do host; com id de uma linha de outra empresa, a audit podia gravar na trilha o "antes" dessa outra empresa (provado por HTTP real, com duas empresas).
- A 2026.12.3 fecha o vazamento (ver "Contrato da trilha na 2026.12.3"). Quem está na 2026.12.1 ou na 2026.12.2, ou numa versão de extension que as trouxe, sobe para a 2026.12.3. Os módulos `seedgrid-audit-core`, `seedgrid-audit-postgresql` e `seedgrid-audit-mongodb` estão na 2026.12.3 (conferido nos poms do fonte).

**Versões das extensions que pinam a audit corrigida** (cada uma publicada no Nexus SeedGrid em 2026-12-26 ou antes, todas com `seedgrid-audit-core` e `seedgrid-audit-postgresql` 2026.12.3): `seedgrid-quarkus-ext-user-notifications` 2026.12.3; `backup` 2026.12.5; `security` 2026.12.4; `ai-pricing` 2026.12.4; `business-days` 2026.12.4; `exchange` 2026.12.4; `apikeys` 2026.12.5; `security-social` 2026.12.5; `billing` 2026.12.6; `login-tenancy` 2026.12.3; `subdomain-tenancy` 2026.12.3. **Versões queimadas, a não usar:** `seedgrid-audit` 2026.12.1 e 2026.12.2; `backup` 2026.12.4 (publicação incompleta: só o `parent` subiu, os módulos não existem); `backup` 2026.12.2 (pina a audit 2026.12.1) e 2026.12.3 (pina a audit 2026.12.2); `billing` 2026.12.2 a 2026.12.4 (a 2026.12.4 pinava a audit 2026.12.1) e 2026.12.5 (pinava a audit 2026.12.2); `apikeys` 2026.12.2 (audit 2026.12.1), 2026.12.3 e 2026.12.4 (pinava a audit 2026.12.2); e toda versão de extension anterior às da lista acima que pine a audit 2026.12.1 ou 2026.12.2. **Como sair da versão ruim:** produto novo, gerado pelo toolkit com o catálogo corrigido (`@seedgrid/ai-toolkit` 0.11.1 ou mais novo, já publicado), vem na versão certa. Produto existente: o `seedgrid-ai update` do toolkit corrigido (0.11.2 ou mais novo, para o `apikeys`) sobe os pins (provado em produtos de prova: o `login-tenancy-b2b` sobe o `login-tenancy` 2026.12.1 para 2026.12.3; o `modular` sobe o `security` 2026.12.1 para 2026.12.4, o `audit` 2026.12.0 para 2026.12.3 e o `user-notifications` 2026.12.0 para 2026.12.3), e o `seedgrid-apikeys` do `modular` antigo da 2026.12.1 para a 2026.12.5; isso vale com o toolkit 0.11.1 ou mais novo (o `apikeys` só a partir da 0.11.2); com um toolkit mais antigo, suba os pins à mão no `pom.xml` para as versões da lista. Em qualquer caminho, confira com `mvn dependency:tree | grep seedgrid-quarkus-ext-audit` que a 2026.12.1 e a 2026.12.2 não aparecem em lugar nenhum da árvore (inclusive dentro do `billing`). **Ressalvas:** (1) o `update` do toolkit 0.11.1 não sobe o `seedgrid-apikeys` de um produto `modular` antigo (fica na 2026.12.1, que não consta como queimada); a partir da 0.11.2 ele sobe para a 2026.12.5, e antes disso suba à mão. (2) Um `~/.m2` com versão local antiga de `security` ou `audit` (por exemplo instalada com `mvn install` e marcada como mais nova) pode mascarar a versão publicada: confira com um `mvn dependency:tree` que resolva só do Nexus (repositório local limpo).

**Defeito anterior (2026.12.0 e antes):** a leitura do "antes" de `UPDATE`/`DELETE` ficava no `EntityManager` do serviço e, depois de ela, o `find(..., PESSIMISTIC_WRITE)` do corpo bloqueava a linha mas não relia o estado: a alteração confirmada por outra transação era sobrescrita (atualização perdida; 75 perdidas na contenção de 4 threads x 25 com lock no corpo). Corrigido na 2026.12.2.

### Contrato do "antes" (**muda** na 2026.12.2)
- **Antes:** "o que a transação carregou". **Agora:** **o que o banco tinha no instante da gravação.** Para a entidade do `entityFqcn` do `@SgAudit(UPDATE|DELETE)`, a audit lê a linha por id com `SELECT ... FOR UPDATE` (no PostgreSQL o Hibernate emite `for no key update`, o mesmo nível de lock do `UPDATE` que vem em seguida), logo antes do `UPDATE`/`DELETE` daquela entidade, numa `Session` filha na mesma conexão e transação.
- O estado lido substitui o carregado **só nas propriedades que não são associação nem coleção**. Age só na entidade do `entityFqcn`; as demais entidades do mesmo flush seguem com o estado carregado.
- Efeito na edição ao mesmo tempo (cenário X / Y / X-B): o corpo parte do valor velho X enquanto o banco já tem Y e grava X-B. A trilha mostra `antes = Y`, `depois = X-B`: **honesta**.
- Sem propriedade nova, sem migration, mesmo formato de registro. MongoDB: nada disso atua (não há Hibernate); vale o caminho antigo.
- Quem lia a trilha esperando "o estado que o chamador tinha carregado" passa a ver o estado do banco ao gravar.

### Contrato da trilha na 2026.12.3 (muda; BREAKING para quem lê a trilha)
- **Regra:** o "antes" só vai para a trilha se a linha **já estava carregada na sessão principal do chamador** (o corpo do método a carregou, logo ela passou pelo filtro do serviço do host) **ou foi capturada no flush** da própria transação. Se a leitura prévia trouxe uma linha que o método **não** carregou, o "antes" é **descartado**: `beforeState = null` e o registro ganha o metadado **`beforeUnavailable=true`** (tabela `sg_audit_log_metadata`, chave `meta_key = beforeUnavailable`), mais um `WARN` que traz só a operação técnica (método), a entidade, a operação e o id, **nunca o estado** (nem a mensagem da exceção da leitura prévia). **Ressalva do id composto:** para `@EmbeddedId`/`@IdClass`, o id é impresso pelo `toString` da classe da chave do host, que pode listar os componentes no WARN; se isso for sensível, faça o `toString` da chave não expor os componentes. Vale nos três caminhos de leitura: id/`publicId` padrão, `lookupMethod`/`lookups` e ActiveRecord.
- **Como ler a trilha:** `beforeState` nulo **com** `beforeUnavailable=true` significa "antes **não disponível**", não "linha nova". Sem essa chave, `beforeState` nulo é operação sem "antes" (`CREATE`) ou leitura prévia que falhou.
- **"Depois" nulo:** quando o "antes" foi descartado, o "depois" **não é mais recarregado por id**: vale só o que o método devolveu (se for a entidade auditada). Se o método não devolve a entidade auditada (caso típico do `UPDATE` em massa), o "depois" fica nulo.
- **Perdem o "antes" (gravam `beforeUnavailable`):** `UPDATE`/`DELETE` em massa (HQL/JPQL `executeUpdate`) e `StatelessSession`, que não carregam a linha na sessão principal. A regra é estrita de propósito: é melhor registrar que o "antes" não foi obtido do que gravar dado de uma empresa errada. Mudança em relação à 2026.12.2, em que o "antes" desses casos vinha da leitura prévia.
- **Fail-closed:** id nulo e entidade mapeada sem sessão do Hibernate (inclusive `@MappedSuperclass`) também descartam o "antes".
- **Sem propriedade nova e sem migration.** O audit-core não conhece "empresa": a regra vale por sessão, para qualquer produto.
- **Risco para o host com cópia manual do schema de audit:** host que mantém cópia própria do schema sem a tabela `sg_audit_log_metadata` leva **HTTP 500** ao gravar a trilha com metadado (agora também no caso `beforeUnavailable`; já falhava assim para metadado de `AuditMetadataContributor`). Antes de subir, confira que a tabela existe (DDL na `V300__audit_ddl.sql` da extension: `audit_log_id`, `meta_key`, `meta_value`, PK composta e FK com `ON DELETE CASCADE`). Quem usa a migration da extension não precisa fazer nada.

### Risco residual e limites do escopo da empresa (2026.12.3)
- **Mongo, ou tipo que nenhuma unidade de persistência JPA mapeia:** não há sessão para conferir, então vale a leitura prévia anterior. Um repositório Mongo (ou finder fora do Hibernate) **sem filtro por empresa**, num no-op, ainda pode gravar o "antes" de outra empresa. **Nenhum teste prova esse caso**; o isolamento por empresa em Mongo depende do filtro do repositório do host.
- **Serviço do host sem filtro de empresa que carrega a linha de outra empresa** (a leitura do próprio serviço traz a linha): é **bug do host**. A linha passa a estar na sessão e a audit a trata como legítima. A defesa é o teste de isolamento do produto (ver [[SeedGrid/Extensions/login-tenancy/Escopo-e-exclusao-no-dominio-do-host|Escopo e exclusão no domínio do host]]).
- **Cascade e associação do host:** o que o host carrega por cascata ou associação passa pelo contexto da sessão e é responsabilidade do host.
- **Usuário de várias empresas no `login-tenancy`:** a audit não tem regra por entidade (um guard que decidisse, por entidade, se o "antes" pertence à empresa vigente não existe; foi adiado). A defesa é a regra acima: só o que o método carregou entra na trilha.
- **O que os testes da extension provam e o que não provam:** o guardião HTTP (duas empresas, no `login-tenancy` e no `subdomain-tenancy`) prova que o "antes" de outra empresa não vai para a trilha e que a camada de descarte é a responsável. O teste de escopo "por dono" (usuário dono da linha, via `SecurityIdentity`) prova o **descarte** do "antes" quando o método não carregou a linha; **não** é teste de isolamento por empresa e usa o nome do principal, não o `CurrentUserProvider`.
- **NÃO provados** (sem teste): `@SgMonoCompany` com token sem o claim `companyId` por HTTP; Mongo ponta a ponta; `@TenantId`; multitenancy por esquema; modo native. Os testes que fixam a imagem do Postgres rodaram só em `postgres:16-alpine` em parte da matriz (os que escolhem a imagem rodaram em `postgres:16` e `16-alpine`); a execução inteira em `postgres:16` não foi feita. Baseline da suíte sem os testes novos: não rodado.

### O que a audit garante
- A **trilha** (o "antes") é a do banco ao gravar, em qualquer corpo de método, inclusive o que não toma lock, **desde que a linha estivesse na sessão do chamador** (senão `beforeUnavailable`, acima).
- **Só nos caminhos em que a leitura prévia roda no `EntityManager` do serviço** (`lookupMethod`, `lookups` por campo, ou o plano B em que a `Session` filha não achou a linha): quando o corpo toma `PESSIMISTIC_WRITE` por `em.find(..., PESSIMISTIC_WRITE)` ou `em.lock(...)` de uma entidade que essa leitura deixou no contexto (o chamador já tinha a referência), a audit faz o `refresh` sob esse lock (listener do Hibernate em `LOAD` e `LOCK`): o corpo grava em cima do valor confirmado (Y-B), não do velho. Não toma lock novo e não relê instância suja do chamador. Vale só dentro da invocação. **No lookup padrão por id ou `publicId` (leitura na `Session` filha, que acha a linha) esse refresh NÃO age**: a instância que o chamador já tinha segue velha e o valor gravado pelo corpo é do produto (receita abaixo); a trilha continua certa pela leitura no flush.
- A ordem dos locks é a ordem dos `UPDATE`s (várias entidades no flush: `lock, update, lock, update`); o lock sai imediatamente antes do `UPDATE` da mesma entidade. A transação concorrente **não** fica bloqueada durante o corpo do método. A mesma ordem de locks do serviço sem `@SgAudit` é o desenho; nos cenários medidos (cruzado de 2 threads, anel de 3, 4 threads na mesma ordem, FK com `KEY SHARE`) não apareceu deadlock novo, **mas isso não é prova formal**. O lock vale para toda instância alterada da classe auditada no flush (N linhas alteradas = N leituras com lock).
- `@Version` velho continua dando `OptimisticLockException` antes de auditar (nenhuma linha de auditoria).
- Se a operação falha, a trilha não é gravada (a regra da transação do negócio continua a mesma).

### O que a audit NÃO garante (limites)
- **O valor que o corpo grava é do produto.** Corpo sem lock, ou que toma lock por `query.setLockMode(...)` (Panache `withLock`, `@Lock`) e devolve a instância já carregada, grava a partir do estado velho (X-B): a trilha mostra `antes = Y`, mas o dado de A é sobrescrito, igual a um serviço sem `@SgAudit`. Ver a receita abaixo.
- `UPDATE`/`DELETE` em massa (HQL `executeUpdate`) e `StatelessSession` não disparam `PreUpdate`/`PreDelete` e, desde a 2026.12.3, **perdem o "antes"** (`beforeState` nulo com `beforeUnavailable=true`; no `UPDATE` em massa o "depois" também fica nulo).
- **Associações e coleções:** o "antes" delas continua o estado carregado pela transação; uma associação alterada por transação concorrente não aparece no "antes".
- Linha removida por outra transação (ou inexistente): a leitura sob lock não a acha e vale o estado carregado; o `UPDATE`/`DELETE` seguinte dá 0 linhas e a exceção é de estado obsoleto, como sem `@SgAudit` (sem linha de auditoria).
- A leitura por id na `Session` filha **não aplica finder nem `@Filter`** da sessão principal, mas desde a 2026.12.3 o resultado só vale se o método carregou a linha (ver "Contrato da trilha na 2026.12.3"): um id forjado de outra empresa **não** põe mais o "antes" dela na trilha (`beforeUnavailable`). Com `lookups` por campo e um finder do host (`findBy<Campo>`), ou com `lookupMethod`, a audit usa o finder do host na leitura prévia (escopo de empresa, exclusão lógica, versão vigente); `lookups` por campo `publicId` explícito não é roteado para a `Session` filha, de propósito.
- `@IdClass`, `@EmbeddedId` e `@Embeddable`: testados (o id vem do Hibernate, não de `getId()`). Chave de `Map` e coleção de entidades que apontam para a instância tocada: a travessia do refresh não olha dentro delas (sem teste).
- Multitenancy por esquema/banco: a `Session` filha usa a conexão da transação e herda o tenant da sessão do serviço (conclusão por leitura do bytecode do Hibernate; **sem teste**).
- **Modo native: lacuna.** Só a descoberta do listener por `META-INF/services` está provada (o `Integrator` registra `PRE_UPDATE`, `PRE_DELETE`, `LOAD` e `LOCK`); a execução em imagem nativa não foi testada.
- Sem cobertura de teste: `@SgAudit` aninhado com `REQUIRES_NEW` sobre a mesma entidade e uso de memória quando um método altera milhares de entidades.

### Receita: o valor gravado pelo corpo
Para o dado de A não se perder, o produto escolhe uma das duas:
1. **Tome o lock antes de carregar a entidade** (o `find` com `PESSIMISTIC_WRITE` antes de qualquer leitura da linha no contexto), no chamador ou no serviço.
2. **Use `@Version`** na entidade: o conflito vira `OptimisticLockException` e o produto decide repetir ou avisar.

Exemplo no [[SeedGrid/Extensions/audit/Exemplos|Exemplos]] (seção "Edição concorrente: tome o lock antes de carregar").

### Exceções de lock
- **Deadlock:** continua `PessimisticLockException` (SQLState `40P01`), igual a um serviço sem `@SgAudit` (medido: cruzado de 2 threads e anel de 3; não é prova formal).
- **Lock timeout:** SQLState `55P03`, sai como **`LockTimeoutException` no próprio método auditado** (o flush acontece dentro do interceptor). Sem `@SgAudit`, a mesma falha sairia no commit, embrulhada em `RollbackException`. Quem trata essas exceções por tipo **no ponto do commit** deve olhar também o método auditado. O tipo depende da versão do Hibernate (afirmado em teste).
- **O erro de lock sobe:** deadlock ou lock timeout ao ler o "antes" derrubam a operação (nenhuma linha de auditoria, a transação reverte), como o `UPDATE` que viria em seguida. Falha ao **montar** o estado depois da leitura, e linha inexistente, não derrubam (vale o estado carregado).

### Custo medido
Uma leitura com lock a mais por entidade alterada da entidade auditada: **+0 a ~3 ms por chamada** sobre a versão anterior, **dentro do ruído**, medido em Postgres real **em máquina não quieta** (ordem de grandeza, não garantia). A leitura por id ou `publicId` padrão usa 1 `SELECT` por chave na `Session` filha; no **plano B** (a filha não acha a linha, ou a busca não se aplica: campo não mapeado ou valor de outro tipo) são **duas leituras**, a da filha e a do caminho da sessão principal; com `lookupMethod` ou `lookups` por campo vale a leitura do finder do host. Com chamador que já carrega a entidade e `lookups` por campo, a travessia que protege as instâncias do chamador custa ~23 ms por chamada com 2 entidades no contexto e ~45 ms com 3000 (medição registrada no CHANGELOG da 2026.12.2, Postgres real, `AuditEstadoAnteriorContextoGrandeMedicaoIT`, fora do build padrão).

### Declaração de dependência
`io.quarkus:quarkus-hibernate-orm` passa a ser declarado no runtime da `audit-core` (sem versão, vem do BOM do Quarkus), porque o core usa a API do Hibernate direto. Não é dependência nova no classpath: já chegava por `seedgrid-commons`, na mesma versão.

### Porte Rust
O crate `seedgrid-rust-crate-audit` **não tem esse padrão**: quem monta o `before_state` é o consumidor. Nada muda no Rust; o crate **não** grava `beforeUnavailable` (a paridade da regra da 2026.12.3 ainda não foi feita no Rust; a confirmar quando for). Veja [[SeedGrid/Extensions/audit/Rust|Porte Rust]].
