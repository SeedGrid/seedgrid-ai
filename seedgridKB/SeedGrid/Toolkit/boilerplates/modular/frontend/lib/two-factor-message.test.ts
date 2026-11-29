import { describe, expect, it } from "vitest";

import { translateTwoFactorMessage } from "./two-factor-message";

describe("translateTwoFactorMessage", () => {
  it("traduz o 400 de 2FA desligado", () => {
    expect(translateTwoFactorMessage("2FA is disabled")).toBe("A verificação em duas etapas está desativada neste ambiente.");
    expect(translateTwoFactorMessage(" 2fa is disabled. ")).toBe("A verificação em duas etapas está desativada neste ambiente.");
  });
  it("deixa passar o que nao conhece", () => {
    expect(translateTwoFactorMessage("Codigo invalido")).toBe("Codigo invalido");
  });
});
