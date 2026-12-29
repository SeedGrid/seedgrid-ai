---
description: "Índice das ferramentas (scripts) que o AIDLC e o ecossistema SeedGrid já têm: para que serve cada uma, como chamar e onde está. Consulte ANTES de criar uma ferramenta nova; se não existir, o plano ganha uma tarefa 'criar a ferramenta' e a linha entra aqui."
---
# Índice de ferramentas

**Regra:** antes de escrever um script, procure aqui. Se existir, use (ou estenda, registrando no plano). Se não existir, o plano ganha uma tarefa "Criar a ferramenta <nome>" com as definições (o que verifica ou gera, entrada, saída, código de saída, teste) e, **ao terminar a tarefa, a linha entra neste índice**. Ferramenta feita para "só este ticket" e jogada fora também fica registrada, com a marca "descartável", para ninguém procurar de novo.

Caminhos abaixo: **A** = `.ai/skills/...` do produto (vem com o AIDLC); **B** = repositório `seedgrid-ia` (host, só para quem desenvolve o AIDLC e a KB); **D** = repositórios de componentes do `seedgrid-platform/front`.

Como achar as skills: não existe `skills/index.md`. Liste a pasta `Toolkit/skills/` (no produto, `.ai/skills/`); cada skill é uma pasta com `SKILL.md` e, quando tem script, `scripts/`. A descrição e o uso de cada uma estão no cabeçalho do `SKILL.md` e no mapa do toolkit.

Papéis novos não trazem script: a especificação de tela do `ux-design` usa o modelo `templates/especificacao-de-tela.md` e vai para `docs/ai/designs/`; o índice geral dessa pasta sai pelo `sg-docs-index`.

