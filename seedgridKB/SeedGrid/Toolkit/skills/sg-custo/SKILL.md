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
`<plano>` é o número (`163`) ou o caminho do arquivo do plano. `<fase>` aceita `1` ou `F1`, subfase (`3b`, `F3b`) e `FIM`. `<id>` é a marca completa da tarefa (`P163.F1.T4`). Sem `--fonte`, o script detecta o Claude Code e o Codex pelo que existe na máquina. Desde o P231 (2026-12-09), **gravar o relatório é o padrão** (não precisa de `--gravar`); use `--sem-gravar` só pra ver na tela sem gravar nada. O modo `tarefa` imprime uma linha só e não grava relatório.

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
| `--coordenacao P<plano>[.F<fase>]=<início>,<fim>` | Repetível. Atribui à **coordenação** do plano (ou da fase) o uso **sem marca e fora de subagente** que caiu na janela (a sessão principal que coordena). Vale a primeira janela que casa com o instante; o uso nela não vira tarefa. Veja "Por papel e coordenação". |
| `--destino <pasta>` | Grava o relatório e o `INDEX.md` nessa pasta (relativa à pasta atual; a pasta é criada). Sem a opção, grava em `docs/ai/custos/`, como sempre. |
| `--sem-gravar` | Só imprime; não grava nada. Vence `--gravar` e `--destino`. |
| `--curto` | Imprime só o que se cola no plano (linha `Custo:` ou bloco do resumo). Veja "Saída curta". |
| `--json` | Saída em JSON (ignora `--curto`). |

## Como o uso é ligado à tarefa
Cada ferramenta tem o seu jeito; o script usa o que a ferramenta grava.

| Ferramenta | Marca da tarefa | Sem marca |
|---|---|---|
| Claude Code, subagente | `description` do Agent **começa** com `P<plano>.F<fase>.T<tarefa>` (exemplo: `P163.F1.T4 ux-design: especificação da tela de pedidos`); o script lê o `meta.json` do subagente. O coordenador precisa escrevê-la ao acionar o papel. | Linha "Subagentes sem marca" (sinal de que a marca foi esquecida), fora das somas. |
| Claude Code, sessão principal | Não há campo. Use `--janela` (e `--sessao`) para tarefa e `--coordenacao` para a coordenação. | Linha "Uso sem tarefa atribuída", fora das somas. |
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

Cada relatório grava `docs/ai/custos/P<plano>[-F<fase>]-custo-AAAA-MM-DD.md` (ou na pasta do `--destino`; a fase FIM grava `P<plano>-FIM-custo-...`) e regera o `INDEX.md` dessa pasta (lista de todos os relatórios já gravados, por data) — reconstruído a partir dos arquivos da pasta, nunca editado à mão.

### Por papel e coordenação
A seção **## Por papel** está **sempre** no relatório: uma linha por fase e papel, depois o total por papel (`Total`). Tem as linhas de **Coordenação**: a da fase (quando há `--coordenacao P<plano>.F<fase>=...`), a do plano todo (`--coordenacao P<plano>=...`) e a do total. Sem nenhuma janela de coordenação, a linha do total mostra `Coordenação: não medida` e o texto de fecho é `Tarefas: <valor> + coordenação: não medida.`

Com `--coordenacao`, **o total do plano = tarefas + coordenação**, e o relatório fecha com `Tarefas: USD 7,00 + coordenação: USD 2,00 = USD 9,00.` O uso sem marca e fora de subagente que não caiu em nenhuma janela de coordenação nem de tarefa não é somado: aparece como `Coordenação geral (fora do total)` (quando há coordenação medida) e na linha "Uso sem tarefa atribuída". No `--json`, `porPapel`, `totalTarefas` e `coordenacao` acompanham os campos de sempre.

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

## Limites
- O valor é estimativa pela tabela local, não a fatura.
- Codex: não há subagente com `description`; subagentes do Codex, se existirem, não são ligados a tarefa (a confirmar). O campo de escrita de cache (`cache_write_input_tokens`) foi sempre 0 na amostra e é lido como cache criado de 5 minutos. Ler as sessões é lento (cerca de 12 s para 465 arquivos).
- Sessão que toca vários planos precisa de `--janela` por tarefa.
- A coordenação só é medida com `--coordenacao`; sem janela, o custo da sessão principal não entra no plano.
- Outras ferramentas só entram pelo arquivo genérico; o toolkit não lê o histórico de outras ferramentas.
