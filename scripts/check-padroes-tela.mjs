#!/usr/bin/env node
// P180.F2.T5: o codigo vive na skill sg-diagnostico (vai no pacote e roda tambem no produto, pela varredura do `seedgrid-ai update`).
// Este arquivo so repassa os argumentos: node scripts/check-padroes-tela.mjs [--dir <pasta>] [--baseline <arquivo>|--no-baseline] [--json] [--regra <id,id>] [--ignore <nome>]
await import('../seedgridKB/SeedGrid/Toolkit/skills/sg-diagnostico/scripts/checks/check-padroes-tela.mjs');