## Planos e documentos (A)
| Ferramenta | Para quê | Chamada |
|---|---|---|
| `sg-plan-goal/scripts/controle.mjs` | Controle de um plano de tarefas: progresso, conferência de checklist por fase, perguntas ao dono, tabelas de varredura, tarefas que podem rodar em paralelo e a conferência final do plano (`fechamento`: lista o que foi pulado e a tabela de pendências para o dono); `status`, `checklist` e `proximas` **avisam** (`[aviso]`, sem reprovar) da tarefa aberta que escreve em dois módulos de código sem `Custo-de:` e do mesmo id de sessão em dois planos | `node .ai/skills/sg-plan-goal/scripts/controle.mjs <plano> status\|checklist <fase> [--completa] [--exceto-decisoes]\|pendencias\|varredura [--completa]\|fechamento\|proximas [--max 4] [--json]` |
| `sg-plan-goal/scripts/sessao-plano.mjs` | O campo `sessoes-coordenacao` (e `sessoes-liberadas`) do cabeçalho do plano: lê, registra a sessão (idempotente; recusa plano concluído ou abandonado), registra a liberação do dono, acha os planos abertos de uma sessão e diz se ela é "geral" (lista `scripts/sessoes-gerais.json`). É a **única escrita no plano fora do `documentador`**, só nesses dois campos; o `custo.mjs` lê o `sessoes-coordenacao` para atribuir a coordenação ao plano. Quem chama: a trava, no registro automático; à mão, só quando o id da sessão é conhecido | `node .ai/skills/sg-plan-goal/scripts/sessao-plano.mjs ler <plano.md>\|registrar <plano.md> --sessao <id>\|liberar <plano.md> --sessao <id> [--data AAAA-MM-DD]\|achar --sessao <id>\|geral --sessao <id>` |
| `sg-plan-goal/scripts/trava-sessao.mjs` | Hook `PreToolUse` da trava de sessão: uma sessão de coordenação por plano. A sessão fica presa ao primeiro plano em que age (a trava a registra no `sessoes-coordenacao`) e, depois, a trava **NEGA** (`deny`, nunca pergunta) acionar subagente com marca de outro plano, escrever no arquivo de outro plano e rodar `gerar-indice.mjs --proximo`; no Codex lê também o patch do `apply_patch` e o `task_name` do subagente. Libera leitura de qualquer plano, a sessão "geral" e a liberação explícita do dono (`--liberar` ou `SEEDGRID_LIBERAR_SESSAO=1`). Falha aberta (erro interno só avisa). **Quem instala:** o `seedgrid-ai init`/`update`, em `.claude/settings.json` (Claude Code) e, com o alvo Codex, num bloco entre marcadores de `.codex/config.toml` do projeto (`--codex`); o `remove` tira só o que o toolkit pôs. Procura os planos, nesta ordem, na pasta atual, na raiz do repositório (a pasta com `.git` acima), na raiz do arquivo que a ferramenta escreve, na pasta de `SEEDGRID_WORK` (se definida) e na pasta irmã padrão da plataforma (só se tem o script de índice, `scripts/gerar-indice.mjs`); com `.codex/hooks.json` no projeto, o bloco do Codex não é gravado (veja a regra de coordenação, passo 7e) | roda como hook (entrada JSON por stdin): `node .ai/skills/sg-plan-goal/scripts/trava-sessao.mjs [--codex] [--liberar]` |
| `sg-plan-goal/scripts/fila-ao-parar.mjs` | Hook `SubagentStop`: a cada agente que termina, roda `controle.mjs <plano> fila` dos planos da sessão e põe a saída no contexto do coordenador; sem plano associado não faz nada. Instalado junto com a trava. **No Codex o formato de saída do `SubagentStop` (`additionalContext`) não foi provado:** a falha é segura (sem saída), então não conte com a fila no contexto do coordenador por lá | roda como hook: `node .ai/skills/sg-plan-goal/scripts/fila-ao-parar.mjs` |
| `sg-plan-goal/scripts/varredura-componentes.mjs` | Gera, atualiza e confere a tabela de varredura de componentes (uma linha por componente, lida do código; componente novo aparece sozinho) | `node .ai/skills/sg-plan-goal/scripts/varredura-componentes.mjs gerar\|atualizar <plano>\|conferir <plano> [--completa] --plataforma <seedgrid-platform>` |
| `sg-diagnostico/scripts/diagnostico.mjs` | Diagnostica um plano livre (briefing em prosa) contra o formato completo do `sg-plan-goal` (campo goal, Ferramentas, ondas, Fase FIM, checklist, Pendencia) e gera esqueleto nesse formato | `node .ai/skills/sg-diagnostico/scripts/diagnostico.mjs <plano> --saida <arquivo>` |
| `sg-diagnostico/scripts/varredura.mjs` | Varre o produto contra as regras do AIDLC que têm check (só as novas, com `--de`/`--ate`), em JSON ou tabela, e explica cada regra (`--explicar`, `--listar`); só leitura. Registro: `sg-diagnostico/data/regras-por-versao.json`; checks em `sg-diagnostico/scripts/checks/`. Skill `sg-auditar-produto` | `node .ai/skills/sg-diagnostico/scripts/varredura.mjs --dir . [--de <v>] [--regra FE-43] [--json]` |
| `sg-docs-index/scripts/docs-index.mjs` | Índice geral de `docs/ai/` | `node .../docs-index.mjs [--dir docs/ai] [--check]` |
| `sg-validate-change/scripts/check-spec.mjs` | Confere a spec de domínio (`docs/ai/spec/`): formato, regra sem critério, critério sem teste (`sg-spec:`), entidade só no código ou só na spec, tela sem página, dúvida aberta (`--formato`, `--fechamento`, `--json`) | `node .ai/skills/sg-validate-change/scripts/check-spec.mjs [--raiz .] [--formato] [--fechamento]` |
| `sg-validate-change/scripts/spec-decisao.mjs` | Registra, fecha, revisa ou substitui uma decisão em `docs/ai/spec/decisoes.md` e imprime o id | `node .ai/skills/sg-validate-change/scripts/spec-decisao.mjs --origem dono --tipo regra --pergunta "..." --resposta "..." --afeta ID` |
| `sg-adr/scripts/adr-index.mjs` | Índice das ADRs | `node .ai/skills/sg-adr/scripts/adr-index.mjs [--dir docs/ai/adrs] [--check]` |

