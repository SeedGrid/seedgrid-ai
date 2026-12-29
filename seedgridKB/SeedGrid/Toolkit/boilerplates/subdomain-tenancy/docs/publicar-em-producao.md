# Como publicar este projeto em produção (passo a passo)

> Este guia foi escrito para quem **nunca publicou** um sistema. Siga na ordem, sem pular passos. Se algo não bater com o que você vê na tela, pare e peça ajuda antes de continuar: **é melhor perguntar do que publicar errado**.

> As telas do GitHub e do EasyPanel mudam de vez em quando. Os nomes dos botões abaixo são os de hoje; se estiverem diferentes, procure o mais parecido.

> **Este projeto é um modelo (boilerplate) pronto para testar.** As chaves e senhas que vêm nos arquivos de configuração dele são **de teste e são públicas** (qualquer pessoa pode lê-las no repositório). Para testar na sua máquina, basta baixar e rodar. **Para publicar de verdade, siga este guia e crie chaves novas.**

## O que você vai precisar

- Uma conta no **GitHub** com este projeto lá (repositório).
- Um servidor com o **EasyPanel** instalado e um **domínio** apontando para ele.
- Um **cofre de senhas** (por exemplo Bitwarden ou 1Password) para guardar as chaves. **Não é opcional** (veja a parte IMPORTANTE no fim).
- Um terminal com o **openssl** (no Windows, o "Git Bash" que vem com o Git já tem; no Mac e no Linux já vem instalado).

## Passo 1 — Confira se o openssl funciona

Abra o terminal e digite:

```bash
openssl version
```

Deve aparecer algo como `OpenSSL 3.x`. Se aparecer "comando não encontrado", instale o Git (Windows) ou o openssl (Mac/Linux) e tente de novo.

## Passo 2 — Gere as chaves e senhas (uma por uma)

Cada item abaixo é **uma variável** que você vai colar no EasyPanel no passo 5. Rode o comando, **copie o resultado** e guarde no cofre de senhas **com o nome da variável**. Rode o comando de novo para cada variável: **nunca reaproveite o mesmo valor em duas variáveis** (a única exceção está avisada no item).

**Regra de ouro:** estes valores são só seus. Não envie por e-mail, WhatsApp ou chat, não cole em nenhum arquivo do projeto e não coloque no git.

### 1.1 Chaves e senhas que você mesmo gera (uma por vez)

Para cada variável abaixo: copie o comando, cole no terminal, aperte Enter, **copie o resultado** e guarde no cofre com o nome da variável.

#### `SEEDGRID_SUBDOMAIN_TENANCY_MASTER_DB_PASSWORD`

Para que serve: senha do banco de dados (use a mesma no serviço do Postgres).

```bash
openssl rand -base64 24 | tr -d "/+="
```

#### `SEEDGRID_SUBDOMAIN_TENANCY_TENANT_DB_PASSWORD`

Para que serve: senha do banco de dados (use a mesma no serviço do Postgres).

```bash
openssl rand -base64 24 | tr -d "/+="
```

#### `SEEDGRID_SUBDOMAIN_TENANCY_ADMIN_INITIAL_PASSWORD`

Para que serve: senha inicial do primeiro administrador (troque no primeiro acesso). Confira que não há duas letras iguais seguidas; se houver, rode de novo.

```bash
echo "$(openssl rand -base64 15 | tr -d "/+=")#9"
```

#### `SEEDGRID_SECURITY_ENCRYPTION_KEY`

Para que serve: cifra os segredos do 2FA (aplicativo autenticador) e a senha inicial pendente.

```bash
openssl rand -base64 32
```

#### `SECURITY_PRIVATE_KEY_LOCATION`

Para que serve: chave ou senha do produto (se for de um serviço de terceiros, pegue no painel dele).

```bash
openssl rand -base64 32
```

#### `SECURITY_PUBLIC_KEY_LOCATION`

Para que serve: chave ou senha do produto (se for de um serviço de terceiros, pegue no painel dele).

```bash
openssl rand -base64 32
```

### 1.3 Credenciais que vêm de outro serviço (não são do openssl)

Estas você **pede ou copia do painel do fornecedor**; o openssl não gera. Se o seu produto não usa o serviço, deixe como está no `dev.env.example` e desligue o recurso.

| Variável | Onde pegar |
|---|---|
| `SEEDGRID_REALTIME_PULSE_PROJECT_KEY` | o painel do SeedGrid Pulse |

## Passo 3 — Guarde tudo no cofre de senhas

