// Consolidador de custos do sg-custo (P236.F8.T1). Node sem dependencia: monta o MODELO da planilha
// resumo-custos.xlsx (aba Resumo em arvore com subtotais, aba Dados com uma linha por tarefa x agente e a matriz agente x modulo)
// a partir dos JSON que o custo.mjs grava ao lado do .md (P<plano>[-F<fase>]-custo-AAAA-MM-DD.json).
// NAO le transcritos, nao le conteudo de conversa, nao grava nada. Quem grava o .xlsx e o comando do CLI
// (`seedgrid-ai custo consolidar`), que escreve o OOXML sem biblioteca (src/core/xlsx.ts); este arquivo so devolve os dados e e deterministico:
// a mesma entrada gera o mesmo modelo (sem hora, sem aleatorio).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { chaveFase, compararFase, rotuloFase } from './leitores.mjs';

export const PERFIS = ['host', 'plataforma'];
/** Niveis da aba Resumo por perfil (cada um com subtotal; o ultimo e a folha). */
export const NIVEIS = {
  host: ['Produto', 'Plano', 'Fase', 'Tarefa', 'Agente'],
  plataforma: ['Linguagem', 'Módulo', 'Plano', 'Fase', 'Tarefa', 'Agente'],
};
export const COLUNAS_DADOS = ['Módulo ou produto', 'Linguagem', 'Plano', 'Fase', 'Tarefa', 'Agente', 'Modelo', 'Ferramenta', 'Entrada', 'Saída', 'Cache lido', 'Cache criado', 'Valor', 'Moeda', 'Data'];
export const TRANSVERSAL = 'Transversal';
export const COORDENACAO = 'Coordenação';
const SEM_PLANO = '(plano)';
export const COORDENACAO_GERAL = 'Coordenação geral';

const ARQUIVO = /^P(\d+)(?:-(FIM|F\d+[a-zA-Z]?))?-custo-(\d{4}-\d{2}-\d{2})\.json$/;
const r8 = (n) => Math.round(n * 1e8) / 1e8;
const cmp = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });

/**
 * Le os JSON de custo das pastas. Devolve { entradas, avisos }. Uma entrada por arquivo valido:
 * { plano, fase (chave ou null), data, arquivo, json }. Arquivo ilegivel ou sem a forma esperada vira aviso, nunca erro.
 */
export function lerCustos(pastas) {
  const entradas = []; const avisos = [];
  for (const pasta of pastas) {
    if (!existsSync(pasta) || !statSync(pasta).isDirectory()) { avisos.push(`pasta de custos nao existe: ${pasta}`); continue; }
    for (const nome of readdirSync(pasta).sort()) {
      const m = ARQUIVO.exec(nome);
      if (!m) continue;
      const arquivo = join(pasta, nome);
      let json;
      try { json = JSON.parse(readFileSync(arquivo, 'utf8')); } catch { avisos.push(`JSON de custo ilegivel, ignorado: ${arquivo}`); continue; }
      if (!json || !Array.isArray(json.linhas) || !json.total) { avisos.push(`JSON de custo sem linhas/total, ignorado: ${arquivo}`); continue; }
      entradas.push({ plano: Number(m[1]), fase: m[2] ? chaveFase(m[2]) : null, data: m[3], arquivo, json });
    }
  }
  return { entradas, avisos };
}

/** O mais recente de cada (plano, fase); empate de data: o ultimo pelo caminho (ordem estavel). */
function maisRecentes(entradas) {
  const mapa = new Map();
  const ord = [...entradas].sort((a, b) => cmp(a.data, b.data) || cmp(a.arquivo, b.arquivo));
  for (const e of ord) mapa.set(`${e.plano}|${e.fase ?? ''}`, e);
  return [...mapa.values()];
}

/**
 * Por plano, escolhe de onde sai cada fase sem contar em dobro: o JSON do plano todo cobre todas as fases e o JSON de uma
 * fase cobre so a dela; vence o de data mais nova (empate: o da fase, que e mais especifico). A coordenacao do plano todo
 * (sem fase) so existe no JSON do plano. Devolve { fontes: [{plano, fase, data, arquivo, json}] } em que cada item e uma fase de um plano.
 */
