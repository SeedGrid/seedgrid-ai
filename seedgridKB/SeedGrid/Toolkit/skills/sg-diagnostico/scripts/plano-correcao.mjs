// P206.F2.T4: plano de correção do produto, no formato da sg-plan-goal, a partir do resultado da varredura (varredura.mjs) e do
// relatório dos pins (seedgrid-ai update). Chamado por `diagnostico.mjs --correcao <entrada.json> [--projeto <dir>]`.
// So monta o texto; quem grava e numera e' o diagnostico.mjs (mesma regra do --novo: nunca sobrescreve, nunca fora do projeto).

const slugTema = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const limpa = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** `nota` da KB (relativa ao vault) -> onde o produto a enxerga: regras/templates/... em .ai/, o resto em .ai/brain/. */
export function notaNoProduto(nota) {
  const m = /^SeedGrid\/Toolkit\/(.+)$/.exec(nota);
  return m ? `.ai/${m[1]}` : `.ai/brain/${nota}`;
}

// `escreve` nao aceita parenteses (o controle.mjs corta no primeiro `)`); caminho com parenteses (grupo de rotas do Next) vira a pasta pai.
function escreveDe(arquivos) {
  const seguros = arquivos.map((f) => (/[()]/.test(f) ? f.replace(/\/[^/]*[()][^/]*(\/.*)?$/, '') || '.' : f));
  const unicos = [...new Set(seguros)];
  if (unicos.length <= 8) return unicos;
  const dirs = [...new Set(unicos.map((f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '.')))];
  return dirs.slice(0, 8);
}

