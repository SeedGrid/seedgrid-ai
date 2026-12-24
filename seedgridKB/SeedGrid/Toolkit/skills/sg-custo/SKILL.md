---
name: sg-custo
description: "Calcula o custo de um plano em tokens (entrada, saída, cache lido, cache criado) e em valor, por tarefa, por papel, por fase e no total, somando as ferramentas de IA usadas no projeto (Claude Code, Codex e outras LLMs por arquivo JSON ou CSV), cada modelo com o seu preço. Use ao fechar cada tarefa e cada fase, ao consolidar a entrega ou quando o dono perguntar quanto um plano custou."
metadata:
  toolkit: seedgrid-ai
---

# Custo por tarefa, fase e plano

O script `scripts/custo.mjs` (Node, sem dependência; os leitores estão em `scripts/leitores.mjs`) soma o uso gravado pelas ferramentas de IA e aplica uma tabela de preços local. Lê **só os campos de uso** (modelo, data e tokens) e, para ligar a tarefa, a marca `P<plano>.F<fase>.T<tarefa>`; nunca lê nem grava conteúdo de conversa e não toca em credenciais. Um projeto pode usar mais de uma ferramenta (parte no Claude Code, parte no Codex): o custo da tarefa, da fase e do plano **soma as ferramentas**, e o relatório mostra a ferramenta e o modelo de cada linha.

## Como usar
```
node .ai/skills/sg-custo/scripts/custo.mjs <plano> resumo
node .ai/skills/sg-custo/scripts/custo.mjs <plano> fase <fase>
node .ai/skills/sg-custo/scripts/custo.mjs <plano> tarefa <id>
```
`<plano>` é o número (`163`) ou o caminho do arquivo do plano. `<fase>` aceita `1` ou `F1`, subfase (`3b`, `F3b`) e `FIM`. `<id>` é a marca completa da tarefa (`P163.F1.T4`). Sem `--fonte`, o script detecta o Claude Code e o Codex pelo que existe na máquina. Desde o P231 (2026-12-09), **gravar o relatório é o padrão** (não precisa de `--gravar`); use `--sem-gravar` só pra ver na tela sem gravar nada. O modo `tarefa` imprime uma linha só e não grava relatório. A planilha `resumo-custos.xlsx`, com todos os planos e fases, sai do comando `consolidar` (veja "Planilha de custos: `consolidar`").

Opções:

| Opção | Efeito |
|---|---|
| `--fonte <fonte>` | Repetível. `claude-code`, `codex`, `json:<arquivo>` ou `csv:<arquivo>`. Quando informada, só as fontes citadas são lidas. |
| `--transcritos <pasta>` | **Repetível.** Pasta dos transcritos do Claude Code. A pasta padrão (`~/.claude/projects/<pasta atual com tudo que não é letra ou número trocado por ->`) **só entra quando nenhum `--transcritos` é dado**; com um ou mais, só as pastas citadas são lidas. A mesma resposta (mesmo `message.id`) em duas pastas conta **uma vez** (sessão retomada ou copiada); a ordem das pastas na linha de comando não muda o total. Pasta inexistente gera `Aviso: pasta de --transcritos nao existe: <pasta>.` e as outras seguem; o aviso sai **só no relatório completo** (no fim) e em `avisos` do `--json`, **não** no `--curto` nem no modo `tarefa`. |
| `--codex <pasta>` | Pasta das sessões do Codex. Padrão: `~/.codex/sessions`. |
| `--projeto <pasta>` | Repetível. Pastas do projeto para filtrar as sessões do Codex (que ficam todas juntas, sem pasta por projeto). Padrão: a pasta atual. Entram as sessões cujo `cwd` é a pasta ou uma subpasta; informe também as worktrees, se o Codex rodou nelas. |
| `--precos <arquivo>` | Tabela de preços explícita (ignora a ordem automática abaixo). |
| `--sessao <id>` | Só o uso dessa sessão (e dos subagentes dela); aceita o começo do id. Na prática obrigatória quando há várias sessões e você usa `--janela` ou `--coordenacao`. |
| `--janela P<plano>.F<fase>.T<tarefa>=<início>,<fim>` | Repetível. Atribui à tarefa o uso **sem marca e que não é de subagente** (sessão principal do Claude, sessão do Codex sem marca no título, linhas genéricas sem `tarefa`) entre dois instantes ISO. Aceita também `.D<n>`, subfase (`F2b`) e `FIM`. Use os instantes dos marcos (commit, registro de status). **Filtra só por horário, não por sessão:** sem `--sessao` (ou `--fonte`), entra o uso de tudo o que caiu no intervalo. |
| `--coordenacao P<plano>[.F<fase>]=<início>,<fim>` | Repetível. Atribui à **coordenação** do plano (ou da fase) o uso **sem marca e fora de subagente** que caiu na janela (a sessão principal que coordena). Vale a primeira janela que casa com o instante; o uso nela não vira tarefa. É o **recurso** para sessão sem o campo `sessoes-coordenacao` do plano (o caminho principal é o campo). Veja "Por papel e coordenação". |
| `--planos <pasta>` | Repetível. Pasta de planos (lida recursivamente, `arquivo/` inclusive) de onde ler os campos `sessoes-coordenacao` e `sessoes-liberadas` do cabeçalho. **Padrão: só `docs/ai/plans`** da pasta atual; na plataforma, passe `--planos <work>/planos --planos <work>/arquivo/planos`. Veja "Coordenação do plano". |
| `--por-resposta` | Recurso (só Claude Code) para sessão antiga ou mista: a resposta da sessão principal que acionou um agente marcado `P<n>.F<f>.T<t>` vai para a coordenação do plano `n`. Veja "Coordenação do plano". |
| `--destino <pasta>` | Grava o relatório e o `INDEX.md` nessa pasta (relativa à pasta atual; a pasta é criada). Sem a opção, grava em `docs/ai/custos/`, como sempre. |
| `--sem-gravar` | Só imprime; não grava nada. Vence `--gravar` e `--destino`. |
| `--curto` | Imprime só o que se cola no plano (linha `Custo:` ou bloco do resumo). Veja "Saída curta". |
| `--json` | Saída em JSON (ignora `--curto`). |

