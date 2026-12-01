---
tags: [seedgrid, extension, filemanagement]
fonte: java/seedgrid-quarkus-ext-filemanagement
branch: main
commit: 35c89c7cf7
analisado-em: 2026-11-02
---

# SeedGrid File Management — Visão geral

> [!info] Library, não extension Quarkus
> `seedgrid-quarkus-ext-filemanagement` é uma **extension Quarkus** com `runtime` (artefato `seedgrid-filemanagement`, o mesmo de sempre) e `deployment` (`seedgrid-filemanagement-deployment`), desde o plano 111 (2026-10-30; antes era uma library de jar único). O `deployment` só indexa a entidade `Attachment` quando `seedgrid.filemanagement.registry-table.enabled=true` (EXT-19). A configuração de cada storage continua passando num `Map<String, String>` pelo chamador; a extension só lê MicroProfile Config para `registry-table.enabled` (`@ConfigMapping` com o prefixo `seedgrid.filemanagement.registry-table`) e `seedgrid.migrations.host-managed`.

Configuração: [[SeedGrid/Extensions/filemanagement/Configuracao|Configuração do filemanagement]] · Exemplos: [[SeedGrid/Extensions/filemanagement/Exemplos|Exemplos do filemanagement]] · [[SeedGrid/Extensions/filemanagement/Rust|Porte Rust]] (crate `seedgrid-rust-crate-filemanagent`)

## Objetivo

Uma API única de armazenamento de arquivos (`FileStorage`) com backends plugáveis — filesystem, AWS S3, MinIO, Azure Blob, Google Cloud Storage, Google Drive e OneDrive — criados **sob demanda** por factories e cacheados pelo `FileStorageRegistry`. A aplicação decide a organização de paths (via `prefix`). **Confirmado** (`pom.xml` description, `README.md`, código).

## Coordenadas e dependências

| Item | Valor |
|---|---|
| groupId:artifactId | `br.com.seedgrid:seedgrid-filemanagement` |
| Versão (pom) | `2026.07.08` |
| Parent | `br.com.seedgrid:seedgrid-parent:2026.07.02` |
| Obrigatórias | `quarkus-arc`, `quarkus-hibernate-validator` |
| **Optional** (o host precisa declarar para usar o backend) | AWS `s3` 2.21.42; `azure-storage-blob` 12.25.1; `google-api-client` 2.2.0, `google-api-services-drive` v3-rev197-1.25.0, `google-auth-library-oauth2-http` 1.20.0; `google-cloud-storage` 2.29.1; `minio` 8.5.9; `microsoft-graph` 5.80.0 + `azure-identity` 1.11.1; também `quarkus-hibernate-orm`, `quarkus-jdbc-postgresql`, `quarkus-flyway` |
| Dependências SeedGrid | nenhuma (desde 2026.07.08 não depende mais de `seedgrid-commons`, segundo comentário do exemplo) |

Fonte: `java/seedgrid-quarkus-ext-filemanagement/pom.xml`. **Confirmado.** Que o host precise declarar o SDK do backend escolhido está **Confirmado** (`mvn dependency:tree` de um produto, 2026-10-21: escopo `optional` não é transitivo; a skill `sg-new-product` declara o SDK do provider escolhido).

## Arquitetura

```mermaid
flowchart LR
    APP["Host / extension<br/>(monta Map de config)"] -->|"registry.get(type, config)"| REG["FileStorageRegistry<br/>@ApplicationScoped"]
    REG -->|"descobre no construtor<br/>Instance&lt;FileStorageFactory&gt;"| F["FileStorageFactory<br/>(1 por typeIdentifier)"]
    F -->|"create(config) — valida chaves"| S["FileStorage<br/>(@Vetoed, não é bean)"]
    REG -->|"cache por (type + config)"| S
    S --> B[("filesystem · s3 · minio · azure-blob · gcs · google-drive · onedrive")]
```

