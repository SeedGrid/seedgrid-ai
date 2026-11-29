import { describe, expect, it } from "vitest";

import { errorPassthrough } from "./bff-error-body";
import { SERVER_DOWN_MESSAGE } from "./http-error";

const CLOUDFLARE = `<!DOCTYPE html><html lang="en-US"><head><title>502: Bad gateway</title></head><body><h1>Bad gateway</h1></body></html>`;

describe("errorPassthrough (BFF)", () => {
  it("pagina HTML do proxy (502/504/524) vira problem+json curto, sem HTML", async () => {
    for (const status of [502, 504, 524]) {
      const response = errorPassthrough(status, "text/html; charset=UTF-8", CLOUDFLARE);
      expect(response.status).toBe(status);
      expect(response.headers.get("content-type")).toContain("application/problem+json");
      const text = await response.text();
      expect(text).not.toMatch(/<html|<body|DOCTYPE/i);
      expect(JSON.parse(text).detail).toContain(status === 524 ? "demorou" : SERVER_DOWN_MESSAGE);
    }
  });

  it("corpo vazio de 502 tambem vira a mensagem curta", async () => {
    const response = errorPassthrough(502, null, "");
    expect(JSON.parse(await response.text()).detail).toContain(SERVER_DOWN_MESSAGE);
  });

  it("problem+json do backend segue intacto (status e corpo)", async () => {
    const payload = '{"status":409,"detail":"Perfil ja existe"}';
    const response = errorPassthrough(409, "application/problem+json", payload);
    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(await response.text()).toBe(payload);
  });

  it("texto simples curto segue como veio", async () => {
    const response = errorPassthrough(400, "text/plain", "Senha atual invalida");
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("Senha atual invalida");
  });
});