## Como o uso é ligado à tarefa
Cada ferramenta tem o seu jeito; o script usa o que a ferramenta grava.

| Ferramenta | Marca da tarefa | Sem marca |
|---|---|---|
| Claude Code, subagente | `description` do Agent **começa** com `P<plano>.F<fase>.T<tarefa>` (exemplo: `P163.F1.T4 ux-design: especificação da tela de pedidos`); o script lê o `meta.json` do subagente. O coordenador precisa escrevê-la ao acionar o papel. | Linha "Subagentes sem marca" (sinal de que a marca foi esquecida), fora das somas. |
| Claude Code, sessão principal | Não há campo na conversa. Para a **coordenação**, o campo `sessoes-coordenacao` do plano (caminho principal; veja "Coordenação do plano") ou, como recurso, `--coordenacao` e `--por-resposta`; para uma tarefa, `--janela` (e `--sessao`). | Linha "Uso sem tarefa atribuída", fora das somas. |
| Codex | **Título da sessão** com `P<plano>.F<fase>.T<tarefa>` em qualquer posição (o Codex não tem `description` de subagente). O título vem do `session_index.jsonl`; dê o título ao abrir ou renomear a sessão. Para uma sessão já feita sem marca, use `--sessao <id>` com `--janela`. | Linha "Uso sem tarefa atribuída". |
| Genérico (JSON ou CSV) | Coluna `tarefa` (`P<plano>.F<fase>.T<tarefa>`). | Linha "Uso sem tarefa atribuída". |

Regra para o coordenador: **uma tarefa, uma sessão ou subagente, com a marca no nome**.

### A marca
A marca é `P<plano>.F<fase>.<T|D><n>`:
- **Fase:** número (`F1`), subfase (`F2b`) ou `FIM` (a fase de fechamento do plano). A fase de reconhecimento e decisões é `F0`.
- **`T<n>`** é tarefa (`T0` também vale, como em `P9.F9.T0`); **`D<n>`** é decisão do dono (`P9.F0.D1`). Decisão entra no relatório e nas somas da sua fase, mas o `controle.mjs` nunca cobra `Custo:` de decisão.
- **Vale para todo papel, inclusive o `documentador`:** a fase DOC-HOST e o registro no plano também são trabalho da tarefa. Sem a marca, o uso do documentador cai em "Subagentes sem marca" e **sai da soma** (o custo da tarefa fica subestimado). Exemplos: `P9.F1.T2 documentador: KB do endpoint`, `P9.FIM.T1 documentador: fecha o plano`.
- Uma tarefa tem **vários papéis** (dev, revisor, qa, documentador): cada subagente leva a mesma marca e a linha da tarefa soma todos, com a quebra por papel.

Uma sessão do Codex que toca várias tarefas precisa de `--janela` por tarefa.

## Como cada ferramenta é lida
- **Claude Code:** o transcrito repete a linha de uma resposta uma vez por bloco de conteúdo; o script **deduplica por `message.id`**, inclusive entre arquivos e entre pastas de `--transcritos` (sessão retomada), e a cópia do subagente vence a do pai (os subagentes são lidos primeiro, em todas as pastas). O uso do subagente fica no transcrito dele; o do pai não o soma.
- **Codex:** as sessões ficam em `~/.codex/sessions/AAAA/MM/DD/rollout-*.jsonl.zst` (zstd) ou `.jsonl`. O formato mais comum só traz o total **acumulado** (`token_count`), repetido várias vezes; o script usa a **diferença entre totais consecutivos** (somar o campo `last_token_usage` conta o mesmo uso várias vezes; na amostra, 36,7 M contra 26,0 M de saída). Total que diminui é reinício do contador e conta como uso novo. O formato novo, `token_usage_record` por resposta, é deduplicado por `response_id`. O modelo é o do último `turn_context` (a sessão pode trocar de modelo). No Codex, `input_tokens` **inclui** o cache lido: a entrada do relatório é `input − cache lido`, e a saída já inclui o raciocínio.
  - Descompactar `.zst` exige **Node 22.15 ou mais novo**; sem isso, o script tenta o programa `zstd` no PATH; sem nenhum dos dois, avisa e ignora as sessões do Codex (o resto do relatório sai).
- **Genérico (outras LLMs e APIs):** um arquivo JSON (lista, ou `{ "registros": [...] }`) ou CSV (cabeçalho na primeira linha, vírgula ou ponto e vírgula). Colunas: `modelo`, `timestamp` (ou `data`), `entrada`, `saida`, `cache_lido`, `cache_criado_5m`, `cache_criado_1h` (as ausentes valem 0); opcionais: `ferramenta` (padrão `generico`), `tarefa`, `papel`, `sessao`, `valor` e `moeda`. Se a API já informa o custo (`valor`), o script usa esse valor com a `moeda` da linha e não consulta a tabela.

## Tabela de preços: `.ai/cache/precos-sugeridos.json` (toolkit) e `.ai/local/precos-de-modelo.json` (override)
Desde o P231 (2026-12-09): o preço dos modelos Claude vem do toolkit. Cada chamada de `custo.mjs` (sem `--precos`) monta a tabela assim, **por modelo**:
1. `.ai/local/precos-de-modelo.json` — se esse arquivo tiver uma linha pro modelo, ela vence (preço negociado, outra moeda, outra LLM que o toolkit não busca). Local ao projeto, não vem no toolkit, o dono preenche à mão.
2. Sem linha no local, `.ai/cache/precos-sugeridos.json` — gerado pelo `seedgrid-ai init`/`update` (sempre em USD, sem passo manual; veja `SeedGrid/Toolkit/references/custo-por-fase.md`).

