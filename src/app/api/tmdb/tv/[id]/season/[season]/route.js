import { NextResponse } from "next/server";

export const revalidate = 86400;

const TMDB_API_KEY =
  process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;

async function tmdbFetch(path, language) {
  const url = `https://api.themoviedb.org/3${path}${path.includes("?") ? "&" : "?"}api_key=${TMDB_API_KEY}&language=${language}`;
  const res = await fetch(url, { next: { revalidate } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(json?.status_message || `TMDb error ${res.status}`);
  return json;
}

export async function GET(request, context) {
  if (!TMDB_API_KEY) {
    return NextResponse.json({ episodes: [] }, { status: 200 });
  }

  const { id, season } = await context.params;
  const language =
    new URL(request.url).searchParams.get("language") === "en-US" ? "en-US" : "es-ES";
  const showId = Number(id);
  const seasonNumber = Number(season);

  if (!Number.isFinite(showId) || !Number.isFinite(seasonNumber)) {
    return NextResponse.json({ episodes: [] }, { status: 200 });
  }

  try {
    const data = await tmdbFetch(`/tv/${showId}/season/${seasonNumber}`, language);

    return NextResponse.json(data || { episodes: [] }, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch (err) {
    console.error("Error obteniendo temporada TMDb localizada:", err);
    return NextResponse.json({ episodes: [] }, { status: 200 });
  }
}
