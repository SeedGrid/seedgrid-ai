#!/usr/bin/env node
// Quadro de status de um plano por fase (so le o arquivo do plano; nao altera nada).
//
//   node status-quadro.mjs <plano.md | numero> [--dir <pasta>]...
//
// <numero>: procura P<numero>-*.md (recursivo) em --dir (repetivel) ou, sem --dir, em docs/ai/plans (host) e
// seedgrid-platform-work/planos (plataforma; tambem ../seedgrid-platform-work/planos). Mais de um achado = erro com a lista.
// Reaproveita o parser de sg-plan-goal/scripts/controle.mjs (mesmo formato de plano).
// O impedimento vem do estado REAL do depende-de; a linha "Pendencia:" entra so como nota secundaria (pode estar velha).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lerPendencia, lerPlano } from '../../sg-plan-goal/scripts/controle.mjs';

const MAX_DESC = 90;
const MAX_NOTA = 140;
const RE_PODE = /s[óo] com (o |a )?["“”]?(pode|autoriza)|aguarda(ndo)? (o )?["“”]pode|com o ["“”]pode["“”] do dono/i;
const RE_PERGUNTA = /PERGUNTA AO DONO/i;
const RE_MANUAL = /a[çc][ãa]o manual do dono/i;
const RE_TESTE_DONO = /teste real do dono/i; // só conta quando o responsável (Quem resolve) inclui "dono"
const RE_DONO = /\bdono\b/i;
const MAX_PERGUNTA = 300;

