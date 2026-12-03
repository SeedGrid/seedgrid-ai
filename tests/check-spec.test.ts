import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { parse } from 'yaml';

// P198.F3.T1: check de deriva entre spec e produto, com controle negativo (cada defeito plantado e reprovado).
const TK = resolve(process.cwd(), 'seedgridKB/SeedGrid/Toolkit');
const SCRIPTS = join(TK, 'skills/sg-validate-change/scripts');
const { checar } = (await import(pathToFileURL(join(SCRIPTS, 'check-spec.mjs')).href)) as {
  checar: (o: { raiz: string; formato?: boolean; fechamento?: boolean }) => { ok: boolean; problemas: string[]; avisos: string[]; verificado: string[]; naoVerificado: string[]; resumo: Record<string, number> };
};
const yamlLib = (await import(pathToFileURL(join(SCRIPTS, 'spec-yaml.mjs')).href)) as { lerYaml: (t: string) => unknown; escreverYaml: (o: unknown) => string; cabecalho: (t: string) => { yaml: string } | null };
const decisao = (await import(pathToFileURL(join(SCRIPTS, 'spec-decisao.mjs')).href)) as { registrar: (dir: string, o: Record<string, string | undefined>) => string };

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** Os blocos de exemplo da referencia (um arquivo cada), do jeito que o dono os leria. */
function exemplos(): Record<string, string> {
  const t = readFileSync(join(TK, 'references/spec-de-dominio.md'), 'utf8').replace(/\r\n/g, '\n');
  const out: Record<string, string> = {};
  for (const m of t.matchAll(/\*\*docs\/ai\/spec\/([^*]+)\*\*\s*\n\s*```yaml\n([\s\S]*?)\n```/g)) out[m[1]!] = `${m[2]}\n`;
  return out;
}

const CLASSES: Record<string, string> = {
  'backend/src/main/java/br/com/x/entities/Autor.java': 'package br.com.x.entities;\n/** Javadoc que cita @Entity nao conta */\n@Entity\n@Table(name = "autor")\npublic class Autor extends BaseEntity { }\n',
};
const TESTE = 'backend/src/test/java/br/com/x/AutorAceiteIT.java';
const testeCom = (ids: string[]) => `package br.com.x;\nclass AutorAceiteIT {\n${ids.map((i) => `  // sg-spec: ${i}\n  @Test void t_${i.replace(/-/g, '_')}() {}\n`).join('')}}\n`;
const CRITERIOS_IMPL = ['AUTOR-R1-C1', 'AUTOR-R2-C1', 'AUTOR-R2-C2', 'GERAR-CODIGO-ATIVACAO-R1-C1', 'GERAR-CODIGO-ATIVACAO-R2-C1', 'GERAR-CODIGO-ATIVACAO-R3-C1'];

type Arvore = Record<string, string>;
function produto(extra: Arvore = {}, mutar?: (a: Arvore) => void): string {
  const raiz = mkdtempSync(join(tmpdir(), 'sg-spec-'));
  dirs.push(raiz);
  const a: Arvore = {};
  for (const [n, t] of Object.entries(exemplos())) a[`docs/ai/spec/${n}`] = t;
  Object.assign(a, CLASSES, { [TESTE]: testeCom(CRITERIOS_IMPL) }, extra);
  mutar?.(a);
  for (const [rel, txt] of Object.entries(a)) {
    if (txt === null) continue;
    const p = join(raiz, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, txt);
  }
  return raiz;
}
const trocar = (a: Arvore, arq: string, de: string | RegExp, para: string) => {
  const antes = a[arq]!;
  const depois = antes.replace(de, para);
  assert.notEqual(depois, antes, `o defeito plantado nao mudou nada em ${arq}`);
  a[arq] = depois;
};
const SPEC = (n: string) => `docs/ai/spec/${n}`;

test('os exemplos da referencia sao a spec de um produto coerente: 0 problema no formato e na deriva', () => {
  const ex = exemplos();
  assert.deepEqual(Object.keys(ex).sort(), ['decisoes.md', 'entidade-autor.md', 'entidade-livro.md', 'fluxo-gerar-codigo-ativacao.md']);
  const r = checar({ raiz: produto(), formato: true });
  assert.deepEqual(r.problemas, []);
  assert.equal(r.resumo.entidades, 2);
  assert.equal(r.resumo.fluxos, 1);
  assert.equal(r.resumo.criterios, 7);
  const c = checar({ raiz: produto() });
  assert.deepEqual(c.problemas, []);
  assert.ok(c.naoVerificado.some((x) => /exercita o dado\/quando\/entao/.test(x)), 'o que nao e provado precisa sair como "nao verificado"');
});

