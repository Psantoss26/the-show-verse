import { NextResponse } from "next/server";
import {
  backendFetchJson,
  getCookieSecure,
  setBackendAuthCookies,
} from "@/lib/backend/server";
import { mapLetterboxdChunk, resolveLetterboxdFilms } from "@/lib/letterboxd/resolve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILMS = 200;
const MAX_ENTRIES = 1000;
const PAYLOAD_KEYS = ["history", "ratings", "favorites", "watchlist", "reviews"];

// POST /api/letterboxd/import
// Una tanda de la exportación de Letterboxd (la lee el navegador, ver
// lib/letterboxd/export): { films, history, ratings, favorites, watchlist,
// reviews, rivals, reset }. Resuelve las películas con TMDb y pasa todo al
// backend. `rivals`: otras películas de la cuenta de título parecido.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const films = Array.isArray(body?.films) ? body.films : null;
    const history = Array.isArray(body?.history) ? body.history : [];
    const ratings = Array.isArray(body?.ratings) ? body.ratings : [];
    const favorites = Array.isArray(body?.favorites) ? body.favorites : [];
    const watchlist = Array.isArray(body?.watchlist) ? body.watchlist : [];
    const reviews = Array.isArray(body?.reviews) ? body.reviews : [];
    const rivals = Array.isArray(body?.rivals) ? body.rivals : [];
    // Tanda ya resuelta en una simulación previa (el usuario confirmó lo que
    // iba a entrar): se importa tal cual, sin volver a consultar TMDb.
    const resolvedPayload = body?.payload && typeof body.payload === "object" ? body.payload : null;
    if (!films && !resolvedPayload) {
      return NextResponse.json({ error: "Faltan las películas de la exportación." }, { status: 400 });
    }
    if (
      (films && films.length > MAX_FILMS) ||
      [history, ratings, favorites, watchlist, reviews].some((list) => list.length > MAX_ENTRIES)
    ) {
      return NextResponse.json({ error: "La tanda es demasiado grande." }, { status: 413 });
    }

    let payload;
    let resolvedCount = 0;
    let missing = [];
    let unconfirmed = [];
    if (resolvedPayload) {
      const lists = PAYLOAD_KEYS.map((key) => resolvedPayload[key] ?? []);
      if (!lists.every(Array.isArray)) {
        return NextResponse.json({ error: "La tanda no es válida." }, { status: 400 });
      }
      payload = Object.fromEntries(PAYLOAD_KEYS.map((key, index) => [key, lists[index]]));
    } else {
      const result = await resolveLetterboxdFilms(films);
      resolvedCount = result.resolved.size;
      missing = result.missing;
      unconfirmed = result.unconfirmed;
      payload = mapLetterboxdChunk({ history, ratings, favorites, watchlist, reviews }, result.resolved);
    }
    const dryRun = Boolean(body?.dryRun) && !resolvedPayload;

    const backend = await backendFetchJson(request, "/v1/import/letterboxd/data/chunk", {
      method: "POST",
      body: JSON.stringify({ ...payload, rivals, reset: Boolean(body?.reset), dryRun }),
    });

    // El refresco ha podido ROTAR el refresh token: se guarda también en los errores.
    const keepTokens = (response) =>
      setBackendAuthCookies(response, backend, { secure: getCookieSecure(request) });

    if (!backend.ok) {
      return keepTokens(
        NextResponse.json(
          { error: backend.error || "No se pudo importar desde Letterboxd." },
          { status: backend.status || 500 },
        ),
      );
    }

    return keepTokens(
      NextResponse.json({
        ok: true,
        films: films?.length || 0,
        resolved: resolvedCount,
        missing: missing.map((film) => ({ name: film.name, year: film.year ?? null })),
        // Más las que el backend no pudo comprobar: también se repiten.
        unconfirmed: [...new Set([...unconfirmed, ...(backend.json?.chunk?.unconfirmed || [])])],
        ...(dryRun ? { preview: backend.json?.preview || null, payload } : { import: backend.json }),
      }),
    );
  } catch (error) {
    return NextResponse.json(
      { error: error?.message || "No se pudo importar desde Letterboxd." },
      { status: 500 },
    );
  }
}
