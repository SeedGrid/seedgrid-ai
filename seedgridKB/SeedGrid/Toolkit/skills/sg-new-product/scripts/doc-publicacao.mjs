#!/usr/bin/env node
// Gera docs/publicar-em-producao.md: passo a passo, em linguagem simples, para publicar o produto (ou o boilerplate)
// no EasyPanel, com as credenciais do ghcr e do gh, TODAS as variaveis que precisam de chave ou senha e o comando
// openssl de cada uma. A lista de variaveis sai do backend/dev.env.example da propria pasta, entao o documento
// acompanha o codigo (um teste confere que toda chave ou senha do dev.env.example aparece no documento).
// Nunca grava valor de chave ou senha: so nomes e comandos.
//
// Uso: node doc-publicacao.mjs --dir <pasta do produto ou do boilerplate> [--out docs/publicar-em-producao.md]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLACEHOLDER = /^(TROQUE-ME|GERE-A-SUA|GERE-UMA|MESMO-VALOR)/;
const ESEGREDO = /(KEY|SECRET|PASSWORD|PASSPHRASE|PRIVATE|TOKEN)/;
// Politica, prazo e liga/desliga: tem o nome parecido com segredo, mas nao e segredo.
const NAO_SEGREDO = /(PASSWORD_(MIN|UPPER|LOWER|SPECIAL|NO_REPEAT|EXPIRATION|MAX)|_TTL$|_ENABLED$|JWT_KID$|_ISSUER$|KEY_ID$)/;
const ENDERECO = /(URL|URI|HOST|ENDPOINT|DOMAIN|MAILER_FROM|_EMAIL$|WHATSAPP$)/;

const SENHA_FORTE = 'openssl rand -base64 24 | tr -d "/+="';
const GERAR = [
  { re: /^SEEDGRID_SECURITY_ENCRYPTION_KEY$/, oque: 'cifra os segredos do 2FA (aplicativo autenticador) e a senha inicial pendente', cmd: 'openssl rand -base64 32' },
  { re: /^SEEDGRID_PRIVACY_CRYPTO_KEY$/, oque: 'cifra os dados pessoais gravados no banco', cmd: 'openssl rand -base64 32' },
  { re: /^SEEDGRID_PRIVACY_SEARCH_KEY$/, oque: 'permite buscar por dado pessoal cifrado (códigos de busca)', cmd: 'openssl rand -hex 32' },
  { re: /^SEEDGRID_SECURITY_JWT_PRIVATE_KEY_BASE64$/, oque: 'assina o login (chave privada do JWT)', cmd: 'openssl pkey -in jwt-private.pem -outform DER | base64 -w0', rsa: true },
  { re: /^(SEEDGRID_SECURITY_JWT_PUBLIC_KEY_BASE64|MP_JWT_VERIFY_PUBLICKEY)$/, oque: 'confere o login (chave pública do JWT; as duas variáveis levam o MESMO valor)', cmd: 'openssl pkey -in jwt-private.pem -pubout -outform DER | base64 -w0', rsa: true },
  { re: /(DB_PASSWORD|POSTGRES_PASSWORD)$/, oque: 'senha do banco de dados (use a mesma no serviço do Postgres)', cmd: SENHA_FORTE },
  { re: /INITIAL_PASSWORD$/, oque: 'senha inicial do primeiro administrador (troque no primeiro acesso)', cmd: 'echo "$(openssl rand -base64 15 | tr -d "/+=")#9"', nota: 'Confira que não há duas letras iguais seguidas; se houver, rode de novo.' },
  { re: /(MINIO|S3).*ACCESS_KEY$/, oque: 'o "usuário" do armazenamento de arquivos (use o mesmo no serviço do MinIO)', cmd: SENHA_FORTE },
  { re: /(MINIO|S3).*SECRET_KEY$/, oque: 'a "senha" do armazenamento de arquivos (use a mesma no serviço do MinIO)', cmd: SENHA_FORTE },
];
const PREENCHER = [
  { re: /FIRST_ADMIN_USER_EMAIL$/, oque: 'o e-mail da pessoa que será a primeira administradora' },
  { re: /FIRST_ADMIN_USER_WHATSAPP$/, oque: 'o WhatsApp dessa pessoa, com DDD (só números)' },
];
const OBTER = [
  { re: /STRIPE/, onde: 'painel da Stripe (Developers → API keys e Webhooks)' },
  { re: /MAILER_(USERNAME|PASSWORD)/, onde: 'o seu provedor de e-mail (SMTP)' },
  { re: /EVOLUTION_API_KEY/, onde: 'a sua instância do Evolution API (WhatsApp)' },
  { re: /PULSE_PROJECT_KEY/, onde: 'o painel do SeedGrid Pulse' },
  { re: /MONGODB_URI/, onde: 'o seu MongoDB (monte a URL com usuário e senha que você criou nele)' },
  { re: /WHATSAPP_CHANNEL_ID/, onde: 'o canal do WhatsApp que você criou' },
];

