// P209.F2.T1: SgDatatable lazy + paginator sem mobileMode vira cartoes com rolagem infinita abaixo de 600 px e pede a pagina 1 sem parar.
// Toda listagem lazy do admin tem de fixar mobileMode="scroll" (tabela com rolagem horizontal e paginador).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const APP_DIR = new URL("../app/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function paginas(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...paginas(p));
    else if (e.name === "page.tsx") out.push(p);
  }
  return out;
}

describe("SgDatatable lazy no admin (P209.F2.T1)", () => {
  it("toda SgDatatable lazy fixa mobileMode=\"scroll\"", () => {
    const faltando: string[] = [];
    for (const f of paginas(APP_DIR)) {
      const src = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
      for (const m of src.matchAll(/<SgDatatable\n[\s\S]*?\n\s*\/>/g)) {
        if (/\n\s*lazy\b/.test(m[0]) && !/mobileMode="scroll"/.test(m[0])) faltando.push(relative(APP_DIR, f));
      }
    }
    assert.deepEqual(faltando, []);
  });

  it("a tela de auditoria fixa mobileMode=\"scroll\"", () => {
    assert.match(readFileSync(join(APP_DIR, "security/audit/page.tsx"), "utf8"), /mobileMode="scroll"/);
  });
});
