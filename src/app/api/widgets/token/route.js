import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Token de solo lectura para los widgets de este móvil (con la sesión web).
export async function POST(request) {
  const { deviceId } = await request.json().catch(() => ({}));
  const backend = await backendFetchJson(request, "/v1/widgets/token", {
    method: "POST",
    body: JSON.stringify({ deviceId }),
  }).catch(() => ({ ok: false, status: 502, json: null }));

  const response = backend.ok
    ? NextResponse.json(backend.json)
    : NextResponse.json({ error: "Widget token unavailable" }, { status: backend.status || 503 });
  response.headers.set("Cache-Control", "private, no-store");
  // También en los errores: el refresco ha podido rotar el token de la sesión.
  setBackendAuthCookies(response, backend, { secure: getCookieSecure(request) });
  return response;
}