export function lerVariaveis(texto) {
  const r = [];
  for (const l of texto.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(l);
    if (m) r.push({ nome: m[1], valor: m[2] });
  }
  return r;
}

/** Variaveis que exigem chave ou senha (gerar ou obter): o documento TEM de listar todas. */
export function variaveisDeSegredo(texto) {
  return lerVariaveis(texto).filter((v) => (ESEGREDO.test(v.nome) && !NAO_SEGREDO.test(v.nome)) || PLACEHOLDER.test(v.valor)).map((v) => v.nome);
}
function variaveisDeEndereco(texto, jaSegredo) {
  return lerVariaveis(texto).filter((v) => !jaSegredo.has(v.nome) && ENDERECO.test(v.nome)).map((v) => v.nome);
}

function comoObter(nome) {
  const g = GERAR.find((x) => x.re.test(nome));
  if (g) return { tipo: 'gerar', ...g };
  const pr = PREENCHER.find((x) => x.re.test(nome));
  if (pr) return { tipo: 'preencher', oque: pr.oque };
  const o = OBTER.find((x) => x.re.test(nome));
  if (o) return { tipo: 'obter', onde: o.onde };
  return { tipo: 'gerar', oque: 'chave ou senha do produto (se for de um serviço de terceiros, pegue no painel dele)', cmd: 'openssl rand -base64 32' };
}

