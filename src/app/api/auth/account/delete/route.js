// Eliminar la cuenta (Ajustes → Usuario → Eliminar cuenta). El backend exige
// `confirm` = nombre de usuario, cancela la suscripción de Stripe y borra todo.
// Si sale bien, se tiran las cookies de sesión aquí mismo.
import { NextResponse } from "next/server";
import {
  backendFetchJson,
  clearBackendAuthCookies,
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

  const result = await backendFetchJson(request, "/v1/auth/account/delete", {
    method: "POST",
    body: JSON.stringify({ confirm: body.confirm }),
  });
  const response = NextResponse.json(
    result.json || { error: result.error || "No se pudo eliminar la cuenta" },
    { status: result.status || 500 },
  );
  response.headers.set("Cache-Control", "private, no-store, max-age=0");

  if (result.ok) {
    return clearBackendAuthCookies(response, { secure: getCookieSecure(request) });
  }
  return setBackendAuthCookies(response, result, { secure: getCookieSecure(request) });
}
