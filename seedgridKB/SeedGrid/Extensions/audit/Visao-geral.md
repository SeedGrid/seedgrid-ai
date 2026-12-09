---
tags: [seedgrid, extension, audit]
fonte: java/seedgrid-quarkus-ext-audit
branch: main
commit: b55e97c
analisado-em: 2026-11-02
---

# SeedGrid Audit (Quarkus) — Visão geral

Trilha de auditoria declarativa: um método (ou classe) anotado com `@SgAudit` é interceptado; a extensão registra quem, o quê, quando, de onde (origin/IP/User-Agent) e o estado **antes/depois** da entidade, com mascaramento de dados pessoais delegado à lib `seedgrid-privacy`. Persistência plugável em PostgreSQL (JPA) ou MongoDB e API REST de leitura. **Confirmado** (`AuditInterceptor`, `README.md`).

- Configuração: [[SeedGrid/Extensions/audit/Configuracao|Configuração do audit]]
- Exemplos: [[SeedGrid/Extensions/audit/Exemplos|Exemplos do audit]]
- Enums: [[SeedGrid/Extensions/audit/Enums|Enums do audit]]
- [[SeedGrid/Extensions/audit/Rust|Porte Rust]] (crate `seedgrid-rust-crate-audit`)

## Módulos Maven e coordenadas

Todos com `groupId` `br.com.seedgrid`. Agregador `seedgrid-audit` versão **`2026.09.25`** (parent `seedgrid-parent` 2026.07.02). **Confirmado** (`pom.xml`).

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
        I->>I: lookup "antes" (repository derivado ou EntityManager)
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

_Fonte: código de `seedgrid-quarkus-ext-audit` (versão 2026.10.22, publicada no Maven Central)._

| Anotação | Pacote | Onde se aplica | Atributos (padrão) | Para que serve |
|---|---|---|---|---|
| `@SgAudit` | `br.com.seedgrid.audit.core.annotations` | `METHOD`, `TYPE` | `operation` (`AuditOperationEnum.OTHER`), `description` (`""`), `entityFqcn` (`""`), `lookupMethod` (`""`), `lookups` (`{}`), `options` (`{}`) | Audita a operação do método (ou de todos os métodos da classe) quando ele termina. |
| `@SgAuditLookup` | `br.com.seedgrid.audit.core.annotations` | `` | `field` | Um argumento da busca da entidade auditada: `field` é o nome de um **campo da entidade** e os valores são os primeiros argumentos do método anotado, por posição (o texto do Javadoc da classe, que fala em "campo do parâmetro" e em `lookupMethod`, não descreve o que o código faz; `lookups` e `lookupMethod` são excludentes). Ver Exemplos §3 e §9. |

## SPIs

Detalhes de cada SPI (assinaturas, o que o padrão faz, implementações reais e exemplos): [[SeedGrid/Extensions/audit/SPIs|SPIs]].

_Fonte: código de `seedgrid-quarkus-ext-audit` (versão 2026.10.22, publicada no Maven Central)._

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