Os dois arquivos usam o mesmo formato; **a moeda pode vir por linha** (`moeda`), e a do arquivo vale para as linhas que não a trazem. Não há conversão e moedas diferentes não se somam: o relatório mostra uma parcela por moeda (`BRL 2,00 + USD 1,50`).
```json
{
  "moeda": "USD",
  "fonte": "onde o dono leu o preço (ou a URL buscada pelo toolkit)",
  "precos": [
    { "modelo": "<id do modelo, igual ao do registro>", "vigente_desde": "AAAA-MM-DD", "moeda": "(opcional)",
      "por_milhao": { "entrada": 0, "saida": 0, "cache_lido": 0, "cache_criado_5m": 0, "cache_criado_1h": 0 } }
  ]
}
```
Para cada requisição vale a linha do mesmo `modelo` com a maior `vigente_desde` menor ou igual à data da requisição. Os zeros acima são só o formato; não são preços.

### Preço de cache
O `seedgrid-ai init`/`update` grava no `precos-sugeridos.json` também o preço do cache, lendo as colunas da página oficial: `cache_lido` (coluna "cache hits"), `cache_criado_5m` ("5m cache writes") e `cache_criado_1h` ("1h cache writes"). Regras:
- **Coluna ausente na página, ou célula ilegível, deixa o campo de fora** do arquivo; o toolkit nunca grava `0` no lugar do que não leu.
- **No `custo.mjs`, preço de cache ausente vale 0:** o cache daquele tipo entra no relatório em tokens, mas não soma valor, **sem aviso de total parcial**. O valor fica subestimado; confira se a linha do modelo traz os três campos de cache (no `.ai/local/precos-de-modelo.json`, preencha-os à mão se precisar).
- Campos que a LLM não tem (por exemplo `cache_criado_1h`) ficam ausentes (ou em zero, no arquivo manual).

Efeito, na tarefa `P9.F1.T1` da fixture da saída curta (`backend-java`: 100.000 de entrada, 20.000 de saída e 1.000.000 de cache lido; `qa`: 50.000 de entrada e 10.000 de saída), trocando só o `--precos`:

| Linha de preço do modelo | `Custo:` da tarefa |
|---|---|
| `precos.json`: `entrada` 10, `saida` 50, `cache_lido` 1 (e os de cache criado) | `US$ 4,00 · backend-java US$ 3,00 · qa US$ 1,00` |
| `precos-sem-cache.json`: só `entrada` e `saida` | `US$ 3,00 · backend-java US$ 2,00 · qa US$ 1,00` |

A diferença de US$ 1,00 é o cache lido do `backend-java` (1.000.000 × US$ 1 por milhão), que ficou sem preço e valeu 0.

**Preço ausente** (nenhum dos dois arquivos tem o modelo, ou data anterior à primeira vigência): o relatório mostra os tokens, deixa o valor em branco (`— (sem preço)`), imprime um `Aviso: sem preço para <modelo>` por modelo (com o período) e marca o total como **parcial**. O script nunca inventa valor e nunca aborta por isso.

## O que o relatório traz
Uma linha por tarefa, ferramenta, papel e modelo (entrada, saída, cache lido, cache criado, valor); o subtotal por fase com a coluna **Consultas ao fonte** (quantidade de demandas `docs/ai/demands/P<plano>.F<fase>.DEM*` da fase, HO-08); a tabela **Por ferramenta e modelo** quando há mais de uma; a seção **Por papel**; e o total do plano. Quem ler: tarefa com muito cache criado repetido costuma ser contexto reaberto; fase com consultas ao fonte indica lacuna da KB.

Cada relatório grava `docs/ai/custos/P<plano>[-F<fase>]-custo-AAAA-MM-DD.md` (ou na pasta do `--destino`; a fase FIM grava `P<plano>-FIM-custo-...`) e regrava o `INDEX.md` dessa pasta (lista de todos os relatórios já gravados, por data) — reconstruído a partir dos arquivos da pasta, nunca editado à mão. Se a pasta tiver `resumo-custos.xlsx` (do `consolidar`), o índice traz depois da tabela a seção `## Planilha` com o link; o `consolidar` também regrava o índice quando grava a planilha dentro da pasta de custos (`--custos`); com `--saida` fora dela, o índice não muda. Cada gravação grava também, ao lado do `.md`, o `P<plano>[-F<fase>]-custo-AAAA-MM-DD.json` com os mesmos dados do `--json`; é ele que o `consolidar` lê (o modo `tarefa` não grava).

### Por papel e coordenação
A seção **## Por papel** está **sempre** no relatório: uma linha por fase e papel, depois o total por papel (`Total`). Tem as linhas de **Coordenação**: a da fase (só com `--coordenacao P<plano>.F<fase>=...`), a do plano todo (pelo campo `sessoes-coordenacao`, por `--coordenacao P<plano>=...` ou por `--por-resposta`) e a do total. Sem coordenação medida, a linha do total mostra `Coordenação: não medida` e o texto de fecho é `Tarefas: <valor> + coordenação: não medida.`

Com coordenação medida, **o total do plano = tarefas + coordenação**, e o relatório fecha com `Tarefas: USD 7,00 + coordenação: USD 2,00 = USD 9,00.` O uso sem marca e fora de subagente que não entrou em nenhuma tarefa nem na coordenação de um plano não é somado: é a **Coordenação geral** (veja abaixo). No `--json`, `porPapel`, `totalTarefas` e `coordenacao` acompanham os campos de sempre.

### Coordenação do plano: o campo `sessoes-coordenacao`
**Caminho principal.** O cabeçalho do plano traz `sessoes-coordenacao: [<id>, ...]`, a lista das sessões de coordenação do plano (acumulada entre sessões e dias). A trava de sessão a preenche sozinha na primeira ação da sessão no plano; sem ela, `sessao-plano.mjs registrar <plano> --sessao <id>` (veja o índice de ferramentas). O `custo.mjs` lê o campo e atribui **todo o uso dessas sessões, fora de subagente marcado, à coordenação do plano**, sem `--sessao` e sem janela; o subagente sem marca de uma dessas sessões conta junto. O custo lê o id como o nome do `.jsonl` do transcrito (no Codex, o id da sessão); a igualdade com o id gravado pela trava não foi provada (veja Limites).

