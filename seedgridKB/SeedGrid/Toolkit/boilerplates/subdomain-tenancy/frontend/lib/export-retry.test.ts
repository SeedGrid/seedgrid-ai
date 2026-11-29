import { describe, expect, it } from "vitest";

import { buildRetryRequest } from "./export-retry";

describe("buildRetryRequest", () => {
  it("refaz o pedido com o formato e o escopo do job que falhou", () => {
    expect(buildRetryRequest({ status: "FAILED", format: "SQL_DUMP_ZIP", scope: "RAW" })).toEqual({
      format: "SQL_DUMP_ZIP",
      scope: "RAW",
      includeAttachments: false,
    });
  });

  it("nao repete job que nao falhou", () => {
    for (const status of ["REQUESTED", "QUEUED", "RUNNING", "DONE", "DONE_NOTIFIED", "EXPIRED", "CANCELLED"] as const) {
      expect(buildRetryRequest({ status, format: "CSV_ZIP", scope: "DOMAIN" })).toBeNull();
    }
  });
});
