// Estrutura da spec de dominio do produto (docs/ai/spec/): README com as convencoes do contrato e decisoes.md com a
// entrevista inicial (origem: dono). Formato: .ai/references/spec-de-dominio.md. Sem dependencias externas.
// decisoes.md fica FORA do manifesto do scaffold (e um registro vivo: o dono e a IA acrescentam decisoes), e a
// reconfiguracao o mantem coerente com sincronizarDecisoes (a decisao antiga vira "substituida", nunca e apagada).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARQ_DECISOES = 'docs/ai/spec/decisoes.md';
export const ARQ_README_SPEC = 'docs/ai/spec/README.md';

async function yaml() {
  const f = join(AQUI, '..', '..', 'sg-validate-change', 'scripts', 'spec-yaml.mjs');
  if (!existsSync(f)) return null;
  return import(pathToFileURL(f).href);
}

/** contentVersion do toolkit instalado na pasta do produto (.ai/toolkit-lock.json), ou "0.0.0" se nao houver. */
export function aidlcDe(destino) {
  try { return JSON.parse(readFileSync(join(destino, '.ai', 'toolkit-lock.json'), 'utf8')).contentVersion || '0.0.0'; } catch { return '0.0.0'; }
}

export const respostaTexto = (v) => {
  if (v === undefined || v === null || v === '') return '(sem resposta)';
  if (Array.isArray(v)) return v.length ? v.map(String).join(', ') : 'nenhuma';
  return String(v);
};

const camel = (id) => id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
export const idEntrevista = (p) => `E-${camel(p.id)}`;
export const chavesDe = (p) => (p.campos ? p.campos.map((c) => c.id) : p.chave ? [p.chave] : []);

/** Uma linha por pergunta da matriz que tem alguma chave nas respostas. */
export function entrevista(matriz, respostas) {
  const out = [];
  for (const p of matriz.perguntas) {
    const chaves = chavesDe(p).filter((k) => k in respostas);
    if (!chaves.length) continue;
    const resposta = chaves.length === 1 ? respostaTexto(respostas[chaves[0]]) : chaves.map((k) => `${k}: ${respostaTexto(respostas[k])}`).join('; ');
    out.push({ p, chaves, resposta });
  }
  return out;
}

export function readmeSpec() {
  return `# Spec de dominio

Esta pasta e a memoria do dominio do produto: entidades, fluxos, regras (cada uma com criterio de aceite dado/quando/entao), telas, permissoes e o registro de decisoes. So o dominio: da extension (security, billing, audit...) a spec cita o nome e nao descreve o que ela faz.

Formato: \`.ai/references/spec-de-dominio.md\`. Processo: \`.ai/rules/spec-de-dominio.md\` (spec antes do codigo; duvida so fecha com a resposta registrada; decisao da IA tambem se registra; deriva conferida ao fechar a feature).

Arquivos: \`entidade-<id>.md\`, \`fluxo-<id>.md\` e \`decisoes.md\`. Modelos: \`.ai/templates/spec-entidade.md\` e \`.ai/templates/spec-fluxo.md\`.

Conferir: \`node .ai/skills/sg-validate-change/scripts/check-spec.mjs --formato\` (so a spec) e \`--fechamento\` (spec contra o codigo).

## Convencoes do contrato (valem para toda entidade, salvo regra em contrario na propria spec)

- Os nomes dos campos na API sao os da entidade. Cada entidade e identificada por \`publicId\` (texto), gerado pelo produto; o identificador interno nunca sai.
- Campo \`referencia\`: na entrada e na saida vai como \`<campo>PublicId\` (por exemplo \`autorPublicId\`).
- \`listar\` (GET na base): 200 com uma **pagina** \`{ items, total, page, size }\`, na ordem de \`api.ordenacao\` (sem ela, na ordem de criacao). Os parametros (\`page\`, \`size\`, \`sortField\`, \`sortOrder\`, \`q\`, \`<campo>PublicId\`) sao os da skill \`sg-crud-back\`. Em cada item, campo \`referencia\` sai como \`<campo>PublicId\` **e** \`<campo>Descricao\` (o nome da entidade referida), para a tela mostrar sem outra chamada. \`obter\` (GET na base/{publicId}): 200, ou 404 com o erro \`NAO_ENCONTRADO\`.
- \`criar\` (POST na base): 201 com o objeto criado. \`atualizar\` (PUT na base/{publicId}): 200 com o objeto. \`excluir\` (DELETE na base/{publicId}): 204.
- Campo \`somente-leitura\`: o valor enviado pelo cliente e ignorado.
- Erro de regra: o corpo JSON tem \`code\` (o \`erro\` do criterio) e \`message\` (texto para pessoas).
- Sem login: 401. Login sem a permissao da operacao: 403. As permissoes de uma entidade sao \`<ENTIDADE>_READ\`, \`_CREATE\`, \`_UPDATE\` e \`_DELETE\` (listar e obter pedem READ), salvo a spec dizer outra coisa.
- Texto: espacos nas pontas sao removidos antes de validar e gravar.
`;
}