- **Descoberta** (**Confirmado**, `FileStorageRegistry`): o construtor itera `Instance<FileStorageFactory>`; dois factories com o mesmo `typeIdentifier()` → `DuplicateStorageException` (falha no boot); nenhum factory → apenas WARN.
- **Lazy + cache** (**Confirmado**): `get(type, config)` cria via `factory.create(config)` na primeira chamada e cacheia por `record CacheKey(type, cópia imutável do config)` — igualdade por conteúdo do mapa; configs diferentes do mesmo tipo geram instâncias distintas. `clearCache()` força recriação. Tipo sem factory → `StorageNotFoundException` (checked, propagada via `@SneakyThrows`).
- **Validação** só no primeiro uso: factories lançam `StorageConfigurationException` (unchecked); construtores de storage podem lançar `StorageInitializationException` (ex.: GCS sem credenciais ou bucket inexistente).
- As classes de storage são `@Vetoed` (não são beans CDI); os factories são `@ApplicationScoped`. **Confirmado** (todas as classes em `storages/` têm `@Vetoed`; criação sempre via `new` nos factories).

### Backends embutidos

| `typeIdentifier` | Factory | Implementação | `generateSignedUrl` |
|---|---|---|---|
| `filesystem` | `FilesystemStorageFactory` | `FilesystemStorage` | não suportado (default lança `UnsupportedOperationException`) |
| `s3` | `S3StorageFactory` | classe interna `S3StorageImpl` (a classe pública `storages/S3Storage` é `@Vetoed` e **não é usada** pelo factory) | presigned GET |
| `minio` | `MinIOStorageFactory` | `MinIOStorage` | presigned (expiry em segundos) |
| `azure-blob` | `AzureBlobStorageFactory` | `AzureBlobStorage` (cria o container se não existir) | SAS |
| `gcs` | `GoogleCloudStorageFactory` | `GoogleCloudStorage` (verifica se o bucket existe no init) | signed URL (TTL em minutos) |
| `google-drive` | `GoogleDriveStorageFactory` | `GoogleDriveStorage` (escopo `drive.file`) | no modo `credentials` (conta de serviço) **cria permissão pública `anyone/reader`** e devolve link; o TTL é ignorado (link precisa ser revogado manualmente). No modo `auth-mode=consent` o arquivo vai para o Drive do usuário e **nunca é público**: `generateSignedUrl` lança `UnsupportedOperationException` (veja [[SeedGrid/Extensions/filemanagement/Guia-do-host-consentimento|Guia do host: consentimento]]) |
| `onedrive` | `OneDriveStorageFactory` | `OneDriveStorage` (Graph `me().drive()`, client credentials; também `auth-mode=consent`) | devolve `webUrl` do item; TTL ignorado; loga WARN |
| `dropbox` | `DropboxStorageFactory` | `DropboxStorage` (API HTTP v2 por `java.net.http`, sem dependência nova; `credentials` e `consent`) | link temporário do Dropbox (cerca de 4 horas, não é público permanente); o TTL não se aplica |

Fonte: `factories/*.java`, `storages/*.java`. **Confirmado.**

## APIs públicas e pontos de integração

| Tipo | Símbolo | Observação |
|---|---|---|
| SPI | `spis.FileStorage` | `typeIdentifier()`, `store(filename, byte[], StorageOptions)`, `store(filename, InputStream, StorageOptions)` (default lê tudo em memória), `retrieve`, `stream`, `delete`, `exists`, `getMetadata`, `generateSignedUrl(key, ttl)` (default unsupported), `canHandle(key)` |
| SPI | `spis.FileStorageFactory` | `typeIdentifier()`, `create(Map<String,String>)` |
| Bean | `services.FileStorageRegistry` | `get(type, config)`, `get(StorageKey, config)`, `has(type)`, `getAvailableTypes()`, `getCreatedStorages()`, `clearCache()` |
| Domínio | `domains.StorageKey` | `type`, `bucket`, `path`; `toUri()`/`fromUri()`, fábricas `filesystem`, `s3`, `azureBlob`, `minio`, `of(...)` |
| Domínio | `domains.StorageOptions` | `prefix`, `contentType`, `publicRead` (false; só tem efeito no S3), `metadata` (gravado por Azure, GCS, Google Drive e MinIO); `defaults()`, `withPrefix()`, `fullPath()` |
| Domínio | `domains.FileMetadata` | `storageKey`, `filename`, `sizeBytes`, `contentType`, `createdAt`, `lastModifiedAt`, `metadata` (preenchidos conforme o backend) |
| Exceções | `StorageException` (checked), `StorageNotFoundException` (checked, estende `StorageException`), `StorageConfigurationException`, `StorageInitializationException`, `DuplicateStorageException` | — |

