import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Enciende o apaga el envío automático a Letterboxd (vía la extensión).
export async function PUT(request) {
  const body = await request.json().catch(() => ({}));
  const backend = await backendFetchJson(request, "/v1/import/letterboxd/connection/push", {
    method: "PUT",
    body: JSON.stringify({ enabled: body?.enabled === true }),
  });
  const res = NextResponse.json(backend.json || { error: backend.error }, {
    status: backend.ok ? 200 : backend.status || 500,
  });
  setBackendAuthCookies(res, backend, { secure: getCookieSecure(request) });
  return res;
}