export function escolherFontes(entradas) {
  const recentes = maisRecentes(entradas);
  const planos = [...new Set(recentes.map((e) => e.plano))].sort((a, b) => a - b);
  const fontes = [];
  for (const plano of planos) {
    const doPlano = recentes.find((e) => e.plano === plano && e.fase === null) || null;
    const porFase = new Map(recentes.filter((e) => e.plano === plano && e.fase !== null).map((e) => [e.fase, e]));
    const fases = new Set(porFase.keys());
    for (const e of [doPlano, ...porFase.values()].filter(Boolean)) {
      for (const l of e.json.linhas) { const k = chaveFase(l.fase); if (k !== null) fases.add(k); }
      for (const c of e.json.coordenacao?.fases || []) { const k = chaveFase(c.fase); if (k !== null) fases.add(k); }
    }
    for (const f of [...fases].sort(compararFase)) {
      const a = porFase.get(f) || null;
      const e = a && (!doPlano || a.data >= doPlano.data) ? a : doPlano;
      if (e) fontes.push({ plano, fase: f, data: e.data, arquivo: e.arquivo, json: e.json });
    }
    if (doPlano && (doPlano.json.coordenacao?.fases || []).some((c) => chaveFase(c.fase) === null)) fontes.push({ plano, fase: null, data: doPlano.data, arquivo: doPlano.arquivo, json: doPlano.json });
  }
  return fontes;
}

const tokensDe = (t = {}) => ({ entrada: t.entrada || 0, saida: t.saida || 0, cache_lido: t.cache_lido || 0, cache_criado: (t.cache_criado_5m || 0) + (t.cache_criado_1h || 0) });

/** Resolvedor padrao de modulo e linguagem (F8.T1): ainda nao infere nada. A F8.T2 o troca pela inferencia pelo mapa. */
export function resolverPadrao() {
  return { linguagem: '(sem linguagem)', modulo: '(sem módulo)', aviso: 'módulo e linguagem não inferidos (sem mapa-custo.json): ficam em "(sem módulo)"' };
}

// ───────────── Inferencia de modulo e linguagem (P236.F8.T2, D11 e D12) ─────────────
// Tudo deterministico: sem LLM, sem relogio, leitura em ordem alfabetica. O mapa nao fica no codigo: vem de assets/mapa-custo.json
// (padrao do toolkit) e de .ai/local/mapa-custo.json (override do projeto, chave a chave).
// ATENCAO ao override: objetos (linguagemPorPapel, modulos) MESCLAM entrada a entrada; listas (naoCodigo, agrupadores,
// prefixosDeNome) e textos (moduloNaoCodigo) SUBSTITUEM a lista inteira do padrao (repita no override o que quiser manter).
// Caminho do escreve: relativo sem repositorio (src/, tests/) nao casa; absoluto (D:/x/..., D:\x\...) vale a partir do primeiro segmento seedgrid-*, senao nao casa;
// agrupador (java/, rust/, front/, seedgrid-products/) so da modulo se o proximo segmento for seedgrid-*; o prefixo de nome sozinho nao e modulo.

export const SEM_MODULO = '(sem módulo)';
const CHAVES_LISTA = ['naoCodigo', 'agrupadores', 'prefixosDeNome'];
const CHAVES_OBJETO = ['linguagemPorPapel', 'modulos'];
const normCaminho = (p) => String(p).replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '');

function validarMapa(m, origem) {
  const ruim = (c, esperado) => { throw new Error(`mapa-custo.json inválido (${origem}): a chave "${c}" deve ser ${esperado}`); };
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`mapa-custo.json inválido (${origem}): a raiz deve ser um objeto`);
  for (const c of CHAVES_LISTA) if (c in m && !(Array.isArray(m[c]) && m[c].every((x) => typeof x === 'string'))) ruim(c, 'uma lista de textos');
  for (const c of CHAVES_OBJETO) if (c in m && !(m[c] && typeof m[c] === 'object' && !Array.isArray(m[c]) && Object.values(m[c]).every((x) => typeof x === 'string'))) ruim(c, 'um objeto de textos');
  if ('moduloNaoCodigo' in m && typeof m.moduloNaoCodigo !== 'string') ruim('moduloNaoCodigo', 'um texto');
  return m;
}

