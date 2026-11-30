---
description: "Visão geral da extension user-notifications: caixa de notificações por usuário (tabela, rotas /user-notifications, UserNotifier, aviso em tempo real, retenção, isolamento entre usuários, conta no login-tenancy); só colocar a dependência já funciona."
tags: [seedgrid, extension, user-notifications, notificacao, quarkus]
fonte: java/seedgrid-quarkus-ext-user-notifications
branch: main
commit: 1b3bf83
analisado-em: 2026-11-04
---

# User-notifications (Quarkus): visão geral

> **Status: publicada no Maven Central:** 2026.11.01 e **2026.11.02 em 2026-11-03** (com a auditoria do P136) e **2026.11.03 em 2026-11-04** (ETag/304 nas leituras e teto padrão de 100 por usuário, P129), `seedgrid-user-notifications`, repositório próprio `seedgrid-quarkus-ext-user-notifications`, commit `1b3bf83` na `main` (sem tag no GitHub). Planos P130 e P136 do work. Detalhes: [[SeedGrid/Extensions/user-notifications/Configuracao|Configuração]] · [[SeedGrid/Extensions/user-notifications/Exemplos|Exemplos]].

> **`actionable` (P186.F4, user-notifications 2026.11.6, commit `7b914c7`, tag `v2026.11.6`, publicada no Nexus):** a notificação ganhou o booleano `actionable` (migration **V1401**, coluna `actionable BOOLEAN NOT NULL DEFAULT false`; opcional, `false` por padrão). Quem notifica diz se o item **pode ser aberto**; o front só torna o item clicável quando `actionable=true` **e** há handler registrado para o `type`. **Nunca vai URL nem caminho no payload** (só identificadores, como `exportPublicId`). A listagem (`GET /user-notifications`) devolve o campo em cada item. Versão **2026.11.7** (dev-3, P187): só bump de dependências (privacy, audit, commons); o contrato `actionable` é o da 2026.11.6. **Atualização de host:** o `backup` 2026.11.12 em diante exige user-notifications **>= 2026.11.6** (com a versão antiga dá `NoSuchMethodError` ao notificar).

> **2026.11.03:** `login-tenancy` 2026.11.04 e `subdomain-tenancy` 2026.11.05 saíram para apontar para esta versão (a dependência é `seedgrid.usernotifications.version`); `backup` e `realtime` não mudaram.

> **Auditoria (P136), publicada na 2026.11.02:** `backup` 2026.11.03, `login-tenancy` 2026.11.03 e `subdomain-tenancy` 2026.11.04 saíram só para alinhar a versão (sem mudança de código). O módulo de testes `seedgrid-user-notifications-integration-tests-audit` também foi para o Central.

## Para que serve

Guarda no banco as notificações **de cada usuário** ("seu relatório ficou pronto", "backup concluído") e avisa em tempo real que há uma nova. Serve a qualquer aviso ao usuário: a extension **não conhece relatório nem backup**; o `type` é livre (`report.ready`, `backup.finished`, ...). O sino de notificações do front (plano P129) lê esta API.

## Como entra no host

- **Só a dependência** `br.com.seedgrid:seedgrid-user-notifications`. Nenhuma propriedade é obrigatória. **Confirmado** no `UserNotificationsConfig`.
- A migration (V1400, histórico próprio `sg_flyway_schema_history_user_notifications`, pasta `db/migration/user-notifications`) cria `sg_user_notification` sozinha. Faixa **V1400–V1499** (a 1300–1399 é da `filemanagement`; ver a nota `Faixas-de-migrations` da KB de plataforma).
- O `login-tenancy` e o `subdomain-tenancy` **dependem sempre dela**: o host que usa uma das duas já tem a caixa. No `subdomain-tenancy` a V1400 roda em cada banco de tenant (o master não recebe a tabela).
- Sem a `security` no projeto funciona do mesmo jeito (a anotação de login é inerte e o serviço falha fechado sem usuário).

## Quem notifica: `UserNotifier`

Bean `@ApplicationScoped` para outras extensions e para o host.

```java
@Inject UserNotifier notifier;

notifier.notify(userPublicId, "report.ready", "Relatório pronto", "Clique para baixar",
        Map.of("reportId", reportId));
```

