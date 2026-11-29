import type { ExportCreateRequest, ExportJob } from "./seedgrid-app-api";

/**
 * "Tentar novamente" numa linha de backup que falhou: refaz o pedido com o formato e o escopo do job.
 * O job nao guarda os anexos nem as filiais escolhidas: o novo pedido sai sem anexos e sem filtro de
 * filial (todas as empresas do usuario, como no "Novo export"). So jobs com status FAILED podem repetir.
 */
export function buildRetryRequest(job: Pick<ExportJob, "status" | "format" | "scope">): ExportCreateRequest | null {
  if (job.status !== "FAILED") {
    return null;
  }
  return { format: job.format, scope: job.scope, includeAttachments: false };
}
