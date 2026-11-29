import { syncTokenProxy } from "../syncTokenProxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// La extensión confirma lo enviado a Letterboxd (o el error de cada envío).
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const results = Array.isArray(body?.results) ? body.results.slice(0, 100) : [];
  return syncTokenProxy(request, "/outbox/ack", {
    method: "POST",
    body: JSON.stringify({ results }),
  });
}
