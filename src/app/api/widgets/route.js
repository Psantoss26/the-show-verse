import { NextResponse } from "next/server";
import { clientIpHeaders, getBackendBaseUrl } from "@/lib/backend/server";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Datos de los widgets de la app Android. Los pide el nativo con su token de
// solo lectura (Bearer), sin cookies: por eso el idioma llega en `lang` y
// src/proxy.js exime esta ruta del acceso privado.
async function proxyWithWidgetToken(request, path, method) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    return NextResponse.json({ error: "Widget token is required" }, { status: 401 });
  }
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json({ error: "Backend base URL is not configured" }, { status: 503 });
  }
  const { lang } = resolveContentLanguage({ lang: request.nextUrl.searchParams.get("lang") });
  const res = await fetch(`${baseUrl}/v1/widgets${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    headers: {
      ...clientIpHeaders(request),
      Accept: "application/json",
      Authorization: authorization,
      "X-ShowVerse-Language": lang,
    },
  }).catch(() => null);
  if (!res) return NextResponse.json({ error: "Backend unreachable" }, { status: 502 });
  if (res.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(await res.json().catch(() => ({})), {
    status: res.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function GET(request) {
  const timeZone = request.nextUrl.searchParams.get("tz") || "";
  return proxyWithWidgetToken(request, `?tz=${encodeURIComponent(timeZone)}`, "GET");
}

/** Revoca el token con el que se llama. */
export function DELETE(request) {
  return proxyWithWidgetToken(request, "/token", "DELETE");
}