export function montarPlanoCorrecao({ numero, aidlc, de, ate, varredura, pins, hoje, arquivoRel }) {
  const P = `P${numero}`;
  const regras = (varredura?.regras ?? []).filter((r) => r.tipo === 'check' && r.quantidade > 0);
  const aMao = varredura?.aMao ?? [];
  const revertidos = pins?.status === 'revertido' ? pins.mudancas : [];
  const origem = `seedgrid-ai update de ${de ?? 'versão não registrada'} para ${ate}: a varredura achou ${varredura?.totalViolacoes ?? 0} violação(ões) em ${regras.length} regra(s) com check${aMao.length ? `, ${aMao.length} regra(s) sem check para conferir à mão` : ''}${revertidos.length ? `, e ${revertidos.length} pin(s) de versão foram desfeitos porque o build falhou` : ''}`;

  // fases: uma por tema, na ordem em que o tema aparece; depois versões e conferência à mão
  const temas = [];
  for (const r of regras) if (!temas.includes(r.tema)) temas.push(r.tema);
  const fases = temas.map((t) => ({ chave: String(temas.indexOf(t) + 1), nome: t, tipo: 'regras', regras: regras.filter((r) => r.tema === t) }));
  if (revertidos.length) fases.push({ chave: String(fases.length + 1), nome: 'Versões que o update não conseguiu manter', tipo: 'pins' });
  if (aMao.length) fases.push({ chave: String(fases.length + 1), nome: 'Conferir à mão (regras sem check)', tipo: 'mao' });

  const turnos = (n) => Math.min(60, 12 + n * 6);
  const nTarefas = fases.reduce((n, f) => n + (f.tipo === 'regras' ? f.regras.length : f.tipo === 'pins' ? revertidos.length : aMao.length), 0);
  const GOAL = `/goal Plano completo de ${arquivoRel}: primeiro rode \`node .ai/skills/sg-plan-goal/scripts/controle.mjs ${arquivoRel} portao\` e mostre \`[portao] fechado: 0 problema(s)\` (aberto: pare e pergunte ao dono todas as decisões, com a sua recomendação); depois, para cada fase, rode \`node .ai/skills/sg-plan-goal/scripts/controle.mjs ${arquivoRel} checklist <fase> --completa --exceto-decisoes\` e mostre cada saída com 0 problema(s); depois rode \`node .ai/skills/sg-plan-goal/scripts/controle.mjs ${arquivoRel} fechamento\` e \`node .ai/skills/sg-diagnostico/scripts/varredura.mjs --dir . --de ${de ?? '0.0.0'} --ate ${ate}\` e mostre as saídas (0 violações). Itens com \`Pendencia:\` (motivo e quem resolve) são repassados ao dono e não contam como problema. Não pare entre fases para perguntar: o portão já fechou as decisões previsíveis. Dúvida nova que surgir na execução vira tarefa \`[?]\` com \`Pergunta:\` e \`Recomendacao:\`; siga com o que não depende dela e entregue todas no fim; só se ela parar tudo (nem back, nem front, nem documentação avançam) pergunte na hora. Durante o plano só commit; push só no fim e só com o "pode" do dono. Máximo de ${turnos(nTarefas)} turnos. A condição só vale com essas saídas visíveis.`;

  const o = [];
  o.push('---', `numero: ${numero}`, `aidlc: ${aidlc}   # contentVersion de .ai/toolkit-lock.json`, `titulo: "Correção do produto para o AIDLC ${ate}: regras novas desde ${de ?? 'o início'}"`, 'status: proposto', `data: ${hoje}`, 'autor: "seedgrid-ai update (varredura das regras novas, P206)"', 'modulos: []', 'adrs: []', `origem: "${origem.replace(/"/g, "'")}"`, 'goal: |', `  ${GOAL}`, '---', '');
  o.push(`# Tarefas: correção do produto para o AIDLC ${ate}`, '');
  o.push(`**Identificador (número falante):** \`${P}.F<fase>.T<tarefa>\` para tarefa e \`${P}.F<fase>.D<n>\` para decisão do dono; a fase final é \`${P}.FIM.T1\`. Ao falar com o dono, cite plano, fase, tarefa **e o título**.`, '');
  o.push('Legenda: `[ ]` aberta · `[~]` em andamento · `[x]` feita (só com linha `Evidencia:`) · `[>]` adiada · `[?]` decisão do dono · n/a não se aplica.', '');
  o.push('## Princípios e restrições do dono', '', '- Este plano foi **gerado** pelo `seedgrid-ai update`: o update só alterou os pins de extension (`pom.xml`) e de pacote npm (`package.json`); todo o resto do código do produto é corrigido pelas tarefas abaixo.', '- Cada achado vem de um check com teste e controle negativo; a tarefa só fecha quando `varredura.mjs --regra <id>` devolve 0 violações.', '- Dúvida sobre o que uma regra significa: `node .ai/skills/sg-diagnostico/scripts/varredura.mjs --explicar <id>` (significado, exemplo do erro, como corrigir e a nota da KB).', '');
  o.push('## Definição de pronto (vale para toda tarefa)', '', 'Testes verdes, commit, linha `Evidencia:` preenchida, documentação atualizada. **Durante o plano só commit.** Push e merge só no fim e só com autorização do dono.', '');
  o.push('## Goal do plano inteiro', '', '**Regra de decisão:** todas as decisões do dono saem **antes** de a execução começar (`controle.mjs <plano> portao` fechado). Dúvida que não dava para prever e surgir no meio: **não decida sozinho**, marque a tarefa `[?]` com `Pergunta:` e `Recomendacao:`, siga com o que não depende dela e pergunte todas no fim (na hora, se parar tudo).', '', '(O `/goal` do plano inteiro está no quadro do topo, no campo `goal` logo abaixo de `origem`.)', '');
  o.push('## Ferramentas (consultar o índice antes de criar)', '', 'O índice é `.ai/references/indice-de-ferramentas.md`. Todas as ferramentas deste plano já existem.', '', '| Ferramenta | Para quê neste plano | No índice? | Onde está / tarefa que cria |', '|---|---|---|---|', '| `controle.mjs` | status, checklist, proximas, fechamento | sim | `.ai/skills/sg-plan-goal/scripts/controle.mjs` |', '| `varredura.mjs` | conferir a regra depois de corrigir; explicar o que cada regra significa (`--explicar`) | sim | `.ai/skills/sg-diagnostico/scripts/varredura.mjs` |', '');

  // ondas
  const ids = {};
  fases.forEach((f) => {
    const n = f.tipo === 'regras' ? f.regras.length : f.tipo === 'pins' ? revertidos.length : aMao.length;
    ids[f.chave] = Array.from({ length: n }, (_, i) => `${P}.F${f.chave}.T${i + 1}`);
  });
  o.push('## Ordem de execução: série e paralelo (Gantt)', '', 'Cada onda só começa quando a anterior termina. Dentro de uma onda **paralela**, um agente por tarefa (até 4, nunca dois escrevendo no mesmo caminho); em **série**, uma por vez. `controle.mjs <plano> proximas` confere.', '', '| Onda | Tarefas | Modo | Agentes | Depende de | Escreve (sem sobreposição) |', '|---|---|---|---|---|---|');
  fases.forEach((f, i) => {
    const t = ids[f.chave];
    const esc = f.tipo === 'regras' ? [...new Set(f.regras.flatMap((r) => escreveDe(r.arquivos)))].slice(0, 6).join(', ') : f.tipo === 'pins' ? [...new Set(revertidos.map((m) => m.file))].join(', ') : 'nada (só conferência)';
    o.push(`| ${i + 1} | ${t.length > 1 ? `${t[0]} a ${t.at(-1)}` : t[0]} | ${t.length > 1 ? 'paralelo' : 'série'} | ${Math.min(4, t.length)} | ${i === 0 ? 'nada' : `onda ${i}`} | ${esc} |`);
  });
  o.push(`| FIM | ${P}.FIM.T1 a ${P}.FIM.T3 | série | 1 | todas | este plano |`, '');

  let anterior = [];
  for (const f of fases) {
    o.push(`## Fase ${f.chave} — ${f.nome}`, '', f.tipo === 'regras' ? `Aceite da fase: \`varredura.mjs --regra ${f.regras.map((r) => r.id).join(',')}\` com 0 violações.` : f.tipo === 'pins' ? 'Aceite da fase: pins subidos com o build do produto ok.' : 'Aceite da fase: cada regra conferida à mão e registrada na evidência.', '');
    o.push('```', `/goal Fase ${f.chave} de ${arquivoRel}: rode \`node .ai/skills/sg-plan-goal/scripts/controle.mjs ${arquivoRel} checklist ${f.chave} --completa\` e mostre a saída com 0 problema(s). Não pare entre fases para perguntar: o portão já fechou as decisões previsíveis. Dúvida nova que surgir na execução vira tarefa \`[?]\` com \`Pergunta:\` e \`Recomendacao:\`; siga com o que não depende dela e entregue todas no fim; só se ela parar tudo (nem back, nem front, nem documentação avançam) pergunte na hora. Durante o plano só commit; push só no fim e só com o "pode" do dono. Máximo de 20 turnos. A condição só vale com essa saída visível.`, '```', '');
    const dep = anterior.length ? anterior.join(', ') : 'nada';
    const modo = (n) => `${n > 1 ? 'paralelo' : 'série'} (onda ${f.chave})`;
    if (f.tipo === 'regras') {
      f.regras.forEach((r, i) => {
        const id = ids[f.chave][i];
        o.push(`- [ ] **${id} Corrigir ${r.id}: ${limpa(r.titulo)}** (\`depende-de\`: ${dep}; \`escreve\`: ${escreveDe(r.arquivos).join(', ')})`);
        o.push(`  - Modo: ${modo(f.regras.length)}`);
        o.push(`  - Significado: ${limpa(r.significado)}`);
        o.push(`  - Achados (${r.quantidade}): ${r.violacoes.slice(0, 12).map((v) => `\`${v.file}\``).join(', ')}${r.violacoes.length > 12 ? ` e mais ${r.violacoes.length - 12}` : ''}`);
        o.push(`  - Como corrigir: ${limpa(r.correcao)}`);
        o.push(`  - Nota da KB: \`${notaNoProduto(r.nota)}\``);
        o.push(`  - Aceite: \`node .ai/skills/sg-diagnostico/scripts/varredura.mjs --dir . --regra ${r.id}\` com 0 violações; build e testes do produto verdes.`);
        o.push('  - Evidencia: <preencha só ao marcar [x]>', '');
      });
    } else if (f.tipo === 'pins') {
      const porArquivo = new Map();
      for (const m of revertidos) porArquivo.set(m.file, [...(porArquivo.get(m.file) ?? []), m]);
      revertidos.forEach((m, i) => {
        const id = ids[f.chave][i];
        o.push(`- [ ] **${id} Subir ${m.item} de ${m.de} para ${m.para}** (\`depende-de\`: ${dep}; \`escreve\`: ${m.file})`);
        o.push(`  - Modo: ${modo(revertidos.length)}`);
        o.push(`  - Motivo: o \`update\` subiu a versão, o build do produto falhou e ele desfez só os pins. ${limpa(pins.motivo)}`);
        o.push(`  - Passos: ler o erro do build, corrigir o código do produto que a versão nova quebrou, subir o pin em \`${m.file}\` e rodar o build.`);
        o.push('  - Aceite: pin na versão nova com o build do produto ok.');
        o.push('  - Evidencia: <preencha só ao marcar [x]>', '');
      });
    } else {
      aMao.forEach((m, i) => {
        const id = ids[f.chave][i];
        const reg = (varredura.regras ?? []).find((r) => r.id === m.id);
        o.push(`- [ ] **${id} Conferir à mão ${m.id}: ${limpa(m.titulo)}** (\`depende-de\`: ${dep}; \`escreve\`: este plano)`);
        o.push(`  - Modo: ${modo(aMao.length)}`);
        o.push(`  - Como conferir: ${limpa(m.conferirAMao)}`);
        if (reg) o.push(`  - Nota da KB: \`${notaNoProduto(reg.nota)}\``);
        o.push('  - Aceite: regra conferida no produto; o que estiver fora vira tarefa nova neste plano.');
        o.push('  - Evidencia: <preencha só ao marcar [x]>', '');
      });
    }
    anterior = ids[f.chave];
  }

  const antesFim = anterior.length ? anterior.join(', ') : 'nada';
  o.push('## Fase FIM — Conferência e fechamento', '', 'Aceite da fase: todos os checklists conferidos; só ficam abertos itens com `Pendencia:` (motivo e quem resolve).', '');
  o.push(`- [ ] **${P}.FIM.T1 Conferir todos os checklists** (\`depende-de\`: ${antesFim}; \`escreve\`: este plano)`, '  - Modo: série (última onda)', '  - Rodar `controle.mjs <plano> fechamento` e `varredura.mjs --dir . --de ' + (de ?? '0.0.0') + ' --ate ' + ate + '`; item aberto sem `Pendencia:` foi pulado e volta ao ciclo.', '  - Aceite: `fechamento` sem item pulado e a varredura com 0 violações; saídas coladas na evidência.', '  - Evidencia: <preencha só ao marcar [x]>', '');
  o.push(`- [ ] **${P}.FIM.T2 Repassar as pendências ao dono** (\`depende-de\`: ${P}.FIM.T1; \`escreve\`: este plano)`, '  - Modo: série', '  - Entregar ao dono a tabela Item | Motivo | Quem resolve que o `fechamento` imprime, mais as perguntas `[?]`.', '  - Aceite: tabela entregue; cada pendência tem motivo e responsável.', '  - Evidencia: <preencha só ao marcar [x]>', '');
  o.push(`- [ ] **${P}.FIM.T3 Fechar o plano** (\`depende-de\`: ${P}.FIM.T2; \`escreve\`: este plano)`, '  - Modo: série', '  - Aceite: `status: concluido`, `fechado-por` preenchido e plano arquivado; com pendências do dono, o plano fica `em-andamento` só com os itens pendentes.', '  - Evidencia: <preencha só ao marcar [x]>', '');
  void slugTema;
  return o.join('\n');
}
