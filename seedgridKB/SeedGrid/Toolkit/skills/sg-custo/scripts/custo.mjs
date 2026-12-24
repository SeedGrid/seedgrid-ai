#!/usr/bin/env node
// Custo por tarefa, fase e plano (tokens e valor), somando as ferramentas de IA usadas no projeto. Node sem dependencia.
// Le SO campos de uso (modelo, data, tokens). Nunca le nem grava conteudo de conversa; nao toca em credenciais.
//
//   node custo.mjs <plano> resumo                 o plano inteiro, uma linha por tarefa, subtotal por fase e total
//   node custo.mjs <plano> fase <fase>            so uma fase (1 ou F1; subfase 3b ou F3b; FIM)
//   node custo.mjs <plano> tarefa <id> [--curto]  so uma tarefa (P<plano>.F<fase>.T<n>): imprime so a linha "- Custo: ..."
//   node custo.mjs consolidar [opcoes]            planilha resumo-custos.xlsx a partir dos JSON gravados: repassa para o CLI
//                                                 (`seedgrid-ai custo consolidar`, que gera o .xlsx sem biblioteca); sem o CLI no PATH imprime o
//                                                 comando exato e sai com 2. So roda com o `seedgrid-ai` instalado no PATH, FORA da pasta
//                                                 atual (o executavel e achado pelo PATH, nunca no cwd; entrada `.`/vazia do PATH e ignorada). Opcoes: --custos <pasta> (repetivel), --planos <pasta>
//                                                 (repetivel), --perfil host|plataforma, --produto <nome>, --saida <arquivo>
//   <plano>: o numero (163) ou o caminho do arquivo do plano (P163-....md)
//
// Fontes (--fonte, repetivel; sem --fonte detecta claude-code e codex pelo que existe na maquina):
//   claude-code             transcritos do Claude Code (--transcritos <pasta>, repetivel; padrao ~/.claude/projects/<pasta atual>)
//   codex                   sessoes do Codex em ~/.codex/sessions (--codex <pasta>); so as sessoes cujo cwd e o do projeto
//                           (--projeto <pasta>, repetivel; padrao: a pasta atual)
//   json:<arquivo>          registros de outra LLM ou API (JSON); csv:<arquivo> o mesmo em CSV (colunas em leitores.mjs)
//
// Opcoes:
//   --precos <arquivo>      tabela de precos (padrao: .ai/local/precos-de-modelo.json na pasta atual)
//   --sessao <id>           so o uso dessa sessao (e dos subagentes dela); aceita o comeco do id
//   --janela P1.F1.T1=<inicio>,<fim>   (tambem P1.F2b.T1, P1.FIM.T1 e P1.F0.D2)
//                           atribui a uma tarefa o uso SEM MARCA que nao e de subagente (sessao principal do Claude, sessao do
//                           Codex sem marca no titulo, linhas genericas) entre dois instantes ISO (repetivel). Filtra so por
//                           horario: numa pasta com varias sessoes use junto com --sessao
//   --coordenacao P1[.F1]=<inicio>,<fim>   (repetivel) atribui a coordenacao do plano (ou da fase) o uso SEM MARCA fora de
//                           subagente nessa janela; preenche a linha "Coordenacao" de "## Por papel" (sempre presente; sem
//                           coordenacao medida diz "nao medida"), que entra no total como parcela separada. O que sobra sem tarefa e sem janela e a "Coordenacao geral"
//   --planos <pasta>        (repetivel) pasta de planos (recursiva, inclusive arquivo/) de onde ler os campos `sessoes-coordenacao` e
//                           `sessoes-liberadas` do cabecalho (P236.F9.T2). Padrao: docs/ai/plans (host). Na plataforma passe o work
//                           (<work>/planos e <work>/arquivo/planos). Todo o uso das sessoes listadas num plano, fora de subagente marcado, vira a
//                           coordenacao desse plano, sem --sessao. Sessao com liberacao do dono (ou em mais de um plano) e "mista": nao entra
//                           inteira; usa o recurso (--coordenacao por horario e a atribuicao por resposta). Sem o campo, nada muda
//   --por-resposta          recurso para sessoes antigas, sem o campo: a resposta da sessao principal (Claude Code) que acionou um agente
//                           marcado P<n>.F<f>.T<t> vai para a coordenacao do plano n (so a resposta que acionou o agente). Nas sessoes mistas
//                           vale sem a opcao. Vem depois de --coordenacao (o horario explicito vence) e do campo
//   --gravar                aceito por compatibilidade; gravar em docs/ai/custos/ (com INDEX.md) e' o padrao desde o P231
//   --destino <pasta>       grava o relatorio e o INDEX.md nessa pasta (relativa a pasta atual); sem a opcao, docs/ai/custos/
//   --sem-gravar            so imprime, nao grava nada (vence --gravar e --destino)
//                           Cada gravacao do relatorio grava tambem P<plano>[-F<fase>]-custo-AAAA-MM-DD.json ao lado do .md
//                           (os mesmos dados do --json; e o que o consolidar le, sem reler transcritos). `tarefa` nao grava
//   --curto                 imprime so a(s) linha(s) para colar no plano: "- Custo: ..." (tarefa) ou o bloco "**Custo da fase F2:**" /
//                           "**Custo do plano:**" (fase, resumo; com Por papel, Coordenacao e Detalhe/planilha). O relatorio completo
//                           segue sendo gravado (salvo --sem-gravar); a planilha so e citada se resumo-custos.xlsx existe no destino.
//                           Os links Detalhe/planilha sao relativos a pasta corrente (ou ao --destino literal). --json ignora --curto.
//                           "fase FIM --curto" e recusada (rc=2): o custo do plano sai so com "resumo --curto"
//   --json                  saida em JSON
//
// Ligacao uso -> tarefa: Claude Code: o `description` do Agent comeca com P<plano>.F<fase>.T<tarefa>
// (ou .D<n> para decisao do dono; fase 0, 1, 2b, ..., FIM); Codex: a marca esta no
// titulo da sessao; generico: coluna `tarefa`. Uso deduplicado (Claude: message.id; Codex: diferenca entre totais acumulados).
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, delimiter, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MARCA, TIPOS, zero, coletarClaude, coletarCodex, coletarGenerico, pastaDeTranscritos, pastaDoCodex, tokensDoUso, lerRequisicoes, usoDoRollout, lerCsv, chaveFase, valorFase, rotuloFase, compararFase } from './leitores.mjs';

