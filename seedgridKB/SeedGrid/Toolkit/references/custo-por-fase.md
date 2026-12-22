---
description: "Como ler o relatório de custo por tarefa, papel, fase e plano (skill sg-custo): a marca de quem trabalhou, a linha Custo: e o resumo que o controle.mjs cobra, a coordenação, o destino, o preço de cache e os limites."
---
# Custo por fase

O custo de um plano é medido **depois** do trabalho, pela skill `sg-custo`, a partir do uso que as ferramentas de IA gravam (tokens por resposta). Quem mede é o coordenador, ao fechar cada tarefa e cada fase (o `documentador` cola o resultado no plano); a execução das tarefas não muda por causa disso, exceto por uma coisa: **a marca no nome de quem trabalha** (veja abaixo).

## Quando usar
- Ao fechar uma tarefa, uma fase e o plano: o coordenador roda o `sg-custo`, o `documentador` cola a linha ou o bloco no plano e o relatório é gravado.
- Quando o dono perguntar quanto um plano ou uma fase custou.
- Para achar tarefa fora do esperado (muito cache criado, muitas consultas ao fonte) antes de repetir o padrão no próximo plano.
- Para ver o custo de todos os planos juntos, por agente e por módulo: a planilha `resumo-custos.xlsx` (seção "A planilha dos custos").

## Como pedir
```
node .ai/skills/sg-custo/scripts/custo.mjs <plano> resumo
node .ai/skills/sg-custo/scripts/custo.mjs <plano> fase <fase>
node .ai/skills/sg-custo/scripts/custo.mjs <plano> tarefa <P<plano>.F<fase>.T<n>>
```
O relatório é gravado em `docs/ai/custos/P<plano>[-F<fase>]-custo-AAAA-MM-DD.md` (`--gravar` não é mais necessário). `--destino <pasta>` grava o relatório e o `INDEX.md` em outra pasta; `--sem-gravar` só imprime e vence o `--destino`. As demais opções (`--fonte`, `--transcritos`, `--sessao`, `--janela`, `--coordenacao`, `--planos`, `--por-resposta`, `--curto`, `--precos`, `--json`) estão na skill `sg-custo`.

Ao fechar a tarefa e a fase, use `--curto`: ele imprime só o texto que vai no plano (formatos na seção "O que vai no plano").

## Para o custo aparecer na tarefa certa
O script liga o uso à tarefa pela marca `P<plano>.F<fase>.T<tarefa>` no **nome** de quem trabalhou:

| Ferramenta | Onde a marca vai |
|---|---|
| Claude Code, subagente | No começo do `description` do Agent (exemplo: `P163.F1.T4 ux-design: especificação da tela de pedidos`). |
| Codex | No título da sessão, em qualquer posição. |
| Outra LLM ou API | Coluna `tarefa` do arquivo JSON ou CSV. |
| Claude Code, sessão principal | Não há campo na conversa: a coordenação vem do `sessoes-coordenacao` do plano (caminho principal) ou, como recurso, de `--coordenacao` e `--por-resposta`; para uma tarefa, `--janela` com `--sessao`. |

- A fase da marca pode ser número (`F1`), subfase (`F2b`), `F0` (reconhecimento e decisões) ou `FIM`; o final é `T<n>` (tarefa, `T0` inclusive) ou `D<n>` (decisão do dono).
- **A marca vale para todo papel, o `documentador` inclusive.** Subagente do documentador sem marca fica em "Subagentes sem marca" e **sai da soma**: o custo da tarefa e da fase fica menor que o real.
- Regra: **uma tarefa, uma sessão ou subagente, com a marca no nome**; a tarefa pode ter vários papéis (dev, revisor, qa, documentador), cada um com a mesma marca. Sem marca, o uso aparece nas linhas "sem tarefa atribuída", **fora das somas**; o aviso de "subagentes sem marca" quer dizer que alguém esqueceu de nomear.
- Transcritos em mais de uma pasta (sessão retomada ou copiada): `--transcritos` pode ser repetido; a mesma resposta em duas pastas conta uma vez. Com um ou mais `--transcritos`, a pasta padrão do Claude Code não é lida.

## Como ler o relatório
| Coluna | O que é |
|---|---|
| Tarefa, Papel | A tarefa (`P<plano>.F<fase>.T<tarefa>`) e o papel que a fez (por exemplo `backend-java`). |
| Ferramenta, Modelo | Quem gerou o uso. Um projeto pode usar mais de uma ferramenta (parte no Claude Code, parte no Codex): o custo soma as duas, e a tabela **Por ferramenta e modelo** mostra a divisão. |
| Entrada | Tokens de entrada **sem** o cache lido. |
| Saída | Tokens gerados, já com o raciocínio. |
| Cache lido | Contexto reaproveitado, bem mais barato que a entrada. |
| Cache criado | Contexto gravado para reaproveitar depois. Muito cache criado repetido numa tarefa costuma ser contexto reaberto. |
| Valor | Tokens vezes o preço do modelo. Sem preço, fica `— (sem preço)` e o total é marcado **parcial**. |
| Consultas ao fonte (por fase) | Quantas demandas `docs/ai/demands/P<plano>.F<fase>.DEM*` a fase abriu (HO-08). Muitas indicam lacuna da KB. |

