import { describe, expect, it } from "vitest";

import { exportStatusMeta } from "./export-status";

describe("exportStatusMeta", () => {
  it("status conhecidos", () => {
    expect(exportStatusMeta("EXPIRED")).toEqual({ label: "Expirado", severity: "secondary" });
    expect(exportStatusMeta("FAILED")).toEqual({ label: "Falhou", severity: "danger" });
    expect(exportStatusMeta("DONE_NOTIFIED").label).toBe("Pronto");
  });

  it("normaliza maiusculas e espacos", () => {
    expect(exportStatusMeta("expired").label).toBe("Expirado");
    expect(exportStatusMeta("  Done ").label).toBe("Pronto");
  });

  it("valor desconhecido mostra o proprio valor, neutro, sem quebrar", () => {
    expect(exportStatusMeta("PAUSED")).toEqual({ label: "PAUSED", severity: "secondary" });
    expect(exportStatusMeta(undefined)).toEqual({ label: "Desconhecido", severity: "secondary" });
    expect(exportStatusMeta(null).label).toBe("Desconhecido");
  });
});
