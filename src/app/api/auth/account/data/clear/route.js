// Borrar datos de la cuenta por categorías (Ajustes → Cuenta → Zona de
// peligro). El backend exige `confirm` = nombre de usuario.
import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await backendFetchJson(request, "/v1/auth/account/data/clear", {
    method: "POST",
    body: JSON.stringify({ categories: body.categories, confirm: body.confirm }),
  });
  const response = NextResponse.json(
    result.json || { error: result.error || "No se pudieron borrar los datos" },
    { status: result.status || 500 },
  );
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return setBackendAuthCookies(response, result, { secure: getCookieSecure(request) });
}