/**
 * Le o mapa padrao e o override do projeto. Chave a chave: objeto (linguagemPorPapel, modulos) mescla entrada a entrada
 * (a do override vence); lista (naoCodigo, agrupadores, prefixosDeNome) e texto substituem a do padrao. JSON ilegivel ou
 * com forma errada e ERRO (um override quebrado nao pode ser ignorado em silencio). Override ausente e normal.
 */
export function lerMapa(arquivoPadrao, arquivoOverride = null) {
  const ler = (arq, origem) => { try { return validarMapa(JSON.parse(readFileSync(arq, 'utf8')), origem); } catch (e) { if (e instanceof SyntaxError) throw new Error(`mapa-custo.json ilegível (${origem}): ${e.message}`); throw e; } };
  if (!existsSync(arquivoPadrao)) throw new Error(`mapa-custo.json padrão não encontrado: ${arquivoPadrao}`);
  const mapa = ler(arquivoPadrao, arquivoPadrao);
  const base = { linguagemPorPapel: {}, naoCodigo: [], moduloNaoCodigo: 'KB/Toolkit', agrupadores: [], prefixosDeNome: [], modulos: {}, ...mapa };
  if (arquivoOverride && existsSync(arquivoOverride)) {
    const o = ler(arquivoOverride, arquivoOverride);
    for (const [c, v] of Object.entries(o)) base[c] = CHAVES_OBJETO.includes(c) ? { ...base[c], ...v } : v;
  }
  return base;
}

const ID_TAREFA = /^P(\d+)\.(FIM|F\d+[a-zA-Z]?)\.([TD])(\d+)$/;
const IGNORA_PASTA = new Set(['node_modules', '.git']);

function arquivosMd(pasta, acc) {
  for (const nome of readdirSync(pasta).sort()) {
    if (IGNORA_PASTA.has(nome)) continue;
    const arq = join(pasta, nome);
    let st; try { st = statSync(arq); } catch { continue; }
    if (st.isDirectory()) arquivosMd(arq, acc);
    else if (/^P\d+[-.].*\.md$/i.test(nome)) acc.push(arq);
  }
}

/** Itens do `escreve` de um cabecalho de tarefa, com o texto cru (os candidatos a caminho saem de caminhosDoEscreve). */
function escreveCru(cabecalho) {
  const m = /`?escreve`?\s*:\s*([^)]*)\)/i.exec(cabecalho);
  return m ? m[1] : '';
}

/**
 * Candidatos a caminho do `escreve` (os cinco formatos reais da P236.F0.T1): so conta o que parece caminho (sem espaco e com `/`,
 * extensao ou prefixo `seedgrid-`); "este plano", "nada", "relatorio", texto livre e sufixos apos `;` ficam de fora.
 */
export function caminhosDoEscreve(texto) {
  const out = [];
  for (const parte of String(texto).split(',')) {
    const spans = [...parte.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
    const itens = spans.length ? spans : [parte.split(';')[0].trim()];
    for (const it of itens) {
      if (!it || /\s/.test(it)) continue;
      const p = normCaminho(it);
      if (p.includes('/') || /^[\w.-]+\.\w+$/.test(p) || p.startsWith('seedgrid-')) out.push(p);
    }
  }
  return out;
}

/**
 * Le os planos das pastas (recursivo, inclusive arquivo/): arquivos P<n>-*.md. Devolve { tarefas: Map<id, {escreve, custoDe, arquivo}>,
 * planos: Set<numero>, avisos }. Linhas dentro de cerca de codigo (```) nao contam; "Custo-de:" so vale na linha "- Custo-de: <valor>" do corpo da tarefa.
 */
export function lerPlanos(pastas) {
  const tarefas = new Map(); const planos = new Set(); const avisos = [];
  for (const pasta of pastas) {
    if (!existsSync(pasta) || !statSync(pasta).isDirectory()) { avisos.push(`pasta de planos não existe: ${pasta}`); continue; }
    const arquivos = []; arquivosMd(pasta, arquivos);
    for (const arq of arquivos.sort()) {
      const nPlano = Number(/^P(\d+)/i.exec(basename(arq))[1]);
      planos.add(nPlano);
      let texto; try { texto = readFileSync(arq, 'utf8'); } catch { avisos.push(`plano ilegível, ignorado: ${arq}`); continue; }
      let cerca = false; let atual = null;
      for (const linha of texto.split(/\r?\n/)) {
        if (/^\s*```/.test(linha)) { cerca = !cerca; continue; }
        if (cerca) continue;
        const t = /^\s*[-*]\s+\[[ x~>?]\]\s+\*\*(\S+?)[\s:—–-]/.exec(linha);
        if (t) {
          const id = t[1].replace(/[*:]+$/, '');
          atual = null;
          if (!ID_TAREFA.test(id)) continue;
          if (tarefas.has(id)) { const a = `tarefa ${id} repetida em ${arq}; vale a de ${tarefas.get(id).arquivo}`; if (!avisos.includes(a)) avisos.push(a); continue; }
          atual = { escreve: escreveCru(linha), custoDe: null, arquivo: arq };
          tarefas.set(id, atual);
          continue;
        }
        if (/^#{1,2}\s/.test(linha)) { atual = null; continue; }
        if (atual) {
          const c = /^\s*[-*]\s+Custo-de:\s*(.+?)\s*$/.exec(linha);
          if (c && atual.custoDe === null) {
            const v = c[1].replace(/`/g, '').trim().split(/\s+/)[0];
            if (v && !/[<>]/.test(v)) atual.custoDe = v;
          }
        }
      }
    }
  }
  return { tarefas, planos, avisos };
}