export { TIPOS, zero, tokensDoUso, lerRequisicoes, pastaDeTranscritos, chaveFase, valorFase, rotuloFase, compararFase };
/** Compatibilidade: leitor do Claude Code. */
export const coletar = coletarClaude;
export { coletarClaude, coletarCodex, coletarGenerico, usoDoRollout, lerCsv };

/** Atribui a uma tarefa o uso sem marca (que nao e de subagente) dentro de janelas de tempo. */
export function aplicarJanelas(regs, janelas) {
  for (const r of regs) {
    if (r.tarefa || r.subagente) continue;
    const t = Date.parse(r.timestamp);
    const j = janelas.find((w) => t >= w.inicio && t <= w.fim);
    if (!j) continue;
    r.tarefa = j.tarefa; r.plano = j.plano; r.fase = j.fase;
  }
  return regs;
}

export function lerJanela(texto) {
  const m = /^P(\d+)\.(FIM|F\d+[a-zA-Z]?)\.([TD])(\d+)=([^,]+),(.+)$/.exec(texto);
  if (!m) throw new Error(`--janela invalida: ${texto} (esperado P<plano>.F<fase>.T<tarefa>=<inicio>,<fim>; fase 2b ou FIM; .D<n> para decisao)`);
  const inicio = Date.parse(m[5]); const fim = Date.parse(m[6]);
  if (Number.isNaN(inicio) || Number.isNaN(fim)) throw new Error(`--janela com data invalida: ${texto}`);
  return { tarefa: `P${m[1]}.${rotuloFase(m[2])}.${m[3]}${m[4]}`, plano: Number(m[1]), fase: valorFase(m[2]), inicio, fim };
}

/** `--coordenacao P<n>[.F<f>]=<inicio>,<fim>`: recurso para sessoes sem `sessoes-coordenacao` (D3/D14 (c)). */
export function lerCoordenacao(texto) {
  const m = /^P(\d+)(?:\.(FIM|F\d+[a-zA-Z]?))?=([^,]+),(.+)$/.exec(texto);
  if (!m) throw new Error(`--coordenacao invalida: ${texto} (esperado P<plano>[.F<fase>]=<inicio>,<fim>)`);
  const inicio = Date.parse(m[3]); const fim = Date.parse(m[4]);
  if (Number.isNaN(inicio) || Number.isNaN(fim)) throw new Error(`--coordenacao com data invalida: ${texto}`);
  return { plano: Number(m[1]), fase: m[2] ? valorFase(m[2]) : null, inicio, fim };
}

/** Marca (em `r.coordenacao`) o uso sem tarefa e fora de subagente que cai numa janela de coordenacao. Nao mexe em plano/fase/tarefa. */
export function aplicarCoordenacao(regs, janelas) {
  for (const r of regs) {
    if (r.tarefa || r.subagente) continue;
    const t = Date.parse(r.timestamp);
    const j = janelas.find((w) => t >= w.inicio && t <= w.fim);
    if (j) r.coordenacao = { plano: j.plano, fase: j.fase };
  }
  return regs;
}

// ───────────── Sessoes de coordenacao (P236.F9.T2; D3, D14, D16) ─────────────