Extensão: o host cria um `@ApplicationScoped FileStorageFactory` com `typeIdentifier` novo; o registry o descobre. Sem endpoints REST nem eventos. Migration e entidade existem **só se você ligar** `seedgrid.filemanagement.registry-table.enabled=true`: o runner migra a `V1300` (`sg_*`, faixa 1300–1399) e o `JpaAttachmentRegistry` grava o registro de anexos (SPI `AttachmentRegistry`); desligado (padrão), não há tabela nem SQL. Veja [[SeedGrid/Extensions/filemanagement/Configuracao|Configuração]].

**Consumidores no monorepo** (**Confirmado** por busca): `seedgrid-quarkus-ext-backup` (`ExportService#buildStorageConfig`, mapeia `seedgrid.backup.*` → chaves do mapa) — ver [[SeedGrid/Extensions/backup/Visao-geral|Visão geral do backup]]; `seedgrid-quarkus-ext-security` (`UserAvatarService#buildStorageConfig`) — ver [[SeedGrid/Extensions/security/Visao-geral|Visão geral do security]]; dependência declarada em `seedgrid-quarkus-ext-login-tenancy`.

## Anotações

_Fonte: código de `seedgrid-quarkus-ext-filemanagement` (versão 2026.10.22, publicada no Maven Central)._

Nenhuma.

## SPIs

Detalhes de cada SPI (assinaturas, o que o padrão faz, implementações reais e exemplos): [[SeedGrid/Extensions/filemanagement/SPIs|SPIs]].

_Fonte: código de `seedgrid-quarkus-ext-filemanagement` (versão 2026.10.22, publicada no Maven Central)._

| SPI | Pacote | Implementação padrão (`@DefaultBean`) | Para que serve |
|---|---|---|---|
| `FileStorage` | `br.com.seedgrid.filemanagement.spis` | sem padrão | Service Provider Interface for file storage backends. |
| `FileStorageFactory` | `br.com.seedgrid.filemanagement.spis` | sem padrão | Service Provider Interface for creating `FileStorage` instances. |
| `StorageCredentialSource` | `br.com.seedgrid.filemanagement.spis` | sem padrão | O host entrega a credencial que o usuário concedeu (`auth-mode=consent`); a lib renova o token de acesso. Plano 111, 2026.10.22. |
| `AttachmentRegistry` | `br.com.seedgrid.filemanagement.spis` | `JpaAttachmentRegistry` (só com `seedgrid.filemanagement.registry-table.enabled=true`) ou `NoopAttachmentRegistry` | Grava e apaga a linha de anexo (`sg_attachments`) que liga um arquivo ao seu dono. Desligado por padrão (plano 111, 2026.10.22). |

**Como substituir:** declare um bean CDI (`@ApplicationScoped`) que implemente a interface, **sem** `@Alternative` nem `@Priority`; a implementação padrão (`@DefaultBean`) cede. SPI "sem padrão" precisa de uma implementação do host (ou de outro módulo) para o recurso funcionar.

```java
@ApplicationScoped
public class MeuFileStorage implements FileStorage {
    // implemente os métodos da interface
}
```

## Testes existentes (não executados)

`src/test/java/...`: `StorageKeyTest`, `StorageOptionsTest`, `FileMetadataTest`, `FileStorageRegistryTest` (Mockito), `FileStorageRegistryFilesystemTest` (cache por config), `FilesystemStorageTest`, `StorageExceptionTest`, `FileStorageIntegrationTest` (`@QuarkusTest`, só `filesystem`). ~60 `@Test` por grep. Nenhum teste de backend de nuvem. **Não executados.**

## Anexos (registro opcional em tabela)

Com `seedgrid.filemanagement.registry-table.enabled=true`, cada `store` grava uma linha em `sg_attachments` e cada `delete` a apaga; o retorno do `store` (o `StorageKey`, o caminho) **não muda**. Quem usa a lib pode guardar o **id do anexo** em vez do caminho (por exemplo, o usuário guarda o id do anexo do avatar). Desligado (padrão), não há tabela nem gravação e tudo se comporta como antes. Detalhes e configuração: [[SeedGrid/Extensions/filemanagement/SPIs|SPIs]] (`AttachmentRegistry`) e [[SeedGrid/Extensions/filemanagement/Configuracao|Configuração]] (seção 3.1). Decisão: ADR 56 da KB de plataforma.

