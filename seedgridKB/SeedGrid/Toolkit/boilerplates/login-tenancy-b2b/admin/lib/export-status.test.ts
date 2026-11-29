import assert from "node:assert/strict";
import { test } from "node:test";

import { exportStatusMeta } from "./export-status";

test("status conhecidos e normalizacao", () => {
  assert.deepEqual(exportStatusMeta("EXPIRED"), { label: "Expirado", severity: "secondary" });
  assert.deepEqual(exportStatusMeta("FAILED"), { label: "Falhou", severity: "danger" });
  assert.equal(exportStatusMeta("DONE_NOTIFIED").label, "Pronto");
  assert.equal(exportStatusMeta("expired").label, "Expirado");
  assert.equal(exportStatusMeta("  Done ").label, "Pronto");
});

test("valor desconhecido mostra o proprio valor, neutro, sem quebrar", () => {
  assert.deepEqual(exportStatusMeta("PAUSED"), { label: "PAUSED", severity: "secondary" });
  assert.deepEqual(exportStatusMeta(undefined), { label: "Desconhecido", severity: "secondary" });
  assert.equal(exportStatusMeta(null).label, "Desconhecido");
});
