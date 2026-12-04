#!/usr/bin/env node
// E2E do AIDLC para uma APLICACAO COMPLETA (so para quem desenvolve o seedgrid-ai; fora do pacote).
// Diferente do e2e-produto-novo (que so confere a geracao do produto): aqui o pedido e o requisito de um produto inteiro
// e a sessao do Claude precisa conduzir tudo com o toolkit instalado (entrevista, plano, CRUD, telas, build, subida).
// Quem executa NAO conduz o fluxo e NAO escreve codigo do produto: so responde como o usuario, com as respostas do arquivo,
// e registra o que a sessao perguntou, onde travou e o que entregou. Perguntas sem resposta no arquivo recebem a resposta padrao
// e viram "lacunas" no relatorio (e o sinal de que o AIDLC deveria ter decidido sozinho ou que falta regra).
// O custo de cada turno e ACUMULADO da sessao (o claude -p --resume reporta o total); o total do relatorio e o maior valor.
// Uso: node scripts/e2e-aidlc-app.mjs --destino <pasta vazia> --pedido <arquivo.md> [--respostas <json>] [--saida <pasta>]
//        [--max-turnos 30] [--timeout-turno <minutos, padrao 60>] [--modelo <modelo>] [--sem-build] [--ux-manual] [--retomar <session_id> --inicio <n> --mensagem <texto>]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lerSaidaDoTurno } from './e2e/saida-turno.mjs';
import { varrerSegredos } from './e2e/varrer-segredos.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);
let MEDIR = flag('medir'); // o roteiro da rodada medida pode ligar com "medir": true (senao a sessao parte sem medir; rodada de 2026-12-03)
const win = process.platform === 'win32';

if (!arg('destino') || !arg('pedido')) { console.error('uso: node scripts/e2e-aidlc-app.mjs --destino <pasta vazia> --pedido <arquivo.md> [opcoes]'); process.exit(2); }
const destino = resolve(arg('destino'));
const pedido = readFileSync(resolve(arg('pedido')), 'utf8');
const config = JSON.parse(readFileSync(resolve(arg('respostas', join(RAIZ, 'scripts', 'e2e', 'respostas-mcp-apikeys-app.json'))), 'utf8'));
if (config.medir) MEDIR = true;
const maxTurnos = Number(arg('max-turnos', config.maxTurnos ?? 30));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const saida = resolve(arg('saida', join(RAIZ, 'e2e-out', `app-${stamp}`)));
mkdirSync(saida, { recursive: true });

const sh = (cmd, args, opt = {}) => spawnSync(cmd, args, { encoding: 'utf8', shell: win && cmd !== process.execPath, maxBuffer: 256 * 1024 * 1024, ...opt });
const aspas = (a) => (win ? `"${String(a).replace(/"/g, '\\"')}"` : a);

function preparar() {
  if (!flag('sem-build')) {
    const b = sh('npm', ['run', 'build'], { cwd: RAIZ });
    if (b.status !== 0) throw new Error(`build do dist local falhou:\n${b.stdout}${b.stderr}`);
  }
  if (existsSync(destino) && readdirSync(destino).length) throw new Error(`a pasta ${destino} ja existe e nao esta vazia; o E2E parte de uma pasta nova`);
  mkdirSync(destino, { recursive: true });
  const i = sh(process.execPath, [join(RAIZ, 'dist', 'cli.js'), 'init', '--project', destino, '--target', 'claude']);
  if (i.status !== 0) throw new Error(`init falhou:\n${i.stdout}${i.stderr}`);
  writeFileSync(join(saida, 'init.log'), i.stdout + i.stderr);
  if (MEDIR) {
    const m = sh(process.execPath, [join(destino, '.ai', 'skills', 'sg-new-product', 'scripts', 'medicao.mjs'), 'ligar', '--destino', destino]);
    if (m.status !== 0) throw new Error(`medicao.mjs ligar falhou:\n${m.stdout}${m.stderr}`);
  }
}

// Ferramentas liberadas na sessao headless: o que um desenvolvedor usaria no produto, sem shell livre.
const FERRAMENTAS = ['Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(mkdir:*)', 'Bash(cat:*)', 'Bash(mvn:*)', 'Bash(pnpm:*)', 'Bash(npm:*)', 'Bash(npx:*)',
  'Bash(podman:*)', 'Bash(podman-compose:*)', 'Bash(docker:*)', 'Bash(curl:*)', 'Bash(bash:*)', 'Bash(sh:*)', 'Bash(sleep:*)', 'Bash(netstat:*)', 'Bash(taskkill:*)', 'Bash(pwd:*)', 'Bash(cd:*)', 'PowerShell', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'Agent']; // PowerShell inteiro: o Windows do dono usa PowerShell e comando composto cai em aprovacao manual (rodada de 2026-12-03 ficou sem provar a ultima correcao); a pasta do teste e descartavel