/** Modulo de um caminho pelo mapa, ou null se nao casar. Ordem: `modulos` (prefixo mais longo) > naoCodigo > repositorio `seedgrid-*`/agrupador. */
export function moduloDoCaminho(caminho, mapa) {
  const p = normCaminho(caminho);
  const seg = p.split('/').filter(Boolean);
  if (!seg.length) return null;
  // Caminho absoluto (D:/x/..., /x/...): vale a partir do PRIMEIRO segmento `seedgrid-*`; sem ele, nao casa (aviso). Deterministico, sem chute.
  if (/^[A-Za-z]:\//.test(p) || p.startsWith('/')) {
    const i = seg.findIndex((x) => x.startsWith('seedgrid-'));
    return i < 0 ? null : moduloDoCaminho(seg.slice(i).join('/'), mapa);
  }
  const sobPrefixo = (pref) => { const q = normCaminho(pref); return p === q || p.startsWith(`${q}/`); };
  const explicito = Object.keys(mapa.modulos).filter(sobPrefixo).sort((a, b) => b.length - a.length || (a < b ? -1 : 1))[0];
  if (explicito) return mapa.modulos[explicito];
  if (mapa.naoCodigo.some(sobPrefixo)) return mapa.moduloNaoCodigo;
  // repositorio `seedgrid-*` seguido de agrupador (seedgrid-platform/java/seedgrid-quarkus-ext-audit/...): a regra do agrupador manda; sem agrupador depois, vale o repositorio inteiro
  if (seg[0].startsWith('seedgrid-') && !mapa.agrupadores.includes(seg[0]) && seg.length > 1 && mapa.agrupadores.includes(seg[1])) return moduloDoCaminho(seg.slice(1).join('/'), mapa);
  let nome = seg[0];
  // agrupador (java/, rust/...) so da modulo quando o proximo segmento e um repositorio `seedgrid-*` (ou casa em `modulos`, acima): rust/src/x e rust/Cargo.toml nao casam
  if (mapa.agrupadores.includes(seg[0])) { if (seg.length < 2 || !seg[1].startsWith('seedgrid-')) return null; nome = seg[1]; }
  else if (!seg[0].startsWith('seedgrid-')) return null;
  return nomeDoRepositorio(nome, mapa);
}

function nomeDoRepositorio(nome, mapa) {
  // o prefixo sozinho (seedgrid-quarkus-ext-) nao e um modulo
  if (mapa.prefixosDeNome.some((x) => nome === x || `${nome}-` === x)) return null;
  const pref = mapa.prefixosDeNome.find((x) => nome.startsWith(x) && nome.length > x.length);
  return pref ? nome.slice(pref.length) : nome;
}

