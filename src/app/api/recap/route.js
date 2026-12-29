import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";
import { readRequestLanguage } from "@/lib/language/language.server";
import { localizeRecapPosters } from "@/lib/recap/recapPosters";
import { hasTmdbKey, resolveArtworkPicks } from "@/lib/tmdb/artworkPicks.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// "Tu año en The Show Verse": el cálculo vive en el backend
// (backend/src/lib/yearInReview.js). Aquí se valida la consulta, se ponen los
// pósters en el idioma del usuario y se reenvían las cookies de sesión renovadas.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const qs = new URLSearchParams();
  const year = searchParams.get("year");
  if (year) {
    if (!/^\d{4}$/.test(year)) {
      return NextResponse.json({ error: "Invalid year" }, { status: 400 });
    }
    qs.set("year", year);
  }
  if (searchParams.get("refresh") === "1") qs.set("refresh", "1");

  const backend = await backendFetchJson(request, `/v1/stats/year-in-review?${qs.toString()}`);
  if (backend.ok && hasTmdbKey()) {
    const language = await readRequestLanguage();
    await localizeRecapPosters(backend.json, (key) => resolveArtworkPicks(key, language));
  }
  const res = NextResponse.json(backend.json || { error: backend.error }, {
    status: backend.ok ? 200 : backend.status || 500,
    headers: { "Cache-Control": "private, no-store" },
  });
  setBackendAuthCookies(res, backend, { secure: getCookieSecure(request) });
  return res;
}