A seção **Por papel** está sempre no relatório: o custo de cada papel por fase e no total, mais a linha **Coordenação**. A coordenação é a sessão principal (o uso sem marca e fora de subagente). O caminho principal é o campo **`sessoes-coordenacao`** do cabeçalho do plano: todo o uso das sessões listadas nele vira a coordenação do plano, sem `--sessao` e sem janela (veja "A coordenação do plano"). Para sessão antiga, sem o campo, há o recurso `--coordenacao P<plano>[.F<fase>]=<início>,<fim>` (repetível) e o `--por-resposta`. O total do plano é **tarefas + coordenação**; sem coordenação medida, a linha diz `Coordenação: não medida` e o total é só o das tarefas.

## A coordenação do plano
- **Campo.** O plano tem `sessoes-coordenacao: [<id>, ...]` no cabeçalho, preenchido pela trava de sessão na primeira ação da sessão no plano (ou por `sessao-plano.mjs registrar`). O `custo.mjs` o lê e põe todo o uso dessas sessões, fora de subagente marcado, na coordenação do plano.
- **Onde ler os planos.** `--planos <pasta>` (repetível). **O padrão é só `docs/ai/plans`**. Na plataforma, passe `--planos <work>/planos --planos <work>/arquivo/planos`; sem isso o campo não é lido e a coordenação fica `não medida`.
- **Plano todo, não fase.** A coordenação do campo aparece no `resumo`; o `fase <f>` continua `coordenação não medida`, a menos que você passe `--coordenacao P<plano>.F<fase>=...`.
- **Sessão mista.** Sessão que o dono liberou para outro plano (`sessoes-liberadas`) ou listada em mais de um plano não entra inteira em nenhum plano; usa o recurso (`--coordenacao` por horário e `--por-resposta`).
- **Coordenação geral.** O uso da sessão principal que não é de tarefa, de plano nem de janela fica visível como **Coordenação geral**, sem rateio e **fora do total**; só aparece com coordenação medida.
- Detalhes, opções e um exemplo que roda numa pasta de teste: skill `sg-custo`, seção "Coordenação do plano".

## O que vai no plano
A partir do `aidlc` 0.10.0 no cabeçalho do plano, o `controle.mjs` **cobra** as linhas abaixo (plano com `aidlc` menor, ou sem `aidlc`, não é cobrado). Elas saem prontas do `custo.mjs ... --curto`; não escreva à mão.

Os exemplos usam a fixture descrita em "Saída curta" na skill `sg-custo` (plano 9, uma pasta `transcritos/`, preço de entrada 10, saída 50 e cache lido 1 por milhão); os comandos completos estão lá.

**Na tarefa**, abaixo de `Evidencia:` (`tarefa P9.F1.T1 <fixture>`):
```
  - Custo: US$ 4,00 · backend-java US$ 3,00 · qa US$ 1,00
```
Tarefa sem uso marcado leva `  - Custo: sem uso marcado`, que também vale. Decisão (`D<n>`) nunca é cobrada.

**Na fase**, depois da última tarefa (`fase 1 --curto <fixture> --coordenacao P9.F1=...`); papéis 3,00 + 1,00 + 1,00 = tarefas 5,00, mais coordenação 2,00 = 7,00:
```
**Custo da fase F1:** US$ 7,00 (tarefas US$ 5,00 · coordenação US$ 2,00)
- Por papel: backend-java US$ 3,00 · documentador US$ 1,00 · qa US$ 1,00
- Coordenação: US$ 2,00 (sessão principal; janela 2026-12-10T10:00/12:00)
- Detalhe: [P9-F1-custo-AAAA-MM-DD.md](docs/ai/custos/P9-F1-custo-AAAA-MM-DD.md)
```
(`AAAA-MM-DD` é a data da execução.) **No plano**, no fim da Fase FIM (`resumo --curto`), o mesmo bloco com o rótulo `**Custo do plano:**`; na fixture, tarefas US$ 7,00 + coordenação US$ 2,00 = US$ 9,00. A fase FIM recusa `--curto` (o custo do plano sai do `resumo`).

O `controle.mjs` reprova tarefa `[x]` com id `T<n>` sem `Custo:`, fase fechada sem `**Custo da fase F<n>:**` e a FIM fechada sem `**Custo do plano:**`. O relatório completo fica na pasta de custos; a linha só aponta para ele.

