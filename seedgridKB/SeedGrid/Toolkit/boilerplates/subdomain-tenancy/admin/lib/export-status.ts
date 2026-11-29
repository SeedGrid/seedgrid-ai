export type ExportStatusSeverity = "success" | "warning" | "danger" | "secondary" | "info";

const KNOWN: Record<string, { label: string; severity: ExportStatusSeverity }> = {
  REQUESTED: { label: "Solicitado", severity: "info" },
  QUEUED: { label: "Na fila", severity: "info" },
  RUNNING: { label: "Processando", severity: "info" },
  DONE: { label: "Pronto", severity: "success" },
  DONE_NOTIFIED: { label: "Pronto", severity: "success" },
  FAILED: { label: "Falhou", severity: "danger" },
  EXPIRED: { label: "Expirado", severity: "secondary" },
  CANCELLED: { label: "Cancelado", severity: "secondary" },
};

/**
 * Rotulo e estilo do status do export. Normaliza (maiusculas, sem espacos) e, para um valor que a tela nao conhece,
 * mostra o proprio valor em estilo neutro: a lista nunca quebra por um status novo do backend.
 */
export function exportStatusMeta(status: unknown): { label: string; severity: ExportStatusSeverity } {
  const raw = typeof status === "string" ? status.trim() : "";
  return KNOWN[raw.toUpperCase()] ?? { label: raw || "Desconhecido", severity: "secondary" };
}