test('o leitor de YAML da o mesmo resultado que o pacote yaml nos exemplos, e a escrita volta igual', () => {
  for (const [nome, txt] of Object.entries(exemplos())) {
    const cab = yamlLib.cabecalho(txt)!;
    const meu = yamlLib.lerYaml(cab.yaml);
    assert.deepEqual(meu, parse(cab.yaml), `leitura diferente em ${nome}`);
    const volta = yamlLib.escreverYaml(meu);
    assert.deepEqual(parse(volta), meu, `escrita nao volta igual em ${nome}`);
    assert.deepEqual(yamlLib.lerYaml(volta), meu, `releitura da escrita diferente em ${nome}`);
  }
});

test('o leitor recusa o que o YAML real tambem recusa ou le diferente', () => {
  assert.throws(() => yamlLib.lerYaml('a: texto com: dois pontos'), /aspas/);
  assert.throws(() => yamlLib.lerYaml('a: [x'), /lista curta/);
  assert.throws(() => yamlLib.lerYaml('a: 1\na: 2'), /repetida/);
  assert.throws(() => yamlLib.lerYaml('a:\n\tb: 1'), /tabula/);
  assert.deepEqual(yamlLib.lerYaml('a: 2026-12-02\nb: "x: y"\nc: []\nd: [A, "b c"]'), { a: '2026-12-02', b: 'x: y', c: [], d: ['A', 'b c'] });
});