## A planilha dos custos
Além do relatório de cada plano e fase, o `sg-custo` gera uma **planilha única**, `resumo-custos.xlsx`, que soma todos os planos e fases do projeto: aba **Resumo** (árvore recolhível com subtotais), aba **Dados** (Tabela `Custos`, uma linha por tarefa e agente) e aba **Agente x Módulo** (matriz calculada). Quem gera é o CLI, sem biblioteca de planilha:
```
seedgrid-ai custo consolidar
node .ai/skills/sg-custo/scripts/custo.mjs consolidar
```
O segundo só repassa ao primeiro (sem o `seedgrid-ai` no PATH, ele imprime o comando e sai com 2). Sem opções valem os padrões do host: lê os `.json` de `docs/ai/custos` e grava `docs/ai/custos/resumo-custos.xlsx`, agrupando por produto (`--perfil host`). As opções (`--custos`, `--planos`, `--perfil`, `--produto`, `--saida`), as abas, o `mapa-custo.json` e o exemplo completo estão na skill `sg-custo`.

- **De onde vêm os dados.** O `custo.mjs` grava, **ao lado de cada relatório `.md`**, o `P<plano>[-F<fase>]-custo-AAAA-MM-DD.json` (os mesmos dados do `--json`). A planilha lê só esses arquivos, o mais recente de cada plano e fase; não relê transcritos.
- **Quando regravar.** A cada fase fechada, **depois** do `fase <f> --curto`, e no fim do plano, depois do `resumo --curto` e antes de fechar a fase FIM. A regravação é por inteiro; o `.xlsx` vai para o git. Com a planilha gravada, a linha `- Detalhe:` do `--curto` cita também o link da planilha.
- **Módulo e linguagem (perfil `plataforma`).** Quem desenvolve a plataforma usa `--perfil plataforma` e `--planos`; o módulo vem do `Custo-de:` da tarefa ou do primeiro caminho do `escreve`, e a linguagem do papel, pelo `mapa-custo.json` do toolkit, que o projeto ajusta em `.ai/local/mapa-custo.json` (objetos mesclam, listas substituem). O que não casa vai para `(sem módulo)` ou `Transversal`, com aviso.
- **Quebra de tarefa.** Tarefa que escreve em mais de um módulo de código é quebrada, uma por módulo; a exceção é o bump em cascata, com a linha `- Custo-de: <módulo de origem>`. O `controle.mjs` só **avisa** (nunca reprova) da tarefa aberta que descumpre a regra.
- **Coordenação geral na planilha.** Ela aparece à parte no Resumo (`fora do total`, `Não somada`) e vem de **um único JSON**, o `resumo` mais recente. Antes de consolidar, rode o `resumo` de todos os planos com as **mesmas** opções `--coordenacao`, `--por-resposta` e `--planos`; se divergirem, o `consolidar` avisa.
- **Limitação.** Sem tabela dinâmica: a Tabela `Custos` serve de fonte para criar uma no Excel e a aba Agente x Módulo traz a matriz pronta. Não há limite de peso por dependência: o toolkit escreve o `.xlsx` sem biblioteca e sem dependência nova.

## Tabela de preços
Desde o P231 (2026-12-09), o preço dos modelos Claude **vem do toolkit**: o `seedgrid-ai init`/`update` busca a tabela oficial (sempre em dólar) e grava `.ai/cache/precos-sugeridos.json` — sem precisar que ninguém copie nada à mão. O `sg-custo` busca por modelo em `.ai/local/precos-de-modelo.json` primeiro (se existir linha pra esse modelo, ela vence — é o lugar pra preço negociado, outra moeda, ou outra LLM que o toolkit não busca) e, sem ela, cai automaticamente para `.ai/cache/precos-sugeridos.json`. Moedas diferentes não se somam: o relatório mostra uma parcela por moeda. A fonte do preço (a página oficial do fornecedor) fica registrada no campo `fonte` de cada arquivo.

**Preço de cache:** o arquivo gerado traz também `cache_lido`, `cache_criado_5m` e `cache_criado_1h` em `por_milhao`, quando a página oficial tem a coluna. Coluna ausente (ou célula ilegível) deixa o campo **de fora**, nunca `0`. No `custo.mjs`, porém, **preço de cache ausente vale 0**, sem aviso de total parcial: o relatório mostra os tokens de cache, mas eles não somam valor. Se o `Custo:` parecer baixo demais, confira se a linha do modelo tem os três campos.

## O que o número não é
- É **estimativa** pela tabela local, não a fatura do fornecedor.
- Uma sessão que toca vários planos ou várias tarefas precisa de `--janela` por tarefa; sem isso, o uso fica sem tarefa. A coordenação só entra no total quando o plano tem `sessoes-coordenacao` (e `--planos` aponta para os planos) ou com `--coordenacao` / `--por-resposta`.
- Subagentes do Codex, se existirem, não são ligados à tarefa (a confirmar). A escrita de cache do Codex foi sempre zero na amostra.
- O relatório lê só os **campos de uso** (modelo, data e tokens); nunca lê nem grava conteúdo de conversa.

Skill: `SeedGrid/Toolkit/skills/sg-custo/SKILL.md`. Pasta dos documentos: `SeedGrid/Toolkit/rules/documentos.md`.
