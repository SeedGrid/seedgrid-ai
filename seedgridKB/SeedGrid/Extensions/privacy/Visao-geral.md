---
tags: [seedgrid, library, privacy]
fonte: java/seedgrid-quarkus-lib-privacy
branch: main
commit: 79f8b03eeb
analisado-em: 2026-11-02
---

# SeedGrid Privacy — Visão geral

> [!info] Library, não extension Quarkus
> `seedgrid-quarkus-lib-privacy` é uma **library Java** (jar único com índice Jandex), **não** uma extension Quarkus com `runtime`/`deployment`. Não há `@ConfigRoot`/`@ConfigMapping`; a config é lida via `ConfigProvider`. Documentada nesta estrutura por uniformidade.

Configuração: [[SeedGrid/Extensions/privacy/Configuracao|Configuração do privacy]] · Enums: [[SeedGrid/Extensions/privacy/Enums|Enums do privacy]] · Exemplos: [[SeedGrid/Extensions/privacy/Exemplos|Exemplos do privacy]] · [[SeedGrid/Extensions/privacy/Rust|Porte Rust]]

## Objetivo

Primitivas de privacidade (LGPD/GDPR) para entidades JPA. **Confirmado** (`README.md`, código):
1. **Secure Fields** — cifra reversível de campos `String` no banco (AES-256-GCM, formato `v1:base64(iv):base64(ciphertext)`) e hash determinístico HMAC-SHA256 (hex, 64 chars) num campo irmão para busca por igualdade. **Opt-in** por `seedgrid.privacy.encryption.enabled` (padrão desligado → grava valor cru).
2. **Masking de PII** — redação one-way nas saídas (auditoria, export, e-mail, log, resposta de API) via `@SgPersonalData`/`@SgMaskRule` + `PersonalDataSanitizer`, ou valor a valor com `PersonalDataMasker`. Não usa chave e funciona nos dois modos.

## Coordenadas e dependências

| Item | Valor |
|---|---|
| groupId:artifactId | `br.com.seedgrid:seedgrid-privacy` |
| Versão (pom) | `2026.07.27` |
| Parent | `br.com.seedgrid:seedgrid-parent:2026.07.02` |
| Dependências | `quarkus-arc`, `quarkus-hibernate-orm`, `quarkus-jackson`; testes: `quarkus-junit5`, AssertJ, Mockito, PostgreSQL + Testcontainers |
| Dependências SeedGrid | nenhuma. É usada por `seedgrid-commons` (embeddable `Contact`) e por extensions (audit, security, subdomain-tenancy — segundo o README) |

Fonte: `java/seedgrid-quarkus-lib-privacy/pom.xml`. **Confirmado.**

## Arquitetura

```mermaid
flowchart TB
    subgraph SF["Secure Fields (estático, sem CDI no caminho JPA)"]
        BOOT["CryptoBootstrap<br/>@Singleton @Startup"] -->|"se chaves presentes"| CP["CryptoProvider<br/>(estado estático)"]
        CONV["EncryptedFieldAttributeConverter<br/>@Convert"] --> CP
        LIS["EncryptedFieldListener<br/>@EntityListeners"] --> CP
        SRCH["EncryptedFieldSearch"] --> CP
        CP --> AES["AesGcmCryptoService<br/>(crypto.key)"]
        CP --> HMAC["HmacSha256SearchHashService<br/>(search.key)"]
    end
    subgraph MK["Masking (CDI)"]
        SAN["PersonalDataSanitizer<br/>@ApplicationScoped"] --> RES["PersonalDataResolver<br/>@ApplicationScoped (cache por classe)"]
        MASK["PersonalDataMasker (estático)"] --> STRAT["MaskingStrategy"]
        SAN --> STRAT
    end
```

Fluxo do Secure Fields (**Confirmado**):
- **Escrita** (`EncryptedFieldAttributeConverter#convertToDatabaseColumn`): flag desligado → grava cru; ligado → cifra (valor já `v1:` não é recifrado).
- **Leitura** (`convertToEntityAttribute`): segue o **dado**, não o flag — valor `v1:...` é decifrado (exige `crypto.key`), valor cru volta como está.
- **Hash** (`EncryptedFieldListener`, `@PrePersist`/`@PreUpdate`): só se `@SgEncryptedField.searchField` estiver preenchido e o flag ligado; aplica `SearchNormalization` (`NONE`/`CANONICAL`/`EMAIL`), desce recursivamente em campos `@Embeddable` (profundidade máx. 5); o campo de hash deve ser **irmão** no mesmo objeto, senão `IllegalStateException`.
- **Busca**: `EncryptedFieldSearch#hashForSearch(valor[, normalização])` — usar a mesma normalização da anotação; `hashForSearch(valor)` usa `CANONICAL`.
- `CryptoBootstrap` (startup) configura os serviços se as chaves existirem; senão os serviços são criados lazy no primeiro uso.

## APIs públicas