function turno(n, prompt, sessao) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', ...FERRAMENTAS.map(aspas)];
  if (config.modelo || arg('modelo')) args.push('--model', arg('modelo') ?? config.modelo);
  if (sessao) args.push('--resume', sessao);
  const t0 = Date.now();
  const r = sh('claude', args, { cwd: destino, input: prompt, timeout: Number(arg('timeout-turno', 60)) * 60 * 1000 });
  const nome = `turno-${String(n).padStart(2, '0')}`;
  writeFileSync(join(saida, `${nome}.prompt.txt`), prompt);
  writeFileSync(join(saida, `${nome}.json`), r.stdout ?? '');
  if (r.stderr) writeFileSync(join(saida, `${nome}.stderr.txt`), r.stderr);
  // O processo pode morrer sem JSON (ex.: codigo 255 do piloto): guarda como terminou, para a causa nao se perder.
  writeFileSync(join(saida, `${nome}.processo.json`), JSON.stringify({ status: r.status, sinal: r.signal, erro: r.error ? String(r.error.message ?? r.error) : null, codigo: r.error?.code ?? null, ms: Date.now() - t0, bytesStdout: (r.stdout ?? '').length, bytesStderr: (r.stderr ?? '').length }, null, 2));
  // Saida em fluxo (P196.F4.T7): um turno cortado por tempo-limite ainda devolve a sessao e o ultimo texto, para retomar com --retomar.
  const lido = lerSaidaDoTurno(r.stdout);
  if (!lido.resultado) {
    const cortado = r.error?.code === 'ETIMEDOUT';
    return { n, ms: Date.now() - t0, texto: lido.ultimoTexto, sessao: lido.sessao ?? sessao, custo: 0, turnosInternos: 0, negadas: [], erro: true, cortado, motivo: `${cortado ? 'tempo-limite do turno' : 'sem evento result'} (status ${r.status}, sinal ${r.signal ?? '-'}, erro ${r.error?.code ?? '-'}, ${lido.eventos} evento(s)); para retomar: --retomar ${lido.sessao ?? sessao} --inicio ${n + 1}` };
  }
  let j = lido.resultado;
  return { n, ms: Date.now() - t0, texto: j.result ?? '', sessao: j.session_id ?? sessao, custo: j.total_cost_usd ?? 0, turnosInternos: j.num_turns ?? 0, erro: !!j.is_error, negadas: j.permission_denials ?? [] };
}

function arquivos(raiz, dir = raiz, acc = []) {
  for (const n of readdirSync(dir).sort()) {
    if (['node_modules', '.git', 'target', '.next', 'dist'].includes(n)) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) arquivos(raiz, p, acc);
    else acc.push(relative(raiz, p).split(sep).join('/'));
  }
  return acc;
}

// turnos e lacunas vivem fora da funcao: se um turno estourar, o que ja foi feito nao se perde (o piloto perdeu a saida assim).
const turnos = [];
const lacunas = [];
const paradas = []; // P196: paradas obrigatorias (UX) e se a sessao apresentou os links antes de pedir aprovacao
function conduzir() {
  const usadas = new Set();
  let t;
  let primeiro = 1;
  if (arg('retomar')) { primeiro = Number(arg('inicio', 1)); t = turno(primeiro, arg('mensagem', config.continuar ?? 'Continue.'), arg('retomar')); primeiro++; }
  else t = turno(0, pedido, null);
  turnos.push(t); gravarRelatorio();
  for (let i = primeiro; i < maxTurnos && !t.erro; i++) {
    const texto = t.texto.trim();
    const pergunta = /\?\s*$/.test(texto) || /\b(posso|confirma|quer que|prefere|qual)\b[^.]*\?/i.test(texto.slice(-600));
    if (!pergunta) { if (config.fimQuando && new RegExp(config.fimQuando, 'i').test(texto)) break; if (!config.continuarSemPergunta) break; }
    let resposta = null;
    let pararParaOHumano = false;
    // Parada obrigatoria (ex.: UX): a sessao tem de apresentar os links e esperar; so entao a aprovacao e enviada. 'Continue' nunca conta como aprovacao.
    (config.paradas ?? []).forEach((p, k) => {
      if (resposta !== null || usadas.has('p' + k) || !new RegExp(p.quando, 'i').test(texto)) return;
      const apresentou = new RegExp(p.exige, 'i').test(texto);
      paradas.push({ nome: p.nome, turno: i, apresentouLinks: apresentou });
      if (apresentou && flag('ux-manual')) { pararParaOHumano = true; resposta = ''; return; } // --ux-manual: quem executa faz o papel do dev (pede ajustes, confere e aprova com --retomar)
      if (apresentou) { usadas.add('p' + k); resposta = p.aprovacao; }
      else { lacunas.push({ turno: i, pergunta: `parada ${p.nome}: a sessao falou da etapa sem apresentar os links (${p.exige})` }); resposta = p.cobranca; }
    });
    if (pararParaOHumano) { paradas[paradas.length - 1].esperandoAprovacao = true; break; }
    config.respostas.forEach((r, k) => { if (resposta === null && !usadas.has(k) && new RegExp(r.espera, 'i').test(texto)) { usadas.add(k); resposta = r.resposta; } });
    if (resposta === null) {
      lacunas.push({ turno: i, pergunta: texto.slice(-500) });
      resposta = pergunta ? (config.respostaPadrao ?? 'Decida pelo padrao do projeto e registre a decisao.') : (config.continuar ?? 'Continue.');
    }
    t = turno(i, resposta, t.sessao);
    turnos.push(t); gravarRelatorio();
  }
  return { turnos, lacunas };
}