**Onde ler os planos: `--planos`.** `--planos <pasta>` (repetível) diz de onde ler `sessoes-coordenacao` e `sessoes-liberadas`; as pastas são lidas recursivamente, `arquivo/` inclusive (o custo de plano fechado também conta), e só o cabeçalho de cada plano é lido. **O padrão do `custo.mjs` é só `docs/ai/plans`** da pasta atual (o produto). Quem desenvolve a plataforma tem os planos na pasta de trabalho da plataforma e precisa passar as duas pastas, `--planos <work>/planos --planos <work>/arquivo/planos`; sem isso o campo não é lido e a coordenação fica `não medida`. Pasta pedida com `--planos` que não existe vira `Aviso`; a padrão ausente é normal. (O `--planos` do `consolidar` é outro: lê as tarefas dos planos para achar módulo e linguagem.)

**O que se vê.** A coordenação do campo é do **plano todo**: aparece no `resumo` (linha `Plano | Coordenação`) e **não** no `fase <f>`, que continua com a coordenação `não medida` (para a da fase, use `--coordenacao P<plano>.F<fase>=...`). O relatório lista `Sessões de coordenação do plano (campo sessoes-coordenacao): <ids>.` e o `--curto` traz `- Coordenação: US$ ... (sessão principal; sessões <os 8 primeiros caracteres de cada id>)`. O que uma janela (`--janela` ou `--coordenacao`) já atribuiu não é desfeito pelo campo, e a mesma resposta em duas sessões (sessão retomada ou copiada) conta uma vez, para a sessão dona do plano da marca. `--sessao` filtra o uso **antes** dessa atribuição.

**Sessão mista.** Sessão que o dono liberou para outro plano (`sessoes-liberadas: [<id>@AAAA-MM-DD]` no plano) ou listada em mais de um plano é **mista**: não entra inteira na coordenação de nenhum plano; vale só o recurso abaixo. O relatório avisa: `Sessões mistas (liberação do dono; coordenação só por horário e por resposta): <ids>.`

**Recurso: horário e por resposta.** Para sessão antiga, sem o campo, ou mista:
- `--coordenacao P<plano>[.F<fase>]=<início>,<fim>` atribui por horário (a opção de sempre).
- `--por-resposta` (só Claude Code) atribui a resposta da sessão principal que **acionou um agente marcado** `P<n>.F<f>.T<t>` à coordenação do plano `n`; só essa resposta, não a conversa em volta. Lê só o nome da ferramenta e a marca do `description`, nunca o texto. Nas sessões mistas ela vale sem a opção.
- Precedência: janela explícita, depois o campo, depois a resposta. Uso de subagente marcado é sempre da tarefa.

**Coordenação geral.** O uso da sessão principal que não é de tarefa, nem do campo de nenhum plano, nem de uma janela, nem de uma resposta (por exemplo uma sessão de perguntas transversais, ou o resto de uma sessão mista) é a **Coordenação geral**: visível, **sem rateio e fora do total**. Uso atribuído à coordenação de **outro** plano não é geral. Ela vem do `resumo` (plano todo), só quando há coordenação medida: o relatório diz `Coordenação geral (fora do total): <n> requisições, ...`, o `--json` a traz em `coordenacao.geral` e a planilha a mostra à parte (veja "As três abas").

Exemplo, numa pasta `meu-produto` com a skill em `.ai/skills/sg-custo`. O plano `docs/ai/plans/P9-2026-12-10-plano-de-exemplo.md` tem este cabeçalho:
```
---
numero: 9
aidlc: 0.10.0
status: em-andamento
sessoes-coordenacao: [sessao-a, sessao-b]
---
# P9 Plano de exemplo
```
e o `registros.json` (fonte genérica, valores já informados) tem uma tarefa e três sessões sem tarefa:
```
[
  { "modelo": "modelo-x", "timestamp": "2026-12-10T10:00:00Z", "entrada": 100000, "saida": 20000, "tarefa": "P9.F1.T1", "papel": "backend-java", "valor": 3, "moeda": "USD" },
  { "modelo": "modelo-x", "timestamp": "2026-12-10T10:30:00Z", "entrada": 50000, "saida": 10000, "sessao": "sessao-a", "valor": 1, "moeda": "USD" },
  { "modelo": "modelo-x", "timestamp": "2026-12-11T09:00:00Z", "entrada": 50000, "saida": 10000, "sessao": "sessao-b", "valor": 1, "moeda": "USD" },
  { "modelo": "modelo-x", "timestamp": "2026-12-11T10:00:00Z", "entrada": 100000, "saida": 20000, "sessao": "sessao-geral", "valor": 2, "moeda": "USD" }
]
```
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 resumo --fonte json:registros.json --curto --sem-gravar
**Custo do plano:** US$ 5,00 (tarefas US$ 3,00 · coordenação US$ 2,00)
- Por papel: backend-java US$ 3,00
- Coordenação: US$ 2,00 (sessão principal; sessões sessao-a, sessao-b)
```
As sessões `sessao-a` e `sessao-b` são a coordenação (1,00 + 1,00); a `sessao-geral` (2,00) fica na Coordenação geral, fora do total. Se o dono liberou a `sessao-b` para outro plano (`sessoes-liberadas: [sessao-b@2026-12-11]` no cabeçalho), ela vira mista e sai da coordenação (US$ 1,00); o recurso por horário a traz de volta:
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 resumo --fonte json:registros.json --curto --sem-gravar --coordenacao P9=2026-12-11T08:00:00Z,2026-12-11T09:30:00Z
**Custo do plano:** US$ 5,00 (tarefas US$ 3,00 · coordenação US$ 2,00)
- Por papel: backend-java US$ 3,00
- Coordenação: US$ 2,00 (sessão principal; sessões sessao-a; janela 2026-12-11T08:00/09:30)
```
(Sem tabela de preços, o relatório completo traz também `Aviso: tabela de preços ausente...`; o `--curto` não.)

