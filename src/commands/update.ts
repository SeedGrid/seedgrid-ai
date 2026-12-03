import path from 'node:path';
import { gerarPlanoCorrecao, toolkitBase, varrerProduto, type ResultadoVarredura } from '../core/auditoria.js';
import { bundledContentDir, resolveProject } from '../core/env.js';
import { readLock } from '../core/lock.js';
import { arvoreLimpa, atualizarPins, type PinsReport } from '../core/pins.js';
import { EXIT_OK, type CommandOptions, type CommandResult } from './common.js';
import { runInstall } from './install.js';

function linhasPins(p: PinsReport): string[] {
  const L: string[] = [];
  const quadro = (titulo: string) => {
    L.push(titulo);
    for (const m of p.mudancas) L.push(`  ${m.file}: ${m.item} ${m.de} -> ${m.para}`);
  };
  switch (p.status) {
    case 'sem-mudanca':
      L.push(`Versões: nada a atualizar (${p.motivo}).`);
      break;
    case 'simulado':
      quadro(`Versões (simulação): ${p.mudancas.length} pin(s) de extension/pacote npm seriam atualizados:`);
      break;
    case 'aplicado':
      quadro(`Versões atualizadas: ${p.mudancas.length} pin(s) (${p.motivo}); só pom.xml e package.json foram alterados. Revise e faça o commit:`);
      break;
    case 'revertido':
      quadro(`Versões NÃO mantidas: o build falhou e os ${p.mudancas.length} pin(s) abaixo foram desfeitos (o motivo vai para o plano de correção):`);
      L.push(`  motivo: ${p.motivo}`);
      break;
    case 'nao-aplicado':
      L.push(`Versões não atualizadas: ${p.motivo}.`);
      break;
  }
  return L;
}

/**
 * Aplica o conteúdo empacotado no CLI em execução (ou --source local) a uma instalação existente. Não consulta a rede.
 * P206: depois do conteúdo, (1) varre o produto só com as regras que entraram desde o contentVersion anterior, (2) sobe os pins
 * de extension e de pacote npm (só com git limpo; build quebrado desfaz só os pins) e (3) grava o plano de correção no produto.
 * O código do produto nunca é alterado além dos pins.
 */
export async function updateCommand(opts: CommandOptions): Promise<CommandResult> {
  const projectRoot = resolveProject(opts.project);
  const lockAntes = await readLock(projectRoot);
  const versaoAnterior = lockAntes.status === 'ok' ? lockAntes.lock.contentVersion : null;
  // a árvore tem de estar limpa ANTES do update (o próprio update grava em .ai/ e nos arquivos de agentes)
  const limpeza = await arvoreLimpa(projectRoot);

  const result = await runInstall('update', opts);
  if (result.exitCode !== EXIT_OK) return result;

  const sourceDir = opts.source ? path.resolve(opts.source) : bundledContentDir();
  const base = await toolkitBase(sourceDir);
  const versaoNova = String(result.report.contentVersion);
  const dryRun = Boolean(opts.dryRun);
  const extra: string[] = [''];
  const report: Record<string, unknown> = { ...result.report };

  let v: ResultadoVarredura | null = null;
  if (!opts.semVarredura) {
    v = await varrerProduto(sourceDir, projectRoot, versaoAnterior, versaoNova);
    extra.push(...v.linhas);
    report.varredura = v.varredura ?? { executada: false, motivo: v.motivo };
  } else {
    extra.push('Varredura desligada (--sem-varredura).');
  }

  let pins: PinsReport | null = null;
  if (!opts.semPins) {
    if (!limpeza.limpa) {
      pins = { status: 'nao-aplicado', motivo: `${limpeza.motivo}; faça commit ou guarde as mudanças e rode o update de novo para atualizar as versões`, mudancas: [], builds: [] };
    } else {
      pins = await atualizarPins(projectRoot, sourceDir, base, { dryRun, runner: opts.buildRunner });
    }
    extra.push('', ...linhasPins(pins));
    report.versoes = pins;
  } else {
    extra.push('', 'Versões de extension e de pacote npm não atualizadas (--sem-pins).', 'ATENÇÃO: o conteúdo novo do AIDLC pode referenciar propriedade ou componente que só existe nas versões novas do seedgrid-platform (pom.xml) e do seedgrid-components (package.json); sem subir os pins o produto pode não compilar. Rode o update sem --sem-pins quando quiser atualizar.');
  }

  const violacoes = v?.varredura?.totalViolacoes ?? 0;
  const revertidos = pins?.status === 'revertido' ? pins.mudancas.length : 0;
  if (violacoes > 0 || revertidos > 0) {
    if (dryRun) {
      extra.push('', 'Plano de correção: seria criado em docs/ai/plans/ (simulação).');
      report.planoCorrecao = { arquivo: null, simulado: true };
    } else {
      const plano = await gerarPlanoCorrecao(sourceDir, projectRoot, { de: versaoAnterior, ate: versaoNova, varredura: v?.varredura ?? null, pins });
      report.planoCorrecao = plano;
      extra.push('', plano.arquivo ? `Plano de correção gravado: ${path.relative(projectRoot, plano.arquivo).split(path.sep).join('/')} (status proposto; confira com: node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> status).` : `Plano de correção NÃO gerado: ${plano.erro}`);
    }
  } else if (v?.executada || pins) {
    extra.push('', 'Plano de correção: não foi necessário (0 violações e nenhum pin desfeito).');
  }
  return { exitCode: result.exitCode, report, lines: [...result.lines, ...extra] };
}