## Componentes e produto novo (A)
| Ferramenta | Para quê |
|---|---|
| `sg-componente/scripts/validate-props.mjs` | Valida as props de um componente contra `data/props.json` (só leitura) |
| `sg-new-product/scripts/scaffold-produto.mjs` | Cria um produto novo de forma determinística a partir das respostas |
| `sg-new-product/scripts/spec-viva.mjs` | Chave "mantém spec viva?" do produto (padrão sim): estado, ligar, desligar |
| `sg-new-product/scripts/reconfigurar.mjs` | Muda as respostas de um produto criado e aplica só a diferença |
| `sg-new-product/scripts/verificar-subida.mjs` | Sobe o produto gerado e diz em que passo falhou |
| `sg-dev-env/scripts/gerar-dev-env.mjs` | Gera o `dev.env` a partir do exemplo, com segredos novos |
| `sg-new-product/scripts/{matriz,mockoon,modulos-front,portas,readme-produto}.mjs` | Bibliotecas do `sg-new-product` (matriz, mock, módulos do front, portas, README do produto) |
| `sg-release/scripts/release.mjs` | Prepara a release do produto (versão, branch, commit e tag locais; para antes do push) |
| `sg-branch-status/scripts/branch-status.mjs` | Classifica branches e worktrees e limpa o que já foi mergeado |
| `sg-check-secrets/scripts/check-secrets.mjs` | Trava contra credenciais no repositório (pre-commit, release e CI); `--linhas-longas` confere também log em fluxo JSON; o commit já cobre `docs/ai/` |
| `sg-check-secrets/scripts/ativar-hook.mjs` | No início da sessão, liga o hook de pre-commit no clone se o `core.hooksPath` estiver vazio; se apontar para outra pasta, só avisa (guardrails, [rules/guardrails.md](../rules/guardrails.md)) |
| `sg-status-plan/scripts/status-quadro.mjs` | Quadro de status de um plano por fase (Tarefa, Descrição, Status, Impedimento), situação geral e o que precisa do dono; só lê o plano, reaproveita o parser do `sg-plan-goal/scripts/controle.mjs` |
| `sg-custo/scripts/custo.mjs` | Custo do plano por tarefa, papel, fase e total (tokens e valor), somando Claude Code, Codex e outras LLMs (JSON ou CSV), cada modelo com o seu preço; `--curto` e `tarefa <id>` geram a linha `Custo:` e o resumo da fase e do plano que o `controle.mjs` cobra; a coordenação da sessão principal vem do `sessoes-coordenacao` do plano (`--planos`; padrão só `docs/ai/plans`) ou, como recurso, de `--coordenacao` e `--por-resposta`; `--transcritos` repetível; `--destino` escolhe a pasta do relatório; cada relatório grava também o `.json` com os mesmos dados do `--json`; `consolidar` repassa ao comando `seedgrid-ai custo consolidar` |
| `seedgrid-ai custo consolidar` (comando do CLI, não script de skill) | Planilha `resumo-custos.xlsx` com o custo de todos os planos e fases (abas Resumo, Dados com a Tabela `Custos` e Agente x Módulo), lida dos `.json` que o `custo.mjs` grava; escrita sem biblioteca de planilha; `--custos`, `--planos`, `--perfil host\|plataforma`, `--produto`, `--saida`. Também por `node .ai/skills/sg-custo/scripts/custo.mjs consolidar`, que só repassa ao CLI |
| `sg-custo/scripts/consolidar.mjs` e `sg-custo/assets/mapa-custo.json` | Biblioteca do `consolidar` (monta o modelo da planilha; não é chamada à mão) e o mapa de papel → linguagem e caminho → módulo, com o override do projeto em `.ai/local/mapa-custo.json`; o `controle.mjs` os lê para avisar de tarefa que escreve em dois módulos de código sem `Custo-de:` |
| `sg-custo/scripts/leitores.mjs` | Leitores de uso por ferramenta do `sg-custo` (`claude-code`, `codex` e genérico), todos com a mesma saída |