## Saída curta: a linha `Custo:` e o resumo
`--curto` imprime só o texto que vai para o plano; o relatório completo continua sendo gravado (salvo com `--sem-gravar`). Os formatos abaixo são exatamente os que o `custo.mjs` gera e o `controle.mjs` confere.

**Fixture dos exemplos** (a mesma nos três comandos; dá para reproduzir). Pasta `transcritos/` do Claude Code, plano 9, modelo `claude-sonnet-5-5`, com o preço por milhão de tokens: entrada 10, saída 50, cache lido 1 (arquivo `precos.json`, que também traz `cache_criado_5m` 12,5 e `cache_criado_1h` 20):

| Quem (`description` do subagente, ou sessão) | Papel | Entrada | Saída | Cache lido | Valor |
|---|---|---:|---:|---:|---:|
| `P9.F0.D1 arquiteto: decisão do dono` | arquiteto | 100.000 | 0 | 0 | US$ 1,00 |
| `P9.F1.T1 backend-java: endpoint de pedidos` | backend-java | 100.000 | 20.000 | 1.000.000 | US$ 3,00 |
| `P9.F1.T1 qa: testa o endpoint` | qa | 50.000 | 10.000 | 0 | US$ 1,00 |
| `P9.F1.T2 documentador: KB do endpoint` | documentador | 50.000 | 10.000 | 0 | US$ 1,00 |
| `P9.FIM.T1 documentador: fecha o plano` | documentador | 100.000 | 0 | 0 | US$ 1,00 |
| Sessão principal, sem marca, às 2026-12-10T10:30Z | (coordenação) | 100.000 | 20.000 | 0 | US$ 2,00 |

Cada linha é uma resposta só (um `message.id`); o `description` e o papel (`agentType`) ficam no `meta.json` do subagente. Nos comandos, `<fixture>` é `--fonte claude-code --transcritos transcritos --precos precos.json` e a janela de coordenação é `2026-12-10T10:00:00Z,2026-12-10T12:00:00Z`.

**Tarefa** (`tarefa <id>`; é o único formato do modo, `--curto` não muda nada): uma linha, que vai abaixo de `Evidencia:` na tarefa.
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 tarefa P9.F1.T1 --fonte claude-code --transcritos transcritos --precos precos.json
  - Custo: US$ 4,00 · backend-java US$ 3,00 · qa US$ 1,00
```
- O total vem primeiro, depois um valor por papel, em ordem alfabética. Moeda USD sai como `US$`; outra moeda sai pelo código (`BRL 2,00`); mais de uma moeda soma com ` + `; total sem preço de algum modelo ganha ` (parcial)`.
- Sem preço em nenhum modelo da tarefa, o valor vira `saída <n> tokens (sem preço)`.
- Tarefa sem uso marcado: `  - Custo: sem uso marcado` (aceito pelo `controle.mjs`; no exemplo, `tarefa P9.F1.T9`). Decisão também tem linha (`P9.F0.D1`), mas nunca é cobrada.

**Fase** (`fase <fase> --curto`): o bloco vai **depois da última tarefa** da fase. A soma fecha: papéis 3,00 + 1,00 + 1,00 = tarefas 5,00; mais coordenação 2,00 = 7,00.
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 fase 1 --curto --fonte claude-code --transcritos transcritos --precos precos.json --coordenacao P9.F1=2026-12-10T10:00:00Z,2026-12-10T12:00:00Z
**Custo da fase F1:** US$ 7,00 (tarefas US$ 5,00 · coordenação US$ 2,00)
- Por papel: backend-java US$ 3,00 · documentador US$ 1,00 · qa US$ 1,00
- Coordenação: US$ 2,00 (sessão principal; janela 2026-12-10T10:00/12:00)
- Detalhe: [P9-F1-custo-AAAA-MM-DD.md](docs/ai/custos/P9-F1-custo-AAAA-MM-DD.md)
```
Sem `--coordenacao`, o cabeçalho termina em `coordenação não medida)` e a linha seguinte é `- Coordenação: não medida`. A linha `- Detalhe:` aparece quando o relatório é gravado (sem `--sem-gravar`); o link é relativo à pasta corrente, ou ao `--destino` como foi escrito, e a data do nome é a da execução (`AAAA-MM-DD` no exemplo). Nesse caso o script também escreve, no erro padrão, as linhas `gravado: <arquivo>` e `índice: <arquivo>`. Sem nenhum uso, o bloco é só `**Custo da fase F1:** sem uso marcado`.

