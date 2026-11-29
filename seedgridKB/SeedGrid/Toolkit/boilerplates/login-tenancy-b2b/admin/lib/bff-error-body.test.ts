import assert from "node:assert/strict";
import { test } from "node:test";

import { errorPassthrough } from "./bff-error-body";
import { SERVER_DOWN_MESSAGE } from "./http-error";

const CLOUDFLARE = `<!DOCTYPE html><html lang="en-US"><head><title>502: Bad gateway</title></head><body><h1>Bad gateway</h1></body></html>`;

test("pagina HTML do proxy (502/504/524) vira problem+json curto, sem HTML", async () => {
  for (const status of [502, 504, 524]) {
    const response = errorPassthrough(status, "text/html; charset=UTF-8", CLOUDFLARE);
    assert.equal(response.status, status);
    assert.match(response.headers.get("content-type") ?? "", /application\/problem\+json/);
    const text = await response.text();
    assert.doesNotMatch(text, /<html|<body|DOCTYPE/i);
    assert.ok(JSON.parse(text).detail.includes(status === 524 ? "demorou" : SERVER_DOWN_MESSAGE));
  }
});

test("corpo vazio de 502 tambem vira a mensagem curta", async () => {
  const response = errorPassthrough(502, null, "");
  assert.ok(JSON.parse(await response.text()).detail.includes(SERVER_DOWN_MESSAGE));
});

test("problem+json do backend segue intacto (status e corpo)", async () => {
  const payload = '{"status":409,"detail":"Perfil ja existe"}';
  const response = errorPassthrough(409, "application/problem+json", payload);
  assert.equal(response.status, 409);
  assert.equal(response.headers.get("content-type"), "application/problem+json");
  assert.equal(await response.text(), payload);
});

test("texto simples curto segue como veio", async () => {
  const response = errorPassthrough(400, "text/plain", "Senha atual invalida");
  assert.equal(response.status, 400);
  assert.equal(await response.text(), "Senha atual invalida");
});
