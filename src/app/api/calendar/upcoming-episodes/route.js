// src/app/api/calendar/upcoming-episodes/route.js
// Próximos episodios de series para la sección "Calendario" del home. Proxy al
// backend `/v1/calendar/episodes` (BBDD propia + TMDB, SIN Trakt):
//   - Con sesión → llamada autenticada: prioriza las series del usuario
//     (en progreso, favoritos, pendientes).
//   - Anónimo → base pública de series populares (fetch sin auth, porque
//     backendFetchJson corta cuando no hay token).
import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getBackendBaseUrl,
  hasBackendCredentials,
  setBackendAuthCookies,
} from "@/lib/backend/server";
import { fetchPublicCalendar } from "@/app/api/calendar/publicCalendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 15;

function emptyItems() {
  return NextResponse.json({ items: [] });
}

export async function GET(request) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) return emptyItems();

  try {
    // Con sesión → endpoint autenticado (prioriza las series del usuario).
    if (hasBackendCredentials(request)) {
      const backend = await backendFetchJson(request, "/v1/calendar/episodes");
      if (backend.ok && Array.isArray(backend.json?.items)) {
        const res = NextResponse.json({ items: backend.json.items });
        setBackendAuthCookies(res, backend, {
          secure: request.nextUrl.protocol === "https:",
        });
        res.headers.set("Cache-Control", "private, no-store");
        return res;
      }
    }

    // Anónimo (o fallo del autenticado) → base pública de series populares.
    const anon = await fetchPublicCalendar(request, `${baseUrl}/v1/calendar/episodes`);
    if (anon.ok && Array.isArray(anon.json?.items)) {
      const res = NextResponse.json({ items: anon.json.items });
      res.headers.set("Cache-Control", anon.cacheControl);
      return res;
    }
  } catch {
    // Silencio: devolvemos base vacía y la sección se oculta.
  }

  return emptyItems();
}