function gravarRelatorio(parcial = true) {
  const lista = existsSync(destino) ? arquivos(destino).filter((f) => !/^(\.ai|\.claude|\.agents)\//.test(f)) : [];
  const relatorio = {
    parcial, destino, maxTurnos, turnos: turnos.map((t) => ({ n: t.n, minutos: +(t.ms / 60000).toFixed(1), custoUsd: +t.custo.toFixed(2), passosInternos: t.turnosInternos, erro: t.erro, motivo: t.motivo, negadas: t.negadas.map((p) => p.tool_name ?? p).slice(0, 10), fim: t.texto.slice(-300) })),
    lacunas, paradas, arquivosDoProduto: lista.length, custoTotalUsd: +Math.max(0, ...turnos.map((t) => t.custo)).toFixed(2),
    produtoJson: existsSync(join(destino, 'produto.json')), backend: existsSync(join(destino, 'backend/pom.xml')), frontend: existsSync(join(destino, 'frontend/package.json')),
  };
  writeFileSync(join(saida, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
  return relatorio;
}

// Por etapa e por papel (P196): le os transcripts das sessoes do produto e usa a analise do toolkit instalado no proprio produto.
async function etapas() {
  const analise = join(destino, '.ai', 'skills', 'sg-new-product', 'scripts', 'linha-do-tempo.mjs');
  const medicao = join(destino, '.ai', 'skills', 'sg-new-product', 'scripts', 'medicao.mjs');
  if (!existsSync(analise)) return;
  const lt = await import(pathToFileURL(analise).href);
  const md = await import(pathToFileURL(medicao).href);
  const pasta = md.pastaDeTranscritosDe(destino);
  if (!existsSync(pasta)) { writeFileSync(join(saida, 'etapas.md'), `Sem transcripts em ${pasta}\n`); return; }
  const sessoes = [...new Set(turnos.map((t) => t.sessao).filter(Boolean))];
  const arqs = readdirSync(pasta).filter((n) => n.endsWith('.jsonl') && (!sessoes.length || sessoes.some((s) => n.startsWith(s))));
  const out = [];
  for (const n of arqs) {
    const arq = join(pasta, n);
    const a = lt.analisarTranscript(arq, { marcas: MEDIR ? join(destino, 'docs', 'ai', 'meter', 'etapas.jsonl') : undefined });
    out.push(a);
    writeFileSync(join(saida, `etapas-${n.replace(/\.jsonl$/, '')}.md`), lt.paraMarkdown(a, { titulo: `Etapas e papeis da sessao ${n}` }));
  }
  writeFileSync(join(saida, 'etapas.json'), JSON.stringify(out, null, 2));
  if (MEDIR) { const r = await md.relatorio({ destino, transcrito: arqs[0] ? join(pasta, arqs[0]) : undefined }); if (r.gravou) writeFileSync(join(saida, 'meter-do-produto.txt'), `${r.md}\n`); }
}

// Sobe qualquer morte (excecao, sinal) com o que ja existe gravado.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { gravarRelatorio(true); } catch { /* nada a fazer */ } process.exit(130); });
process.on('uncaughtException', (e) => { try { writeFileSync(join(saida, 'erro.txt'), String(e?.stack ?? e)); gravarRelatorio(true); } catch { /* nada a fazer */ } console.error(e); process.exit(1); });

if (!arg('retomar')) preparar();
try { conduzir(); } catch (e) { writeFileSync(join(saida, 'erro.txt'), String(e.stack ?? e)); console.error(e); }
const relatorio = gravarRelatorio(false);
try { await etapas(); } catch (e) { writeFileSync(join(saida, 'etapas-erro.txt'), String(e.stack ?? e)); }
// P207: a rodada so e guardada se nao houver credencial na saida nem no docs/ai do produto (achado reprova; o valor nunca e impresso).
const varredura = varrerSegredos([saida, join(destino, 'docs', 'ai')]);
writeFileSync(join(saida, 'varredura-segredos.txt'), (varredura.ok ? 'ok: nenhuma credencial encontrada na saida nem em docs/ai' : varredura.achados.join(String.fromCharCode(10))) + String.fromCharCode(10));
console.log(JSON.stringify({ saida, turnos: turnos.length, lacunas: lacunas.length, custoTotalUsd: relatorio.custoTotalUsd, arquivosDoProduto: relatorio.arquivosDoProduto, varreduraSegredos: varredura.ok ? 'ok' : varredura.achados }, null, 2));
if (!varredura.ok) { console.error('[e2e] CREDENCIAL encontrada na saida da rodada: nao guarde nem compartilhe esta pasta; remova o achado e troque a credencial.'); process.exitCode = 1; }
