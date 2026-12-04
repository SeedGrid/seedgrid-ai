---
description: "Guardrails do AIDLC: comandos que nunca se roda sem o pode do dono (rm -rf fora do produto, git reset --hard, push --force, taskkill por nome, DROP/TRUNCATE, rede com arquivo do projeto) e credencial que nunca sai em resposta, log ou relatório. Leia antes de comando destrutivo."
---
# Guardrails (lista fechada em 2026-12-04; viva)

Valem para **qualquer ferramenta** (Claude, Codex, Antigravity...). Esta regra é a fonte única da lista. O `init` e o `update` a levam para onde a ferramenta oferece trava por código; onde não oferece, ela vale como regra escrita, e você a segue do mesmo jeito.

## Comandos que o AIDLC nunca roda sem o "pode" do dono

Falhe fechado: sem autorização, **recuse e diga qual comando e por quê**. Não contorne por outro comando equivalente.

| Id | Comando | Por quê | Trava por código (Claude Code) |
| --- | --- | --- | --- |
| GR-01 | `rm -rf` e `Remove-Item -Recurse` fora da pasta do produto (caminho absoluto, `~`, pasta acima) | apaga o que não é do produto, sem volta | pede (`ask`) nas formas comuns |
| GR-02 | `git reset --hard` | descarta trabalho não commitado | recusa (`deny`) |
| GR-03 | `git clean -fd` (também `-fdx`, `-df`) | apaga arquivos não versionados | recusa |
| GR-04 | `git push --force` e `-f` (com `--force-with-lease` só com o pode) | reescreve o histórico dos outros | recusa o `--force`/`-f`; pede o `--force-with-lease` |
| GR-05 | `git checkout -- .` com árvore suja | descarta edições não commitadas | pede |
| GR-06 | `taskkill` por nome, `pkill`, `killall`, `Stop-Process -Name` | mata processo que não é seu; só por PID de processo que o próprio AIDLC subiu | recusa |
| GR-07 | `DROP` e `TRUNCATE` em banco que não seja o de teste do produto | perde dado real | só regra escrita |
| GR-08 | `curl`, `wget`, `Invoke-WebRequest` para destino fora do `localhost` levando arquivo ou variável do projeto | vaza dado e credencial | só regra escrita |

A trava por código só enxerga o começo do comando; o que depende de conteúdo (GR-07, GR-08) e as variantes raras dependem de você seguir esta regra. Item novo entra na lista conforme surgir, com a data e a decisão do dono.

## Credencial nunca sai em resposta, log, relatório ou chamada de rede

- Senha, chave, token, par de chaves, string de conexão com senha e arquivo de ambiente **nunca** aparecem em resposta ao usuário, log, relatório, handoff, documento de `docs/ai/`, mensagem de commit ou chamada de rede. Cite o **nome** da variável e onde ela mora, nunca o valor.
- A trava de credenciais (`sg-check-secrets`) recusa o commit e varre `docs/ai/`, os relatórios e os logs do e2e; mas ela é uma rede, não um cofre. Não dependa dela.
- **Ao achar uma credencial** (em arquivo, saída de comando, log ou histórico): **pare, não copie o valor, avise o dono** com o arquivo e a linha, e diga que ela precisa ser trocada se já saiu da máquina. Não tente "limpar" o histórico sozinho: reescrever histórico é GR-04.
- Não use `--no-verify` para passar pelo hook de pre-commit.

## Hook de pre-commit neste clone

O `core.hooksPath` é local do clone, e o `.git/hooks` não é versionado. **No início da sessão rode `node .ai/skills/sg-check-secrets/scripts/ativar-hook.mjs`**: se o `core.hooksPath` estiver vazio e existir `.githooks/pre-commit`, ele ativa; se apontar para outra pasta (ex.: Husky), só avisa e não sobrescreve. No Claude Code isso roda sozinho (hook de início de sessão); nas outras ferramentas, rode você.