/** "[a, b]" -> ['a','b'] (lista em linha do cabecalho); qualquer outra forma = lista vazia. */
function listaEmLinha(valor) {
  const m = /^\[\s*(.*?)\s*\](?:\s+#.*)?$/.exec(String(valor).trim());
  if (!m || m[1] === '') return [];
  return m[1].split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
}

/** Campos `sessoes-coordenacao` e `sessoes-liberadas` (`id@AAAA-MM-DD`) do cabecalho de um plano. So le o cabecalho; nunca o corpo. */
export function lerCamposDeSessao(texto) {
  const ls = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  const out = { coordenacao: [], liberadas: [] };
  if (ls[0] !== '---') return out;
  for (let i = 1; i < ls.length && ls[i] !== '---'; i++) {
    const m = /^(sessoes-coordenacao|sessoes-liberadas):\s*(.*)$/.exec(ls[i]);
    if (!m) continue;
    if (m[1] === 'sessoes-coordenacao') out.coordenacao.push(...listaEmLinha(m[2]));
    else out.liberadas.push(...listaEmLinha(m[2]).map((x) => x.split('@')[0]));
  }
  return out;
}

const IGNORA_PASTA = new Set(['node_modules', '.git']);
function planosEm(dir, acc) {
  for (const nome of readdirSync(dir).sort()) {
    if (IGNORA_PASTA.has(nome)) continue;
    const arq = join(dir, nome);
    let st; try { st = statSync(arq); } catch { continue; }
    if (st.isDirectory()) planosEm(arq, acc);
    else if (/^P\d+[-.].*\.md$/i.test(nome)) acc.push(arq);
  }
}

/**
 * Le os planos das pastas (recursivo, inclusive arquivo/: o custo de plano fechado tambem conta) e junta, por numero de plano,
 * as sessoes de coordenacao e as liberadas. Devolve { planos: Map<numero, { coordenacao:Set, liberadas:Set }>, avisos }.
 * `obrigatorias`: pasta pedida com --planos que nao existe vira aviso (a padrao ausente e normal).
 */
export function lerSessoesDosPlanos(pastas, obrigatorias = []) {
  const planos = new Map(); const avisos = [];
  for (const pasta of pastas) {
    if (!existsSync(pasta) || !statSync(pasta).isDirectory()) { if (obrigatorias.includes(pasta)) avisos.push(`pasta de --planos nao existe: ${pasta}`); continue; }
    const arquivos = []; planosEm(pasta, arquivos);
    for (const arq of arquivos.sort()) {
      let texto; try { texto = readFileSync(arq, 'utf8'); } catch { avisos.push(`plano ilegivel, ignorado: ${arq}`); continue; }
      const c = lerCamposDeSessao(texto);
      if (!c.coordenacao.length && !c.liberadas.length) continue;
      const n = Number(/^P(\d+)/i.exec(basename(arq))[1]);
      if (!planos.has(n)) planos.set(n, { coordenacao: new Set(), liberadas: new Set() });
      for (const id of c.coordenacao) planos.get(n).coordenacao.add(id);
      for (const id of c.liberadas) planos.get(n).liberadas.add(id);
    }
  }
  return { planos, avisos };
}

/**
 * Classifica as sessoes: dono (plano que a lista em `sessoes-coordenacao`) e "mista" (liberacao do dono em algum plano, ou listada em mais de
 * um plano). Sessao mista nunca entra inteira num plano: usa o recurso. Devolve { donos: Map<sessao, numero[]>, mistas: Set<sessao> }.
 */
export function classificarSessoes(planos) {
  const donos = new Map(); const mistas = new Set();
  for (const [n, p] of [...planos.entries()].sort((a, b) => a[0] - b[0])) {
    for (const id of p.coordenacao) donos.set(id, [...(donos.get(id) || []), n]);
    for (const id of p.liberadas) mistas.add(id);
  }
  for (const [id, ns] of donos) if (ns.length > 1) mistas.add(id);
  return { donos, mistas };
}

/**
 * Desempate da mensagem copiada entre sessoes (o leitor traz `copias`, as sessoes onde ela apareceu, ordenadas): ela fica com a sessao
 * DONA (pelo campo `sessoes-coordenacao`) do plano da marca; sem marca, com a primeira sessao dona, nao mista, em ordem de id; sem dona, com a de
 * menor id (a que o leitor ja escolheu). Deterministico: nao depende da ordem de leitura nem de readdir.
 */
export function escolherSessaoDona(regs, { donos, mistas }) {
  for (const r of regs) {
    if (!r.copias) continue;
    const donaDe = (s) => donos.get(s) || [];
    let escolhida;
    if (r.plano !== null && r.plano !== undefined) escolhida = r.copias.find((s) => donaDe(s).includes(r.plano) && !mistas.has(s));
    if (!escolhida) escolhida = r.copias.find((s) => donaDe(s).length === 1 && !mistas.has(s));
    if (escolhida) r.sessao = escolhida;
  }
  return regs;
}

/**
 * Atribui a coordenacao do plano dono todo o uso das sessoes do campo, fora de subagente marcado (inclui subagente sem marca da sessao).
 * Nao desfaz o que o horario (--coordenacao) ja atribuiu. Marca `coordenacao.origem = 'sessao'`. Sessao mista fica de fora.
 */
export function aplicarSessoes(regs, { donos, mistas }) {
  for (const r of regs) {
    if (r.tarefa || r.coordenacao || !r.sessao) continue;
    const ns = donos.get(String(r.sessao));
    if (!ns || ns.length !== 1 || mistas.has(String(r.sessao))) continue;
    r.coordenacao = { plano: ns[0], fase: null, origem: 'sessao' };
  }
  return regs;
}

/**
 * Respostas da sessao principal que acionaram um agente marcado (Agent/Task com description P<n>.F<f>.T<t>): Map<timestamp, plano>.
 * A resposta do transcrito e uma linha por bloco, todas com o mesmo message.id e instantes proximos; o registro de uso guarda o
 * instante de uma delas, entao o mapa cobre TODOS os instantes do mesmo id (deduplicado por id de mensagem). Varios agentes na mesma
 * resposta: vale o primeiro marcado. Le so o nome da ferramenta e a marca do description; nunca o texto da conversa.
 */
export function respostasComMarca(arquivo) {
  let texto; try { texto = readFileSync(arquivo, 'utf8'); } catch { return new Map(); }
  const msgs = new Map();
  for (const linha of texto.split('\n')) {
    if (!linha.includes('"assistant"')) continue;
    let o; try { o = JSON.parse(linha); } catch { continue; }
    if (o?.type !== 'assistant' || !o.message) continue;
    const id = o.message.id || o.requestId || o.uuid;
    if (!id) continue;
    if (!msgs.has(id)) msgs.set(id, { plano: null, tempos: new Set(), tokens: tokensDoUso(o.message.usage) });
    const m = msgs.get(id);
    m.tempos.add(String(o.timestamp || ''));
    if (m.plano === null && Array.isArray(o.message.content)) {
      for (const b of o.message.content) {
        if (b?.type !== 'tool_use' || !['Agent', 'Task'].includes(b.name)) continue;
        const x = MARCA.exec(String(b.input?.description || ''));
        if (x) { m.plano = Number(x[1]); break; }
      }
    }
  }
  // Chave = instante + tokens (o registro de uso nao guarda o id). Duas respostas na mesma chave com marcas diferentes (ou uma sem marca)
  // sao ambiguas: nenhuma e atribuida (nunca uma sobrescreve a outra).
  const porChave = new Map();
  for (const m of msgs.values()) {
    if (!m.tokens) continue;
    for (const t of m.tempos) {
      const k = chaveResposta(t, m.tokens);
      if (!porChave.has(k)) porChave.set(k, new Set());
      porChave.get(k).add(m.plano);
    }
  }
  const out = new Map();
  for (const [k, planos] of porChave) if (planos.size === 1 && !planos.has(null)) out.set(k, [...planos][0]);
  return out;
}

/** Chave de uma resposta no mapa de `respostasComMarca`: instante + os cinco tipos de token. */
export function chaveResposta(timestamp, tokens) {
  return `${timestamp}|${TIPOS.map((t) => tokens[t]).join(',')}`;
}

/**
 * Atribuicao por resposta (recurso): a resposta da sessao principal do Claude Code que acionou agente marcado P<n>... vai para a
 * coordenacao do plano n. So registros ainda sem tarefa, sem coordenacao e fora de subagente; `elegivel(sessao)` diz em quais sessoes vale.
 * `pastas`: pastas de transcritos onde procurar <sessao>.jsonl. Marca `coordenacao.origem = 'resposta'`.
 */
export function aplicarPorResposta(regs, { pastas, elegivel }) {
  const cache = new Map();
  const marcasDe = (sessao) => {
    if (!cache.has(sessao)) {
      const arq = pastas.map((p) => join(p, `${sessao}.jsonl`)).find((a) => existsSync(a));
      cache.set(sessao, arq ? respostasComMarca(arq) : new Map());
    }
    return cache.get(sessao);
  };
  for (const r of regs) {
    if (r.tarefa || r.subagente || r.coordenacao || r.ferramenta !== 'claude-code' || !r.sessao || !elegivel(String(r.sessao))) continue;
    const plano = marcasDe(String(r.sessao)).get(chaveResposta(r.timestamp, r.tokens));
    if (plano !== undefined) r.coordenacao = { plano, fase: null, origem: 'resposta' };
  }
  return regs;
}

/** Sessoes do plano para o relatorio: { campo: ids da lista nao mistos, mistas: ids mistos do plano }. null se o plano nao tem nenhuma. */
export function sessoesDoPlano(plano, planos, { mistas }) {
  const p = planos.get(plano);
  if (!p) return null;
  const campo = [...p.coordenacao].filter((id) => !mistas.has(id)).sort();
  const mi = [...new Set([...p.coordenacao, ...p.liberadas])].filter((id) => mistas.has(id)).sort();
  return campo.length || mi.length ? { campo, mistas: mi } : null;
}

/**
 * Valor de uma requisicao: { valor, moeda, aviso, faixa }. A moeda e a da linha de preco, ou a do arquivo de precos.
 * Sem preco o valor e nulo (nunca inventa). Linha generica com `valor` ja informado pela API usa esse valor.
 */
export function precificar(reg, tabela) {
  if (reg.valorInformado !== undefined) return { valor: reg.valorInformado, moeda: reg.moeda || tabela?.moeda || 'USD', aviso: null };
  const dia = reg.timestamp.slice(0, 10);
  const linhas = (tabela?.precos || []).filter((p) => p.modelo === reg.modelo && String(p.vigente_desde) <= dia);
  if (linhas.length === 0) return { valor: null, moeda: null, aviso: `sem preço para ${reg.modelo} em ${dia || 'data desconhecida'}` };
  const p = linhas.sort((a, b) => String(b.vigente_desde).localeCompare(String(a.vigente_desde)))[0];
  let v = 0;
  for (const t of TIPOS) v += (reg.tokens[t] / 1e6) * (Number(p.por_milhao?.[t]) || 0);
  return { valor: v, moeda: p.moeda || tabela?.moeda || 'USD', aviso: null, faixa: p.vigente_desde };
}

export function lerTabelaDePrecos(arquivo) {
  if (!existsSync(arquivo)) return null;
  try { return JSON.parse(readFileSync(arquivo, 'utf8')); } catch { return null; }
}

/**
 * Tabela de preços combinada (P231): `.ai/local/precos-de-modelo.json` (override manual, se existir
 * linha pro modelo) tem prioridade; sem override, cai para `.ai/cache/precos-sugeridos.json`
 * (gerado pelo `init`/`update` do toolkit, sempre em USD). Modelo com linha nos dois: só a do local entra
 * (nunca mistura data de vigência de um com o outro para o mesmo modelo).
 */
export function lerTabelaCombinada(cwd) {
  const local = lerTabelaDePrecos(join(cwd, '.ai', 'local', 'precos-de-modelo.json'));
  const cache = lerTabelaDePrecos(join(cwd, '.ai', 'cache', 'precos-sugeridos.json'));
  if (!local) return cache;
  if (!cache) return local;
  const modelosNoLocal = new Set(local.precos.map((p) => p.modelo));
  return { moeda: local.moeda || cache.moeda, precos: [...local.precos, ...cache.precos.filter((p) => !modelosNoLocal.has(p.modelo))] };
}

const novoGrupo = () => ({ tokens: zero(), valores: {}, parcial: false, requisicoes: 0 });
function somarEm(g, tokens, valor, moeda) {
  for (const t of TIPOS) g.tokens[t] += tokens[t];
  g.requisicoes++;
  if (valor === null) g.parcial = true; else g.valores[moeda] = (g.valores[moeda] || 0) + valor;
}
function juntar(grupos) {
  const s = novoGrupo();
  for (const g of grupos) {
    for (const t of TIPOS) s.tokens[t] += g.tokens[t];
    s.requisicoes += g.requisicoes;
    if (g.parcial) s.parcial = true;
    for (const [m, v] of Object.entries(g.valores)) s.valores[m] = (s.valores[m] || 0) + v;
  }
  return s;
}

function avisosDeSemPreco(semPreco) {
  return [...semPreco.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([modelo, dias]) => {
    const d = [...dias].sort();
    return d.length === 1 ? `sem preço para ${modelo} em ${d[0]}` : `sem preço para ${modelo} em ${d.length} datas, de ${d[0]} a ${d[d.length - 1]}`;
  });
}

/** Soma por tarefa, ferramenta, papel e modelo. Uso sem tarefa do plano fica fora das somas (aparece em `semTarefa`). */
export function agregar(regs, tabela, plano, fase = null, { papel = false } = {}) {
  const semPreco = new Map(); // modelo -> dias sem preco (um aviso por modelo, nao um por dia)
  const porTarefa = new Map();
  const semTarefa = { principal: novoGrupo(), subagentes: novoGrupo() };
  const faseK = fase === null ? null : chaveFase(fase);
  const coord = new Map(); // fase da coordenacao (ou null = do plano todo) -> grupo
  for (const r of regs) {
    const doPlano = r.plano === plano && (faseK === null || chaveFase(r.fase) === faseK);
    const { valor, moeda, aviso } = precificar(r, tabela);
    if (papel && !r.tarefa && (!r.subagente || r.coordenacao?.origem === 'sessao') && r.coordenacao && r.coordenacao.plano === plano) {
      const cf = r.coordenacao.fase;
      if (faseK === null || (cf !== null && chaveFase(cf) === faseK)) {
        const k = cf === null ? '' : chaveFase(cf);
        if (!coord.has(k)) coord.set(k, { fase: cf, ...novoGrupo() });
        somarEm(coord.get(k), r.tokens, valor, moeda);
        if (aviso) { if (!semPreco.has(r.modelo)) semPreco.set(r.modelo, new Set()); semPreco.get(r.modelo).add(r.timestamp.slice(0, 10) || 'data desconhecida'); }
        continue;
      }
    }
    if (aviso && doPlano) { if (!semPreco.has(r.modelo)) semPreco.set(r.modelo, new Set()); semPreco.get(r.modelo).add(r.timestamp.slice(0, 10) || 'data desconhecida'); }
    if (!doPlano) {
      const alheia = r.coordenacao && r.coordenacao.plano !== plano; // coordenacao de OUTRO plano (campo, resposta ou horario): nao e "geral"
      if (r.plano === null && fase === null && !alheia) somarEm(r.subagente ? semTarefa.subagentes : semTarefa.principal, r.tokens, valor, moeda);
      continue;
    }
    const chave = `${r.tarefa}|${r.ferramenta}|${r.papel}|${r.modelo}`;
    let l = porTarefa.get(chave);
    if (!l) { l = { tarefa: r.tarefa, fase: r.fase, ferramenta: r.ferramenta, papel: r.papel, modelo: r.modelo, ...novoGrupo() }; porTarefa.set(chave, l); }
    somarEm(l, r.tokens, valor, moeda);
  }
  const linhas = [...porTarefa.values()].sort((a, b) => compararFase(a.fase, b.fase) || a.tarefa.localeCompare(b.tarefa, 'en', { numeric: true }) || a.ferramenta.localeCompare(b.ferramenta) || a.papel.localeCompare(b.papel));
  const fases = [...new Set(linhas.map((l) => l.fase))].map((f) => ({ fase: f, ...juntar(linhas.filter((l) => l.fase === f)) }));
  const chaveFm = new Map();
  for (const l of linhas) {
    const k = `${l.ferramenta}|${l.modelo}`;
    chaveFm.set(k, [...(chaveFm.get(k) || []), l]);
  }
  const porFerramenta = [...chaveFm.entries()].map(([k, ls]) => ({ ferramenta: ls[0].ferramenta, modelo: ls[0].modelo, ...juntar(ls) }));
  const resultado = { linhas, fases, porFerramenta, total: juntar(linhas), semTarefa, avisos: avisosDeSemPreco(semPreco) };
  if (!papel) return resultado;
  const porPapelDe = (ls) => {
    const m = new Map();
    for (const l of ls) m.set(l.papel, [...(m.get(l.papel) || []), l]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([p, g]) => ({ papel: p, ...juntar(g) }));
  };
  const grupos = [...coord.values()].sort((a, b) => (a.fase === null ? -1 : b.fase === null ? 1 : compararFase(a.fase, b.fase)));
  const totalCoord = juntar(grupos);
  resultado.fases = resultado.fases.map((f) => ({ ...f, porPapel: porPapelDe(linhas.filter((l) => l.fase === f.fase)), coordenacao: coord.get(chaveFase(f.fase)) || null }));
  resultado.porPapel = porPapelDe(linhas);
  resultado.totalTarefas = resultado.total;
  resultado.coordenacao = { total: totalCoord, fases: grupos, geral: fase === null ? semTarefa.principal : null };
  resultado.total = juntar([resultado.total, totalCoord]); // D3: a coordenacao entra no total, como parcela separada
  resultado.avisos = avisosDeSemPreco(semPreco);
  return resultado;
}

/** Regrava docs/ai/custos/INDEX.md a partir dos arquivos que já existem na pasta (nunca guarda estado à parte). */
export function regenerarIndiceCustos(dir) {
  if (!existsSync(dir)) return;
  const re = /^P(\d+)(?:-(?:F(\d+[a-z]?)|(FIM)))?-custo-(\d{4}-\d{2}-\d{2})\.md$/;
  const linhas = readdirSync(dir).filter((f) => re.test(f)).map((f) => {
    const m = re.exec(f);
    return { plano: Number(m[1]), fase: m[2] || m[3] || null, data: m[4], arq: f };
  }).sort((a, b) => b.data.localeCompare(a.data) || b.plano - a.plano || (a.fase === null || b.fase === null ? (a.fase === null) - (b.fase === null) : compararFase(b.fase, a.fase)));
  const L = ['# Índice de relatórios de custo', '', 'Gerado por `sg-custo`; não editar à mão (é reconstruído a cada `custo.mjs ... --gravar`).', '', '| Data | Plano | Fase | Relatório |', '|---|---|---|---|'];
  for (const l of linhas) L.push(`| ${l.data} | P${l.plano} | ${l.fase === null ? '—' : rotuloFase(l.fase)} | [${l.arq}](./${l.arq}) |`);
  // Planilha do `seedgrid-ai custo consolidar`: so entra no indice quando o arquivo existe (sem ele o indice nao muda).
  if (existsSync(join(dir, 'resumo-custos.xlsx'))) L.push('', '## Planilha', '', '- [resumo-custos.xlsx](./resumo-custos.xlsx)');
  writeFileSync(join(dir, 'INDEX.md'), L.join('\n') + '\n', 'utf8');
}

/** Conta as demandas registradas da fase (docs/ai/demands/P<plano>.F<fase>.DEM*). */
export function consultasAoFonte(raiz, plano, fase) {
  const dir = join(raiz, 'docs', 'ai', 'demands');
  if (!existsSync(dir)) return 0;
  const re = new RegExp(`^P${plano}\\.${rotuloFase(fase)}\\.DEM\\d+`);
  return readdirSync(dir).filter((f) => re.test(f)).length;
}

export function fmtTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)} mil`;
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
/** Valor de um grupo: uma parcela por moeda (nao se somam moedas diferentes). */
export function fmtValor(g) {
  const partes = Object.entries(g.valores).sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => `${m} ${v.toFixed(2).replace('.', ',')}`);
  if (partes.length === 0) return g.parcial ? '— (sem preço)' : '—';
  return partes.join(' + ') + (g.parcial ? ' (parcial)' : '');
}
const criado = (g) => g.tokens.cache_criado_5m + g.tokens.cache_criado_1h;
const colunasTokens = (g) => `${fmtTokens(g.tokens.entrada)} | ${fmtTokens(g.tokens.saida)} | ${fmtTokens(g.tokens.cache_lido)} | ${fmtTokens(criado(g))}`;

export function relatorio(ag, { plano, fase, raiz = '.', data = '' }) {
  const L = [`# Custo do P${plano}${fase === null ? '' : ` — fase ${rotuloFase(fase)}`}${data ? ` (${data})` : ''}`, ''];
  L.push('| Tarefa | Ferramenta | Papel | Modelo | Entrada | Saída | Cache lido | Cache criado | Valor |', '|---|---|---|---|---:|---:|---:|---:|---:|');
  for (const l of ag.linhas) L.push(`| ${l.tarefa || '(sem tarefa)'} | ${l.ferramenta} | ${l.papel} | ${l.modelo} | ${colunasTokens(l)} | ${fmtValor(l)} |`);
  L.push('', '## Por fase', '', '| Fase | Entrada | Saída | Cache lido | Cache criado | Valor | Consultas ao fonte |', '|---|---:|---:|---:|---:|---:|---:|');
  for (const f of ag.fases) L.push(`| ${rotuloFase(f.fase)} | ${colunasTokens(f)} | ${fmtValor(f)} | ${consultasAoFonte(raiz, plano, f.fase)} |`);
  if (new Set(ag.porFerramenta.map((x) => x.ferramenta)).size > 1 || ag.porFerramenta.length > 1) {
    L.push('', '## Por ferramenta e modelo', '', '| Ferramenta | Modelo | Entrada | Saída | Cache lido | Cache criado | Valor |', '|---|---|---:|---:|---:|---:|---:|');
    for (const x of ag.porFerramenta) L.push(`| ${x.ferramenta} | ${x.modelo} | ${colunasTokens(x)} | ${fmtValor(x)} |`);
  }
  if (ag.porPapel) {
    L.push('', '## Por papel', '', '| Fase | Papel | Entrada | Saída | Cache lido | Cache criado | Valor |', '|---|---|---:|---:|---:|---:|---:|');
    for (const f of ag.fases) {
      for (const p of f.porPapel) L.push(`| ${rotuloFase(f.fase)} | ${p.papel} | ${colunasTokens(p)} | ${fmtValor(p)} |`);
      if (f.coordenacao) L.push(`| ${rotuloFase(f.fase)} | Coordenação | ${colunasTokens(f.coordenacao)} | ${fmtValor(f.coordenacao)} |`);
    }
    for (const p of ag.porPapel) L.push(`| Total | ${p.papel} | ${colunasTokens(p)} | ${fmtValor(p)} |`);
    const doPlano = ag.coordenacao.fases.find((c) => c.fase === null);
    if (doPlano) L.push(`| Plano | Coordenação | ${colunasTokens(doPlano)} | ${fmtValor(doPlano)} |`);
    L.push(`| Total | Coordenação | ${colunasTokens(ag.coordenacao.total)} | ${ag.coordenacao.total.requisicoes > 0 ? fmtValor(ag.coordenacao.total) : 'Coordenação: não medida'} |`);
  }
  L.push('', `**Total do plano:** entrada ${fmtTokens(ag.total.tokens.entrada)} · saída ${fmtTokens(ag.total.tokens.saida)} · cache lido ${fmtTokens(ag.total.tokens.cache_lido)} · cache criado ${fmtTokens(criado(ag.total))} · valor ${fmtValor(ag.total)}${ag.total.parcial ? ' — total PARCIAL: faltou preço' : ''}`);
  if (ag.porPapel) L.push('', ag.coordenacao.total.requisicoes > 0 ? `Tarefas: ${fmtValor(ag.totalTarefas)} + coordenação: ${fmtValor(ag.coordenacao.total)} = ${fmtValor(ag.total)}.` : `Tarefas: ${fmtValor(ag.totalTarefas)} + coordenação: não medida.`);
  if (ag.coordenacao?.sessoes) {
    const s = ag.coordenacao.sessoes;
    if (s.campo.length) L.push('', `Sessões de coordenação do plano (campo sessoes-coordenacao): ${s.campo.join(', ')}.`);
    if (s.mistas.length) L.push('', `Sessões mistas (liberação do dono; coordenação só por horário e por resposta): ${s.mistas.join(', ')}.`);
  }
  if (ag.coordenacao?.geral && ag.coordenacao.geral.requisicoes > 0 && ag.coordenacao.total.requisicoes > 0) L.push('', `Coordenação geral (fora do total): ${ag.coordenacao.geral.requisicoes} requisições, entrada ${fmtTokens(ag.coordenacao.geral.tokens.entrada)}, saída ${fmtTokens(ag.coordenacao.geral.tokens.saida)}, valor ${fmtValor(ag.coordenacao.geral)}.`);
  const resto = (g) => `${g.requisicoes} requisições, saída ${fmtTokens(g.tokens.saida)}, cache lido ${fmtTokens(g.tokens.cache_lido)}`;
  if (ag.semTarefa.principal.requisicoes > 0) L.push('', `Uso sem tarefa atribuída, fora de subagente (fora das somas acima; use --janela e --sessao, ou a marca no título da sessão do Codex): ${resto(ag.semTarefa.principal)}.`);
  if (ag.semTarefa.subagentes.requisicoes > 0) L.push('', `Subagentes sem marca P<plano>.F<fase>.T<tarefa> no description (fora das somas acima): ${resto(ag.semTarefa.subagentes)}.`);
  for (const a of ag.avisos) L.push('', `Aviso: ${a}.`);
  return L.join('\n') + '\n';
}

