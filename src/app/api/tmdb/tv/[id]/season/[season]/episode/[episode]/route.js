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
    return NextResponse.json({ name: null }, { status: 200 });
  }

  const { id, season, episode } = await context.params;
  const language =
    new URL(request.url).searchParams.get("language") === "en-US" ? "en-US" : "es-ES";
  const showId = Number(id);
  const seasonNumber = Number(season);
  const episodeNumber = Number(episode);

  if (
    !Number.isFinite(showId) ||
    !Number.isFinite(seasonNumber) ||
    !Number.isFinite(episodeNumber)
  ) {
    return NextResponse.json({ name: null }, { status: 200 });
  }

  try {
    const data = await tmdbFetch(
      `/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`,
      language,
    );

    return NextResponse.json(
      {
        name: data?.name || null,
        season_number: data?.season_number ?? seasonNumber,
        episode_number: data?.episode_number ?? episodeNumber,
        // Campos adicionales (aditivo) para la preview de episodio del DetailModal:
        // sinopsis, imagen still, fecha de emisión, duración y valoración TMDb.
        overview: data?.overview || null,
        still_path: data?.still_path || null,
        air_date: data?.air_date || null,
        runtime: typeof data?.runtime === "number" ? data.runtime : null,
        vote_average:
          typeof data?.vote_average === "number" ? data.vote_average : null,
        vote_count:
          typeof data?.vote_count === "number" ? data.vote_count : null,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch (err) {
    console.error("Error obteniendo episodio TMDb localizado:", err);
    return NextResponse.json({ name: null }, { status: 200 });
  }
}
