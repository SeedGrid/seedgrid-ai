import { describe, expect, it } from "vitest";

import { cnpjKey } from "./cnpj-key";

describe("cnpjKey (CNPJ alfanumerico)", () => {
  it("mantem as letras, tira a mascara e poe em maiusculas", () => {
    expect(cnpjKey("12.ABC.345/01DE-35")).toBe("12ABC34501DE35");
    expect(cnpjKey("12.abc.345/01de-35")).toBe("12ABC34501DE35");
  });
  it("CNPJ so de digitos continua igual", () => {
    expect(cnpjKey("11.222.333/0001-81")).toBe("11222333000181");
  });
  it("vazio e nulo", () => {
    expect(cnpjKey("")).toBe("");
    expect(cnpjKey(null)).toBe("");
    expect(cnpjKey(undefined)).toBe("");
  });
});
