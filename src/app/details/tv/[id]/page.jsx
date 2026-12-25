import { notFound } from "next/navigation";
import DetailsPageLoader from "@/components/details/DetailsPageLoader";
import MobilePosterPreload from "@/components/details/MobilePosterPreload";
import RatingScoresPreload from "@/components/details/RatingScoresPreload";
import { getDetails } from "@/lib/api/tmdb";
import { fetchTitleRecommendations } from "@/lib/details/titleRecommendations.server";
import { getShareData, shareMetadata } from "@/lib/share/shareMeta";
import { fetchCommunityArtwork } from "@/lib/community/server";
import { fetchSeasonPosterSeeds } from "@/lib/details/seasonPosterSeeds.server";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";
import { tr } from "@/lib/language/activeLanguage";
export const revalidate = 600;

// Las recomendaciones van aparte (`fetchTitleRecommendations`, en paralelo):
// Trakt «relacionados» + dos páginas de TMDb, ordenadas con criterio propio.
const DETAILS_APPEND_TO_RESPONSE = "external_ids,images,videos,credits";

export async function generateMetadata({ params }) {
  const p = await params;
  const id = p?.id;

  if (!id) return { title: tr("Detalles") };

  // Título + vista previa al compartir (Open Graph). Ver lib/share/shareMeta.js.
  const { tmdb: language, art: artLanguage } = await readRequestLanguage();
  const share = await getShareData({ kind: "tv", id, language, artLanguage }).catch(() => null);
  return shareMetadata(share, tr("Detalles"));
}

export default async function TvDetailsPage({ params }) {
  const p = await params;
  const id = p?.id;

  if (!id) {
    notFound();
  }

  // `throwOnUnavailable`: un fallo TEMPORAL de TMDb/red lanza en vez de
  // devolver `null`. Así `notFound()` (permanente) solo se dispara ante un 404
  // real; una caída temporal propaga el error al límite de error de la ruta,
  // que ofrece "reintentar" en lugar de un falso "página no encontrada".
  // En paralelo, las imágenes más votadas («Portadas y fondos»): son la
  // imagen por defecto del título y la portada tiene que nacer ya con ellas.
  // Recomendaciones y pósters de temporadas no se esperan: van como promesas
  // (ver details/[type]/[id]/page.jsx).
  const language = await readRequestLanguage();
  const messages = await loadMessages(language.lang);
  const recommendationsPromise = fetchTitleRecommendations("tv", id, language)
    .then((result) => (Array.isArray(result?.results) ? result.results : []))
    .catch(() => []);
  const [data, communityArtwork] = await Promise.all([
    getDetails("tv", id, {
      appendToResponse: DETAILS_APPEND_TO_RESPONSE,
      language: language.tmdb,
      // Solo con idioma elegido: sin sinopsis en él, la del otro.
      overviewFallback: language.art ? (language.lang === "en" ? "es-ES" : "en-US") : null,
      include_video_language: "en,es,null",
      throwOnUnavailable: true,
    }),
    fetchCommunityArtwork({ type: "tv", id, artLanguage: language.art }).catch(() => null),
  ]);

  if (!data) {
    notFound();
  }

  // Pósters de «Temporadas» ya elegidos, con presupuesto corto (ver
  // seasonPosterSeeds.server.js); llegan como promesa, la ficha no los espera.
  const seasonPosterSeedsPromise = fetchSeasonPosterSeeds("tv", data, { language }).catch(() => null);

  const initialCastData = Array.isArray(data?.credits?.cast)
    ? data.credits.cast
    : [];

  return (
    <LanguageProvider {...language} messages={messages}>
      {/* Va antes que la ficha: el navegador empieza a bajar la portada móvil
          mientras todavía está leyendo el HTML, sin esperar a hidratar. */}
      <MobilePosterPreload data={data} communityArtwork={communityArtwork} />
      {/* Igual con las notas de Rotten Tomatoes, Metacritic y Letterboxd. */}
      <RatingScoresPreload type="tv" id={id} />
      <DetailsPageLoader
        type="tv"
        id={id}
        data={data}
        initialCastData={initialCastData}
        recommendationsPromise={recommendationsPromise}
        initialCommunityArtwork={communityArtwork}
        seasonPosterSeedsPromise={seasonPosterSeedsPromise}
      />
    </LanguageProvider>
  );
}
