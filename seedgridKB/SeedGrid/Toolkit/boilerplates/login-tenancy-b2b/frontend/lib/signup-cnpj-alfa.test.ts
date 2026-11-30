import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guarda de fonte: o CNPJ do cadastro nao pode voltar a ser limpo com /\D/ (tiraria as letras do CNPJ alfanumerico).
const source = fs.readFileSync(path.join(__dirname, "../app/auth/SignupForm.tsx"), "utf8");

describe("SignupForm: CNPJ alfanumerico", () => {
  it("usa cnpjKey e nao limpa o CNPJ com /\\D/", () => {
    expect(source).toContain("cnpjKey(");
    const bloco = source.replace(/\r\n/g, "\n");
    // nenhuma chamada .replace(/\D/g, "") encostada em cnpj (campo, form ou lookup)
    expect(bloco).not.toMatch(/cnpj[^\n]*\.replace\(\/\\D\/g/i);
    expect(bloco).not.toMatch(/"cnpj"\)\s*\)?\.replace\(\/\\D\/g/);
  });
});
