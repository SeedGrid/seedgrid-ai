#!/usr/bin/env node
// Confere a spec de dominio do produto (docs/ai/spec/) e a deriva entre a spec e o codigo. Formato: references/spec-de-dominio.md.
// Uso: node check-spec.mjs [--raiz <pasta do produto>] [--dir <pasta da spec>] [--formato] [--fechamento] [--json]
//   --formato     so o formato e as ligacoes dentro da spec (nao olha o codigo): use ao escrever a spec, antes do codigo
//   --fechamento  alem do padrao, reprova decisao aberta e regra ou tela apoiada em decisao aberta (fechamento de feature)
//   --json        saida em JSON
// Saida: 0 sem problema, 1 com problemas (lista), 2 uso errado. O que nao da para provar sai como "nao verificado".
// Sem dependencias.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabecalho, lerYaml } from './spec-yaml.mjs';

const ID = /^[a-z][a-z0-9-]*$/;
const COD = /^[A-Z][A-Z0-9_]*$/;
const ID_DECISAO = /^(D-\d{4}|E-[A-Za-z0-9]+)$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const TIPOS_CAMPO = ['texto', 'inteiro', 'decimal', 'booleano', 'data', 'data-hora', 'enum', 'referencia'];
const OPERACOES = ['listar', 'obter', 'criar', 'atualizar', 'excluir'];
const STATUS = ['rascunho', 'aprovada', 'implementada'];
const TIPOS_TELA = ['lista', 'formulario', 'detalhe', 'painel'];
const ESTADOS_TELA = ['vazio', 'carregando', 'erro', 'sem-permissao']; // P198.F4.T5: estados da tela que a spec pode fixar
const METODOS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const TIPOS_DECISAO = ['escolha-scaffold', 'regra', 'correcao', 'mudanca-de-tela', 'validacao', 'mensagem', 'ordenacao', 'outro'];
const STATUS_DECISAO = ['aberta', 'fechada', 'substituida'];
const IGNORAR = new Set(['node_modules', 'target', '.git', '.next', 'dist', 'build', 'build-test', '.ai', '.seedgrid', 'out', 'coverage']);

const ehObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ehTexto = (v) => typeof v === 'string' && v.trim() !== '';
const soTextos = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '');

function* arquivos(dir) {
  for (const n of readdirSync(dir)) {
    if (IGNORAR.has(n)) continue;
    const p = join(dir, n);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) yield* arquivos(p);
    else yield p;
  }
}
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');