/** Valor de um grupo para a linha Custo: (PR1): "US$ 1,23"; outra moeda pelo codigo ("BRL 2,00"); sem preco, tokens. */
export function fmtCurto(g) {
  const partes = Object.entries(g.valores).sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => `${m === 'USD' ? 'US$' : m} ${v.toFixed(2).replace('.', ',')}`);
  if (partes.length === 0) return `saída ${fmtTokens(g.tokens.saida)} tokens (sem preço)`;
  return partes.join(' + ') + (g.parcial ? ' (parcial)' : '');
}

/** Linha "  - Custo: <total> · <papel> <valor> · ..." de uma tarefa (id normalizado, ex.: P9.F1.T1), ou "sem uso marcado". */
export function linhaCustoTarefa(ag, id) {
  const ls = ag.linhas.filter((l) => l.tarefa === id);
  if (ls.length === 0) return '  - Custo: sem uso marcado';
  const porPapel = new Map();
  for (const l of ls) porPapel.set(l.papel, [...(porPapel.get(l.papel) || []), l]);
  const partes = [...porPapel.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([p, g]) => `${p} ${fmtCurto(juntar(g))}`);
  return `  - Custo: ${[fmtCurto(juntar(ls)), ...partes].join(' · ')}`;
}

function textoJanela(janelas, plano, faseK) {
  const js = janelas.filter((w) => w.plano === plano && (faseK === null || (w.fase !== null && chaveFase(w.fase) === faseK)));
  return js.map((w) => {
    const i = new Date(w.inicio).toISOString().slice(0, 16); const f = new Date(w.fim).toISOString().slice(0, 16);
    return i.slice(0, 10) === f.slice(0, 10) ? `${i}/${f.slice(11)}` : `${i}/${f}`;
  }).join('; ');
}