- **`actionable` (desde a 2026.11.6):** sobrecargas novas `notify(userPublicId, type, title, message, payload, boolean actionable)` e `notify(accountPublicId, userPublicId, type, title, message, payload, expiresAt, boolean actionable)`. As antigas continuam e equivalem a `actionable=false`.
- Devolve o `publicId` da notificação; com a extension desligada não grava e devolve `null`.
- `payload` leva **só identificadores** (nunca URL, caminho de arquivo nem dado pessoal), no máximo `max-payload-bytes`. Quem abre a notificação chama a rota da extension dona do recurso (por exemplo, o download do backup).
- Grava na transação do chamador; o aviso só sai depois do commit.
- Fora de uma requisição (job em segundo plano) use a sobrecarga com a conta: `notify(accountPublicId, userPublicId, type, title, message, payload, expiresAt)` (e a versão com `actionable`, acima).
- Limites: `type` ≤ 100, `title` ≤ 200, `message` ≤ 1000 caracteres; `type` e `title` obrigatórios. Violação lança `InvalidNotificationException`.

## Rotas (`/user-notifications`, só do usuário logado)

| Método e caminho | O que faz |
|---|---|
| `GET /user-notifications?unreadOnly=&type=&page=&size=` | Lista paginada (padrão `page=0`, `size=20`), mais novas primeiro. |
| `GET /user-notifications/unread-count` | `{ "count": n }`. |
| `POST /user-notifications/{id}/read` | Marca como lida (204). |
| `POST /user-notifications/read-all` | Marca todas como lidas (`{ "updated": n }`). |
| `DELETE /user-notifications/{id}` | Exclui uma (204). |
| `DELETE /user-notifications?onlyRead=true` | Limpa todas, ou só as lidas (`{ "deleted": n }`). |

### Leituras condicionais (ETag/304, desde a 2026.11.03)

`GET /user-notifications` e `GET /user-notifications/unread-count` mandam uma **ETag fraca** (`W/"..."`) por usuário e aceitam `If-None-Match` (um valor, uma lista ou `*`). Se nada mudou, a resposta é **304 sem corpo**; se mudou (chegou nova, leu, leu todas, excluiu, limpou ou uma venceu), é 200 com a ETag nova. As respostas 200 e 304 trazem `Cache-Control: private, no-cache` e `Vary: Authorization`.

- A ETag é calculada por uma consulta agregada barata (contagem, lidas, maior `created_at` e maior `read_at`) misturada com o usuário, a conta e a própria consulta; a da lista inclui `unreadOnly`, `type`, `page` e `size`, então cada página tem a sua. Um usuário nunca recebe 304 pelo estado de outro, nem uma conta pelo da outra.
- É calculada **antes** de ler o corpo: se algo mudar no meio, a próxima consulta só busca de novo.
- Não há cache em memória no servidor (não valeria com mais de uma instância) e **não há propriedade para ligar ou desligar**; é aditivo, e o cliente que não manda `If-None-Match` recebe 200 normal.
- O sino do front (P129) usa isso no polling e na releitura; no Rust (P131), o que precisa bater é o comportamento, não o valor da ETag.

**Confirmado** em `UserNotificationController` e `UserNotificationService.etag` e nos testes (9 de integração de ETag/304 e 4 unitários).

Não existe rota de criação: `POST` ou `PUT` na coleção dão 405. **Só código do host ou de outra extension cria notificação**, chamando o `UserNotifier`. **Confirmado** no `UserNotificationController` e nos testes do `dev-2`.

## Acesso: basta estar logado, sem permissões

As rotas usam `@Authenticated`: **não há permissões** (`USER_NOTIFICATION_*`), **nem seed** de permissão. É decisão do dono (P130.F0.D7): quem está logado vê as próprias notificações. Regra geral para extension "só do próprio usuário": use `@Authenticated` e não semeie permissão.

## Isolamento entre usuários

Um usuário **nunca** vê, lê, marca nem apaga a notificação de outro, e o usuário vem **sempre do token** (`userPublicId` por query ou cabeçalho é ignorado). Notificação alheia dá 404. No `subdomain-tenancy` o isolamento vale também entre tenants (o id do tenant alfa dá 404 no beta). Testado: `UserNotificationsUserIsolationIT` (extension), `UserNotificationsTenantGuardianIT` (subdomain-tenancy-example), `UserNotificationsAccountGuardianIT` (login-tenancy-example) e `BackupInboxNotificationTest` (backup-example, com tokens de dois usuários). **Confirmado** (relato do `dev-2`, plano P130.F2.T5).

## Conta (BE-72)

