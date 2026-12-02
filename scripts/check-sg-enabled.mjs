#!/usr/bin/env node
// FE-43: o codigo vive na skill sg-diagnostico (vai no pacote e roda tambem no produto, pela varredura do `seedgrid-ai update`).
// Este arquivo so repassa os argumentos: node scripts/check-sg-enabled.mjs [--dir <pasta>] [--json] [--regra sg-disabled] [--ignore <nome>]
await import('../seedgridKB/SeedGrid/Toolkit/skills/sg-diagnostico/scripts/checks/check-sg-enabled.mjs');