/**
 * Resolvedor de modulo e linguagem do perfil plataforma, para `consolidar(..., { resolver })`. Devolve { linguagem, modulo, avisos[] }.
 * Linguagem: pelo papel (papel fora do mapa: Transversal + aviso). Modulo: `Custo-de:` da tarefa (vence); senao o do primeiro
 * caminho do `escreve` que casa com o mapa; nada casou, plano ou tarefa nao achados: "(sem módulo)" + aviso (nunca chuta).
 */
export function criarResolvedor({ mapa, planos }) {
  return ({ plano, tarefa, papel }) => {
    const avisos = [];
    let linguagem = mapa.linguagemPorPapel[papel];
    if (linguagem === undefined) { linguagem = TRANSVERSAL; avisos.push(`papel "${papel}" sem linguagem no mapa-custo.json: contado em ${TRANSVERSAL}`); }
    const t = planos.tarefas.get(tarefa);
    let modulo = SEM_MODULO;
    if (!t) {
      avisos.push(planos.planos.has(plano) ? `${tarefa}: tarefa não encontrada no plano P${plano}: módulo "${SEM_MODULO}"` : `plano P${plano} não encontrado nas pastas de planos (--planos): módulo "${SEM_MODULO}"`);
    } else if (t.custoDe) {
      modulo = moduloDoCaminho(t.custoDe, mapa) ?? nomeDoRepositorio(normCaminho(t.custoDe), mapa) ?? SEM_MODULO;
      if (modulo === SEM_MODULO) avisos.push(`${tarefa}: Custo-de "${t.custoDe}" não é um módulo válido: módulo "${SEM_MODULO}"`);
    } else {
      const caminhos = caminhosDoEscreve(t.escreve);
      for (const c of caminhos) { const m = moduloDoCaminho(c, mapa); if (m) { modulo = m; break; } }
      if (modulo === SEM_MODULO) avisos.push(`${tarefa}: ${caminhos.length ? 'nenhum caminho do escreve casa com o mapa-custo.json' : 'escreve sem caminho reconhecível'}: módulo "${SEM_MODULO}"`);
    }
    return { linguagem, modulo, avisos };
  };
}

/** Empilha em `out` as linhas de Dados de um grupo: uma por moeda (os tokens só na primeira). */
function empilhar(out, base, grupo, data) {
  const t = tokensDe(grupo.tokens);
  const moedas = Object.keys(grupo.valores || {}).sort();
  const v = moedas.length ? moedas : [null];
  v.forEach((m, i) => out.push({
    ...base,
    entrada: i === 0 ? t.entrada : 0, saida: i === 0 ? t.saida : 0, cache_lido: i === 0 ? t.cache_lido : 0, cache_criado: i === 0 ? t.cache_criado : 0,
    valor: m === null ? null : r8(grupo.valores[m]), moeda: m === null ? '' : m,
    parcial: Boolean(grupo.parcial), data,
  }));
}

/** Uma linha de Dados por tarefa x agente x modelo x ferramenta (e por moeda, se houver mais de uma). */
function linhasDeDados(fonte, { perfil, produto, resolver, avisos }) {
  const out = [];
  const plano = fonte.plano;
  const empilha = (base, grupo) => empilhar(out, base, grupo, fonte.data);
  const local = (linha, ehCoord) => {
    if (perfil === 'host') return { modulo: produto, linguagem: '' };
    if (ehCoord || chaveFase(linha.fase) === '0') return { modulo: `(P${plano})`, linguagem: TRANSVERSAL };
    const r = resolver({ plano, fase: linha.fase, tarefa: linha.tarefa, papel: linha.papel });
    for (const a of [r.aviso, ...(r.avisos || [])]) if (a && !avisos.includes(a)) avisos.push(a);
    return { modulo: r.modulo, linguagem: r.linguagem };
  };
  if (fonte.fase !== null) {
    for (const l of fonte.json.linhas) {
      if (chaveFase(l.fase) !== fonte.fase) continue;
      empilha({ ...local(l, false), plano, fase: rotuloFase(l.fase), tarefa: l.tarefa, agente: l.papel, modelo: l.modelo, ferramenta: l.ferramenta }, l);
    }
  }
  for (const c of fonte.json.coordenacao?.fases || []) {
    if (chaveFase(c.fase) !== fonte.fase) continue;
    if (!c.requisicoes) continue;
    empilha({ ...local({ fase: c.fase }, true), plano, fase: c.fase === null ? SEM_PLANO : rotuloFase(c.fase), tarefa: '(coordenação)', agente: COORDENACAO, modelo: '', ferramenta: '' }, c);
  }
  return out;
}

