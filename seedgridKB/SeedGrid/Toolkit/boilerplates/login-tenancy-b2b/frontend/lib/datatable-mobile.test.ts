import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// P209.F2.T1: SgDatatable lazy + paginator sem mobileMode vira cartoes com rolagem infinita abaixo de 600 px e pede a pagina 1 sem parar.
// Toda listagem lazy das telas de seguranca tem de fixar mobileMode="scroll" (tabela com rolagem horizontal e paginador).
function paginas(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return paginas(p);
    return e.name === "page.tsx" ? [p] : [];
  });
}

describe("SgDatatable lazy nas telas de seguranca (P209.F2.T1)", () => {
  const raiz = path.join(__dirname, "../app/security");
  const arquivos = paginas(raiz);

  it("a tela de auditoria existe e fixa mobileMode=\"scroll\"", () => {
    const audit = fs.readFileSync(path.join(raiz, "audit/page.tsx"), "utf8");
    expect(audit).toContain('mobileMode="scroll"');
  });

  it("toda SgDatatable lazy fixa mobileMode=\"scroll\"", () => {
    const faltando: string[] = [];
    for (const f of arquivos) {
      const src = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
      for (const m of src.matchAll(/<SgDatatable\n[\s\S]*?\n\s*\/>/g)) {
        const bloco = m[0];
        if (/\n\s*lazy\b/.test(bloco) && !/mobileMode="scroll"/.test(bloco)) faltando.push(path.relative(raiz, f));
      }
    }
    expect(faltando).toEqual([]);
  });
});
