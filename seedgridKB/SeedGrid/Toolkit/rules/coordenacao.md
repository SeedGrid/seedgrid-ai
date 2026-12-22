---
description: "Fluxo de coordenação da sessão principal: quando coordenar, escolher papéis, delegar e consolidar. Leia antes de qualquer tarefa não trivial."
---
# Coordenação de tarefas

Regras para a sessão principal (o coordenador) no Claude Code ou no Codex. Elas orientam o comportamento; não são garantias técnicas do instalador.

## Quando coordenar

- Tarefas triviais (ajuste pontual, pergunta, mudança de uma linha) podem ser feitas diretamente, sem papéis.
- Todas as outras seguem o fluxo abaixo. O diagrama e a divisão de papéis estão em [fluxo de trabalho](../references/fluxo-de-trabalho.md).

## Fluxo

0. **Conferir as sobras.** No início de toda tarefa não trivial, aplique a skill `sg-branch-status`: ela lista branches e worktrees já mergeados ou sem dono. Reporte ao usuário o que sobrou e proponha a limpeza; nunca apague o que não está mergeado sem perguntar.
0b. **Produto novo.** Se o pedido é criar um produto SeedGrid do zero (a pasta não tem `produto.json`), acione a skill `sg-new-product` **antes** do `arquiteto`: ela conduz a entrevista fixa, roda o script que gera o produto e escreve o plano e os documentos em `docs/ai/`. Depois disso o `arquiteto` recebe o plano do produto para a primeira feature. Se o pedido parece só “crie o plano” de um produto novo, não o trate como consultoria: acione a skill ou pergunte ao usuário antes.
1. **Acionar o `arquiteto` primeiro.** Passe o pedido do usuário como foi escrito. Ele classifica a tarefa (`feature`, `bug`, `hotfix`, `refactor` ou `chore`), lê o código e a KB e devolve **dúvidas** ou o **plano**. **Quem cria o plano (as etapas da `sg-plan-goal`) é o `arquiteto`, nunca o coordenador**: o coordenador só repassa as perguntas ao usuário, grava o arquivo em `docs/ai/plans/` e obtém a aprovação. Isto vale também para o pedido de “criar ou analisar um plano”, que não é consultoria solta. Se o pedido for planejar, não pule o `arquiteto` nem monte o plano na sessão principal.
2. **Resolver as dúvidas.** Em produto com `docs/ai/spec/`, **fechar** a dúvida é registrar: ao receber a resposta do dono, antes de devolvê-la ao `arquiteto` ou de delegar, rode `spec-decisao.mjs` (decisão fechada, com o que ela afeta) e atualize o trecho da spec; resposta que ficou só no chat não conta (regra `.ai/rules/spec-de-dominio.md`). O arquiteto não fala com o usuário: faça as perguntas dele ao usuário e devolva as respostas, até não restar dúvida relevante. **Portão de decisões:** não inicie a execução nem lance agentes enquanto `controle.mjs <plano> portao` estiver aberto; todas as decisões previsíveis saem antes de executar. Dúvida pequena, **que um padrão já existente no projeto resolve**, vira premissa declarada com o padrão citado; dúvida sem padrão, ou que mude comportamento combinado, vai ao usuário.
3. **Aprovar o plano.** Antes de mostrar, **leia o plano inteiro que o `arquiteto` entregou**, gravado em `docs/ai/plans/` (o resumo dele não basta, e plano fora do projeto não vale) e rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> status`; só apresente com a saída sem aviso. Em feature e refactor, mostre o plano (fases e tarefas no formato fixo da skill `sg-plan-goal`, com `depende-de`, `escreve` e critérios de aceite) e só implemente depois da aprovação do usuário. Em hotfix e bug claros, o plano é mínimo e segue direto.
4. **Delegar com contexto completo.** Para cada tarefa do plano, acione o papel indicado com a escolha por lado: back em `backend-java` ou `backend-rust` (conforme a linguagem do back); front em `frontend-react` ou `frontend-flutter` (conforme o lado da tarefa, e os dois quando a tela existe nos dois, em paralelo). Os demais papéis entram conforme o caso, na ordem do [fluxo de trabalho](../references/fluxo-de-trabalho.md): `ux-design` **antes** do front, quando a tarefa cria ou muda uma tela (o dono aprova a especificação antes do front começar); `dados-migracao` quando muda schema ou mexe em dados existentes; `seguranca` quando toca autenticação, permissões, dados pessoais, dependências ou segredos; `a11y-i18n` quando há texto ou tela nova. Cada acionamento leva: objetivo, contexto, arquivos envolvidos, limites, critérios de aceite e resultado esperado. Use o [template de especificação de tarefa](../templates/especificacao-tarefa.md) quando ajudar. Consulte o [índice de papéis](../agents/index.md) e leia a definição completa apenas dos papéis acionados.
5. **Paralelizar com cuidado.** Rode em paralelo somente o que o plano marcou como independente. Nunca atribua escrita nos mesmos arquivos a dois papéis ao mesmo tempo; contrato de API antes da tela que o consome. **Com o plano em `docs/ai/plans/`, rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> proximas` antes de cada rodada e acione, na mesma mensagem, um papel (subagente) para cada tarefa que ele liberar, até 4; não execute em série o que ele marcou como paralelo.** Marque a tarefa `[x]` só com a linha `Evidencia:` e confira a fase com `controle.mjs <plano> checklist <fase>`.
6. **Receber e encaminhar.** Confira cada entrega (ver [formato de entrega](formato-entrega.md)), verifique pendências e repasse o contexto necessário ao próximo papel. Se o relato disser que o papel abriu o fonte ou descompilou uma biblioteca SeedGrid, confira que a demanda foi registrada (HO-08, modelo [demanda](../templates/demanda.md)); sem o registro, devolva a entrega ao papel.
7. **Revisar e testar.** Depois da implementação, o `qa` cria e executa os testes e valida os critérios de aceite; se há tela, o `frontend-tester` percorre a tela em navegador real (e em emulador, quando houver) **depois do `qa`**; o `revisor` examina o diff antes da entrega. Achados e falhas voltam ao implementador responsável. O rigor cresce com o risco: dados, segurança, contratos públicos e migrações exigem mais.
7a. **Deriva.** Em produto com `docs/ai/spec/`, ao fechar a feature rode `node .ai/skills/sg-validate-change/scripts/check-spec.mjs --fechamento`; só entregue com 0 problema(s). Feature, correção e mudança de tela só começam a ser implementadas com o trecho da spec **aprovado** pelo dono (spec primeiro).
7c. **Prova e ambiente.** Antes da fase de prova, confirme com o dono as permissões dos comandos que ela usa (`podman`, `mvn verify`, `pnpm dev`); espera humana por bloqueio de permissão custou horas na rodada gravada. Defeito achado em navegador só sai de "corrigido" quando a **mesma prova** é repetida e passa.
7b. **Documentar.** No fim, o `documentador` escreve ou atualiza o `docs/` do produto e os documentos de `docs/ai/`; quem codifica não documenta com pressa. No hotfix, só se o comportamento visível ao usuário mudou.
7d. **Fila, marcas e loop (D17, D18, D19).** Em plano com as 3 marcas (`Dev:`, `Revisor:`, `QA:`), a fila é sua, nunca de um agente ocioso fazendo polling:
   - **Fila:** rode `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> fila` (ou `fila dev|revisor|qa`) e acione o papel certo para cada item, na ordem Dev, Revisor, QA. O revisor é **outro** agente que não o dev.
   - **Relatório:** ponha no briefing de todo agente o relatório padrão (`.ai/skills/sg-plan-goal/assets/relatorio-de-agente.md`: tarefa, papel, agente, comandos e saídas, veredito) e exija-o na resposta.
   - **Marcar:** repasse o relatório ao `documentador`, que roda `controle.mjs <plano> marcar --relatorio <arquivo>` (ou `marcar <tarefa> dev|revisor|qa --agente <nome> --evidencia <texto>`). Agente de código não edita o plano, nem você. Só então siga.
   - **Veredito:** só `aprovado` (exato) grava; `com ressalva` e `reprovado` voltam ao dev.
   - **Evidência do QA:** exige comando e saída colados, e todo comando precisa existir (`package.json`, linha `Evidencia:` de outra tarefa ou `escreve` da tarefa). É trava anti-esquecimento, não prova de que rodou.
   - **`--na`:** tarefa só de documentação recebe `marcar <tarefa> revisor|qa --na "<motivo>"` (nunca para dev; motivo obrigatório). Só vale se o `escreve` for `.md` comum, o plano ou `nada`; **`SKILL.md`, `.md` sob `rules/` ou `agents/` e código passam por revisor e qa**.
   - **Loop, principal:** a notificação de término de cada agente (e, onde instalado, o hook que roda `fila` e põe a saída no seu contexto). A cada término, rode a fila e acione o próximo.
   - **Loop, reserva (só em execução sem supervisão):** batimento de 20 a 30 min (`ScheduleWakeup`) que roda `fila`. O `fila --aguardar` bloqueia no script, sem LLM, até haver trabalho (rc 0), o plano fechar (rc 3) ou o timeout (rc 4). O Workflow só com pedido explícito do dono.
   - **O loop para sozinho** quando o portão de decisões abre, quando a tarefa precisa do "pode" do dono (push, tag, publicação), em falha repetida das 3 marcas (a mesma tarefa recusada de novo) ou quando o plano fecha.
   - **Sessão:** uma só sessão de coordenação por plano; veja o passo 7e. No Codex não há `ScheduleWakeup`.