export function checar({ raiz = '.', dir, formato = false, fechamento = false } = {}) {
  raiz = resolve(raiz);
  dir = resolve(dir ?? join(raiz, 'docs', 'ai', 'spec'));
  const problemas = [];
  const avisos = [];
  const verificado = [];
  const naoVerificado = [];
  const P = (arq, caminho, msg) => problemas.push(`${arq}${caminho ? ` > ${caminho}` : ''}: ${msg}`);
  const A = (arq, caminho, msg) => avisos.push(`${arq}${caminho ? ` > ${caminho}` : ''}: ${msg}`);

  // P198.F4.T4: produto que respondeu "nao" a "mantem spec viva?" (.seedgrid/spec.json com viva:false) nao tem nada a cobrar.
  try { if (JSON.parse(readFileSync(join(raiz, '.seedgrid', 'spec.json'), 'utf8')).viva === false) return { ok: true, problemas: [], avisos: ['spec desligada neste produto (.seedgrid/spec.json): nada a conferir'], verificado: [], naoVerificado: [], resumo: {} }; } catch { /* sem chave: spec viva (padrao) */ }
  if (!existsSync(dir)) {
    return { ok: false, problemas: [`pasta da spec nao existe: ${dir}`], avisos, verificado, naoVerificado, resumo: {} };
  }
  const nomes = readdirSync(dir).filter((n) => n.endsWith('.md')).sort();
  const docs = []; // { arq, tipo, d }
  for (const n of nomes) {
    if (n === 'README.md') continue;
    const m = /^(entidade|fluxo)-(.+)\.md$/.exec(n);
    if (n !== 'decisoes.md' && !m) { P(n, '', 'arquivo desconhecido na pasta da spec (esperado entidade-<id>.md, fluxo-<id>.md ou decisoes.md)'); continue; }
    const txt = readFileSync(join(dir, n), 'utf8');
    const cab = cabecalho(txt);
    if (!cab) { P(n, '', 'sem cabecalho YAML entre ---'); continue; }
    let d;
    try { d = lerYaml(cab.yaml); } catch (e) { P(n, '', `YAML invalido: ${e.message} (conta a partir da linha 2 do arquivo)`); continue; }
    if (!ehObj(d)) { P(n, '', 'cabecalho nao e um mapa'); continue; }
    docs.push({ arq: n, esperado: m ? { tipo: m[1], id: m[2] } : { tipo: 'decisoes' }, d });
  }
  if (!nomes.includes('decisoes.md')) P('decisoes.md', '', 'falta o registro de decisoes');

  const chaves = (arq, caminho, obj, obrig, opc = []) => {
    if (!ehObj(obj)) { P(arq, caminho, 'deveria ser um mapa'); return false; }
    for (const k of obrig) if (!(k in obj)) P(arq, caminho, `campo faltando: ${k}`);
    for (const k of Object.keys(obj)) if (!obrig.includes(k) && !opc.includes(k)) P(arq, caminho, `campo inventado: ${k}`);
    return true;
  };
  const lista = (arq, caminho, v, { vazia = false } = {}) => {
    if (!Array.isArray(v)) { P(arq, caminho, 'deveria ser uma lista'); return false; }
    if (!vazia && v.length === 0) { P(arq, caminho, 'a lista nao pode ser vazia'); return false; }
    return true;
  };

  // registros globais
  const ids = new Map(); // id (entidade, fluxo, tela) -> arq
  const entidades = new Map();
  const regras = new Map(); // id -> { arq, doc }
  const criterios = new Map(); // id -> arq
  const permissoes = new Map();
  const telas = new Map();
  const bases = new Map();
  const classes = new Map();
  const decisoes = new Map();
  const unico = (mapa, chave, arq, caminho, rotulo, valor = arq) => {
    if (mapa.has(chave)) P(arq, caminho, `${rotulo} repetido(a): ${chave} (ja em ${mapa.get(chave)?.arq ?? mapa.get(chave)})`);
    else mapa.set(chave, valor);
  };

  // ---- decisoes ----
  const dec = docs.find((x) => x.esperado.tipo === 'decisoes');
  if (dec) {
    const { arq, d } = dec;
    if (chaves(arq, '', d, ['tipo', 'aidlc', 'decisoes'])) {
      if (d.tipo !== 'decisoes') P(arq, 'tipo', 'deveria ser "decisoes"');
      if (!ehTexto(d.aidlc)) P(arq, 'aidlc', 'texto obrigatorio (contentVersion de .ai/toolkit-lock.json)');
      if (lista(arq, 'decisoes', d.decisoes, { vazia: true })) {
        d.decisoes.forEach((x, i) => {
          const c = `decisoes[${i}]${x && x.id ? ` (${x.id})` : ''}`;
          if (!chaves(arq, c, x, ['id', 'data', 'origem', 'tipo', 'status', 'pergunta'], ['resposta', 'afetados', 'revisada', 'substituida-por'])) return;
          if (!ID_DECISAO.test(String(x.id))) P(arq, c, 'id deve ser D-0001 (sequencial) ou E-<chave>');
          else unico(decisoes, x.id, arq, c, 'id de decisao', { arq, x });
          if (!DATA.test(String(x.data))) P(arq, c, 'data deve ser AAAA-MM-DD');
          if (!['dono', 'ia'].includes(x.origem)) P(arq, c, 'origem deve ser dono ou ia');
          if (!TIPOS_DECISAO.includes(x.tipo)) P(arq, c, `tipo invalido (${TIPOS_DECISAO.join(', ')})`);
          if (!STATUS_DECISAO.includes(x.status)) P(arq, c, `status invalido (${STATUS_DECISAO.join(', ')})`);
          if (!ehTexto(x.pergunta)) P(arq, c, 'pergunta obrigatoria');
          if (x.status === 'fechada' && !ehTexto(x.resposta)) P(arq, c, 'decisao fechada exige resposta');
          if (x.status !== 'aberta' && !(Array.isArray(x.afetados) && x.afetados.length)) P(arq, c, 'decisao fechada ou substituida exige afetados (ids da spec ou respostas:<chave>)');
          if (x.afetados !== undefined && !soTextos(x.afetados)) P(arq, c, 'afetados deve ser lista de textos');
          if (x.revisada !== undefined && x.origem !== 'ia') P(arq, c, 'revisada so vale para origem ia');
          if (x.origem === 'ia' && typeof x.revisada !== 'boolean') P(arq, c, 'decisao da IA exige revisada: true ou false');
          if (x.status === 'substituida' && !ehTexto(x['substituida-por'])) P(arq, c, 'decisao substituida exige substituida-por');
          if (x.status !== 'substituida' && x['substituida-por'] !== undefined) P(arq, c, 'substituida-por so vale com status substituida');
        });
      }
    }
  }

  // ---- permissoes (comum) ----
  const lerPermissoes = (arq, caminho, v) => {
    if (!lista(arq, caminho, v, { vazia: true })) return;
    v.forEach((p, i) => {
      const c = `${caminho}[${i}]`;
      if (!chaves(arq, c, p, ['codigo'], ['descricao', 'extension', 'perfis'])) return;
      if (!COD.test(String(p.codigo))) { P(arq, c, 'codigo deve ser MAIUSCULO_COM_UNDERLINE'); return; }
      if (p.perfis !== undefined && (p.descricao === undefined || !soTextos(p.perfis) || !p.perfis.length)) P(arq, c, 'perfis (lista de nomes de perfil) so vale em permissao do dominio, com descricao');
      const tem = ['descricao', 'extension'].filter((k) => p[k] !== undefined);
      if (tem.length !== 1) P(arq, c, 'informe exatamente um de descricao (permissao do dominio) ou extension (nome da extension que a define)');
      else if (!ehTexto(p[tem[0]])) P(arq, c, `${tem[0]} deve ser texto`);
      if (permissoes.has(p.codigo)) {
        if (p.extension === undefined || permissoes.get(p.codigo).extension === undefined) P(arq, c, `permissao repetida: ${p.codigo} (ja em ${permissoes.get(p.codigo).arq})`);
      } else permissoes.set(p.codigo, { arq, extension: p.extension });
    });
  };

  // ---- regras (comum) ----
  const lerRegras = (arq, caminho, v, prefixo) => {
    if (!lista(arq, caminho, v, { vazia: true })) return;
    v.forEach((r, i) => {
      const c = `${caminho}[${i}]${r && r.id ? ` (${r.id})` : ''}`;
      if (!chaves(arq, c, r, ['id', 'descricao', 'decisao', 'criterios'])) return;
      if (!/^[A-Z][A-Z0-9-]*-R[0-9]+$/.test(String(r.id))) P(arq, c, 'id da regra deve ser <ID-EM-MAIUSCULAS>-R<n>');
      else {
        if (!String(r.id).startsWith(`${prefixo}-R`)) P(arq, c, `id da regra deve comecar por ${prefixo}-R`);
        unico(regras, r.id, arq, c, 'id de regra', { arq, decisao: r.decisao });
      }
      if (!ehTexto(r.descricao)) P(arq, c, 'descricao obrigatoria');
      if (!ehTexto(r.decisao)) P(arq, c, 'decisao obrigatoria (o que nao tem decisao nao foi pedido)');
      if (!lista(arq, `${c} > criterios`, r.criterios)) {
        if (Array.isArray(r.criterios) && r.criterios.length === 0) P(arq, c, 'regra sem criterio de aceite');
        return;
      }
      r.criterios.forEach((k, j) => {
        const cc = `${c} > criterios[${j}]${k && k.id ? ` (${k.id})` : ''}`;
        if (!chaves(arq, cc, k, ['id', 'dado', 'quando', 'entao'], ['http', 'erro'])) return;
        if (!new RegExp(`^${String(r.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-C[0-9]+$`).test(String(k.id))) P(arq, cc, `id do criterio deve ser ${r.id}-C<n>`);
        else unico(criterios, k.id, arq, cc, 'id de criterio');
        for (const campo of ['dado', 'quando', 'entao']) if (!ehTexto(k[campo])) P(arq, cc, `${campo} obrigatorio (texto concreto)`);
        if (k.http !== undefined && !(Number.isInteger(k.http) && k.http >= 100 && k.http <= 599)) P(arq, cc, 'http deve ser um status entre 100 e 599');
        if (k.erro !== undefined && !COD.test(String(k.erro))) P(arq, cc, 'erro deve ser MAIUSCULO_COM_UNDERLINE');
        if (k.erro !== undefined && k.http === undefined) P(arq, cc, 'erro exige http');
      });
    });
  };

  // ---- telas (comum) ----
  const telasPendentes = []; // verificadas depois (permissao e decisao existem)
  const lerTelas = (arq, caminho, v, entidade) => {
    if (!lista(arq, caminho, v, { vazia: true })) return;
    v.forEach((t, i) => {
      const c = `${caminho}[${i}]${t && t.id ? ` (${t.id})` : ''}`;
      if (!chaves(arq, c, t, ['id', 'rota', 'titulo', 'tipo', 'permissao', 'campos', 'acoes', 'decisao'], ['status', 'rotulos', 'estados', 'mensagens'])) return;
      if (t.status !== undefined && !['planejada', 'implementada'].includes(t.status)) P(arq, c, 'status da tela deve ser planejada ou implementada');
      if (!ID.test(String(t.id))) P(arq, c, 'id da tela deve ser [a-z][a-z0-9-]*');
      else { unico(telas, t.id, arq, c, 'id de tela'); unico(ids, t.id, arq, c, 'id'); }
      if (!(ehTexto(t.rota) && t.rota.startsWith('/'))) P(arq, c, 'rota deve comecar com /');
      if (!ehTexto(t.titulo)) P(arq, c, 'titulo obrigatorio');
      if (!TIPOS_TELA.includes(t.tipo)) P(arq, c, `tipo deve ser um de ${TIPOS_TELA.join(', ')}`);
      if (!soTextos(t.campos)) P(arq, c, 'campos deve ser lista de nomes (pode ser [])');
      else if (entidade) for (const nm of t.campos) if (!entidade.campos.includes(nm)) P(arq, c, `campo "${nm}" nao existe na entidade ${entidade.id}`);
      // P198.F4.T5 (front): rotulos (campo -> texto exibido), estados (vazio, carregando, erro, sem-permissao -> texto) e mensagens (chave livre -> texto)
      const mapaDeTextos = (chave, validarChave) => {
        const m = t[chave];
        if (m === undefined) return;
        if (!m || typeof m !== 'object' || Array.isArray(m)) { P(arq, c, `${chave} deve ser um mapa de texto para texto`); return; }
        for (const [k, v] of Object.entries(m)) {
          if (!ehTexto(v)) P(arq, c, `${chave} > ${k}: o texto deve ser uma string nao vazia`);
          const erro = validarChave(k);
          if (erro) P(arq, c, `${chave} > ${k}: ${erro}`);
        }
      };
      mapaDeTextos('rotulos', (k) => (Array.isArray(t.campos) && !t.campos.includes(k) ? 'nao e um dos campos da tela' : null));
      mapaDeTextos('estados', (k) => (ESTADOS_TELA.includes(k) ? null : `estado invalido (use ${ESTADOS_TELA.join(', ')})`));
      mapaDeTextos('mensagens', (k) => (/^[a-z][a-z0-9-]*$/.test(k) ? null : 'a chave deve ser [a-z][a-z0-9-]*'));
      if (!lista(arq, `${c} > acoes`, t.acoes, { vazia: true })) return;
      t.acoes.forEach((a, j) => {
        const ca = `${c} > acoes[${j}]`;
        if (!chaves(arq, ca, a, ['nome', 'efeito'], ['permissao'])) return;
        if (!ehTexto(a.nome) || !ehTexto(a.efeito)) P(arq, ca, 'nome e efeito sao obrigatorios');
      });
      telasPendentes.push({ arq, c, t });
    });
  };

  const implementadas = []; // entidades implementadas (para o codigo)
  const comuns = ['tipo', 'id', 'nome', 'descricao', 'status', 'aidlc'];
  const lerComuns = (arq, d, esperado) => {
    if (d.tipo !== esperado.tipo) P(arq, 'tipo', `deveria ser "${esperado.tipo}"`);
    if (!ID.test(String(d.id))) P(arq, 'id', 'id deve ser [a-z][a-z0-9-]*');
    else if (d.id !== esperado.id) P(arq, 'id', `o id (${d.id}) deve ser o do nome do arquivo (${esperado.id})`);
    else { unico(ids, d.id, arq, 'id', 'id'); }
    for (const k of ['nome', 'descricao', 'aidlc']) if (!ehTexto(d[k])) P(arq, k, 'texto obrigatorio');
    if (!STATUS.includes(d.status)) P(arq, 'status', `status deve ser um de ${STATUS.join(', ')}`);
    if (d.extensions !== undefined && !soTextos(d.extensions)) P(arq, 'extensions', 'lista de nomes de extension');
  };

  for (const { arq, esperado, d } of docs) {
    if (esperado.tipo === 'entidade') {
      const tecnica = d.tecnica === true;
      const obrig = [...comuns, 'classe', 'campos', 'regras', ...(tecnica ? [] : ['api', 'permissoes', 'telas'])];
      if (!chaves(arq, '', d, obrig, ['tecnica', 'extensions', ...(tecnica ? ['api', 'permissoes', 'telas'] : [])])) continue;
      lerComuns(arq, d, esperado);
      if (d.tecnica !== undefined && typeof d.tecnica !== 'boolean') P(arq, 'tecnica', 'true ou false');
      if (!/^[A-Z][A-Za-z0-9_]*$/.test(String(d.classe))) P(arq, 'classe', 'nome de classe (Livro)');
      else unico(classes, d.classe, arq, 'classe', 'classe');
      const nomesCampos = [];
      if (lista(arq, 'campos', d.campos)) {
        d.campos.forEach((f, i) => {
          const c = `campos[${i}]${f && f.nome ? ` (${f.nome})` : ''}`;
          if (!chaves(arq, c, f, ['nome', 'tipo'], ['obrigatorio', 'unico', 'somente-leitura', 'padrao', 'descricao', 'formato', 'tamanho-min', 'tamanho-max', 'minimo', 'maximo', 'valores', 'ref', 'erro'])) return;
          if (f.erro !== undefined && (!ehTexto(f.erro) || !COD.test(f.erro))) P(arq, c, 'erro deve ser um codigo MAIUSCULO_COM_UNDERLINE');
          if (!ehTexto(f.nome) || !/^[a-z][A-Za-z0-9]*$/.test(f.nome)) P(arq, c, 'nome do campo em camelCase');
          else if (nomesCampos.includes(f.nome)) P(arq, c, `campo repetido: ${f.nome}`);
          else nomesCampos.push(f.nome);
          if (!TIPOS_CAMPO.includes(f.tipo)) { P(arq, c, `tipo deve ser um de ${TIPOS_CAMPO.join(', ')}`); return; }
          for (const k of ['obrigatorio', 'unico', 'somente-leitura']) if (f[k] !== undefined && typeof f[k] !== 'boolean') P(arq, c, `${k} deve ser true ou false`);
          for (const k of ['tamanho-min', 'tamanho-max']) if (f[k] !== undefined && (f.tipo !== 'texto' || !Number.isInteger(f[k]) || f[k] < 0)) P(arq, c, `${k} so vale em texto, com inteiro >= 0`);
          for (const k of ['minimo', 'maximo']) if (f[k] !== undefined && (!['inteiro', 'decimal'].includes(f.tipo) || typeof f[k] !== 'number')) P(arq, c, `${k} so vale em inteiro ou decimal`);
          if (f.tipo === 'enum') { if (!soTextos(f.valores) || !f.valores.length) P(arq, c, 'enum exige valores (lista de textos)'); } else if (f.valores !== undefined) P(arq, c, 'valores so vale em enum');
          if (f.tipo === 'referencia') { if (!ehTexto(f.ref)) P(arq, c, 'referencia exige ref (id de outra entidade)'); } else if (f.ref !== undefined) P(arq, c, 'ref so vale em referencia');
        });
      }
      if (d.api !== undefined) {
        if (chaves(arq, 'api', d.api, ['base', 'operacoes'], ['ordenacao'])) {
          if (!(ehTexto(d.api.base) && d.api.base.startsWith('/'))) P(arq, 'api > base', 'base deve comecar com /');
          else unico(bases, d.api.base, arq, 'api > base', 'caminho base');
          if (lista(arq, 'api > operacoes', d.api.operacoes)) for (const o of d.api.operacoes) if (!OPERACOES.includes(o)) P(arq, 'api > operacoes', `operacao invalida: ${o}`);
          if (d.api.ordenacao !== undefined && !nomesCampos.includes(d.api.ordenacao)) P(arq, 'api > ordenacao', 'deve ser um campo da entidade');
        }
      }
      if (d.permissoes !== undefined) lerPermissoes(arq, 'permissoes', d.permissoes);
      lerRegras(arq, 'regras', d.regras, String(d.id).toUpperCase());
      if (d.telas !== undefined) lerTelas(arq, 'telas', d.telas, { id: d.id, campos: nomesCampos });
      entidades.set(d.id, { arq, d, campos: nomesCampos });
      if (d.status === 'implementada') implementadas.push({ arq, d });
    } else if (esperado.tipo === 'fluxo') {
      if (!chaves(arq, '', d, [...comuns, 'atores', 'passos', 'regras'], ['extensions', 'entidades', 'api', 'permissoes', 'telas'])) continue;
      lerComuns(arq, d, esperado);
      if (!soTextos(d.atores) || !d.atores.length) P(arq, 'atores', 'lista de atores (pelo menos um)');
      if (lista(arq, 'passos', d.passos)) {
        d.passos.forEach((p, i) => {
          const c = `passos[${i}]`;
          if (!chaves(arq, c, p, ['ordem', 'ator', 'acao', 'resultado'])) return;
          if (p.ordem !== i + 1) P(arq, c, `ordem deve ser ${i + 1} (sequencia 1, 2, 3...)`);
          if (!(Array.isArray(d.atores) && d.atores.includes(p.ator))) P(arq, c, `ator "${p.ator}" nao esta em atores`);
          if (!ehTexto(p.acao) || !ehTexto(p.resultado)) P(arq, c, 'acao e resultado sao obrigatorios');
        });
      }
      if (d.permissoes !== undefined) lerPermissoes(arq, 'permissoes', d.permissoes);
      lerRegras(arq, 'regras', d.regras, String(d.id).toUpperCase());
      if (d.telas !== undefined) lerTelas(arq, 'telas', d.telas, null);
      entidades.set(`fluxo:${d.id}`, { arq, d, fluxo: true });
      if (d.status === 'implementada') implementadas.push({ arq, d, fluxo: true });
    }
  }

  // ---- ligacoes entre arquivos ----
  for (const [, e] of entidades) {
    const { arq, d } = e;
    if (e.fluxo) {
      if (d.entidades !== undefined) {
        if (!soTextos(d.entidades)) P(arq, 'entidades', 'lista de ids de entidade');
        else for (const x of d.entidades) if (!entidades.has(x)) P(arq, 'entidades', `entidade inexistente: ${x}`);
      }
      if (d.api !== undefined && chaves(arq, 'api', d.api, ['endpoints'])) {
        if (lista(arq, 'api > endpoints', d.api.endpoints)) {
          d.api.endpoints.forEach((x, i) => {
            const c = `api > endpoints[${i}]`;
            if (!chaves(arq, c, x, ['metodo', 'caminho', 'descricao'], ['permissao', 'status'])) return;
            if (!METODOS.includes(x.metodo)) P(arq, c, `metodo deve ser um de ${METODOS.join(', ')}`);
            if (!(ehTexto(x.caminho) && x.caminho.startsWith('/'))) P(arq, c, 'caminho deve comecar com /');
            if (!ehTexto(x.descricao)) P(arq, c, 'descricao obrigatoria');
            if (x.permissao !== undefined && !permissoes.has(x.permissao)) P(arq, c, `permissao nao declarada: ${x.permissao}`);
            if (x.status !== undefined && !(Number.isInteger(x.status) && x.status >= 100 && x.status <= 599)) P(arq, c, 'status HTTP invalido');
          });
        }
      }
    } else {
      d.campos?.forEach?.((f, i) => { if (f && f.tipo === 'referencia' && ehTexto(f.ref) && !entidades.has(f.ref)) P(arq, `campos[${i}] (${f.nome})`, `ref aponta para entidade inexistente: ${f.ref}`); });
    }
  }
  for (const { arq, c, t } of telasPendentes) {
    if (t.permissao !== undefined && !permissoes.has(t.permissao)) P(arq, c, `permissao nao declarada: ${t.permissao}`);
    for (const a of Array.isArray(t.acoes) ? t.acoes : []) if (a && a.permissao !== undefined && !permissoes.has(a.permissao)) P(arq, c, `permissao da acao nao declarada: ${a.permissao}`);
  }
  // decisoes referenciadas por regras e telas
  const refDecisao = (arq, c, id) => {
    if (!ehTexto(id)) return;
    const x = decisoes.get(id);
    if (!x) { P(arq, c, `decisao inexistente: ${id}`); return; }
    if (x.x.status === 'aberta') (fechamento ? P : A)(arq, c, `apoiada na decisao ${id}, que ainda esta aberta`);
    if (x.x.status === 'substituida') A(arq, c, `apoiada na decisao ${id}, que foi substituida por ${x.x['substituida-por']}`);
  };
  for (const [id, r] of regras) refDecisao(r.arq, `regra ${id}`, r.decisao);
  for (const { arq, c, t } of telasPendentes) refDecisao(arq, `tela ${t.id}`, t.decisao);
  // afetados das decisoes
  let respostas = null;
  const arqResp = join(raiz, 'docs', 'ai', 'plans', 'respostas-produto.json');
  if (existsSync(arqResp)) { try { respostas = JSON.parse(readFileSync(arqResp, 'utf8')); } catch { A('respostas-produto.json', '', 'ilegivel; os afetados respostas:<chave> nao foram conferidos'); } }
  const existe = (x) => ids.has(x) || regras.has(x) || criterios.has(x) || permissoes.has(x) || telas.has(x) || entidades.has(`fluxo:${x}`) || entidades.has(x);
  for (const [id, { arq, x }] of decisoes) {
    if (x.status === 'aberta') { (fechamento ? P : A)(arq, `decisao ${id}`, 'duvida aberta (sem resposta)'); }
    if (x['substituida-por'] !== undefined && !decisoes.has(x['substituida-por'])) P(arq, `decisao ${id}`, `substituida-por aponta para decisao inexistente: ${x['substituida-por']}`);
    for (const a of Array.isArray(x.afetados) ? x.afetados : []) {
      if (a.startsWith('respostas:')) {
        if (respostas && x.status === 'fechada' && x.resposta !== '(sem resposta)' && !(a.slice(10) in respostas)) P(arq, `decisao ${id}`, `afetado ${a}: a chave nao existe em respostas-produto.json`);
      } else if (!existe(a)) P(arq, `decisao ${id}`, `afetado inexistente na spec: ${a}`);
    }
    if (x.origem === 'ia' && x.revisada === false) A(arq, `decisao ${id}`, 'decisao da IA ainda nao revisada pelo dono');
  }
  verificado.push('formato dos arquivos da spec, ids unicos, referencias entre arquivos, regra com criterio, decisao de cada regra e tela');
  if (respostas) verificado.push('afetados respostas:<chave> contra respostas-produto.json'); else naoVerificado.push('afetados respostas:<chave> (sem docs/ai/plans/respostas-produto.json)');

  // ---- codigo ----
  const resumo = { entidades: [...entidades.values()].filter((e) => !e.fluxo).length, fluxos: [...entidades.values()].filter((e) => e.fluxo).length, regras: regras.size, criterios: criterios.size, decisoes: decisoes.size };
  if (!formato) {
    const back = join(raiz, 'backend', 'src');
    const tem = (d) => existsSync(d);
    // entidades
    if (tem(join(back, 'main', 'java'))) {
      const noCodigo = new Map();
      for (const f of arquivos(join(back, 'main', 'java'))) {
        if (!f.endsWith('.java')) continue;
        const t = semComentarios(readFileSync(f, 'utf8'));
        const m = /@Entity\b/.exec(t);
        if (!m) continue;
        const c = /\bclass\s+(\w+)/.exec(t.slice(m.index));
        if (c) noCodigo.set(c[1], relative(raiz, f).split(sep).join('/'));
      }
      for (const [cls, f] of noCodigo) if (!classes.has(cls)) P('codigo', f, `entidade ${cls} esta no codigo e nao tem arquivo entidade-<id>.md na spec (classe: ${cls})`);
      for (const { arq, d, fluxo } of implementadas) if (!fluxo && !noCodigo.has(d.classe)) P(arq, 'classe', `status implementada, mas a classe @Entity ${d.classe} nao existe no backend`);
      verificado.push(`entidades: ${noCodigo.size} @Entity em backend/src/main/java comparadas com as classes da spec (nos dois sentidos)`);
    } else naoVerificado.push('entidades (sem backend/src/main/java; so Java e verificado)');
    // testes
    const citados = new Map();
    const RE = /(?:\/\/|\*|#)\s*sg-spec:\s*([A-Z0-9][A-Z0-9-]*(?:\s*,\s*[A-Z0-9][A-Z0-9-]*)*)/g;
    let arqsTeste = 0;
    for (const f of arquivos(raiz)) {
      const rel = relative(raiz, f).split(sep).join('/');
      if (rel.startsWith('docs/')) continue;
      if (!/(^|\/)src\/test\/|\.(test|spec)\.[a-z]+$|(^|\/)(e2e|__tests__)\//.test(rel)) continue;
      if (!/\.(java|kt|ts|tsx|js|jsx|mjs|py|rs|go|dart)$/.test(rel)) continue;
      arqsTeste++;
      const t = readFileSync(f, 'utf8');
      for (const m of t.matchAll(RE)) for (const id of m[1].split(',').map((s) => s.trim())) { if (!citados.has(id)) citados.set(id, []); citados.get(id).push(rel); }
    }
    for (const [id, fs] of citados) if (!criterios.has(id)) P('codigo', fs[0], `o teste cita o criterio ${id}, que nao existe na spec`);
    for (const { arq, d } of implementadas) {
      for (const r of Array.isArray(d.regras) ? d.regras : []) for (const k of Array.isArray(r?.criterios) ? r.criterios : []) {
        if (k?.id && !citados.has(k.id)) P(arq, `criterio ${k.id}`, 'criterio sem teste (nenhum teste tem o comentario "sg-spec: ' + k.id + '")');
      }
    }
    verificado.push(`testes: ${arqsTeste} arquivo(s) de teste lidos; ${citados.size} criterio(s) citados`);
    naoVerificado.push('se o teste de fato exercita o dado/quando/entao do criterio (so o vinculo sg-spec e conferido)');
    // telas
    const front = join(raiz, 'frontend');
    if (tem(front)) {
      let n = 0;
      for (const { arq, d } of implementadas) {
        for (const t of Array.isArray(d.telas) ? d.telas : []) {
          if (!t?.rota || t.rota.includes('[') || t.status === 'planejada') continue;
          n++;
          const base = t.rota === '/' ? '' : t.rota.replace(/\/+$/, '');
          const cand = ['app', 'src/app'].flatMap((a) => ['tsx', 'jsx', 'ts', 'js'].map((e) => join(front, a, base, `page.${e}`)));
          if (!cand.some(existsSync)) P(arq, `tela ${t.id}`, `status implementada, mas nao ha pagina para ${t.rota} em frontend/app${base}/page.tsx`);
        }
      }
      verificado.push(`telas: ${n} rota(s) de arquivos implementada(s) com pagina em frontend/app`);
    } else naoVerificado.push('telas (sem pasta frontend/)');
    naoVerificado.push('caminho da API, campos exibidos em cada tela e telas que existem so no codigo (so a existencia da pagina e conferida)');
  } else naoVerificado.push('codigo (modo --formato): entidades, testes e telas');

  return { ok: problemas.length === 0, problemas, avisos, verificado, naoVerificado, resumo };
}

function arg(nome) { const i = process.argv.indexOf(`--${nome}`); return i >= 0 ? process.argv[i + 1] : undefined; }
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (process.argv.includes('--ajuda') || process.argv.includes('-h')) {
    console.log('uso: node check-spec.mjs [--raiz <produto>] [--dir <pasta da spec>] [--formato] [--fechamento] [--json]');
    process.exit(0);
  }
  const r = checar({ raiz: arg('raiz') ?? '.', dir: arg('dir'), formato: process.argv.includes('--formato'), fechamento: process.argv.includes('--fechamento') });
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    const s = r.resumo;
    console.log(`Spec: ${s.entidades ?? 0} entidade(s), ${s.fluxos ?? 0} fluxo(s), ${s.regras ?? 0} regra(s), ${s.criterios ?? 0} criterio(s), ${s.decisoes ?? 0} decisao(oes).`);
    for (const a of r.avisos) console.log(`  AVISO ${a}`);
    for (const v of r.verificado) console.log(`  verificado: ${v}`);
    for (const v of r.naoVerificado) console.log(`  NAO verificado: ${v}`);
    if (r.problemas.length) { console.error(`\n${r.problemas.length} problema(s):`); for (const p of r.problemas) console.error(`  - ${p}`); }
    else console.log('check-spec: 0 problema(s)');
  }
  process.exit(r.ok ? 0 : 1);
}