export function gerarDoc({ nome, slug, registry, servicos, backendEnvExample, extras = {} }) {
  const semRegistry = !registry || /change-me/.test(registry);
  const reg = semRegistry ? 'ghcr.io/<seu-usuario-ou-organizacao-no-github>' : registry;
  const svcs = servicos?.length ? servicos : [{ nome: 'backend', porta: 8080 }, { nome: 'frontend', porta: 3000 }, { nome: 'admin', porta: 3001 }];
  const segredos = variaveisDeSegredo(backendEnvExample);
  const setSeg = new Set(segredos);
  const enderecos = variaveisDeEndereco(backendEnvExample, setSeg);
  const precisaRsa = segredos.some((n) => comoObter(n).rsa);
  const L = [];
  const p = (...x) => L.push(...x);

  p(`# Como publicar ${nome} em produção (passo a passo)`, '',
    '> Este guia foi escrito para quem **nunca publicou** um sistema. Siga na ordem, sem pular passos. Se algo não bater com o que você vê na tela, pare e peça ajuda antes de continuar: **é melhor perguntar do que publicar errado**.',
    '',
    '> As telas do GitHub e do EasyPanel mudam de vez em quando. Os nomes dos botões abaixo são os de hoje; se estiverem diferentes, procure o mais parecido.',
    '',
    ...(extras.boilerplate ? ['> **Este projeto é um modelo (boilerplate) pronto para testar.** As chaves e senhas que vêm nos arquivos de configuração dele são **de teste e são públicas** (qualquer pessoa pode lê-las no repositório). Para testar na sua máquina, basta baixar e rodar. **Para publicar de verdade, siga este guia e crie chaves novas.**', ''] : []),
    '## O que você vai precisar', '',
    '- Uma conta no **GitHub** com este projeto lá (repositório).',
    '- Um servidor com o **EasyPanel** instalado e um **domínio** apontando para ele.',
    '- Um **cofre de senhas** (por exemplo Bitwarden ou 1Password) para guardar as chaves. **Não é opcional** (veja a parte IMPORTANTE no fim).',
    '- Um terminal com o **openssl** (no Windows, o "Git Bash" que vem com o Git já tem; no Mac e no Linux já vem instalado).', '');

  p('## Passo 1 — Confira se o openssl funciona', '',
    'Abra o terminal e digite:', '', '```bash', 'openssl version', '```', '',
    'Deve aparecer algo como `OpenSSL 3.x`. Se aparecer "comando não encontrado", instale o Git (Windows) ou o openssl (Mac/Linux) e tente de novo.', '');

  p('## Passo 2 — Gere as chaves e senhas (uma por uma)', '',
    'Cada item abaixo é **uma variável** que você vai colar no EasyPanel no passo 5. Rode o comando, **copie o resultado** e guarde no cofre de senhas **com o nome da variável**. Rode o comando de novo para cada variável: **nunca reaproveite o mesmo valor em duas variáveis** (a única exceção está avisada no item).', '',
    '**Regra de ouro:** estes valores são só seus. Não envie por e-mail, WhatsApp ou chat, não cole em nenhum arquivo do projeto e não coloque no git.', '');
  if (precisaRsa) {
    p('### 2.1 O par de chaves do login (JWT)', '',
      'Primeiro crie o par de chaves (rode uma vez só):', '', '```bash',
      'openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out jwt-private.pem', '```', '',
      'Isso cria o arquivo `jwt-private.pem` na pasta atual. **Apague esse arquivo depois do passo 5** (e nunca o coloque no git). No Mac, se o `base64 -w0` der erro, troque por `base64 | tr -d "\\n"`.', '');
  }
  const gerar = segredos.map((n) => ({ n, ...comoObter(n) }));
  const sub = (n) => `${precisaRsa ? 2 : 1}.${n}`;
  p(`### ${sub(1 + (precisaRsa ? 1 : 0))} Chaves e senhas que você mesmo gera (uma por vez)`, '',
    'Para cada variável abaixo: copie o comando, cole no terminal, aperte Enter, **copie o resultado** e guarde no cofre com o nome da variável.', '');
  const ja = new Set();
  for (const g of gerar.filter((x) => x.tipo === 'gerar')) {
    p(`#### \`${g.n}\``, '', `Para que serve: ${g.oque}.${g.nota ? ' ' + g.nota : ''}`, '', '```bash', g.cmd, '```', '');
  }
  const preencher = gerar.filter((x) => x.tipo === 'preencher');
  if (preencher.length) {
    p(`### ${sub(2 + (precisaRsa ? 1 : 0))} Dados seus (não são chaves)`, '', '| Variável | O que colocar |', '|---|---|');
    for (const g of preencher) p(`| \`${g.n}\` | ${g.oque} |`);
    p('');
  }
  p(`### ${sub(3 + (precisaRsa ? 1 : 0))} Credenciais que vêm de outro serviço (não são do openssl)`, '',
    'Estas você **pede ou copia do painel do fornecedor**; o openssl não gera. Se o seu produto não usa o serviço, deixe como está no `dev.env.example` e desligue o recurso.', '',
    '| Variável | Onde pegar |', '|---|---|');
  for (const g of gerar.filter((x) => x.tipo === 'obter')) p(`| \`${g.n}\` | ${g.onde} |`);
  if (!gerar.some((x) => x.tipo === 'obter')) p('| _(nenhuma neste produto)_ | |');
  p('');

  p('## Passo 3 — Guarde tudo no cofre de senhas', '',
    'Crie uma nota no cofre chamada **"' + nome + ' — produção"** e cole nela, uma por linha, o nome da variável e o valor. **Faça isso agora**, antes de seguir: se você perder a chave de criptografia, os dados cifrados **não voltam** (veja IMPORTANTE).', '');

  p('## Passo 4 — GitHub: o token do ghcr e os segredos do repositório', '',
    'O GitHub guarda a imagem do sistema no **ghcr** (um "armário" de imagens). O servidor precisa de uma chave para pegar de lá.', '',
    '1. No GitHub: clique na sua foto → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**.',
    '2. Nome: `' + (slug || 'produto') + '-ghcr`. Marque só **write:packages** e **read:packages**. Validade: a menor que fizer sentido (por exemplo 90 dias; anote no cofre quando vence).',
    '3. Clique em **Generate token** e **copie na hora** (ele só aparece uma vez). Guarde no cofre.', '',
    '**Instale e entre no `gh`** (a ferramenta de linha de comando do GitHub):', '', '```bash', 'gh auth login', '```', '',
    '**Cadastre os segredos do repositório** (rode dentro da pasta do projeto). Os comandos pedem o valor na tela, então ele não fica gravado no histórico do terminal:', '', '```bash',
    'gh secret set REGISTRY_USERNAME      # seu usuário (ou organização) do GitHub',
    'gh secret set REGISTRY_TOKEN         # o token que você acabou de criar');
  for (const s of svcs) p(`gh secret set EASYPANEL_WEBHOOK_${String(s.nome).toUpperCase().replace(/-/g, '_')}   # endereço de "deploy" do serviço ${s.nome} (você pega no passo 5)`);
  p('```', '');
  if (semRegistry) {
    p('**Atenção — o endereço do registry ainda não foi preenchido.** No `produto.json` e em `.github/workflows/publicar.yml` (linha `REGISTRY:`) está `ghcr.io/change-me`. Troque `change-me` pelo **seu usuário ou organização do GitHub, em minúsculas** (por exemplo `ghcr.io/minha-empresa`). Sem isso a publicação falha.', '');
  }

  p('## Passo 5 — EasyPanel: criar os serviços e colar as variáveis', '',
    '1. Entre no EasyPanel e crie um **Projeto** novo chamado `' + (slug || 'produto') + '`.',
    '2. Crie o serviço de **banco de dados (Postgres)**. Anote o usuário e a **senha** (a mesma que você gerou para `SEEDGRID_DB_PASSWORD`).',
    '3. No EasyPanel, em **Settings → Registries** (nome pode variar), cadastre o registro `ghcr.io` com o seu usuário do GitHub e o **token** do passo 4. Sem isso o servidor não consegue baixar a imagem.',
    '4. Crie um serviço do tipo **App** para cada parte do sistema, com a imagem vinda do registry:', '',
    '| Serviço | Imagem | Porta |', '|---|---|---|');
  for (const s of svcs) p(`| ${s.nome} | \`${reg}/${slug || '<produto>'}-${s.nome}:latest\` | ${s.porta ?? '—'} |`);
  p('', '5. Em cada serviço, abra **Environment** (variáveis de ambiente) e cole as variáveis do **backend** (tabela abaixo) no serviço de backend. **Cole só estas; não copie o arquivo `dev.env` inteiro** (ele é só para teste).',
    '6. Em cada serviço, procure o **Deploy Webhook** (endereço de deploy), copie e cadastre no GitHub com o `gh secret set EASYPANEL_WEBHOOK_...` do passo 4.',
    '7. Em **Domains**, aponte o seu domínio para cada serviço (o do sistema, e o do admin se houver) e ative o **HTTPS**.', '');
  p('### Variáveis do backend que você tem de preencher', '',
    '**Todas as chaves e senhas** da tabela do passo 2 são obrigatórias em produção. Além delas, ajuste os endereços abaixo para o seu servidor (no `backend/dev.env.example` estão os valores de teste):', '');
  for (const n of enderecos) p(`- \`${n}\``);
  if (!enderecos.length) p('- _(nenhum endereço a ajustar)_');
  p('', 'As demais variáveis do `dev.env.example` já trazem um valor padrão seguro; **só mude se souber o motivo**.', '');
  if (extras.frontend?.length || extras.admin?.length) {
    p('### Variáveis do frontend e do admin', '', 'No serviço de cada um, preencha o que está no `.env.example` da pasta com o endereço **real** da sua API (nunca `localhost`):', '');
    if (extras.frontend?.length) p('- **frontend:** ' + extras.frontend.map((n) => `\`${n}\``).join(', '));
    if (extras.admin?.length) p('- **admin:** ' + extras.admin.map((n) => `\`${n}\``).join(', '));
    p('');
  }
  if (precisaRsa) p('Depois de colar as variáveis do JWT, **apague** os arquivos `jwt-private.pem` e `jwt-public.pem` (se criou) da sua máquina.', '');

  p('## Passo 6 — Publicar e conferir', '',
    '1. Envie o código para a branch de publicação (`git push`). O GitHub monta as imagens e avisa o EasyPanel, que sobe os serviços.',
    '2. Abra o endereço do sistema. Deve aparecer a tela de login.',
    '3. Entre com o e-mail do primeiro administrador e a senha inicial; o sistema pede para **trocar a senha**. Troque.',
    '4. Ative o **2FA** (aplicativo autenticador) na sua conta.',
    '5. Confira se chega e-mail (por exemplo, "esqueci minha senha"). Se não chegar, revise as variáveis de SMTP (passo 2.3).',
    '6. Faça um **backup** do banco e guarde (veja IMPORTANTE).', '');

  p('## IMPORTANTE — O que acontece se você não seguir o passo a passo', '',
    '**Leia esta parte inteira antes de publicar.**', '',
    '1. **Nunca use os valores do `dev.env` (ou do boilerplate de teste) em produção.** Eles existem para você testar na sua máquina e **não protegem nada**: no caso do boilerplate, as chaves de teste são **públicas** (qualquer pessoa pode ler no repositório). Quem conhece a chave consegue ler dados cifrados e forjar logins.',
    '2. **Se você copiar o `dev.env` inteiro para o EasyPanel**, o sistema sobe e funciona, e parece tudo certo. **É o pior caso:** ele só vai falhar quando alguém atacar. Não existe nenhum alarme que avise.',
    '3. **Se esquecer de preencher uma chave** e o sistema usar o valor padrão de teste, vale o item 1: o sistema funciona, mas sem segurança.',
    '4. **Se você perder a chave de criptografia**, os dados cifrados (dados pessoais, segredos do 2FA) **ficam ilegíveis para sempre**. Não existe "recuperar". Por isso o cofre de senhas é obrigatório.',
    '5. **Se você trocar a chave depois de já ter dados**, acontece o mesmo: tudo o que foi gravado com a chave antiga deixa de abrir. Não troque a chave "no lugar". Trocar exige um procedimento próprio (migração dos dados); peça ajuda antes.',
    '6. **Se mandar chave, senha ou token por e-mail, WhatsApp ou chat**, ou colar em um arquivo do projeto, considere-os **vazados**: gere novos e troque.',
    '7. **Se o token do ghcr expirar**, a publicação para de funcionar (a imagem não é baixada). Anote a validade no cofre e renove antes.',
    '8. **Se não fizer backup**, uma falha no servidor pode apagar tudo. Faça backup do banco **e** guarde as chaves do passo 3 junto: um backup sem as chaves não abre os dados cifrados.',
    '9. **Se não trocar a senha inicial do administrador** e não ativar o 2FA, qualquer pessoa que descubra a senha entra como administrador.', '',
    '**Em dúvida, pare e pergunte.**', '');
  return L.join('\n');
}