/**
 * "Coordenação geral" (P236.F9.T2, D3): o uso da sessão principal que não é de nenhum plano nem de nenhuma tarefa, visível e sem rateio.
 * FICA FORA do total e da árvore da planilha (o guardião da F8.T1 exige total = soma dos `resumo`); o modelo a expõe em `geral`.
 * Vem do campo `coordenacao.geral` do JSON do plano todo (`resumo`), só quando a coordenação foi medida (sem coordenação medida, o
 * JSON antigo não ganha linha nova). Como cada JSON de plano repete a mesma sobra, entra UMA só vez: a do JSON mais recente
 * (empate: o último pelo caminho); JSON que traz valor diferente vira aviso. Devolve { grupo, data, plano } ou null.
 */
function escolherGeral(entradas, avisos) {
  const candidatos = maisRecentes(entradas)
    .filter((e) => e.fase === null && (e.json.coordenacao?.total?.requisicoes || 0) > 0 && (e.json.coordenacao?.geral?.requisicoes || 0) > 0)
    .sort((a, b) => cmp(a.data, b.data) || cmp(a.arquivo, b.arquivo));
  if (!candidatos.length) return null;
  const e = candidatos[candidatos.length - 1];
  const g = e.json.coordenacao.geral;
  const chave = (x) => `${x.requisicoes}|${JSON.stringify(x.tokens)}`;
  const outros = candidatos.slice(0, -1).filter((c) => chave(c.json.coordenacao.geral) !== chave(g));
  if (outros.length) avisos.push(`${COORDENACAO_GERAL} lida só do P${e.plano} (${e.data}); os JSON de ${outros.map((c) => `P${c.plano}`).join(', ')} trazem valor diferente e foram ignorados nesta parcela`);
  return { grupo: g, data: e.data, plano: e.plano };
}

function linhasDeGeral(geral, { perfil, produto }) {
  const out = [];
  const local = perfil === 'host' ? { modulo: produto, linguagem: '' } : { modulo: COORDENACAO_GERAL, linguagem: TRANSVERSAL };
  empilhar(out, { ...local, plano: null, fase: SEM_PLANO, tarefa: '(coordenação geral)', agente: COORDENACAO, modelo: '', ferramenta: '' }, geral.grupo, geral.data);
  return out;
}

const somaGrupo = (rows) => {
  const g = { tokens: { entrada: 0, saida: 0, cache_lido: 0, cache_criado: 0 }, valores: {}, parcial: false };
  for (const r of rows) {
    g.tokens.entrada += r.entrada; g.tokens.saida += r.saida; g.tokens.cache_lido += r.cache_lido; g.tokens.cache_criado += r.cache_criado;
    if (r.moeda && r.valor !== null) g.valores[r.moeda] = r8((g.valores[r.moeda] || 0) + r.valor);
    if (r.parcial || r.valor === null) g.parcial = true;
  }
  return g;
};

const ordFase = (a, b) => (a === SEM_PLANO ? (b === SEM_PLANO ? 0 : -1) : b === SEM_PLANO ? 1 : compararFase(a, b));
const ordPlano = (a, b) => Number(String(a).replace(/\D/g, '')) - Number(String(b).replace(/\D/g, ''));
const COMPARADORES = { Produto: cmp, Linguagem: (a, b) => (a === TRANSVERSAL) - (b === TRANSVERSAL) || cmp(a, b), Módulo: cmp, Plano: ordPlano, Fase: ordFase, Tarefa: cmp, Agente: cmp };

function valorDoNivel(r, nivel) {
  switch (nivel) {
    case 'Produto': case 'Módulo': return r.modulo;
    case 'Linguagem': return r.linguagem;
    case 'Plano': return `P${r.plano}`;
    case 'Fase': return r.fase;
    case 'Tarefa': return r.tarefa;
    default: return r.agente;
  }
}

