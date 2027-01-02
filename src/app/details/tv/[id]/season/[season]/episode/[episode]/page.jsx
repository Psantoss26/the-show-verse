import EpisodeDetailsClient from "@/components/details/EpisodeDetailsClient";
import { getShareData, shareMetadata } from "@/lib/share/shareMeta";
import { pickEpisodeBackdrop, pickEpisodeHeroStills } from "@/lib/details/episodeHeroStills";
import { withinBudgetAfter } from "@/lib/details/withinBudget";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { createTranslator } from "@/lib/language/translate";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";

export const revalidate = 3600; // 1h

// Lo que la página espera por las imágenes de más, tras tener serie,
// temporada y episodio. Si no llegan, sale con la imagen oficial.
const IMAGES_BUDGET_MS = 150;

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
  const episodeNumber = Number(p?.episode);

  if (
    !Number.isFinite(showId) ||
    !Number.isFinite(seasonNumber) ||
    !Number.isFinite(episodeNumber)
  ) {
    return { title: t("Episodio") };
  }

  // Título + vista previa al compartir (Open Graph). Ver lib/share/shareMeta.js.
  const share = await getShareData({
    kind: "episode",
    id: showId,
    season: seasonNumber,
    episode: episodeNumber,
    language: language.tmdb,
    artLanguage: language.art,
  }).catch(() => null);
  return shareMetadata(share, t("Episodio {episodeNumber}", { episodeNumber }));
}

export default async function EpisodePage({ params }) {
  if (!TMDB_API_KEY)
    throw new Error("Missing TMDB_API_KEY or NEXT_PUBLIC_TMDB_API_KEY");

  const [p, { language, messages, t }] = await Promise.all([params, requestTexts()]);
  const showId = Number(p?.id);
  const seasonNumber = Number(p?.season);
  const episodeNumber = Number(p?.episode);

  if (
    !Number.isFinite(showId) ||
    !Number.isFinite(seasonNumber) ||
    !Number.isFinite(episodeNumber)
  ) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex items-center justify-center">
        <div className="text-zinc-400">{t("Ruta inválida (id/season/episode).")}</div>
      </div>
    );
  }

  const showPromise = tmdbFetch(`/tv/${showId}?append_to_response=external_ids`, language.tmdb);
  const episodePromise = tmdbFetch(
    `/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}?append_to_response=external_ids`,
    language.tmdb,
  );
  const seasonPromise = tmdbFetch(`/tv/${showId}/season/${seasonNumber}`, language.tmdb);
  // Portada móvil: varias imágenes del episodio apiladas (ver
  // lib/details/episodeHeroStills). Sin ellas, la página sigue funcionando con
  // la imagen oficial, así que un fallo aquí no la tumba.
  const imageLanguages = "include_image_language=null,xx,en,es";
  const episodeImagesPromise = tmdbFetch(
    `/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}/images?${imageLanguages}`,
    language.tmdb,
  ).catch(() => null);
  const showImagesPromise = tmdbFetch(
    `/tv/${showId}/images?include_image_language=null,xx`,
    language.tmdb,
  ).catch(() => null);

  const mainPromise = Promise.all([showPromise, episodePromise, seasonPromise]);
  const [show, episode, season, episodeImages, showImages] = await Promise.all([
    showPromise,
    episodePromise,
    seasonPromise,
    withinBudgetAfter(mainPromise, episodeImagesPromise, IMAGES_BUDGET_MS, null),
    withinBudgetAfter(mainPromise, showImagesPromise, IMAGES_BUDGET_MS, null),
  ]);

  const heroStillPaths = pickEpisodeHeroStills({
    stillPath: episode?.still_path || null,
    stills: episodeImages?.stills,
    showBackdrops: showImages?.backdrops,
  });
  // Fondo de ESCRITORIO: una sola imagen, distinta de la que enmarca el hero
  // (`still_path`) siempre que haya otra.
  const backdropPath = pickEpisodeBackdrop({
    stillPath: episode?.still_path || null,
    stills: episodeImages?.stills,
    showBackdrops: showImages?.backdrops,
    showBackdropPath: show?.backdrop_path || null,
  });
  const showImdbId = show?.external_ids?.imdb_id || null;

  const imdbUrl = showImdbId
    ? `https://www.imdb.com/title/${showImdbId}/episodes?season=${seasonNumber}`
    : null;

  return (
    <LanguageProvider {...language} messages={messages}>
      <EpisodeDetailsClient
        showId={showId}
        seasonNumber={seasonNumber}
        episodeNumber={episodeNumber}
        show={show}
        episode={episode}
        season={season}
        initialScoreboard={null}
        initialShowWatched={null}
        imdb={null}
        imdbId={showImdbId}
        imdbUrl={imdbUrl}
        heroStillPaths={heroStillPaths}
        backdropPath={backdropPath}
      />
    </LanguageProvider>
  );
}