## Consentimento do usuário (Google Drive, OneDrive e Dropbox)

Cada um desses três providers aceita `auth-mode=credentials` (padrão, o de sempre) ou `auth-mode=consent`: o arquivo vai para o armazenamento **do usuário que concedeu acesso** (OAuth), e não para uma conta do aplicativo. A lib **não conhece usuário, tenant nem permission** e não depende de `security`: o host implementa o SPI `StorageCredentialSource` e guarda só o *refresh token* cifrado; a lib renova o token de acesso. Sem fonte de credencial, o modo `consent` falha fechado (`StorageCredentialSourceMissingException`). O fluxo completo (início, retorno, URL fixa por produto, o que o front faz) está em [[SeedGrid/Extensions/filemanagement/Guia-do-host-consentimento|Guia do host: consentimento]]; a decisão, na ADR 57 da KB de plataforma.

## Guarde a chave que o `store` devolveu (não recomponha à mão)

Quem grava um arquivo deve **guardar o `StorageKey` que o `store` devolveu** e usá-lo para ler, apagar e gerar URL. Recompor o caminho no host (`<prefixo>/<arquivo>`) ignora a pasta do tenant que as extensions põem na frente (`backup` e `security` a partir de 2026.11.21) e pode apontar para outro lugar. A pasta do tenant vem de `commons.TenantProvider.getStorageNamespace()`, sanitizada; não derive a pasta do tenant de outro dado. Trocar a pasta não move arquivos antigos: chaves antigas continuam válidas e as novas gravações usam a pasta nova.

## Layout dos arquivos e a versão 2026.11.7

A **2026.11.7** (commit `2e27560`, tag `v2026.11.7`, publicada no Nexus em 2026-12-01) **não tem prefixo-raiz**: a propriedade `seedgrid.filemanagement.root-prefix` e o decorator `RootPrefixFileStorage`, que existiram só na 2026.11.6, saíram, e o código volta a ser o da 2026.11.5. O layout é **um bucket por tipo** (por exemplo `display-backups`, `display-avatars`, `display-media`, cada um com a variável de bucket do seu módulo) com **a pasta do tenant dentro**, escolhida por quem grava: backup `<tenant>/exports/<arquivo>`, avatar `<ns>/avatars/...`, mídia `media/<tenant>/<id>/<arquivo>`. Não use mais `SEEDGRID_FILEMANAGEMENT_ROOT_PREFIX`; se existir no ambiente, apague. Validado em produção pelo dono (variável apagada, serviço reiniciado, pastas por tenant conferidas) em 2026-12-01. As extensions `security`, `backup`, `login-tenancy` e `subdomain-tenancy` publicadas continuam pinando a 2026.11.6; ela é inofensiva (o prefixo-raiz vinha vazio por padrão) e passam a .7 no próximo release natural de cada uma.

## Limitações

- `publicRead` só tem efeito no S3 (ACL `public-read`). **Confirmado.**
- S3 (`S3StorageImpl`) devolve `StorageKey.of("s3", key)` **sem bucket**; `toUri()` vira `s3://<prefixo>/<arquivo>` e um `fromUri()` posterior interpretaria o primeiro segmento como bucket, mudando o `path`. Risco de round-trip ao persistir a URI — **Inferência** (não testado).
- `FilesystemStorage` monta caminhos com `Paths.get(basePath, ...)` sem normalizar nem barrar `..` — risco de path traversal se `filename`/`prefix` vierem do usuário. **Inferência.**
- `GoogleDriveStorage#generateSignedUrl` torna o arquivo público permanentemente.
- **`StorageOptions.encrypt` não faz nada hoje (Confirmado):** o campo existe (Javadoc: "Implementation-specific"), mas nenhum storage (`S3`, `MinIO`, `Azure`, `GoogleCloudStorage`, `Filesystem`, Drive, OneDrive, Dropbox) lê o valor; o S3, por exemplo, usa só `contentType`, `prefix` e `publicRead`. Para foto ou documento sensível, a cifra em repouso é do **storage/infraestrutura** (SSE do bucket, disco cifrado, política do provedor), ou do produto, que cifra os bytes antes de chamar `store` (e decifra depois de ler).