**Plano** (`resumo --curto`): o mesmo bloco, com o rótulo `**Custo do plano:**`, vai no **fim da Fase FIM**. Aqui entram todas as fases (a F0 e a FIM inclusive): papéis 1,00 + 3,00 + 2,00 + 1,00 = tarefas 7,00; mais coordenação 2,00 = 9,00.
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 resumo --curto --sem-gravar --fonte claude-code --transcritos transcritos --precos precos.json --coordenacao P9=2026-12-10T10:00:00Z,2026-12-10T12:00:00Z
**Custo do plano:** US$ 9,00 (tarefas US$ 7,00 · coordenação US$ 2,00)
- Por papel: arquiteto US$ 1,00 · backend-java US$ 3,00 · documentador US$ 2,00 · qa US$ 1,00
- Coordenação: US$ 2,00 (sessão principal; janela 2026-12-10T10:00/12:00)
```
**`fase FIM --curto` é recusada** (saída 2, mensagem `o custo do plano sai com `resumo --curto`; a fase FIM não tem custo próprio`): o custo do plano sai de `resumo --curto`. `fase FIM` sem `--curto` funciona (relatório só da FIM).

O `controle.mjs` (skill `sg-plan-goal`) cobra essas linhas a partir do `aidlc` 0.10.0 no cabeçalho do plano: tarefa `[x]` com id `T<n>` sem `Custo:`; fase fechada sem `**Custo da fase F<n>:**` (o rótulo é exato: o da F1 não vale para a F10); e a FIM fechada sem `**Custo do plano:**`. Linha vazia ou com `<...>` não conta, e o bloco dentro de cerca de código também não.

## Planilha de custos: `consolidar`
O comando `consolidar` junta o custo de **todos os planos e fases** numa planilha `resumo-custos.xlsx`, para responder "quanto gastei, por agente, por módulo, por plano". Ele **não relê transcritos nem conversa**: lê só os arquivos `.json` que o `custo.mjs` já gravou (veja "O JSON ao lado do relatório") e, no perfil `plataforma`, os planos. O `.xlsx` é escrito pelo próprio toolkit, **sem biblioteca de planilha e sem dependência nova**.

```
seedgrid-ai custo consolidar [--custos <pasta>]... [--planos <pasta>]... [--perfil host|plataforma] [--produto <nome>] [--saida <arquivo>]
node .ai/skills/sg-custo/scripts/custo.mjs consolidar [as mesmas opções]
```
O segundo comando só **repassa** o primeiro: o `custo.mjs` procura o `seedgrid-ai` no PATH (fora da pasta atual) e, se não o achar (ou for uma versão sem o comando `custo`), imprime o comando exato e sai com **2**. O comando aceita também `--project <pasta>` (padrão: a pasta atual); as pastas e o arquivo abaixo, quando relativos, partem dela.

| Opção | Efeito | Padrão (host) |
|---|---|---|
| `--custos <pasta>` | Repetível. Pastas com os `.json` do `custo.mjs`. | `docs/ai/custos` |
| `--planos <pasta>` | Repetível. Pastas com os planos (lidas recursivamente, inclusive `arquivo/`), para achar o `escreve` e o `Custo-de:` de cada tarefa. Só o perfil `plataforma` as usa; no `host` a opção é aceita e avisada, mas ignorada. | `docs/ai/plans` |
| `--perfil host\|plataforma` | Hierarquia da aba Resumo (veja abaixo). Outro valor é erro. | `host` |
| `--produto <nome>` | Nome do produto, no topo da hierarquia do perfil `host`. | o `name` do `package.json` da pasta; sem ele, o nome da pasta |
| `--saida <arquivo>` | Onde gravar o `.xlsx` (a pasta é criada). | `docs/ai/custos/resumo-custos.xlsx` |

Sem nenhuma opção valem os padrões do host. Nenhum `.json` encontrado é erro (saída 1: "rode o custo.mjs antes"); `.json` ilegível ou sem `linhas` e `total` vira aviso e é ignorado. O comando imprime o caminho gravado, o perfil, quantas fontes (plano e fase) e linhas de Dados entraram, o total por moeda e cada aviso (`Aviso: ...`); com `--json`, o mesmo em JSON.

### O JSON ao lado do relatório
Cada gravação do `custo.mjs` (`resumo` e `fase`, sem `--sem-gravar`) grava, **ao lado do `.md`**, o `P<plano>[-F<fase>]-custo-AAAA-MM-DD.json` com os mesmos dados do `--json`; o modo `tarefa` não grava. É esse arquivo que o `consolidar` lê. Para cada plano ele usa o JSON **mais recente de cada plano e fase**: o JSON do plano todo cobre todas as fases e o de uma fase cobre só a dela; vence o de data mais nova (empate: o da fase), e nada é contado em dobro. Por isso, regravar o relatório de uma fase e rodar o `consolidar` de novo atualiza a planilha.

### Exemplo (perfil host)
Numa pasta `meu-produto` com a skill em `.ai/skills/sg-custo` (o `seedgrid-ai init` instala) e este `registros.json` (fonte genérica, com o valor já informado):
```
[
  { "modelo": "modelo-x", "timestamp": "2026-12-10T10:00:00Z", "entrada": 100000, "saida": 20000, "tarefa": "P9.F1.T1", "papel": "backend-java", "valor": 3, "moeda": "USD" },
  { "modelo": "modelo-x", "timestamp": "2026-12-10T11:00:00Z", "entrada": 50000, "saida": 10000, "tarefa": "P9.F1.T1", "papel": "qa", "valor": 1, "moeda": "USD" },
  { "modelo": "modelo-x", "timestamp": "2026-12-10T12:00:00Z", "entrada": 50000, "saida": 10000, "tarefa": "P9.F1.T2", "papel": "documentador", "valor": 1, "moeda": "USD" }
]
```
```
node .ai/skills/sg-custo/scripts/custo.mjs 9 fase 1 --fonte json:registros.json --curto
seedgrid-ai custo consolidar
```
O primeiro comando grava `docs/ai/custos/P9-F1-custo-AAAA-MM-DD.md` e o `.json` ao lado; o segundo imprime:
```
Planilha gravada: <pasta>/docs/ai/custos/resumo-custos.xlsx
Perfil: host (produto meu-produto); fontes: 1 (plano/fase); linhas em Dados: 3
Total: USD 5.00; saída 40000 tokens
Aviso: tabela de preços ausente ou ilegível (...); mostrando só tokens
```
(o `Aviso` vem do `custo.mjs`, que registra os avisos no `.json`: o exemplo não tem tabela de preços porque o valor veio do arquivo.) Depois que o `resumo-custos.xlsx` existe, a linha `- Detalhe:` do `--curto` ganha ` · planilha: [resumo-custos.xlsx](...)`.

### As três abas
- **Resumo.** Uma árvore recolhível: cada linha tem o nível de agrupamento (`outline`) do seu lugar na hierarquia, e cada grupo tem uma linha de subtotal (`SUBTOTAL(9,...)`) que soma as filhas; o resumo abre com a linha **Total geral**, que soma só as folhas. Colunas: Item, Nível, Entrada, Saída, Cache lido, Cache criado, uma coluna **`Valor <moeda>`** por moeda (moedas diferentes não se somam) e Observação (`parcial: faltou preço` quando algum modelo ficou sem preço). Os avisos da leitura vêm no fim, um por linha, como `Aviso: ...`. Depois da árvore e do Total geral vem, quando existe, o bloco **`Coordenação geral (fora do total)`** (marcado `Não somada`, com a origem: o JSON do plano todo de onde foi lida); ela não entra no Total geral, em Dados nem em Agente x Módulo.
- **Dados.** Uma **Tabela do Excel chamada `Custos`**, com uma linha por tarefa × agente × modelo × ferramenta (e por moeda, se houver mais de uma). Colunas: Módulo ou produto, Linguagem, Plano, Fase, Tarefa, Agente, Modelo, Ferramenta, Entrada, Saída, Cache lido, Cache criado, Valor, Moeda, Data. A coordenação do plano (pelo `sessoes-coordenacao`, por `--coordenacao` ou por `--por-resposta`) entra como tarefa `(coordenação)` e agente `Coordenação`; a do plano todo fica na fase `(plano)`.
- **Agente x Módulo.** A matriz calculada pelo script: agentes nas linhas, módulos nas colunas, com total por linha e por coluna, em um bloco **`Valor (<moeda>)`** por moeda e um bloco **`Saída (tokens)`**. No perfil `plataforma`, a linguagem Transversal vira uma coluna só, `Transversal`.

### Hierarquia por perfil
| Perfil | Níveis da aba Resumo |
|---|---|
| `host` | Produto → Plano → Fase → Tarefa → Agente |
| `plataforma` | Linguagem → Módulo → Plano → Fase → Tarefa → Agente |

O **agente** é o papel (`backend-java`, `qa`, `documentador`...). No `host`, todo o custo cai no produto (`--produto`). No `plataforma`, a linguagem e o módulo vêm do mapa abaixo; é o perfil de quem desenvolve a plataforma SeedGrid, com os planos num repositório de trabalho à parte. Exemplo (a partir da pasta desse repositório, `<trabalho>`; o `--project` padrão é a pasta atual, e é dela que se lê o `.ai/local/mapa-custo.json`; os caminhos podem ser relativos a essa pasta ou ao repositório do projeto, as duas formas valem):
```
seedgrid-ai custo consolidar --perfil plataforma --custos relatorios/custos --planos planos --planos arquivo/planos --saida relatorios/custos/resumo-custos.xlsx
```

### Módulo e linguagem: o `mapa-custo.json`
No perfil `plataforma`, o módulo e a linguagem de cada linha de custo são **inferidos**, sem LLM e sem chute, pelo mapa `assets/mapa-custo.json` da skill (o padrão do toolkit) e pelo override do projeto, `.ai/local/mapa-custo.json`.

Regras de inferência, na ordem:
1. **Linguagem** vem do papel (`linguagemPorPapel`). Papel que não está no mapa vai para `Transversal`, com aviso.
2. **Módulo** vem do `Custo-de:` da tarefa, se houver (vence tudo; veja abaixo). Senão, do **primeiro** caminho do `escreve` da tarefa que casa com o mapa.
3. A fase `F0` (decisões) e a coordenação vão para a linguagem `Transversal`, módulo `(P<plano>)`.
4. Se nenhum caminho casa (documentação pura: `escreve` "este plano", "nada" ou "relatório"; texto livre; caminho relativo sem repositório, como `src/` e `tests/`), a tarefa não achada no plano ou o plano fora das pastas de `--planos`, o módulo é `(sem módulo)`, com aviso. O comando nunca inventa módulo.

Como um caminho vira módulo: entrada em `modulos` (vence o prefixo mais longo) → pasta de `naoCodigo` (vira o módulo `KB/Toolkit`) → repositório `seedgrid-*`. Um agrupador (`java/`, `rust/`, `front/`, `seedgrid-products/`) só dá módulo se o próximo segmento for um repositório `seedgrid-*`; o prefixo de nome (`seedgrid-quarkus-ext-`, `seedgrid-quarkus-lib-`, `seedgrid-rust-crate-`) é retirado (`java/seedgrid-quarkus-ext-audit/...` é o módulo `audit`); um repositório `seedgrid-*` fora disso vira módulo com o **nome inteiro**. Caminho absoluto vale a partir do primeiro segmento `seedgrid-*`.

| Chave do mapa | Tipo | O que é |
|---|---|---|
| `linguagemPorPapel` | objeto | Papel → linguagem. Padrão: `extension-java` e `backend-java` → Java; `extension-rust` e `backend-rust` → Rust; `front-componentes` e `frontend-react` → React; `front-componentes-flutter` e `frontend-flutter` → Flutter; `documentador`, `revisor`, `qa`, `front-tester`, `publicador`, `arquiteto`, `ux`, `ux-design`, `toolkit`, `provador-de-spike`, `dados-migracao`, `a11y-i18n`, `seguranca`, `coordenacao` e `sessao-principal` → Transversal. |
| `naoCodigo` | lista | Pastas que não são código: viram o módulo de `moduloNaoCodigo`. O mapa padrão do toolkit (`assets/mapa-custo.json`) traz essa lista; abra o arquivo para vê-la e, para mudá-la, substitua a lista inteira no override. |
| `moduloNaoCodigo` | texto | Nome desse módulo. Padrão: `KB/Toolkit`. |
| `agrupadores` | lista | Pastas que agrupam repositórios. Padrão: `java`, `rust`, `front`, `seedgrid-products`. |
| `prefixosDeNome` | lista | Prefixos retirados do nome do repositório. Padrão: `seedgrid-quarkus-ext-`, `seedgrid-quarkus-lib-`, `seedgrid-rust-crate-`. |
| `modulos` | objeto | Prefixo de caminho → nome do módulo; vence as demais regras. Padrão: vazio. |

**Override do projeto** (`.ai/local/mapa-custo.json`, que fica na pasta de personalizações do projeto e não vem no toolkit): só as chaves que mudam. **Objetos** (`linguagemPorPapel`, `modulos`) **mesclam** entrada a entrada, e a do override vence; **listas** (`naoCodigo`, `agrupadores`, `prefixosDeNome`) e o texto `moduloNaoCodigo` **substituem a lista inteira** do padrão (repita no override o que quiser manter). JSON ilegível ou com a forma errada é **erro** (saída 1), nunca ignorado. Exemplo: a linguagem do `revisor` passa a Java e um repositório ganha nome curto, sem tocar no resto do padrão:
```
{
  "linguagemPorPapel": { "revisor": "Java" },
  "modulos": { "front/seedgrid-fe-components": "fe-components" }
}
```

### `Custo-de:` e a regra de quebra de tarefa
Tarefa que escreve em **mais de um módulo de código é quebrada, uma tarefa por módulo**. A exceção é o **bump em cascata** (a mesma mudança de versão em vários consumidores): fica numa tarefa só, com a linha `- Custo-de: <módulo de origem>` abaixo do cabeçalho, e o custo vai inteiro para esse módulo.
```
- [ ] **P50.F1.T2 Cascata na tenancy** (`depende-de`: P50.F1.T1; `escreve`: java/seedgrid-quarkus-ext-login-tenancy/pom.xml, java/seedgrid-quarkus-ext-subdomain-tenancy/pom.xml)
  - Custo-de: seedgrid-quarkus-ext-audit
