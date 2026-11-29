import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { translateTwoFactorMessage } from "./two-factor-message.ts";

describe("translateTwoFactorMessage", () => {
  it("traduz o 400 de 2FA desligado", () => {
    assert.equal(translateTwoFactorMessage("2FA is disabled"), "A verificação em duas etapas está desativada neste ambiente.");
    assert.equal(translateTwoFactorMessage(" 2fa is disabled. "), "A verificação em duas etapas está desativada neste ambiente.");
  });
  it("deixa passar o que nao conhece", () => {
    assert.equal(translateTwoFactorMessage("Codigo invalido"), "Codigo invalido");
  });
});