/** Texto de decisoes.md com a entrevista inicial. */
export async function decisoesInicial({ matriz, respostas, data, aidlc }) {
  const y = await yaml();
  if (!y) return null;
  const decisoes = entrevista(matriz, respostas).map(({ p, chaves, resposta }) => ({
    id: idEntrevista(p), data, origem: 'dono', tipo: 'escolha-scaffold', status: 'fechada', pergunta: p.pergunta, resposta, afetados: chaves.map((k) => `respostas:${k}`),
  }));
  return `---\n${y.escreverYaml({ tipo: 'decisoes', aidlc, decisoes })}\n---\n\nRegistro das decisoes do produto. As \`E-...\` sao as respostas da entrevista inicial do sg-new-product (camada 1, \`docs/ai/plans/respostas-produto.json\`); as \`D-...\` vem depois, em ordem. Crie com \`.ai/skills/sg-validate-change/scripts/spec-decisao.mjs\`; nao apague uma decisao: marque-a substituida e crie outra.\n`;
}

/** Grava README e decisoes.md. Devolve os caminhos criados. */
export async function criarSpec({ destino, matriz, respostas, data }) {
  const criados = [];
  const dir = join(destino, 'docs/ai/spec');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'README.md'), readmeSpec());
  criados.push(ARQ_README_SPEC);
  const txt = await decisoesInicial({ matriz, respostas, data, aidlc: aidlcDe(destino) });
  if (txt) { writeFileSync(join(destino, ARQ_DECISOES), txt); criados.push(ARQ_DECISOES); }
  return criados;
}

/**
 * Reconfiguracao: a spec acompanha a mudanca de resposta. Para cada pergunta cuja resposta mudou, a decisao E-... vigente
 * vira "substituida" e nasce uma D-nnnn (origem dono, escolha-scaffold). Sem decisoes.md, cria o arquivo com as respostas novas.
 */
export async function sincronizarDecisoes({ destino, matriz, antigas, novas, data }) {
  const y = await yaml();
  if (!y) return { ok: false, motivo: 'sg-validate-change ausente' };
  const arq = join(destino, ARQ_DECISOES);
  if (!existsSync(arq)) {
    mkdirSync(dirname(arq), { recursive: true });
    const txt = await decisoesInicial({ matriz, respostas: novas, data, aidlc: aidlcDe(destino) });
    writeFileSync(arq, txt);
    return { ok: true, criado: true, trocadas: [] };
  }
  const bruto = readFileSync(arq, 'utf8');
  const eol = bruto.includes('\r\n') ? '\r\n' : '\n';
  const cab = y.cabecalho(bruto);
  if (!cab) return { ok: false, motivo: 'decisoes.md sem cabecalho' };
  const d = y.lerYaml(cab.yaml);
  d.decisoes = Array.isArray(d.decisoes) ? d.decisoes : [];
  const A = new Map(entrevista(matriz, antigas).map((x) => [x.p.id, x]));
  const N = new Map(entrevista(matriz, novas).map((x) => [x.p.id, x]));
  const numeros = d.decisoes.map((x) => /^D-(\d{4})$/.exec(String(x.id))).filter(Boolean).map((m) => Number(m[1]));
  let proximo = Math.max(0, ...numeros);
  const trocadas = [];
  for (const p of matriz.perguntas) {
    const a = A.get(p.id);
    const n = N.get(p.id);
    if ((a?.resposta ?? null) === (n?.resposta ?? null)) continue;
    const chaves = (n ?? a).chaves;
    const idNovo = `D-${String(++proximo).padStart(4, '0')}`;
    // a decisao vigente desta pergunta (E-... ou a ultima D- que a substituiu) passa a substituida
    const vigente = d.decisoes.find((x) => x.status === 'fechada' && Array.isArray(x.afetados) && chaves.some((k) => x.afetados.includes(`respostas:${k}`)) && x.tipo === 'escolha-scaffold');
    if (vigente) { vigente.status = 'substituida'; vigente['substituida-por'] = idNovo; }
    d.decisoes.push({ id: idNovo, data, origem: 'dono', tipo: 'escolha-scaffold', status: 'fechada', pergunta: `Trocar a resposta: ${p.pergunta}`, resposta: n ? n.resposta : '(sem resposta)', afetados: chaves.map((k) => `respostas:${k}`) });
    trocadas.push({ pergunta: p.id, de: a?.resposta ?? null, para: n?.resposta ?? null, id: idNovo });
  }
  if (trocadas.length) {
    const yamlTxt = y.escreverYaml(d).split('\n').join(eol);
    writeFileSync(arq, `---${eol}${yamlTxt}${eol}---${eol}${bruto.slice(cab.inicioCorpo)}`, 'utf8');
  }
  return { ok: true, criado: false, trocadas };
}
