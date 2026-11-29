import assert from "node:assert/strict";
import { test } from "node:test";

import { buildRetryRequest } from "./export-retry";

test("refaz o pedido com o formato e o escopo do job que falhou", () => {
  assert.deepEqual(buildRetryRequest({ status: "FAILED", format: "SQL_DUMP_ZIP", scope: "RAW" }), {
    format: "SQL_DUMP_ZIP",
    scope: "RAW",
    includeAttachments: false,
  });
});

test("nao repete job que nao falhou", () => {
  for (const status of ["REQUESTED", "QUEUED", "RUNNING", "DONE", "DONE_NOTIFIED", "EXPIRED", "CANCELLED"] as const) {
    assert.equal(buildRetryRequest({ status, format: "CSV_ZIP", scope: "DOMAIN" }), null);
  }
});
