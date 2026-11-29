import { NextResponse } from "next/server";

import { errorBodyForClient } from "./http-error";

/**
 * Repasse de erro do backend pelo BFF: JSON (problem+json) segue como veio; pagina HTML do proxy
 * (Cloudflare/Traefik 502/504/524) ou corpo vazio de 5xx vira um problem+json curto, para a tela nunca
 * receber HTML e o tratador do cliente conseguir ler a mensagem.
 */
export function errorPassthrough(status: number, contentType: string | null, payload: string): NextResponse {
  const body = errorBodyForClient(status, contentType, payload);
  if (body !== payload) {
    return NextResponse.json(
      { status, title: "Erro do servidor", detail: body },
      { status, headers: { "Content-Type": "application/problem+json" } },
    );
  }
  return new NextResponse(payload, { status, headers: { "Content-Type": contentType ?? "application/json" } });
}