Crie uma nota no cofre chamada **"este projeto — produção"** e cole nela, uma por linha, o nome da variável e o valor. **Faça isso agora**, antes de seguir: se você perder a chave de criptografia, os dados cifrados **não voltam** (veja IMPORTANTE).

## Passo 4 — GitHub: o token do ghcr e os segredos do repositório

O GitHub guarda a imagem do sistema no **ghcr** (um "armário" de imagens). O servidor precisa de uma chave para pegar de lá.

1. No GitHub: clique na sua foto → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**.
2. Nome: `produto-ghcr`. Marque só **write:packages** e **read:packages**. Validade: a menor que fizer sentido (por exemplo 90 dias; anote no cofre quando vence).
3. Clique em **Generate token** e **copie na hora** (ele só aparece uma vez). Guarde no cofre.

**Instale e entre no `gh`** (a ferramenta de linha de comando do GitHub):

```bash
gh auth login
```

**Cadastre os segredos do repositório** (rode dentro da pasta do projeto). Os comandos pedem o valor na tela, então ele não fica gravado no histórico do terminal:

```bash
gh secret set REGISTRY_USERNAME      # seu usuário (ou organização) do GitHub
gh secret set REGISTRY_TOKEN         # o token que você acabou de criar
gh secret set EASYPANEL_WEBHOOK_BACKEND   # endereço de "deploy" do serviço backend (você pega no passo 5)
gh secret set EASYPANEL_WEBHOOK_FRONTEND   # endereço de "deploy" do serviço frontend (você pega no passo 5)
gh secret set EASYPANEL_WEBHOOK_ADMIN   # endereço de "deploy" do serviço admin (você pega no passo 5)
```

**Atenção — o endereço do registry ainda não foi preenchido.** No `produto.json` e em `.github/workflows/publicar.yml` (linha `REGISTRY:`) está `ghcr.io/change-me`. Troque `change-me` pelo **seu usuário ou organização do GitHub, em minúsculas** (por exemplo `ghcr.io/minha-empresa`). Sem isso a publicação falha.

## Passo 5 — EasyPanel: criar os serviços e colar as variáveis

1. Entre no EasyPanel e crie um **Projeto** novo chamado `produto`.
2. Crie o serviço de **banco de dados (Postgres)**. Anote o usuário e a **senha** (a mesma que você gerou para `SEEDGRID_DB_PASSWORD`).
3. No EasyPanel, em **Settings → Registries** (nome pode variar), cadastre o registro `ghcr.io` com o seu usuário do GitHub e o **token** do passo 4. Sem isso o servidor não consegue baixar a imagem.
4. Crie um serviço do tipo **App** para cada parte do sistema, com a imagem vinda do registry:

| Serviço | Imagem | Porta |
|---|---|---|
| backend | `ghcr.io/<seu-usuario-ou-organizacao-no-github>/<produto>-backend:latest` | 8080 |
| frontend | `ghcr.io/<seu-usuario-ou-organizacao-no-github>/<produto>-frontend:latest` | 3000 |
| admin | `ghcr.io/<seu-usuario-ou-organizacao-no-github>/<produto>-admin:latest` | 3001 |

5. Em cada serviço, abra **Environment** (variáveis de ambiente) e cole as variáveis do **backend** (tabela abaixo) no serviço de backend. **Cole só estas; não copie o arquivo `dev.env` inteiro** (ele é só para teste).
6. Em cada serviço, procure o **Deploy Webhook** (endereço de deploy), copie e cadastre no GitHub com o `gh secret set EASYPANEL_WEBHOOK_...` do passo 4.
7. Em **Domains**, aponte o seu domínio para cada serviço (o do sistema, e o do admin se houver) e ative o **HTTPS**.

### Variáveis do backend que você tem de preencher

**Todas as chaves e senhas** da tabela do passo 2 são obrigatórias em produção. Além delas, ajuste os endereços abaixo para o seu servidor (no `backend/dev.env.example` estão os valores de teste):