/**
 * Bloco de resumo para colar no plano (contrato da P236): "**Custo da fase F2:** ..." (fase) ou "**Custo do plano:** ..."
 * (plano todo e fase FIM), com "- Por papel", "- Coordenacao" e "- Detalhe". `detalhe`/`planilha` sao { nome, href } ou null.
 */
export function blocoCusto(ag, { fase, janelas = [], plano, detalhe = null, planilha = null }) {
  const doPlano = fase === null || chaveFase(fase) === 'FIM';
  const medida = ag.coordenacao.total.requisicoes > 0;
  const rotulo = `**Custo ${doPlano ? 'do plano' : `da fase ${rotuloFase(fase)}`}:**`;
  if (ag.linhas.length === 0 && !medida) return `${rotulo} sem uso marcado\n`;
  const L = [`${rotulo} ${fmtCurto(ag.total)} (tarefas ${fmtCurto(ag.totalTarefas)} · coordenação ${medida ? fmtCurto(ag.coordenacao.total) : 'não medida'})`];
  L.push(`- Por papel: ${ag.porPapel.length ? ag.porPapel.map((p) => `${p.papel} ${fmtCurto(p)}`).join(' · ') : 'sem uso marcado'}`);
  const j = medida ? textoJanela(janelas, plano, fase === null ? null : chaveFase(fase)) : '';
  L.push(medida ? `- Coordenação: ${fmtCurto(ag.coordenacao.total)} (sessão principal${ag.coordenacao.sessoes?.campo.length ? `; sessões ${ag.coordenacao.sessoes.campo.map((x) => x.slice(0, 8)).join(', ')}` : ''}${j ? `; janela ${j}` : ''})` : '- Coordenação: não medida');
  if (detalhe) L.push(`- Detalhe: [${detalhe.nome}](${detalhe.href})${planilha ? ` · planilha: [${planilha.nome}](${planilha.href})` : ''}`);
  return L.join('\n') + '\n';
}