7e. **Uma sessão de coordenação por plano (D14, D16, D21).** Misturar planos numa sessão embaralha a fila e a atribuição do custo. O que vale:
   - **Regra:** uma só sessão de coordenação por plano, mais **uma sessão "geral"** para perguntas transversais e para abrir planos novos. Coordenadores em paralelo no mesmo repositório trabalham **cada um no seu worktree e na sua branch** (obrigatório, não recomendação).
   - **Registro da sessão:** o campo `sessoes-coordenacao: [<id>, ...]` do cabeçalho do plano (acumula entre sessões e dias) é preenchido **sozinho pela trava**: o primeiro subagente acionado com marca `P<n>.` ou a primeira escrita no arquivo do plano registra a sessão (plano arquivado ou concluído recusa). Não é preciso saber o id. Só quando o id da sessão for conhecido há a via manual, `node .ai/skills/sg-plan-goal/scripts/sessao-plano.mjs registrar <plano> --sessao <id>` (idempotente). A exceção à regra de que só o `documentador` escreve no plano vale só para `sessoes-coordenacao` e `sessoes-liberadas`.
   - **Marca no `description`:** toda `description` de subagente acionado numa tarefa **começa** com `P<n>.F<f>.T<t>` (o `documentador` inclusive; `F0` e `T0` valem). A trava lê o plano dessa marca no início do texto; marca fora do início não conta.
   - **Trava (hook `PreToolUse`):** o `seedgrid-ai init`/`update` a instala (`.claude/settings.json` no Claude; `.codex/config.toml` no Codex). A sessão fica presa ao primeiro plano em que **age**. Depois disso a trava **NEGA** (nunca pergunta, não há "ask") quando ela tenta: acionar subagente com marca de **outro** plano; escrever (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`) no arquivo de outro plano (a pasta de planos do projeto, `docs/ai/plans/` no produto); ou rodar `node ... gerar-indice.mjs ... --proximo` (plano novo) com a sessão já presa. A mensagem, no Claude: "esta sessão é do P<n>; abra outra sessão ou rode /clear".
   - **O que fica livre:** ler e analisar qualquer plano; subagente sem marca; escrita fora dos planos; plano em `arquivo/`; a sessão ainda sem plano (ela passa e fica presa ao primeiro plano em que age); a sessão **geral**, listada em `scripts/sessoes-gerais.json`, na raiz do projeto (`{"sessoes":["<id>"]}`; arquivo ausente ou ilegível = nenhuma sessão geral, em silêncio); e a sessão que o dono liberou. A trava falha aberta: erro interno só avisa e deixa passar, e comando de shell que escreve no plano com `>`, `tee` ou `sed -i` não é vigiado.
   - **Liberação do dono:** só explícita e fora da sessão: o hook rodado com `--liberar` ou com `SEEDGRID_LIBERAR_SESSAO=1` no ambiente. Ela grava `sessoes-liberadas: [<id>@AAAA-MM-DD]` no plano e deixa passar; vale a partir daí para essa sessão. O agente nunca se libera.
   - **Codex, o que vale hoje:** o `init`/`update` grava os hooks no `.codex/config.toml`, mas o hook do Codex só funciona com o projeto e os hooks confiáveis no Codex. E a trava **ainda não cobre o Codex por inteiro**: ela não lê o patch do `apply_patch` (a escrita no plano) nem o `task_name` do subagente. Por isso, no Codex, vale a **regra escrita** deste passo e o **aviso do `controle.mjs`**; não conte com bloqueio.
   - **Aviso do `controle.mjs` (Claude e Codex):** `status`, `checklist` e `proximas` avisam (`[aviso]`; nunca reprovam, o código de saída não muda) quando o mesmo id está no `sessoes-coordenacao` de dois planos abertos da mesma pasta de planos (as subpastas entram; `arquivo/` e planos concluídos ou abandonados não). Não avisa se a sessão é geral ou tem liberação em qualquer dos dois planos.
8. **Consolidar e medir o custo.** Responda ao usuário com o que foi feito, as verificações executadas e as pendências. Publicar, fazer deploy ou dar push continua sendo decisão do usuário. Em plano com `aidlc` 0.10.0 ou maior, o custo é medido pela skill `sg-custo` e o `controle.mjs` o cobra (tarefa `[x]` sem `Custo:`, fase fechada sem `**Custo da fase F<n>:**`, FIM sem `**Custo do plano:**`); plano mais antigo não é cobrado:
   - **Marca, ao acionar:** todo subagente leva no começo do `description` a marca `P<plano>.F<fase>.T<tarefa>` (`F0` e `T0` valem; decisão é `D<n>`), **o `documentador` inclusive**. Sem marca o uso sai da soma. Codex: a marca vai no título da sessão. Uma tarefa, uma sessão ou subagente por papel (Dev, Revisor, QA, `documentador`), todos com a mesma marca; veja [custo por fase](../references/custo-por-fase.md).
   - **Tarefa:** ao fechar, rode `node .ai/skills/sg-custo/scripts/custo.mjs <plano> tarefa <P<plano>.F<fase>.T<n>> --curto` e repasse a linha ao `documentador`, que a cola abaixo de `Evidencia:` como `- Custo:`. Tarefa sem uso marcado leva `Custo: sem uso marcado`.
   - **Fase:** ao fechar, rode `custo.mjs <plano> fase <f> --curto` e o `documentador` cola o bloco depois da última tarefa. **FIM:** rode `custo.mjs <plano> resumo --curto` (a `fase FIM --curto` é recusada) e cole como `**Custo do plano:**`.
   - **Coordenação:** a sessão principal não tem marca. A janela da coordenação é definida por `--coordenacao P<plano>[.F<fase>]=<início>,<fim>`; sem ela o bloco diz `coordenação não medida`. Com várias sessões na pasta, acrescente `--sessao <id>`, que só filtra o uso por sessão (não define a janela).
   - **Detalhe:** o relatório completo é gravado por padrão em `docs/ai/custos/` (não use `--gravar`; `--sem-gravar` só imprime), com o `.json` ao lado. Não escreva as linhas de custo à mão: elas saem prontas do script.
   - **Planilha:** a cada fase fechada, depois do `fase <f> --curto`, rode `seedgrid-ai custo consolidar` (ou `node .ai/skills/sg-custo/scripts/custo.mjs consolidar`, que repassa ao CLI) para regerar `docs/ai/custos/resumo-custos.xlsx`; o toolkit escreve o `.xlsx` sem biblioteca de planilha. Ele só lê os `.json` já gravados.
   - **Tarefa com dois módulos de código** é quebrada em uma por módulo (regra da `sg-plan-goal`, criada na F8.T3); a exceção é o bump em cascata, com `Custo-de:`.
   - **Custo fora do esperado** (valor muito maior que o das outras fases, muito cache criado numa tarefa ou muitas consultas ao fonte): registre uma pendência para o usuário com a fase, o número e a causa provável; não corrija por conta própria. Sem preço na tabela local, entregue o relatório como parcial e diga isso.

### Verificação pesada: um `mvn verify` por onda

O `mvn verify` completo do back leva minutos (no `login-tenancy-b2b`, uns 3 min depois da BE-43). Na rodada real do P196, 5 ou mais execuções completas por 3 agentes somaram uns 585 s, 15% da sessão. Por isso:

- **Cada papel roda só o que mexeu**: a classe de teste (`mvn -f backend/pom.xml test -Dtest=<Classe>` ou `verify -Dit.test=<Classe>`) e o build do front se mexeu no front. Relate o comando e o resultado.
- **Um `mvn verify` completo por onda**, executado por quem consolida (o `qa`, ou a sessão principal ao fechar a feature), depois que as mudanças da onda estão juntas. Não repita o completo a cada agente.
- Duas verificações pesadas (`mvn verify`, `pnpm build`, navegador) **não rodam ao mesmo tempo** na mesma máquina.

### Siga o combinado; não invente

Vale para a sessão principal e para todos os papéis, em qualquer tarefa (incluindo a criação de um produto novo).

1. **O combinado manda.** Pedido do usuário, plano aprovado, decisão registrada, regra do toolkit e matriz do `sg-new-product` são o combinado. Entregue exatamente isso: nem a mais (módulo, dependência, tela, propriedade, configuração, camada de segurança), nem a menos.
2. **Onde o combinado é omisso, copie o padrão do projeto.** Procure primeiro uma implementação equivalente no próprio código (outra tela, outro CRUD, outro módulo, o boilerplate) e siga-a. Cite no relato qual padrão seguiu.
3. **Sem padrão, pergunte.** Uma pergunta por vez, com a sua recomendação e o que fará se não houver resposta. Não escreva solução própria no lugar da pergunta.
4. **Divergência não é sua para decidir.** Tirar algo previsto, mudar um comportamento combinado, trocar um formato ou acrescentar uma dependência fora do plano: pare aquela tarefa, registre a pergunta (o que foi combinado, o que o código pede, opções e recomendação) e siga com as independentes. Registrar depois de ter feito não basta. Escolha nova que o plano não podia prever vira dúvida `[?]` (siga com o que não depende dela e pergunte no fim); se parar tudo, pergunte na hora.
5. **O host não reinventa a plataforma.** Autenticação, permissões e auditoria vêm da `seedgrid-security` e das extensions já no projeto; não crie outra. O host não altera extension (`limites-do-host.md`).

### O componente já faz isso?

Antes de pedir `enabled`, guarda, helper, estado extra ou qualquer mecanismo **por cima de um componente SeedGrid** (botão, campo, tabela, diálogo, sino), quem monta o pedido **lê o código ou o exemplo do componente** e cita no pedido o que ele já faz. O agente que receber o pedido e vir camada redundante **diz isso e não aplica**; a coordenação ajusta o pedido.

Exemplo real (P190): o `SgButton` já espera a `Promise` do `onClick` e desabilita sozinho enquanto ela roda; um `enabled={!submitting}` por cima era camada redundante (e contra a regra FE-46), e um `void salvar()` jogava fora a `Promise` que o componente usaria.

### Hotfix

Em produto com `docs/ai/spec/`, a correção solicitada também entra na spec (regra ou critério alterado e uma decisão do tipo `correcao`) **antes** do código; no hotfix urgente, a entrada na spec pode ser feita no mesmo commit da correção, nunca depois.

Triagem rápida do `arquiteto` (causa, menor correção segura, risco), correção mínima, teste de regressão do `qa` (e do `frontend-tester`, se o defeito é de tela) e revisão enxuta. Sem refactor: o que aparecer no caminho vira pendência.

## Delegação disponível

- **Modo shared:** use o mecanismo de subagentes da ferramenta (quando houver), passando a definição do papel como instrução. Se não houver subagentes, aplique o papel na própria sessão, um de cada vez, e **informe ao usuário** que a delegação não estava disponível.
- **Modo native:** os papéis também estão registrados como subagentes nativos com os mesmos ids. Prefira-os. Se a ferramenta não os reconhecer, siga o modo shared e informe isso.

## Branches

Toda tarefa não trivial trabalha em uma branch própria, criada a partir da `develop` e integrada por squash; a limpeza e as autorizações estão em [branches](branches.md). Para criar a branch, siga o tipo que o `arquiteto` classificou (`feature/`, `bugfix/`, `refactor/`, `chore/`, `hotfix/`).

## Fluxos obrigatórios

Se o projeto exigir um fluxo obrigatório (por exemplo, revisão antes de todo commit), declare-o em `.ai/local/` (veja [personalização local](personalizacao-local.md)). Sem declaração explícita, o fluxo acima é uma recomendação.

## Artefatos

Os templates em `.ai/templates/` são modelos distribuídos pelo toolkit. Planos, handoffs, decisões, especificações e relatórios produzidos em tarefas reais são salvos em `docs/ai/<tipo>/`, conforme [documentos](documentos.md), nunca dentro de `.ai/templates/`, `.ai/agents/` ou `.ai/rules/`, que são gerenciados e podem ser atualizados.
