#!/usr/bin/env node
// Registra, fecha ou revisa uma decisao em docs/ai/spec/decisoes.md (formato: references/spec-de-dominio.md).
// Uso:
//   criar:   node spec-decisao.mjs --origem dono|ia --tipo <tipo> --pergunta "..." [--resposta "..."] [--afeta id1,id2] [--data AAAA-MM-DD]
//            sem --resposta a decisao nasce "aberta" (duvida sem resposta); com --resposta nasce "fechada" e exige --afeta.
//   fechar:  node spec-decisao.mjs --fechar D-0007 --resposta "..." --afeta id1,id2
//   revisar: node spec-decisao.mjs --revisar D-0002        (o dono revisou a decisao da IA: revisada: true)
//   trocar:  node spec-decisao.mjs --substituir D-0002 --origem dono --tipo regra --pergunta "..." --resposta "..." --afeta id
//            cria a decisao nova e marca a antiga como substituida
// Opcoes comuns: --dir <pasta da spec> (padrao docs/ai/spec). Imprime o id criado. Reescreve o cabecalho: comentarios dele se perdem.
// Depois, rode o check-spec.mjs: ele confere se os afetados existem.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabecalho, escreverYaml, lerYaml } from './spec-yaml.mjs';

function arg(nome) { const i = process.argv.indexOf(`--${nome}`); return i >= 0 ? process.argv[i + 1] : undefined; }

export function carregar(dir) {
  const arq = join(dir, 'decisoes.md');
  if (!existsSync(arq)) throw new Error(`nao existe ${arq} (o scaffold do sg-new-product o cria)`);
  const txt = readFileSync(arq, 'utf8');
  const cab = cabecalho(txt);
  if (!cab) throw new Error(`${arq}: sem cabecalho YAML`);
  const d = lerYaml(cab.yaml);
  if (!Array.isArray(d.decisoes)) d.decisoes = [];
  return { arq, d, corpo: txt.slice(cab.inicioCorpo), eol: txt.includes('\r\n') ? '\r\n' : '\n' };
}

export function gravar({ arq, d, corpo, eol }) {
  const yaml = escreverYaml(d).split('\n').join(eol);
  writeFileSync(arq, `---${eol}${yaml}${eol}---${eol}${corpo}`, 'utf8');
}

export function proximoId(decisoes) {
  const n = decisoes.map((x) => /^D-(\d{4})$/.exec(String(x.id))).filter(Boolean).map((m) => Number(m[1]));
  return `D-${String(Math.max(0, ...n) + 1).padStart(4, '0')}`;
}

export function registrar(dir, o) {
  const doc = carregar(dir);
  const lista = doc.d.decisoes;
  const achar = (id) => { const x = lista.find((y) => y.id === id); if (!x) throw new Error(`decisao inexistente: ${id}`); return x; };
  if (o.revisar) {
    const x = achar(o.revisar);
    if (x.origem !== 'ia') throw new Error(`${o.revisar} nao e decisao da IA`);
    x.revisada = true;
    gravar(doc);
    return o.revisar;
  }
  const afetados = o.afeta ? String(o.afeta).split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (o.fechar) {
    const x = achar(o.fechar);
    if (x.status !== 'aberta') throw new Error(`${o.fechar} nao esta aberta (status ${x.status})`);
    if (!o.resposta) throw new Error('--fechar exige --resposta');
    if (!afetados.length) throw new Error('--fechar exige --afeta (a regra de fechamento: a resposta ja entrou na spec)');
    x.status = 'fechada';
    x.resposta = o.resposta;
    x.afetados = afetados;
    gravar(doc);
    return o.fechar;
  }
  for (const k of ['origem', 'tipo', 'pergunta']) if (!o[k]) throw new Error(`falta --${k}`);
  if (o.resposta && !afetados.length) throw new Error('decisao fechada exige --afeta');
  const id = proximoId(lista);
  const nova = { id, data: o.data ?? new Date().toISOString().slice(0, 10), origem: o.origem, tipo: o.tipo, status: o.resposta ? 'fechada' : 'aberta', pergunta: o.pergunta };
  if (o.resposta) nova.resposta = o.resposta;
  if (afetados.length) nova.afetados = afetados;
  if (o.origem === 'ia') nova.revisada = false;
  if (o.substituir) {
    const antiga = achar(o.substituir);
    antiga.status = 'substituida';
    antiga['substituida-por'] = id;
  }
  lista.push(nova);
  gravar(doc);
  return id;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const o = {};
  for (const k of ['origem', 'tipo', 'pergunta', 'resposta', 'afeta', 'data', 'fechar', 'revisar', 'substituir']) o[k] = arg(k);
  try { console.log(registrar(resolve(arg('dir') ?? 'docs/ai/spec'), o)); } catch (e) { console.error(e.message); process.exit(1); }
}