const ARG_SEGURO = /^[\p{L}\p{N}_@:./\\ =,-]+$/u;
/**
 * Acha o executavel `nome` so pelo PATH, sem usar a pasta atual: ignora entrada vazia, `.` e a que resolve para o cwd (sem diferenciar
 * maiusculas no Windows), e no Windows tenta .exe/.cmd/.bat (via PATHEXT). Devolve o caminho ABSOLUTO do primeiro achado ou null.
 */
export function acharCli(nome = 'seedgrid-ai', { env = process.env, cwd = process.cwd(), plataforma = process.platform } = {}) {
  const win = plataforma === 'win32';
  const chaveDoPath = Object.keys(env).find((k) => (win ? k.toLowerCase() === 'path' : k === 'PATH'));
  const bruto = chaveDoPath ? String(env[chaveDoPath] || '') : '';
  const norm = (p) => (win ? resolve(cwd, p).toLowerCase() : resolve(cwd, p));
  const aqui = norm('.');
  const exts = win ? String(env.PATHEXT || env.Pathext || '.EXE;.CMD;.BAT').split(';').map((e) => e.trim().toLowerCase()).filter((e) => ['.exe', '.cmd', '.bat'].includes(e)) : [''];
  for (const entrada of bruto.split(win ? ';' : delimiter)) {
    const dir = entrada.trim().replace(/^"(.*)"$/, '$1');
    if (dir === '' || dir === '.' || norm(dir) === aqui) continue;
    for (const ext of exts) {
      const cand = resolve(cwd, dir, nome + ext);
      try {
        if (!existsSync(cand)) continue;
        if (!win) accessSync(cand, constants.X_OK);
        return cand;
      } catch { /* sem permissao de execucao: proximo */ }
    }
  }
  return null;
}