| Pacote/Símbolo | Papel |
|---|---|
| `@SgEncryptedField(searchField, normalize)` | marca campo `String` sensível (cifra sempre AES-256-GCM e hash sempre HMAC-SHA256) |
| `EncryptedFieldAttributeConverter` | `AttributeConverter<String,String>` (`@Converter`, aplicar com `@Convert`) |
| `EncryptedFieldListener` | entity listener (`@EntityListeners`) |
| `EncryptedFieldSearch` | `hashForSearch(String)`, `hashForSearch(String, SearchNormalization)` |
| `CryptoProvider` (estático) | `isEncryptionEnabled()`, `looksEncrypted()`, `getCryptoService()`, `getSearchHashService()`, `getSecureSearch()`, `configure*()`, `setEncryptionEnabledForTests()`, `resetForTests()`; constantes dos nomes de propriedade |
| `CryptoService`, `SearchHashService`, `ValueNormalizer` (+ `AesGcmCryptoService`, `HmacSha256SearchHashService`, `DefaultValueNormalizer`) | interfaces/implementações substituíveis via `CryptoProvider.configure*` |
| `CryptoProperties` | POJO `cryptoKey`/`searchKey` |
| `masking.@SgPersonalData(type, maskWith)` | campo/getter com PII para redação |
| `masking.@SgMaskRule(field, type, maskWith, remove)` | regra por caminho (`cpf`, `endereco.cep`, `dependentes[].cpf`), usada por quem chama (ex.: `@SgAudit`) |
| `masking.MaskingStrategy` | `FULL`, `FORMAT`, `PARTIAL`, `HASH` (SHA-256), `TEMPLATE`, `EMAIL`, `REMOVE` |
| `masking.PersonalDataSanitizer` (bean) | `sanitizeToJson(value, sourceType, rules)`, `sanitizeToJson(value, rules)`, `sanitize(value, type[, rules])` (fail-closed) |
| `masking.PersonalDataResolver` (bean) | `resolveRules(Class)` |
| `masking.PersonalDataMasker` (estático) | `mask(value, strategy, param)`, `cpf()`, `cnpj()`, `cep()` |

Sem endpoints REST, eventos CDI ou migrations (as colunas cifradas/hash são do host; o exemplo usa `length = 512` para cifrado e `64` para hash).

## Anotações

_Fonte: código de `seedgrid-quarkus-lib-privacy` (versão 2026.10.22, publicada no Maven Central)._

| Anotação | Pacote | Onde se aplica | Atributos (padrão) | Para que serve |
|---|---|---|---|---|
| `@SgEncryptedField` | `br.com.seedgrid.privacy` | `FIELD` | `searchField` (`""`), `normalize` (`SearchNormalization.NONE`), `cryptoAlgorithm` (`CryptoAlgorithm.AES_256_GCM`), `searchAlgorithm` (`SearchAlgorithm.HMAC_SHA256`) | Marca um campo `String` como sensivel: cifrado no banco (reversivel) e, opcionalmente, pesquisavel por igualdade via um campo auxiliar de hash deterministico. |
| `@SgMaskRule` | `br.com.seedgrid.privacy.masking` | `` | `field`, `type` (`MaskingStrategy.FULL`), `maskWith` (`"***"`), `remove` (`false`) | Regra de mascaramento por caminho de campo, aplicada por quem chama o `PersonalDataSanitizer` (ex.: regras específicas de um endpoint, que vencem as anotações `SgPersonalData` do modelo). |
| `@SgPersonalData` | `br.com.seedgrid.privacy.masking` | `FIELD`, `METHOD` | `type` (`MaskingStrategy.FULL`), `maskWith` (`"***"`) | Marca um campo (ou getter) como dado pessoal (LGPD/GDPR) que deve ser mascarado quando o objeto for redigido pelo `PersonalDataSanitizer` (ex.: trilha de auditoria, export). |

## SPIs

_Fonte: código de `seedgrid-quarkus-lib-privacy` (versão 2026.10.22, publicada no Maven Central)._

Nenhuma.

## Testes existentes (não executados)

`src/test/java/br/com/seedgrid/privacy/`: `AesGcmCryptoServiceTest`, `HmacSha256SearchHashServiceTest`, `DefaultValueNormalizerTest`, `SearchNormalizationTest`, `EncryptedFieldAttributeConverterTest`, `EncryptedFieldListenerTest`, `EncryptionEnabledFlagTest`, `EncryptedFieldEmbeddableJpaTest` (JPA com `PrivacyTestPersistenceUnitInfo`, PostgreSQL/Testcontainers), `masking/{MaskingStrategy,PersonalDataMasker,PersonalDataResolver,PersonalDataSanitizer}Test`. ~57 anotações `@Test`/`@ParameterizedTest` por grep. Exemplo com testes de integração: `platform-examples/examples/seedgrid-privacy-example` (`CustomerEncryptionTest`, `PrivacySchemaBootstrapTest`). **Não executados.**