// ---- controle negativo: cada defeito plantado tem de ser reprovado com a mensagem certa ----
type Caso = { nome: string; mutar: (a: Arvore) => void; esperado: RegExp; formato?: boolean; fechamento?: boolean };
const casos: Caso[] = [
  { nome: 'regra sem criterio', esperado: /regra sem criterio de aceite/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), /    criterios:\n      - id: AUTOR-R1-C1[\s\S]*?erro: AUTOR_EMAIL_DUPLICADO\n/, '    criterios: []\n') },
  { nome: 'criterio sem "entao"', esperado: /AUTOR-R2-C2.*campo faltando: entao/s, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), '        entao: "o autor é excluído"\n', '') },
  { nome: 'criterio com valor vago em branco', esperado: /dado obrigatorio/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'dado: "o autor Bruno não tem livros"', 'dado: ""') },
  { nome: 'campo inventado na entidade', esperado: /campo inventado: cor/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'classe: Autor\n', 'classe: Autor\ncor: azul\n') },
  { nome: 'campo faltando na entidade (classe)', esperado: /campo faltando: classe/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'classe: Autor\n', '') },
  { nome: 'status invalido', esperado: /status deve ser um de/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-livro.md'), 'status: aprovada', 'status: pronta') },
  { nome: 'referencia para entidade inexistente', esperado: /ref aponta para entidade inexistente: editora/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-livro.md'), 'ref: autor', 'ref: editora') },
  { nome: 'regra sem decisao', esperado: /LIVRO-R1.*decisao obrigatoria/s, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-livro.md'), '    decisao: D-0006\n', '') },
  { nome: 'decisao inexistente', esperado: /decisao inexistente: D-0099/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-livro.md'), 'decisao: D-0006', 'decisao: D-0099') },
  { nome: 'afetado que nao existe na spec', esperado: /afetado inexistente na spec: LIVRO-R9/, formato: true,
    mutar: (a) => trocar(a, SPEC('decisoes.md'), 'afetados: [LIVRO-R1]', 'afetados: [LIVRO-R9]') },
  { nome: 'decisao fechada sem resposta', esperado: /fechada exige resposta/, formato: true,
    mutar: (a) => trocar(a, SPEC('decisoes.md'), '    resposta: "Exatamente 13 dígitos numéricos."\n', '') },
  { nome: 'id de regra repetido', esperado: /id de regra repetido/, formato: true,
    mutar: (a) => { const t = a[SPEC('entidade-livro.md')]!; const bloco = /  - id: LIVRO-R1[\s\S]*?erro: LIVRO_ISBN_INVALIDO\n/.exec(t)![0]; a[SPEC('entidade-livro.md')] = t.replace(bloco, bloco + bloco); } },
  { nome: 'permissao da tela nao declarada', esperado: /permissao nao declarada: AUTOR_LISTAR/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'permissao: AUTOR_READ\n    campos', 'permissao: AUTOR_LISTAR\n    campos') },
  { nome: 'campo de tela que nao existe na entidade', esperado: /campo "telefone" nao existe na entidade autor/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'campos: [nome, email]', 'campos: [nome, telefone]') },
  { nome: 'YAML com dois-pontos sem aspas', esperado: /YAML invalido.*aspas/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'descricao: "Pessoa que escreve livros do acervo."', 'descricao: Pessoa: que escreve') },
  { nome: 'arquivo desconhecido na pasta da spec', esperado: /arquivo desconhecido/, formato: true,
    mutar: (a) => { a[SPEC('anotacoes.md')] = '# solto\n'; } },
  { nome: 'falta o registro de decisoes', esperado: /falta o registro de decisoes/, formato: true,
    mutar: (a) => { delete a[SPEC('decisoes.md')]; } },
  { nome: 'perfis vazio', esperado: /perfis .* so vale em permissao do dominio/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-autor.md'), 'codigo: AUTOR_READ\n', 'codigo: AUTOR_READ\n    perfis: []\n') },
  { nome: 'erro do campo fora do padrao de codigo', esperado: /erro deve ser um codigo MAIUSCULO_COM_UNDERLINE/, formato: true,
    mutar: (a) => trocar(a, SPEC('entidade-livro.md'), '    minimo: 1\n', '    minimo: 1\n    erro: pagina-invalida\n') },
  // deriva com o codigo
  { nome: 'entidade so no codigo', esperado: /entidade Editora esta no codigo e nao tem arquivo/,
    mutar: (a) => { a['backend/src/main/java/br/com/x/entities/Editora.java'] = '@Entity\npublic class Editora { }\n'; } },
  { nome: 'entidade implementada so na spec', esperado: /classe @Entity Autor nao existe no backend/,
    mutar: (a) => { delete a['backend/src/main/java/br/com/x/entities/Autor.java']; a['backend/src/main/java/br/com/x/Ola.java'] = 'class Ola {}\n'; } },
  { nome: 'criterio sem teste', esperado: /criterio AUTOR-R2-C2.*nenhum teste/,
    mutar: (a) => { a[TESTE] = testeCom(CRITERIOS_IMPL.filter((c) => c !== 'AUTOR-R2-C2')); } },
  { nome: 'teste que cita criterio inexistente', esperado: /o teste cita o criterio AUTOR-R7-C1, que nao existe na spec/,
    mutar: (a) => { a[TESTE] = testeCom([...CRITERIOS_IMPL, 'AUTOR-R7-C1']); } },
  { nome: 'tela implementada sem pagina no front', esperado: /tela autor-lista.*nao ha pagina para \/autores/,
    mutar: (a) => { a['frontend/app/page.tsx'] = 'export default function P() { return null }\n'; } },
  // fechamento
  { nome: 'duvida aberta reprova no fechamento', fechamento: true, esperado: /duvida aberta \(sem resposta\)/,
    mutar: (a) => trocar(a, SPEC('decisoes.md'), '  - id: D-0006', '  - id: D-0007\n    data: 2026-12-03\n    origem: dono\n    tipo: regra\n    status: aberta\n    pergunta: "Livro pode ter dois autores?"\n  - id: D-0006') },
];
for (const c of casos) {
  test(`controle negativo: ${c.nome}`, () => {
    const raiz = produto({}, c.mutar);
    const r = checar({ raiz, formato: c.formato ?? false, fechamento: c.fechamento ?? false });
    assert.equal(r.ok, false, `o defeito "${c.nome}" nao foi reprovado`);
    assert.match(r.problemas.join('\n'), c.esperado);
  });
}

test('perfis na permissao e erro no campo (conclusoes do refazer as cegas) sao aceitos', () => {
  const raiz = produto({}, (a) => {
    trocar(a, SPEC('entidade-autor.md'), 'codigo: AUTOR_READ\n', 'codigo: AUTOR_READ\n    perfis: [ADMIN, BIBLIOTECARIO]\n');
    trocar(a, SPEC('entidade-livro.md'), '    minimo: 1\n', '    minimo: 1\n    erro: LIVRO_PAGINAS_INVALIDAS\n');
  });
  const r = checar({ raiz, formato: true, fechamento: false });
  assert.deepEqual(r.problemas, []);
});

test('a duvida aberta so reprova no fechamento; antes disso e aviso', () => {
  const mutar = (a: Arvore) => trocar(a, SPEC('decisoes.md'), '  - id: D-0006', '  - id: D-0007\n    data: 2026-12-03\n    origem: dono\n    tipo: regra\n    status: aberta\n    pergunta: "Livro pode ter dois autores?"\n  - id: D-0006');
  const raiz = produto({}, mutar);
  const r = checar({ raiz });
  assert.deepEqual(r.problemas, []);
  assert.ok(r.avisos.some((x) => /duvida aberta/.test(x)));
});

test('a pagina da tela no front satisfaz a verificacao da tela', () => {
  const raiz = produto({ 'frontend/app/autores/page.tsx': 'export default function P() { return null }\n' });
  assert.deepEqual(checar({ raiz }).problemas, []);
});

test('a CLI sai com 1 e lista os problemas; com a spec certa sai com 0', () => {
  const ruim = produto({}, (a) => { a[TESTE] = testeCom(CRITERIOS_IMPL.slice(1)); });
  const r = spawnSync(process.execPath, [join(SCRIPTS, 'check-spec.mjs'), '--raiz', ruim], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /1 problema\(s\)/);
  assert.match(r.stderr, /AUTOR-R1-C1/);
  const bom = spawnSync(process.execPath, [join(SCRIPTS, 'check-spec.mjs'), '--raiz', produto()], { encoding: 'utf8' });
  assert.equal(bom.status, 0, bom.stderr);
  assert.match(bom.stdout, /check-spec: 0 problema\(s\)/);
});

test('spec-decisao cria, fecha, revisa e substitui, e o check continua aceitando', () => {
  const raiz = produto();
  const dir = join(raiz, 'docs/ai/spec');
  const id = decisao.registrar(dir, { origem: 'ia', tipo: 'mensagem', pergunta: "Qual a mensagem do 404?", resposta: 'Nao encontrado.', afeta: 'livro', data: '2026-12-03' });
  assert.equal(id, 'D-0007');
  const aberta = decisao.registrar(dir, { origem: 'dono', tipo: 'regra', pergunta: 'Livro tem edicao?', data: '2026-12-03' });
  assert.equal(aberta, 'D-0008');
  assert.throws(() => decisao.registrar(dir, { fechar: aberta, resposta: 'Sim' }), /exige --afeta/);
  decisao.registrar(dir, { fechar: aberta, resposta: 'Sim, numero da edicao.', afeta: 'livro' });
  decisao.registrar(dir, { revisar: id });
  const nova = decisao.registrar(dir, { substituir: 'D-0002', origem: 'dono', tipo: 'validacao', pergunta: 'Validade do codigo?', resposta: '30 minutos.', afeta: 'GERAR-CODIGO-ATIVACAO-R3', data: '2026-12-03' });
  assert.equal(nova, 'D-0009');
  const d = parse(yamlLib.cabecalho(readFileSync(join(dir, 'decisoes.md'), 'utf8'))!.yaml) as { decisoes: Array<Record<string, unknown>> };
  const por = (x: string) => d.decisoes.find((y) => y.id === x)!;
  assert.equal(por('D-0002').status, 'substituida');
  assert.equal(por('D-0002')['substituida-por'], 'D-0009');
  assert.equal(por('D-0007').revisada, true);
  assert.equal(por('D-0008').status, 'fechada');
  assert.deepEqual(checar({ raiz, fechamento: true }).problemas, []);
  assert.ok(existsSync(join(dir, 'decisoes.md')));
});

// P198.F4.T5: a spec do front fixa rotulos, estados e mensagens da tela; cada defeito plantado e reprovado.
test('front: rotulos, estados e mensagens aceitos no exemplo e reprovados quando mal formados', () => {
  const ok = checar({ raiz: produto(), formato: true });
  assert.deepEqual(ok.problemas, [], 'o exemplo da referencia (com rotulos, estados e mensagens) esta correto');
  const defeitos: Array<[string, string | RegExp, string, RegExp]> = [
    ['rotulo de campo que a tela nao tem', '      email: "E-mail"', '      telefone: "Telefone"', /rotulos > telefone: nao e um dos campos da tela/],
    ['estado desconhecido', '      vazio: "Nenhum autor cadastrado"', '      parado: "Nenhum autor cadastrado"', /estados > parado: estado invalido/],
    ['mensagem com chave invalida', '      excluir-confirmacao: "Excluir este autor?"', '      Excluir-Confirmacao: "Excluir este autor?"', /mensagens > Excluir-Confirmacao: a chave deve ser/],
    ['texto vazio no rotulo', '      email: "E-mail"', '      email: ""', /rotulos > email: o texto deve ser uma string nao vazia/],
  ];
  for (const [nome, de, para, esperado] of defeitos) {
    const r = checar({ raiz: produto({}, (a) => trocar(a, SPEC('entidade-autor.md'), de, para)), formato: true });
    assert.ok(r.problemas.some((p) => esperado.test(p)), `${nome}: esperava ${esperado}, veio ${JSON.stringify(r.problemas)}`);
  }
  const mapa = checar({ raiz: produto({}, (a) => trocar(a, SPEC('entidade-autor.md'), 'estados:\n      vazio: "Nenhum autor cadastrado"', 'estados: [vazio]')), formato: true });
  assert.ok(mapa.problemas.some((p) => /estados deve ser um mapa/.test(p)), JSON.stringify(mapa.problemas));
});
