import SeasonDetailsClient from "@/components/details/SeasonDetailsClient";
import { getShareData, shareMetadata } from "@/lib/share/shareMeta";
import { pickByLanguageLadder } from "@/lib/tmdb/imageLanguageLadder";
import { getStreamingProviders } from "@/lib/api/justwatch";
import { withinBudgetAfter } from "@/lib/details/withinBudget";
import { playableRankedVideos } from "@/lib/details/videos";
import { headers } from "next/headers";
import { clientIpFromHeaders } from "@/lib/backend/server";
import { withArtworkLanguage } from "@/lib/language/artworkLanguage";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { createTranslator } from "@/lib/language/translate";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";

// Las peticiones a TMDb se guardan 1 h; la página en sí es dinámica por el
// póster más votado (fetchCommunitySeasonPoster, sin caché).
export const revalidate = 3600; // 1h

const BACKEND_BASE =
  process.env.BACKEND_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL;
const COMMUNITY_SERVER_TIMEOUT_MS = 1200;

// Póster MÁS VOTADO de la temporada (cada «Editar portada» es un voto; ver
// backend/src/lib/artworkVotes.js): ruta, `null` sin votos o `undefined` si
// no se supo a tiempo (lo pregunta el cliente). Sin caché aquí, como las
// imágenes votadas de la ficha (lib/community/server.js): guardado en la
// página, al recargar salía la ganadora anterior y el cliente la cambiaba
// delante del usuario. Esto hace la página dinámica (TMDb sigue en caché).
async function fetchCommunitySeasonPoster(seasonId, artLanguage) {
  if (!BACKEND_BASE || !seasonId) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMMUNITY_SERVER_TIMEOUT_MS);
  try {
    const ip = clientIpFromHeaders(await headers().catch(() => null));
    const res = await fetch(
      withArtworkLanguage(`${BACKEND_BASE}/v1/community/seasons/artwork?ids=${Number(seasonId)}`, artLanguage),
      {
        cache: "no-store",
        signal: controller.signal,
        headers: ip ? { "X-Forwarded-For": ip } : {},
      },
    );
    if (!res.ok) return undefined;
    const json = await res.json();
    return json?.posters?.[seasonId] || null;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// Lo que la página espera, tras tener serie y temporada, por lo que el
// cliente sabe pedir solo: las plataformas (JustWatch; mientras, su fila
// reserva el hueco) y el póster más votado (mientras, la portada espera).
const EXTRAS_BUDGET_MS = 150;

const TMDB_API_KEY =
  process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;

// Idioma de la petición, sus textos y su t(): el HTML ya sale en él.
async function requestTexts() {
  const language = await readRequestLanguage();
  const messages = await loadMessages(language.lang);
  return { language, messages, t: createTranslator(messages) };
}

async function tmdbFetch(path, locale) {
  const url = `https://api.themoviedb.org/3${path}${path.includes("?") ? "&" : "?"}api_key=${TMDB_API_KEY}&language=${locale}`;
  const res = await fetch(url, { next: { revalidate } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(json?.status_message || `TMDb error ${res.status}`);
  return json;
}

export async function generateMetadata({ params }) {
  const [p, { language, t }] = await Promise.all([params, requestTexts()]);
  const showId = Number(p?.id);
  const seasonNumber = Number(p?.season);

  if (!Number.isFinite(showId) || !Number.isFinite(seasonNumber)) {
    return { title: t("Temporada") };
  }

  // Título + vista previa al compartir (Open Graph). Ver lib/share/shareMeta.js.
  const share = await getShareData({ kind: "season", id: showId, season: seasonNumber, language: language.tmdb, artLanguage: language.art }).catch(() => null);
  return shareMetadata(share, t("Temporada {seasonNumber}", { seasonNumber }));
}

export default async function SeasonPage({ params }) {
  if (!TMDB_API_KEY)
    throw new Error("Missing TMDB_API_KEY or NEXT_PUBLIC_TMDB_API_KEY");

  const [p, { language, messages, t }] = await Promise.all([params, requestTexts()]);
  const showId = Number(p?.id);
  const seasonNumber = Number(p?.season);

  if (!Number.isFinite(showId) || !Number.isFinite(seasonNumber)) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex items-center justify-center">
        <div className="text-zinc-400">{t("Ruta inválida (id/season).")}</div>
      </div>
    );
  }

  const showPromise = tmdbFetch(`/tv/${showId}?append_to_response=external_ids`, language.tmdb);
  // Los VÍDEOS de la temporada van en la misma petición: «Ver tráiler» nace
  // en su estado final (encendido o apagado) en vez de salir activo con un
  // spinner y apagarse al ver que no hay vídeos. Mismos idiomas que pide el
  // cliente (loadSeasonVideos).
  const seasonPromise = tmdbFetch(
    `/tv/${showId}/season/${seasonNumber}?append_to_response=videos&include_video_language=es,en,null`,
    language.tmdb,
  );
  // PÓSTER con la escalera de idioma de toda la app (inglés → español →
  // idioma original de la serie → sin idioma): el PRIMERO de los que devuelve
  // TMDb en ese idioma, en su orden. Sin ninguno, se queda el `poster_path`
  // de TMDb. Se piden las imágenes de TODOS los idiomas (sin `language` ni
  // `include_image_language`) en paralelo con la serie, que aporta su idioma
  // original. Se resuelve en el servidor para que la portada no cambie al
  // cargar.
  const seasonImagesPromise = fetch(
    `https://api.themoviedb.org/3/tv/${showId}/season/${seasonNumber}/images?api_key=${TMDB_API_KEY}`,
    { next: { revalidate } },
  )
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  const ladderPosterPromise = Promise.all([
    showPromise.catch(() => null),
    seasonImagesPromise,
  ]).then(
    ([showJson, images]) =>
      pickByLanguageLadder(images?.posters, (tier) => tier[0], {
        originalLanguage: showJson?.original_language,
        artLanguage: language.art,
      })?.file_path || null,
  );

  // PLATAFORMAS DE LA SERIE en el HTML: la fila de iconos va bajo el póster y,
  // si llegaba después de pintar (desde el cliente), la columna crecía 72px y
  // la sección «Episodios» saltaba hacia abajo. Con ellas ya en el HTML la
  // página nace con su altura final. `null` = no se resolvieron a tiempo.
  const providersPromise = showPromise
    .then((showJson) => {
      const title = showJson?.name || showJson?.original_name;
      if (!title) return null;
      const year = Number(String(showJson?.first_air_date || "").slice(0, 4));
      return getStreamingProviders(title, "tv", year > 0 ? year : null).then(
        // `degraded` (JustWatch no respondió) = sin resolver: el cliente
        // las vuelve a pedir en vez de dar por hecho que no hay.
        (result) =>
          !result?.degraded && Array.isArray(result?.providers)
            ? result.providers
            : null,
      );
    })
    .catch(() => null);

  // En cuanto se sabe el id de la temporada, en paralelo con lo demás.
  const communityPosterPromise = seasonPromise
    .then((seasonJson) => fetchCommunitySeasonPoster(seasonJson?.id, language.art))
    .catch(() => undefined);

  const mainPromise = Promise.all([showPromise, seasonPromise]);
  const [show, seasonData, ladderPosterPath, initialShowProviders, initialCommunityPoster] =
    await Promise.all([
      showPromise,
      seasonPromise,
      ladderPosterPromise,
      withinBudgetAfter(mainPromise, providersPromise, EXTRAS_BUDGET_MS, null),
      withinBudgetAfter(mainPromise, communityPosterPromise, EXTRAS_BUDGET_MS, undefined),
    ]);
  const { videos: seasonVideosData, ...seasonWithoutVideos } = seasonData || {};
  const initialSeasonVideos = seasonVideosData
    ? playableRankedVideos(seasonVideosData.results)
    : null;
  const season = ladderPosterPath
    ? { ...seasonWithoutVideos, poster_path: ladderPosterPath }
    : seasonWithoutVideos;

  const showImdbId = show?.external_ids?.imdb_id || null;

  const imdbUrl = showImdbId
    ? `https://www.imdb.com/title/${showImdbId}/episodes?season=${seasonNumber}`
    : null;

  return (
    <LanguageProvider {...language} messages={messages}>
      <SeasonDetailsClient
        showId={showId}
        seasonNumber={seasonNumber}
        show={show}
        season={season}
        showImdbId={showImdbId}
        initialScoreboard={null}
        initialShowWatched={null}
        imdb={null}
        imdbUrl={imdbUrl}
        initialShowProviders={initialShowProviders}
        initialSeasonVideos={initialSeasonVideos}
        initialCommunityPoster={initialCommunityPoster}
      />
    </LanguageProvider>
  );
}