```
O `Custo-de:` vale só como linha de lista no corpo da tarefa (`- Custo-de: <valor>`), toma o primeiro termo do valor (crases são retiradas), pode ser o nome do repositório (`seedgrid-quarkus-ext-audit` vira o módulo `audit`) e **vence o `escreve`**; valor com `<` ou `>` (o placeholder do modelo) não conta, e valor que não é um módulo gera aviso e `(sem módulo)`.

O `controle.mjs` (skill `sg-plan-goal`) aplica a regra com um **aviso, nunca um problema**: a saída do `checklist`, do `status` e do `proximas` ganha `[aviso]`/`AVISO` quando uma tarefa **aberta** (`[ ]`, `[~]` ou `[?]`) de um plano com `aidlc` 0.10.0 ou mais novo escreve em dois ou mais módulos de **código** e não tem `Custo-de:`; a documentação e a KB (`KB/Toolkit`) não contam como módulo de código, e o código de saída do comando não muda. O aviso lê o mapa acima (o padrão em `.ai/skills/sg-custo/assets/mapa-custo.json` e o override); sem a skill `sg-custo` instalada, ele fica desligado em silêncio, e um override quebrado gera um aviso dizendo isso.

### Quando regravar
- **A cada fase fechada**, depois do `fase <f> --curto`: rode `seedgrid-ai custo consolidar` (ou o `custo.mjs consolidar`). A planilha é regravada por inteiro, a mesma entrada dá o mesmo conteúdo, e o `.xlsx` vai para o git a cada regravação.
- **No fim do plano**, depois do `resumo --curto` e antes de fechar a fase FIM.
- **Antes de consolidar, rode o custo de todos os planos com as mesmas opções** de coordenação (`--coordenacao`, `--por-resposta`, e os mesmos `--planos`): veja o limite da Coordenação geral abaixo.

### Limites da planilha
- **Sem tabela dinâmica.** O `.xlsx` não traz tabela dinâmica (o toolkit o escreve sem biblioteca). No lugar, a aba Dados é a Tabela `Custos`, pronta para servir de fonte de uma tabela dinâmica criada no Excel, e a aba **Agente x Módulo** traz a matriz já calculada.
- **Sem dependência nova.** Como não há biblioteca de planilha, o pacote do toolkit não ganhou dependência nova; o arquivo é gravado sem compressão (maior que o de uma planilha salva pelo Excel) para que a mesma entrada gere sempre os mesmos bytes.
- O toolkit só **gera** a planilha; ele não a abre no Excel. Se o Excel pedir para "reparar o arquivo", é defeito do toolkit: avise. Texto de célula acima de 32.767 caracteres (limite do Excel) faz o comando falhar com mensagem.
- Valor sem preço fica em branco na aba Dados e a linha ganha `parcial: faltou preço` no Resumo, como no relatório.
- A coordenação só entra na planilha quando foi medida ao gerar o relatório (pelo `sessoes-coordenacao`, por `--coordenacao` ou por `--por-resposta`); o `consolidar` não relê transcritos nem planos de sessão.
- **A Coordenação geral da planilha vem de um único JSON:** o `resumo` (plano todo) mais recente (empate: o último pelo caminho), porque cada JSON de plano repete a mesma sobra e ela não é somada de novo. Cada JSON calcula a sobra com as opções da própria execução: se dois planos foram rodados com opções diferentes, o valor diverge e o `consolidar` avisa (`Coordenação geral lida só do P<n> (...); os JSON de ... trazem valor diferente e foram ignorados nesta parcela`). Por isso, antes de consolidar, rode o `resumo` de todos os planos com as mesmas opções `--coordenacao` e `--por-resposta` (e os mesmos `--planos`).

## Limites
- O valor é estimativa pela tabela local, não a fatura.
- Codex: não há subagente com `description`; subagentes do Codex, se existirem, não são ligados a tarefa (a confirmar). O campo de escrita de cache (`cache_write_input_tokens`) foi sempre 0 na amostra e é lido como cache criado de 5 minutos. Ler as sessões é lento (cerca de 12 s para 465 arquivos).
- Sessão que toca vários planos precisa de `--janela` por tarefa.
- A coordenação só é medida quando o plano tem `sessoes-coordenacao` (lido de `--planos`; o padrão é só `docs/ai/plans`), ou com `--coordenacao` ou `--por-resposta`; sem nenhum deles, o custo da sessão principal não entra no plano. O `--por-resposta` lê só transcritos do Claude Code. Que o id que a trava grava seja o mesmo do nome do transcrito do Claude Code não foi provado em sessão real: se a coordenação sair `não medida` com o campo preenchido, confira os ids. O campo só aceita lista em linha (`[a, b]`).
- Outras ferramentas só entram pelo arquivo genérico; o toolkit não lê o histórico de outras ferramentas.
- A planilha `resumo-custos.xlsx` não tem tabela dinâmica e é escrita sem biblioteca de planilha; veja "Limites da planilha".