## Limitações

- **Validação no boot é parcial**: o `CryptoBootstrap` **não** verifica o flag nem a ausência de chaves; a falha ocorre no primeiro persist/hash/decifra. Por outro lado, uma chave **presente e inválida** (Base64 inválido ou < 32 bytes) lança no `CryptoBootstrap` mesmo com o flag desligado. **Confirmado** pelo código; que a exceção em bean `@Startup` aborta o boot é **Inferência**.
- `crypto.key` com mais de 32 bytes passa no `KeyDecoder` (mínimo 32) mas o AES só aceita 16/24/32 bytes — falharia no primeiro `encrypt` (**Inferência**, comportamento do JCE). Use exatamente 32 bytes.
- Estado global estático em `CryptoProvider` (não é bean CDI) — compartilhado por toda a JVM.
- Para e-mail use `SearchNormalization.EMAIL`; `CANONICAL` remove a pontuação e faria e-mails diferentes colidirem (Javadoc de `SearchNormalization`).
- Trocar de modo com dados existentes exige migração: desligado→ligado deixa registros antigos crus e sem hash; ligado→desligado exige a chave para ler valores `v1:`.
- **Dado binário (vetor biométrico, embedding, arquivo pequeno):** o `@SgEncryptedField`/`EncryptedFieldAttributeConverter` só cifra `String` (Confirmado). Para binário, grave o conteúdo em **Base64 num campo `String`** cifrado. O texto cifrado sai como `v1:<iv em Base64>:<texto cifrado em Base64>` (IV de 12 bytes, tag GCM de 16): para um valor de *n* caracteres ocupa `3 + 16 + 1 + 4*ceil((n+16)/3)` caracteres. Exemplos (Base64 do vetor → coluna): 128 floats de 32 bits (512 bytes → 684 caracteres) → ~956 caracteres; 512 floats (2048 bytes → 2732 caracteres) → ~3684 caracteres. **O `length = 512` dos exemplos não serve:** use `columnDefinition = "text"` (ou `length` calculado com folga). Não existe hash de busca útil para vetor (o hash HMAC é de igualdade exata); a comparação de vetores é feita em memória, depois de decifrar. Custo: cifra e decifra são AES-GCM por valor, a cada leitura e escrita da entidade; **não medi** o custo para centenas de registros por vez (carregar 600 vetores de ~1 KB decifra 600 strings; carregue só o que precisa e considere cache em memória decifrado, com a chave fora do log).

## Conversão para árvore JSON protegida contra ciclo (privacy 2026.11.1 → 2026.12.0)

O `PersonalDataSanitizer` só mascara, mas a conversão do objeto em árvore JSON acontece dentro dele (`sanitizeToJson` → `maskToTree` → `mapper.valueToTree`). Objeto com **referência circular** fazia o Jackson recursar até estourar a pilha.

- **Achado testado (não presumido):** o Jackson já traduz `StackOverflowError` em `IllegalArgumentException("Infinite recursion")` no `valueToTree`, e o limite de profundidade (`maxNestingDepth`) **não vale** para `valueToTree` (só para `writeValueAsString`). Por isso a proteção **não** é um limite de profundidade.
- **Comportamento na 2026.11.1 (superado, ver abaixo):** a falha era traduzida em `PersonalDataSerializationException`/marca `<personal-data-sanitization-failed: ...>` com o tipo do objeto na mensagem — tratava o erro **depois** de o Jackson já ter tentado percorrer o ciclo inteiro. O `StackOverflowError` em si, antes de ser traduzido, podia deixar vazar lock de leitura de outras threads (achado do P230/relatório 229: `BackendJarStartsWithOtelIT` do display travava por isso). Objeto sem ciclo se comportava como antes.
- **Comportamento desde a 2026.12.0 (P230):** os campos com `@SgMaskRule(remove = true)` são calculados e removidos/pulados **antes** de percorrer a árvore (`BeanSerializerModifier` ignora os caminhos REMOVE), não só capturados depois. Um objeto com ciclo cujo caminho do ciclo está marcado `remove = true` serializa normalmente, sem estourar a pilha. Sem essa regra, o ciclo ainda falha explícito (mesmo comportamento de erro de antes, só que sem o efeito colateral do `StackOverflowError` não traduzido).
- **Quem trata a falha restante** (ciclo sem `@SgMaskRule(remove=true)` no caminho): o chamador. O `seedgrid-ext-audit` captura a exceção e segue a operação (veja [[SeedGrid/Extensions/audit/Visao-geral|audit]]). Quem usar o sanitizador direto deve tratar a exceção.
- **Prevenção, nessa ordem:** `@SgMaskRule(remove = true)` no campo do ciclo (resolve na origem, privacy 2026.12.0+) e/ou `@JsonIgnore` no lado filho da relação bidirecional (regra **BE-75**, vale sempre, independente de auditoria).