/** Corta em fim de palavra, sem deixar parêntese ou crase aberta, e acrescenta … quando cortou. */
export function corta(s, n) {
  if (s.length <= n) return s;
  let c = s.slice(0, n - 1);
  if (!/\s/.test(s[n - 1])) { const i = c.search(/\s\S*$/); if (i > 0) c = c.slice(0, i); }
  c = c.trimEnd();
  for (;;) {
    const abre = c.split('(').length - c.split(')').length;
    const crase = c.split('`').length - 1;
    if (abre > 0) c = c.slice(0, c.lastIndexOf('(')).trimEnd();
    else if (crase % 2) c = c.slice(0, c.lastIndexOf('`')).trimEnd();
    else break;
  }
  return c.replace(/[\s,;:—–-]+$/, '') + '…';
}
const numTarefa = (id) => Number(/T(\d+)$/.exec(id)?.[1] ?? 0);
const cel = (s) => String(s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();

/** Todas as linhas `Pendencia...:` do corpo da tarefa que nao estao marcadas RESOLVIDA, ja lidas. */
function pendenciasAbertas(corpo) {
  const linhas = corpo.filter((l) => /^\s*[-*]\s+Pend[eê]ncia/i.test(l));
  const saida = [];
  for (const l of linhas) {
    const limpa = l.replace(/^(\s*[-*]\s+Pend[eê]ncia)[^:]*:/i, '$1:');
    const p = lerPendencia([limpa]);
    if (p && !/\bRESOLVID[AO]\b/i.test(p.texto.slice(0, 80))) saida.push(p);
  }
  return saida;
}

export function titulo(t) {
  const m = /\*\*\S+\s+(.+?)\*\*/.exec(t.cabecalho);
  return (m ? m[1] : t.id).replace(/\s*\(`?depende-de.*$/, '').trim();
}

/** Monta o modelo do quadro a partir do texto do plano. */
export function montarQuadro(texto) {
  const plano = lerPlano(texto);
  const porId = new Map(plano.todas.map((t) => [t.id, t]));
  const numero = /^numero:\s*"?(\d+)/m.exec(texto)?.[1] ?? null;
  const h1 = /^#\s+(.+)$/m.exec(texto)?.[1]?.replace(/^Tarefas:\s*/i, '') ?? '';
  const prefixo = plano.todas.length ? plano.todas[0].id.split('.')[0] + '.' : '';
  const curto = (id) => (prefixo && id.startsWith(prefixo) ? id.slice(prefixo.length) : id);
  const dono = { perguntas: [], pode: [], manuais: [] };
  const prontas = [];

  const fases = plano.fases.map((f) => {
    const linhas = [...f.tarefas].sort((a, b) => numTarefa(a.id) - numTarefa(b.id)).map((t) => {
      const pend = t.estado === 'x' ? [] : pendenciasAbertas(t.corpo);
      const falta = t.dependeDe.filter((d) => { const x = porId.get(d); return !x || x.estado !== 'x'; });
      const faltaTxt = falta.map((d) => { const x = porId.get(d); return x ? `${curto(d)} [${x.estado}]` : `${d} (fora do plano, não conferido)`; });
      const gate = t.estado === ' ' && (RE_PODE.test(t.cabecalho) || pend.some((p) => RE_PODE.test(p.texto)));
      let status;
      if (t.estado === 'x') status = '✅';
      else if (t.estado === '~') status = '🔄';
      else if (t.estado === '>') status = '`[>]` adiado';
      else if (t.estado === '?') status = '`[?]` decisão do dono';
      else if (pend.some((p) => /PARCIAL/i.test(p.texto))) status = '🟡 parcial';
      else if (gate) status = '⛔';
      else status = '⏳';

      const imp = [];
      if (t.estado !== 'x') {
        if (faltaTxt.length) imp.push('depende de ' + faltaTxt.join(', '));
        if (gate) imp.push('aguarda o "pode" do dono');
        if (t.estado === '?') imp.push('aguarda resposta do dono');
        const nota = pend[0];
        if (nota) {
          const quem = nota.quem ? ` (${nota.quem})` : '';
          const velha = !faltaTxt.length && /aguarda/i.test(nota.texto) ? ' (possivelmente velha: o depende-de já está ✅)' : '';
          imp.push('nota' + velha + ': ' + corta(nota.motivo || nota.texto, MAX_NOTA) + quem);
        }
        if (t.estado === ' ' && !faltaTxt.length && !gate && !pend.length) status = '⏳';
        if (t.estado === ' ' && !faltaTxt.length && !gate) prontas.push(curto(t.id));
        const item = (texto, p) => ({ id: curto(t.id), titulo: titulo(t), texto, quem: p?.quem ?? 'dono', desde: p?.desde ?? null });
        const perg = pend.find((p) => RE_PERGUNTA.test(p.texto));
        if (t.estado === '>') { /* adiada: fora dos blocos do dono */ } else if (t.estado === '?' || perg) {
          const q = perg ? perg.texto.replace(/^.*?PERGUNTA AO DONO[^:]*:\s*/i, '').split(/\s*Motivo\s*:|\s*Quem resolve/i)[0].trim() : '';
          dono.perguntas.push(item(corta(q || (perg?.motivo ?? pend[0]?.motivo ?? 'decisão do dono em aberto'), MAX_PERGUNTA), perg ?? pend[0]));
        } else if (gate) {
          dono.pode.push(item(/publica/i.test(t.cabecalho) ? 'publicação' : /push|deploy/i.test(t.cabecalho) ? 'push/deploy' : 'só com o "pode" do dono', pend[0]));
        } else {
          const man = pend.find((p) => RE_MANUAL.test(p.texto) || (RE_TESTE_DONO.test(p.texto) && RE_DONO.test(p.quem ?? '')));
          if (man) dono.manuais.push(item(corta(man.motivo || man.texto, MAX_NOTA), man));
        }
      }
      return { id: curto(t.id), estado: t.estado, descricao: corta(titulo(t), MAX_DESC), status, impedimento: imp.join('; ') || '—' };
    });
    const resto = f.titulo.slice(f.chave.length).replace(/^[\s—–:-]+/, '');
    return { chave: f.chave, titulo: resto, feitas: linhas.filter((l) => l.estado === 'x').length, total: linhas.length, linhas };
  });
  return { numero, titulo: h1, fases, dono, prontas };
}

export function renderizar(q) {
  const out = [];
  const total = q.fases.reduce((s, f) => s + f.total, 0);
  const feitas = q.fases.reduce((s, f) => s + f.feitas, 0);
  out.push(`# Status do plano${q.numero ? ' ' + q.numero : ''}${q.titulo ? ': ' + corta(q.titulo, 120) : ''}`, '');
  for (const f of q.fases) {
    out.push(`## Fase ${f.chave}${f.titulo ? ': ' + f.titulo : ''} (${f.feitas} de ${f.total} ✅)`, '');
    out.push('| Tarefa | Descrição | Status | Impedimento |', '|---|---|---|---|');
    for (const l of f.linhas) out.push(`| ${cel(l.id)} | ${cel(l.descricao)} | ${cel(l.status)} | ${cel(l.impedimento)} |`);
    out.push('');
  }
  const todas = q.fases.flatMap((f) => f.linhas);
  const n = (e) => todas.filter((l) => l.estado === e).length;
  const parciais = todas.filter((l) => l.status.startsWith('🟡')).length;
  const gates = todas.filter((l) => l.status === '⛔').length;
  const pct = total ? Math.round((feitas / total) * 100) : 0;
  out.push('## Situação geral', '');
  out.push(`${feitas} de ${total} tarefas ✅ (${pct}%); ${n('~')} em andamento; ${n(' ')} abertas (${parciais} parciais, ${gates} aguardando "pode" do dono); ${n('>')} adiada(s); ${n('?')} decisões do dono.`);
  out.push(`Prontas para rodar (depende-de todo ✅, sem trava): ${q.prontas.length ? q.prontas.slice(0, 12).join(', ') + (q.prontas.length > 12 ? ` e mais ${q.prontas.length - 12}` : '') : 'nenhuma'}.`, '');
  out.push('## O que precisa do dono', '');
  const blocos = [['Perguntas abertas ao dono', q.dono.perguntas], ['Aguardando o seu "pode"', q.dono.pode], ['Ações manuais suas', q.dono.manuais]];
  if (!blocos.some(([, l]) => l.length)) out.push('Nada em aberto no texto do plano.');
  for (const [nome, lista] of blocos) {
    if (!lista.length) continue;
    out.push(`### ${nome}`, '');
    for (const d of lista) out.push(`- **${d.id}** ${d.titulo}: ${d.texto}${d.desde ? ` (desde ${d.desde})` : ''}`);
    out.push('');
  }
  out.push('> Este quadro só leu o texto do plano: não conferiu evidência, código nem testes. Notas "nota:" vêm das linhas `Pendencia:` e podem estar velhas; o impedimento real é o `depende-de`. Para conferir: `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano.md> status`, `portao` ou `checklist <fase>`.');
  return out.join('\n');
}

function achar(num, dirs) {
  const base = dirs.length ? dirs : ['docs/ai/plans', 'seedgrid-platform-work/planos', '../seedgrid-platform-work/planos'];
  const re = new RegExp(`^P${num}-.*\\.md$`, 'i');
  const achados = [];
  const varre = (d) => {
    for (const nome of readdirSync(d)) {
      const p = join(d, nome);
      let st; try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (nome !== 'node_modules' && nome !== '.git') varre(p); } else if (re.test(nome)) achados.push(resolve(p));
    }
  };
  for (const d of base) if (existsSync(d)) varre(d);
  return achados;
}

function main(argv) {
  const dirs = [];
  const pos = [];
  for (let i = 0; i < argv.length; i++) { if (argv[i] === '--dir') dirs.push(argv[++i]); else pos.push(argv[i]); }
  if (pos.length !== 1) { console.error('Uso: status-quadro.mjs <plano.md | numero> [--dir <pasta>]...'); return 2; }
  let arquivo = pos[0];
  if (/^P?\d+$/i.test(arquivo)) {
    const num = arquivo.replace(/^P/i, '');
    const a = achar(num, dirs);
    if (a.length === 0) { console.error(`plano ${num} não encontrado (use --dir <pasta> ou o caminho do .md)`); return 2; }
    if (a.length > 1) { console.error(`plano ${num} ambíguo; use o caminho:\n` + a.map((x) => '  ' + x).join('\n')); return 2; }
    arquivo = a[0];
  }
  let texto;
  try { texto = readFileSync(arquivo, 'utf8'); } catch (e) { console.error(`não consegui ler ${arquivo}: ${e.message}`); return 2; }
  const q = montarQuadro(texto);
  if (!q.fases.length) { console.error(`nenhuma "## Fase ..." em ${basename(arquivo)}: o plano não está no formato da sg-plan-goal`); return 1; }
  console.log(renderizar(q));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