- `SEEDGRID_SUBDOMAIN_TENANCY_DOMAIN_SUFFIX`
- `SEEDGRID_SUBDOMAIN_TENANCY_USE_HTTPS`
- `SEEDGRID_SUBDOMAIN_TENANCY_PORT`
- `SEEDGRID_SUBDOMAIN_TENANCY_MASTER_DB_URL`
- `SEEDGRID_SUBDOMAIN_TENANCY_MASTER_DB_USERNAME`
- `SEEDGRID_SUBDOMAIN_TENANCY_TENANT_DB_URL`
- `SEEDGRID_SUBDOMAIN_TENANCY_TENANT_DB_USERNAME`
- `SEEDGRID_SUBDOMAIN_TENANCY_ADMIN_NAME`
- `SEEDGRID_SUBDOMAIN_TENANCY_ADMIN_EMAIL`
- `SECURITY_JWT_ISSUER`
- `SECURITY_JWT_KID`
- `SEEDGRID_SECURITY_FRONTEND_BASE_URL`
- `SEEDGRID_SECURITY_MAILER_FROM`
- `SEEDGRID_SECURITY_MAILER_HOST`
- `SEEDGRID_SECURITY_MAILER_PORT`
- `SEEDGRID_SECURITY_MAILER_START_TLS`
- `SEEDGRID_SUBDOMAIN_TENANCY_MAILER_FROM`
- `SEEDGRID_SUBDOMAIN_TENANCY_MAILER_HOST`
- `SEEDGRID_SUBDOMAIN_TENANCY_MAILER_PORT`
- `SEEDGRID_SUBDOMAIN_TENANCY_MAILER_START_TLS`
- `SEEDGRID_SECURITY_2F_ENABLED`
- `SEEDGRID_SECURITY_AVATAR_STORAGE`
- `SEEDGRID_REALTIME_PULSE_BASE_URL`

As demais variáveis do `dev.env.example` já trazem um valor padrão seguro; **só mude se souber o motivo**.

### Variáveis do frontend e do admin

No serviço de cada um, preencha o que está no `.env.example` da pasta com o endereço **real** da sua API (nunca `localhost`):

- **frontend:** `SEEDGRID_APP_API_BASE_URL`, `SEEDGRID_TENANCY_DOMAIN`, `OTEL_SDK_DISABLED`
- **admin:** `SEEDGRID_APP_API_BASE_URL`, `SEEDGRID_TENANCY_DOMAIN`, `OTEL_SDK_DISABLED`

## Passo 6 — Publicar e conferir

1. Envie o código para a branch de publicação (`git push`). O GitHub monta as imagens e avisa o EasyPanel, que sobe os serviços.
2. Abra o endereço do sistema. Deve aparecer a tela de login.
3. Entre com o e-mail do primeiro administrador e a senha inicial; o sistema pede para **trocar a senha**. Troque.
4. Ative o **2FA** (aplicativo autenticador) na sua conta.
5. Confira se chega e-mail (por exemplo, "esqueci minha senha"). Se não chegar, revise as variáveis de SMTP (passo 2.3).
6. Faça um **backup** do banco e guarde (veja IMPORTANTE).

## IMPORTANTE — O que acontece se você não seguir o passo a passo

**Leia esta parte inteira antes de publicar.**

1. **Nunca use os valores do `dev.env` (ou do boilerplate de teste) em produção.** Eles existem para você testar na sua máquina e **não protegem nada**: no caso do boilerplate, as chaves de teste são **públicas** (qualquer pessoa pode ler no repositório). Quem conhece a chave consegue ler dados cifrados e forjar logins.
2. **Se você copiar o `dev.env` inteiro para o EasyPanel**, o sistema sobe e funciona, e parece tudo certo. **É o pior caso:** ele só vai falhar quando alguém atacar. Não existe nenhum alarme que avise.
3. **Se esquecer de preencher uma chave** e o sistema usar o valor padrão de teste, vale o item 1: o sistema funciona, mas sem segurança.
4. **Se você perder a chave de criptografia**, os dados cifrados (dados pessoais, segredos do 2FA) **ficam ilegíveis para sempre**. Não existe "recuperar". Por isso o cofre de senhas é obrigatório.
5. **Se você trocar a chave depois de já ter dados**, acontece o mesmo: tudo o que foi gravado com a chave antiga deixa de abrir. Não troque a chave "no lugar". Trocar exige um procedimento próprio (migração dos dados); peça ajuda antes.
6. **Se mandar chave, senha ou token por e-mail, WhatsApp ou chat**, ou colar em um arquivo do projeto, considere-os **vazados**: gere novos e troque.
7. **Se o token do ghcr expirar**, a publicação para de funcionar (a imagem não é baixada). Anote a validade no cofre e renove antes.
8. **Se não fizer backup**, uma falha no servidor pode apagar tudo. Faça backup do banco **e** guarde as chaves do passo 3 junto: um backup sem as chaves não abre os dados cifrados.
9. **Se não trocar a senha inicial do administrador** e não ativar o 2FA, qualquer pessoa que descubra a senha entra como administrador.

**Em dúvida, pare e pergunte.**