A extension é agnóstica: quem sabe o que é "conta" é o SPI `NotificationAccountProvider` (padrão: sem conta). O `login-tenancy` traz a implementação (`LoginTenancyNotificationAccountProvider`: a conta é a empresa do token). No `subdomain-tenancy` a conta é nula (o banco do tenant já isola).

## Aviso em tempo real

Depois de gravar, a extension dispara `SgUserEvent` no canal `user-notifications`, evento `user-notification.created` (e `user-notification.changed` ao ler ou excluir), com **só identificadores** (`notificationPublicId`, `type`). A extension `realtime` repassa ao Pulse com `publishToUser` **só ao dono** (nunca broadcast). O front busca o conteúdo pela API. Usuário desconectado: ver [[SeedGrid/Extensions/realtime/Visao-geral|realtime]] (o Pulse guarda e entrega na volta, e a leitura inicial da lista já traz tudo). Hosts que preenchem `seedgrid.realtime.channels` devem **incluir o canal `user-notifications`**.

## Retenção

- Padrão 30 dias e 200 por usuário. Ao passar do teto saem as mais antigas, **as lidas primeiro** (com só não lidas, a mais antiga não lida).
- Limpeza por usuário a cada nova notificação, mais uma **varredura diária** (cron configurável, desligável) que apaga as vencidas de todos. Não precisa ser exata no dia; o usuário também exclui à mão. Detalhes em [[SeedGrid/Extensions/user-notifications/Configuracao|Configuração]].
- Exclusão **física** (sem lixeira). Com a extension `audit` no projeto, a criação e a exclusão **pelo usuário** deixam registro na trilha (ver [Auditoria](#auditoria-opcional-p136)).

## Auditoria (opcional, P136)

Pergunta que ela responde: o usuário diz "pedi o relatório e não veio"; o aviso **nunca foi criado** ou **foi criado e o usuário o excluiu**? A linha continua sendo apagada de verdade; o que fica é o registro na trilha da extension [[SeedGrid/Extensions/audit/Visao-geral|audit]].

- **Opcional:** `seedgrid-audit-core` é dependência `provided` da `user-notifications`. O host escolhe o provider (`audit-postgresql` ou `audit-mongodb`). Sem a `audit` no projeto, nada muda e nenhuma propriedade nova existe. A extension dispara um evento neutro (`NotificationAuditEvent`); o `NotificationAuditDispatcher` o entrega, **depois do commit**, aos destinos `NotificationAuditSink` que existirem. O destino da `audit` (`AuditNotificationTrail`, que chama `AuditGateway.persist`) só vira bean quando o `AuditGateway` está no índice da aplicação (registro condicional no processor). O host também pode registrar o seu próprio `NotificationAuditSink`.
- **Por que não `@SgAudit`:** a decisão do dono (P136.F0.D3) foi usar a `audit`; o `dev-2` implementou pelo caminho programático (`AuditGateway`) porque, por relato dele, o interceptor `@SgAudit` grava o **estado inteiro da entidade** (incluiria `message` e `payload`) e **não captura falha da audit**. Com o evento neutro só saem identificadores e tipo, e falha da audit só vira log. O resultado (registros na trilha da `audit`) é o combinado.
- **O que é auditado** (decisão do dono, P136.F0.D2):

| Fato | Registro na `audit` | Estado gravado |
|---|---|---|
| Criação de cada notificação (`UserNotifier.notify`) | `CREATE`, entidade `UserNotification`, usuário `system` (quem notifica é código do host) | `afterState`: `publicId`, `type`, `userPublicId` |
| Exclusão pelo usuário (`DELETE /user-notifications/{id}`) | `DELETE`, um por `publicId`, usuário = quem excluiu | `beforeState`: `publicId`, `type`, `userPublicId` |
| Exclusão em lote (`DELETE /user-notifications`, com ou sem `?onlyRead=true`) | `DELETE`, **um registro-resumo** por chamada | `beforeState`: `userPublicId`, `onlyRead`, `count` |

- **Não é auditado:** a varredura diária (cron), a poda automática por retenção e por limite por usuário, e marcar como lida (a linha já guarda `readAt`).
- **Nunca vai para a trilha:** `title`, `message` e `payload` (podem ter dado pessoal). O próprio evento interno (`NotificationAuditEvent`) nem carrega esses campos.
- **Gravação depois do commit (P203, `audit` 2026.11.16):** o registro é feito fora da transação do negócio; o `AuditGatewayImpl` grava em transação própria (`REQUIRES_NEW`). Com o `audit` **2026.11.15** a linha **não era gravada** (só um `WARN` `InactiveTransactionException`); use o **2026.11.16** ou maior (tenancies 2026.11.29). O defeito só afetava a auditoria em **Postgres** (JPA); no Mongo a linha sempre foi gravada (conferido no Display em produção, 2026-11-30). A correção foi provada por teste com Postgres real; provada também num stack real com Postgres (b2c, 2026-11-30); conferida também em produção no Display com a auditoria em JPA (2026-11-30).
- **Segurança da trilha:** o registro só é gravado **depois do commit** (`AFTER_SUCCESS`): não registra criação ou exclusão desfeita. Falha de um destino da trilha só vira log (com o tipo da exceção) e **nunca derruba** a notificação nem a exclusão.
- **Consultar:** `GET /audit-logs?entity=UserNotification` (e `operation=CREATE|DELETE`). Exemplo em [[SeedGrid/Extensions/user-notifications/Exemplos|Exemplos]], seção 6.

**Confirmado** no commit `bd80a8a` (conferido contra o código) e nos testes relatados pelo `dev-2` (23 unitários, 19 IT sem a `audit`, 8 IT com a `audit`) (`AuditNotificationTrail`, `NotificationAuditDispatcher`, `NotificationAuditSink`, `NotificationAuditEvent`, `UserNotificationService`, `UserNotifier`, `UserNotificationsProcessor`); publicado no Maven Central.

## Anotações

Nenhuma. A extension não define anotações próprias: a caixa se usa pelo bean `UserNotifier` (veja acima) e a auditoria é opcional, pelo evento neutro (não há `@SgAudit`).

## SPIs

_Fonte: código de `seedgrid-quarkus-ext-user-notifications` (versão 2026.11.02, publicada no Maven Central)._

| SPI | Pacote | Implementação padrão (`@DefaultBean`) | Para que serve |
|---|---|---|---|
| `NotificationAccountProvider` | `br.com.seedgrid.usernotifications.spis` | `GlobalNotificationAccountProvider` | Entrega o identificador público da conta (`currentAccountPublicId()`, `Optional<String>`) para o escopo por conta (BE-72); o padrão é global, sem conta. |
| `NotificationAuditSink` | `br.com.seedgrid.usernotifications.spis` | sem padrão (a extension traz o adaptador `AuditNotificationTrail`, registrado só se a `audit` está na aplicação) | Destino da trilha de criação e exclusão de notificações (`record(NotificationAuditEvent)`); chamado só depois do commit, e uma exceção aqui vira log e nunca desfaz a notificação nem a exclusão. O evento leva só identificadores e tipo. |

**Como substituir:** declare um bean CDI (`@ApplicationScoped`) que implemente a interface, **sem** `@Alternative` nem `@Priority`; a implementação padrão (`@DefaultBean`) cede. Detalhes da auditoria: seção "Auditoria" acima.

## Quem usa hoje

- **`backup`**: ao terminar o export, sucesso ou erro, notifica quem pediu (`backup.finished` e `backup.failed`, `payload` só `{exportPublicId}`; `backup.finished` sai com `actionable=true` e `backup.failed` com `false`, desde o backup 2026.11.12). Dependência `provided` no backup: sem a user-notifications ele funciona igual (SPI `ExportInboxNotifier`). A conta de quem pediu é gravada na linha do job (`sg_export_jobs`, coluna `inbox_account_public_id`, V401), então sobrevive a reinício do servidor.
- **`reports`** (plano P128, futuro): relatório pronto.

## Lacunas e pontos de atenção

- **Boolean de query nativa:** nos testes de integração um `Boolean` nativo volta `"true"` via `EntityManager` e `"t"` via JDBC. **Confirmado** (relato do `dev-2`).
- O processor de uma extension **não roda** nos testes do próprio módulo `runtime`; registro condicional só se prova num host (exemplo).
- Para aparecer no índice combinado a extension precisa de `IndexDependencyBuildItem` (a `user-notifications` tem desde `58743b0`).
- `POST` sem corpo com `@Consumes(JSON)` responde 415 (a extension não declara `@Consumes` nos POST sem corpo).
- Crate Rust equivalente: plano P131 (ainda não feito).
- **Auditoria só cobre criação e exclusão pelo usuário:** a poda automática e a varredura diária não deixam trilha (decisão do dono). Se o aviso sumir por limite por usuário (200), não haverá registro; o limite apaga primeiro as lidas.