## Host `seedgrid-ia` e KB (B)
| Ferramenta | Para quê | Chamada |
|---|---|---|
| `scripts/kb-catalogs.mjs` | Gera os catálogos da KB (propriedades, enums, índice de componentes) a partir das notas | `node scripts/kb-catalogs.mjs` |
| `scripts/kb-versions.mjs` | Gera `Versoes.md`: versão que a KB descreve × versão atual (e publicada, com `--published`) | `node scripts/kb-versions.mjs --write` |
| `scripts/check-catalogo-pins.mjs` | Confere as versões fixadas do catálogo do `sg-new-product` contra os poms | roda no `npm test` |
| `scripts/check-pack.mjs` | Confere o que entraria no pacote npm sem publicar | `node scripts/check-pack.mjs [--release <tag>]` |
| `scripts/sync-boilerplates.mjs` | Sincroniza `Toolkit/boilerplates/` com o repositório `boilerplate` | `node scripts/sync-boilerplates.mjs [--ref origin/main] [--dry-run]` |
| `scripts/e2e-*.mjs` | Testes ponta a ponta do AIDLC com agente real (custam dinheiro; usam `--orcamento`) | ver o cabeçalho de cada um |
| `scripts/kb-componentes-vs-codigo.mjs` | Compara as páginas de API da KB (React e Flutter) com o manifesto do MCP, o `generated-props.json` e o construtor Dart; acusa prop removida, nova, tipo/padrão/obrigatória divergente, extra inexistente, `disabled`, `rules` e `SgRules` (sai com 1 se houver); com `--tipos` confere também tipo e padrão de cada prop (React: `generated-props.json`, manifesto e inicializador no `.tsx`; Flutter: campo e `this.x = v` do construtor Dart; omissões do gerador viram aviso) | `node scripts/kb-componentes-vs-codigo.mjs [Componente] [--plataforma flutter\|react\|ambas] [--tipos] [--exemplos] [--resumo] [--json]` |
| `scripts/kb-extensions-vs-codigo.mjs` | Compara os catálogos de Extensions (`Catalogo-de-propriedades.md` e `Catalogo-de-enums.md`, linhas Quarkus) com o código Java do `seedgrid-platform`: propriedades por `@ConfigMapping` (`@WithName`, `@WithParentName`, Map = `<nome>`), `@ConfigProperty`, constantes, placeholders e `microprofile-config.properties`; enums públicos (nome e valores). Acusa propriedade/enum só no código, só no catálogo ou com valores diferentes (sai com 1). Falsos positivos conhecidos ficam em `scripts/kb-extensions-vs-codigo.baseline.json`, cada um com motivo. Rust e front ficam de fora | `node scripts/kb-extensions-vs-codigo.mjs [--platform <pasta>] [--so propriedades\|enums] [--gerar-baseline]` |

## Repositórios de componentes (D)
| Ferramenta | Para quê |
|---|---|
| `seedgrid-fe-flutter/tools/showcase_parity/verify.mjs` | Verificador de paridade dos exemplos dos showcases React × Flutter (`--strict` para exigir zero divergência; `baseline.json` e `excecoes.json`) |
| `seedgrid-fe-flutter/tools/showcase_i18n/extract.mjs` | Extrai e confere os textos do showcase nos 5 idiomas (`--faltam`) |
| `seedgrid-fe-flutter/tools/parity_table` | Gera `paridade.json` e `PARIDADE.md` (estado de cada componente) |
| `seedgrid-fe-flutter/tools/{gen_props,mcp_manifest,parity_vectors,showcase_snippets,export_i18n}` | Geradores de props, manifesto do MCP, vetores de paridade, trechos do showcase e i18n |
| `java/seedgrid-components-mcp/scripts/sync-from-front.mjs` | Sincroniza os manifestos do MCP a partir do código dos dois pacotes (`--build`, `--only-flutter`) |

## Como manter este índice
- Ferramenta nova **entra aqui no mesmo commit em que é criada** (tarefa do plano: "linha no índice de ferramentas").
- Ferramenta removida ou trocada sai daqui ou ganha a marca "descartável".
- A descrição de cada linha sai do cabeçalho do próprio script; se o cabeçalho mudar, ajuste a linha.
