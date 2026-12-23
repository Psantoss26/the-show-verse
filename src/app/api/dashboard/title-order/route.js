// Proxy de POST /v1/dashboard/title-order: orden personal de una lista de
// títulos. Sin sesión o si falla, `order: null` y la ficha no cambia nada.
import { NextResponse } from "next/server";
import { backendFetchJson, getCookieSecure, setBackendAuthCookies } from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.text();
  const backend = await backendFetchJson(request, "/v1/dashboard/title-order", { method: "POST", body: body || "{}" });
  const order = backend.ok && Array.isArray(backend.json?.order) ? backend.json.order : null;
  const res = NextResponse.json({ order });
  setBackendAuthCookies(res, backend, { secure: getCookieSecure(request) });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