function lerSeExiste(p) { return existsSync(p) ? readFileSync(p, 'utf8') : null; }
function nomesDoEnv(p) { const t = lerSeExiste(p); return t ? lerVariaveis(t).map((v) => v.nome) : []; }

export function gerarParaPasta(dir, { nome, slug, boilerplate = false } = {}) {
  const raiz = resolve(dir);
  const envPath = ['backend/dev.env.example', 'dev.env.example'].map((r) => join(raiz, r)).find(existsSync);
  if (!envPath) throw new Error(`nao achei backend/dev.env.example em ${raiz}`);
  const produto = lerSeExiste(join(raiz, 'produto.json'));
  const pj = produto ? JSON.parse(produto) : {};
  const nomeFinal = nome ?? pj.nome ?? 'o sistema';
  return gerarDoc({
    nome: nomeFinal, slug: slug ?? pj.slug, registry: pj.registry, servicos: pj.servicos,
    backendEnvExample: readFileSync(envPath, 'utf8'),
    extras: { boilerplate, frontend: nomesDoEnv(join(raiz, 'frontend/.env.example')), admin: nomesDoEnv(join(raiz, 'admin/.env.example')) },
  });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const a = process.argv.slice(2);
  const arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const dir = arg('--dir');
  if (!dir) { console.error('uso: doc-publicacao.mjs --dir <pasta> [--out docs/publicar-em-producao.md] [--nome "Nome"] [--slug slug]'); process.exit(2); }
  const out = resolve(dir, arg('--out') ?? 'docs/publicar-em-producao.md');
  const texto = gerarParaPasta(dir, { nome: arg('--nome'), slug: arg('--slug'), boilerplate: a.includes('--boilerplate') });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, texto.endsWith('\n') ? texto : texto + '\n');
  console.log('gerado: ' + out);
}