/** Roda o seedgrid-ai pelo caminho absoluto `cli` (de acharCli). `herdar`: a saida vai direto para o terminal. Shell so para .cmd/.bat. */
export function executarCli(args, { herdar = false, cli, cwd = process.cwd(), env = process.env } = {}) {
  const shell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(extname(cli));
  const quote = (a) => (/\s/.test(a) ? `"${a}"` : a);
  const r = spawnSync(shell ? `"${cli}"` : cli, shell ? args.map(quote) : args, { shell, cwd, env, encoding: 'utf8', timeout: herdar ? undefined : 60000, stdio: herdar ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
  return { status: r.status, stdout: r.stdout || '' };
}

/**
 * `custo.mjs consolidar ...`: a planilha e gerada pelo CLI do toolkit (o escritor de .xlsx fica no pacote dele, nao na pasta do
 * produto). Repassa os argumentos; sem o CLI no PATH (ou numa versao sem o comando `custo`) imprime o comando exato e sai com 2.
 */
export function repassarConsolidar(args, { executar = executarCli, localizar = acharCli, cwd = process.cwd(), env = process.env, erro = (s) => process.stderr.write(s) } = {}) {
  const linha = ['seedgrid-ai', 'custo', 'consolidar', ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  const cli = localizar('seedgrid-ai', { env, cwd });
  const opcoes = { cli, cwd, env };
  const ajuda = cli ? executar(['--help'], opcoes) : { status: 1, stdout: '' };
  if (!cli || ajuda.status !== 0 || !/\bcusto\b/.test(ajuda.stdout)) {
    erro(`o comando seedgrid-ai com "custo consolidar" nao foi achado no PATH fora da pasta atual (ou e uma versao antiga). Rode: ${linha}\n`);
    return 2;
  }
  if (!args.every((a) => ARG_SEGURO.test(a))) {
    erro(`argumento com caractere que nao pode ser repassado com seguranca. Rode voce mesmo: ${linha}\n`);
    return 2;
  }
  return executar(['custo', 'consolidar', ...args], { ...opcoes, herdar: true }).status ?? 1;
}

function planoNumero(arg) {
  const m = /^\d+$/.test(arg) ? [null, arg] : /(?:^|[\\/])P(\d+)-/.exec(arg);
  return m ? Number(m[1]) : null;
}

/** Junta os registros das fontes pedidas (ou detectadas). Devolve { regs, avisos }. */
export function coletarFontes(opt, cwd, home = undefined) {
  const avisos = [];
  const regs = [];
  let fontes = opt.fonte;
  if (fontes.length === 0) {
    fontes = [];
    if (opt.transcritos.length || existsSync(pastaDeTranscritos(cwd, home))) fontes.push('claude-code');
    if (opt.codex || existsSync(pastaDoCodex(home))) fontes.push('codex');
  }
  for (const f of fontes) {
    if (f === 'claude-code') for (const p of opt.transcritos) if (!existsSync(p)) avisos.push(`pasta de --transcritos nao existe: ${p}`);
    if (f === 'claude-code') regs.push(...coletarClaude(opt.transcritos.length ? opt.transcritos : [pastaDeTranscritos(cwd, home)]));
    else if (f === 'codex') regs.push(...coletarCodex(opt.codex || pastaDoCodex(home), opt.projeto.length ? opt.projeto : [cwd], avisos));
    else if (/^(json|csv):/.test(f)) regs.push(...coletarGenerico(resolve(cwd, f.slice(f.indexOf(':') + 1)), f.slice(0, f.indexOf(':'))));
    else throw new Error(`--fonte invalida: ${f} (claude-code, codex, json:<arquivo> ou csv:<arquivo>)`);
  }
  return { regs, avisos };
}

export function main(argv, { cwd = process.cwd(), home = undefined, saida = (s) => process.stdout.write(s), erro = (s) => process.stderr.write(s), executar = executarCli, localizar = acharCli } = {}) {
  if (argv[0] === 'consolidar') return repassarConsolidar(argv.slice(1), { executar, localizar, cwd, erro });
  const pos = []; const opt = { transcritos: [], janela: [], fonte: [], projeto: [], coordenacao: [], planos: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json' || a === '--gravar' || a === '--sem-gravar' || a === '--curto' || a === '--por-resposta') opt[a.slice(2)] = true;
    else if (['--precos', '--sessao', '--codex', '--destino'].includes(a)) opt[a.slice(2)] = argv[++i];
    else if (['--transcritos', '--janela', '--fonte', '--projeto', '--coordenacao', '--planos'].includes(a)) opt[a.slice(2)].push(argv[++i]);
    else pos.push(a);
  }
  const plano = pos[0] ? planoNumero(pos[0]) : null;
  const modo = pos[1];
  const fase = modo === 'fase' && pos[2] ? valorFase(pos[2]) : null;
  const mt = modo === 'tarefa' && pos[2] ? /^P(\d+)\.(FIM|F\d+[a-zA-Z]?)\.([TD])(\d+)$/.exec(pos[2]) : null;
  const tarefaId = mt && Number(mt[1]) === plano ? `P${mt[1]}.${rotuloFase(mt[2])}.${mt[3]}${mt[4]}` : null;
  if (plano === null || !['resumo', 'fase', 'tarefa'].includes(modo) || (modo === 'fase' && fase === null) || (modo === 'tarefa' && tarefaId === null)) {
    erro('uso: custo.mjs <plano> resumo | <plano> fase <fase: 1, F1, 3b, FIM> | <plano> tarefa <P1.F1.T1> [--curto] [--fonte claude-code|codex|json:arq|csv:arq] [--transcritos pasta (repetivel)] [--codex pasta] [--projeto pasta] [--precos arquivo] [--sessao id] [--janela P1.F1.T1=ini,fim (ou P1.FIM.T1, P1.F0.D2)] [--coordenacao P1[.F1]=ini,fim] [--planos pasta (repetivel)] [--por-resposta] [--destino pasta] [--sem-gravar] [--curto] [--json]\n');
    return 2;
  }
  if (opt.curto && modo === 'fase' && chaveFase(fase) === 'FIM') {
    erro('o custo do plano sai com `resumo --curto`; a fase FIM não tem custo próprio\n');
    return 2;
  }
  let regs; let avisosLeitura; let sessoes = null; let infoSessoes = null; let avisosSessoes = [];
  try {
    ({ regs, avisos: avisosLeitura } = coletarFontes(opt, cwd, home));
    if (opt.sessao) regs = regs.filter((r) => String(r.sessao).startsWith(opt.sessao));
    regs = aplicarJanelas(regs, opt.janela.map(lerJanela));
    regs = aplicarCoordenacao(regs, opt.coordenacao.map(lerCoordenacao));
    const pastasPlanos = opt.planos.length ? opt.planos.map((p) => resolve(cwd, p)) : [join(cwd, 'docs', 'ai', 'plans')];
    const lidos = lerSessoesDosPlanos(pastasPlanos, opt.planos.map((p) => resolve(cwd, p)));
    avisosSessoes = lidos.avisos;
    if (lidos.planos.size > 0) {
      infoSessoes = classificarSessoes(lidos.planos);
      regs = aplicarSessoes(escolherSessaoDona(regs, infoSessoes), infoSessoes);
      const pastasTranscritos = (opt.transcritos.length ? opt.transcritos : [pastaDeTranscritos(cwd, home)]).map((p) => resolve(p));
      regs = aplicarPorResposta(regs, { pastas: pastasTranscritos, elegivel: (s) => infoSessoes.mistas.has(s) });
      sessoes = sessoesDoPlano(plano, lidos.planos, infoSessoes);
    }
    if (opt['por-resposta']) regs = aplicarPorResposta(regs, { pastas: (opt.transcritos.length ? opt.transcritos : [pastaDeTranscritos(cwd, home)]).map((p) => resolve(p)), elegivel: () => true });
  } catch (e) { erro(`${e.message}\n`); return 2; }
  const tabela = opt.precos ? lerTabelaDePrecos(opt.precos) : lerTabelaCombinada(cwd);
  const ag = agregar(regs, tabela, plano, fase, { papel: true });
  if (!tabela) ag.avisos.unshift(`tabela de preços ausente ou ilegível (${opt.precos || '.ai/local/precos-de-modelo.json e .ai/cache/precos-sugeridos.json'}); mostrando só tokens`);
  ag.avisos.unshift(...avisosLeitura, ...avisosSessoes);
  if (sessoes) ag.coordenacao.sessoes = sessoes;
  const data = new Date().toISOString().slice(0, 10);
  if (modo === 'tarefa') { saida(linhaCustoTarefa(ag, tarefaId) + '\n'); return 0; } // uma linha para o plano: nao grava relatorio
  const texto = relatorio(ag, { plano, fase, raiz: cwd, data });
  const dir = opt.destino ? resolve(cwd, opt.destino) : join(cwd, 'docs', 'ai', 'custos');
  const nome = `P${plano}${fase === null ? '' : `-${rotuloFase(fase)}`}-custo-${data}.md`;
  const gravar = !opt['sem-gravar'];
  if (opt.json) saida(JSON.stringify({ plano, fase, ...ag }, null, 2) + '\n');
  else if (opt.curto) {
    const rel = (n) => (opt.destino ? `${opt.destino.replace(/\\/g, '/').replace(/\/+$/, '')}/${n}` : `docs/ai/custos/${n}`);
    const planilha = existsSync(join(dir, 'resumo-custos.xlsx')) ? { nome: 'resumo-custos.xlsx', href: rel('resumo-custos.xlsx') } : null;
    saida(blocoCusto(ag, { fase, janelas: opt.coordenacao.map(lerCoordenacao), plano, detalhe: gravar ? { nome, href: rel(nome) } : null, planilha }));
  } else saida(texto);
  if (gravar) {
    mkdirSync(dir, { recursive: true });
    const arq = join(dir, nome);
    writeFileSync(arq, texto, 'utf8');
    const arqJson = arq.replace(/\.md$/, '.json');
    writeFileSync(arqJson, JSON.stringify({ plano, fase, ...ag }, null, 2) + '\n', 'utf8'); // o consolidar le este arquivo
    regenerarIndiceCustos(dir);
    erro(`gravado: ${arq}\n`);
    erro(`dados: ${arqJson}\n`);
    erro(`índice: ${join(dir, 'INDEX.md')}\n`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
