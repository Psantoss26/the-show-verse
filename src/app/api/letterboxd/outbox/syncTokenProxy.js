import { NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backend/server";

// Proxy fino hacia /v1/letterboxd/* con el token de sincronización de la
// extensión (Authorization: Bearer), no con la sesión de la web.
export async function syncTokenProxy(request, path, init = {}) {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return NextResponse.json({ error: "Sync token is required" }, { status: 401 });
  }
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json({ error: "Backend base URL is not configured" }, { status: 503 });
  }
  const res = await fetch(`${baseUrl}/v1/letterboxd${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: authHeader,
    },
  }).catch(() => null);
  if (!res) return NextResponse.json({ error: "Backend unreachable" }, { status: 502 });
  const json = await res.json().catch(() => ({}));
  return NextResponse.json(json, { status: res.status, headers: { "Cache-Control": "no-store" } });
}
