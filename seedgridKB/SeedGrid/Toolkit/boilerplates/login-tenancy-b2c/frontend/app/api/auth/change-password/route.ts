import { NextRequest, NextResponse } from "next/server";
import { SecurityPaths } from "@/lib/security-paths";

import { clearAdminAuthCookies, fetchWithAdminSession } from "@/lib/seedgrid-app-api-server";
import { errorPassthrough } from "@/lib/bff-error-body";

export async function POST(request: NextRequest) {
  const body = await request.json();

  const response = await fetchWithAdminSession(SecurityPaths.users.changePassword, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await response.text();
    return errorPassthrough(response.status, response.headers.get("Content-Type"), payload);
  }

  await clearAdminAuthCookies();
  return NextResponse.json({ status: "OK" });
}