/** Arvore da aba Resumo, achatada em pre-ordem: { nivel (0 = topo), tipo, rotulo, folha, tokens, valores, parcial }. */
function montarResumo(dados, niveis) {
  const linhas = [];
  const desce = (rows, prof) => {
    const tipo = niveis[prof];
    const grupos = new Map();
    for (const r of rows) { const k = valorDoNivel(r, tipo); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
    const cmpTipo = COMPARADORES[tipo];
    for (const k of [...grupos.keys()].sort(cmpTipo)) {
      const g = grupos.get(k);
      const folha = prof === niveis.length - 1;
      linhas.push({ nivel: prof, tipo, rotulo: k, folha, ...somaGrupo(g) });
      if (!folha) desce(g, prof + 1);
    }
  };
  desce(dados, 0);
  return linhas;
}

function montarMatriz(dados, moedas) {
  const colunaDe = (r) => (r.linguagem === TRANSVERSAL ? TRANSVERSAL : r.modulo);
  const agentes = [...new Set(dados.map((r) => r.agente))].sort(cmp);
  const colunas = [...new Set(dados.map(colunaDe))].sort((a, b) => (a === TRANSVERSAL) - (b === TRANSVERSAL) || cmp(a, b));
  const valor = {}; const saida = Object.fromEntries(agentes.map((a) => [a, Object.fromEntries(colunas.map((c) => [c, 0]))]));
  for (const m of moedas) valor[m] = Object.fromEntries(agentes.map((a) => [a, Object.fromEntries(colunas.map((c) => [c, 0]))]));
  for (const r of dados) {
    saida[r.agente][colunaDe(r)] += r.saida;
    if (r.moeda && r.valor !== null) valor[r.moeda][r.agente][colunaDe(r)] = r8(valor[r.moeda][r.agente][colunaDe(r)] + r.valor);
  }
  return { agentes, colunas, valor, saida };
}

/**
 * Monta o modelo da planilha. `entradas`: saida de lerCustos. `perfil`: host | plataforma. `produto`: nome do produto (perfil host).
 * `resolver({plano, fase, tarefa, papel}) -> {linguagem, modulo, aviso?}` (perfil plataforma; padrao: resolverPadrao).
 * Total = tarefas + coordenacao (como o `resumo` do custo.mjs); uso sem tarefa e a "Coordenacao geral" ficam FORA do total e da arvore
 * (o total da planilha bate com a soma dos `resumo`; guardiao da F8.T1): a geral sai a parte em `geral` ({ linhas, grupo, plano, data } ou null; a planilha a desenha como bloco depois da arvore, sem somar).
 */
export function consolidar(entradas, { perfil = 'host', produto = 'produto', resolver = resolverPadrao } = {}) {
  if (!PERFIS.includes(perfil)) throw new Error(`perfil invalido: ${perfil} (host ou plataforma)`);
  const fontes = escolherFontes(entradas);
  const avisos = [];
  const dados = fontes.flatMap((f) => linhasDeDados(f, { perfil, produto, resolver, avisos }));
  const sobra = escolherGeral(entradas, avisos);
  const niveis = NIVEIS[perfil];
  const ord = (a, b) => {
    for (const n of niveis) { const c = COMPARADORES[n](valorDoNivel(a, n), valorDoNivel(b, n)); if (c) return c; }
    return cmp(a.ferramenta, b.ferramenta) || cmp(a.modelo, b.modelo) || cmp(a.moeda, b.moeda);
  };
  dados.sort(ord);
  for (const f of fontes) for (const a of f.json.avisos || []) if (!avisos.includes(a)) avisos.push(a);
  const moedas = [...new Set(dados.map((r) => r.moeda).filter(Boolean))].sort();
  const total = somaGrupo(dados);
  return {
    perfil, produto, niveis, moedas, colunasDados: COLUNAS_DADOS,
    dados, resumo: montarResumo(dados, niveis), total, matriz: montarMatriz(dados, moedas), geral: sobra ? { linhas: linhasDeGeral(sobra, { perfil, produto }), grupo: { tokens: tokensDe(sobra.grupo.tokens), valores: sobra.grupo.valores || {}, parcial: Boolean(sobra.grupo.parcial) }, plano: sobra.plano, data: sobra.data } : null,
    fontes: fontes.map((f) => ({ plano: f.plano, fase: f.fase === null ? null : rotuloFase(f.fase), data: f.data, arquivo: basename(f.arquivo) })),
    avisos: avisos.sort(cmp),
  };
}
