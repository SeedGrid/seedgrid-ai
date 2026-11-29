import { NextRequest, NextResponse } from "next/server";

import { fetchWithAdminSession } from "@/lib/seedgrid-app-api-server";
import { errorPassthrough } from "@/lib/bff-error-body";

// Troca da propria senha (/me/profile/password). Diferente de /api/auth/change-password,
// NAO desloga: o usuario continua na sessao atual. Passthrough do erro (problem+json).
export async function PUT(request: NextRequest) {
  const body = await request.json();
  const response = await fetchWithAdminSession("/users/change-password", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await response.text();
    return errorPassthrough(response.status, response.headers.get("Content-Type"), payload);
  }

  return NextResponse.json({ status: "OK" });
}
