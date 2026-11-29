import { syncTokenProxy } from "./syncTokenProxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Envíos pendientes a Letterboxd que la extensión registra con la sesión del
// navegador (backend/src/lib/letterboxdPush.js).
export async function GET(request) {
  return syncTokenProxy(request, "/outbox");
}
