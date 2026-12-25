import { notFound } from "next/navigation";
import DetailsPageLoader from "@/components/details/DetailsPageLoader";
import MobilePosterPreload from "@/components/details/MobilePosterPreload";
import RatingScoresPreload from "@/components/details/RatingScoresPreload";
import { getDetails } from "@/lib/api/tmdb";
import { fetchTitleRecommendations } from "@/lib/details/titleRecommendations.server";
import { getShareData, shareMetadata } from "@/lib/share/shareMeta";
import { fetchCommunitySummary } from "@/lib/community/server";
import { fetchSeasonPosterSeeds } from "@/lib/details/seasonPosterSeeds.server";
import { readEmbeddedDetailsSeed } from "@/lib/navigation/embeddedDetails";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";
import { tr } from "@/lib/language/activeLanguage";
export const revalidate = 600;

// Las recomendaciones van aparte (`fetchTitleRecommendations`, en paralelo):
// Trakt «relacionados» + dos páginas de TMDb, ordenadas con criterio propio.
const DETAILS_APPEND_TO_RESPONSE = "external_ids,images,videos,credits";

// Ficha embebida en el drawer móvil (`/embed/details/...`): el reparto y las
// recomendaciones no son parte de lo crítico (póster, logo, botones de
// acción) y `DetailsPageLoader` YA sabe pedirlos por su cuenta en cuanto
// hidrata -- es el mismo mecanismo que usa si esta llamada no los trae, ver
// `skipCast`/`skipRecommendations` ahí --, así que en el drawer no merece la
// pena esperarlos en el propio SSR: son con diferencia lo más pesado del
// payload (reparto completo + hasta 20 recomendaciones con sus imágenes) y,
// al ir en el mismo `await` que el resto, retrasan por igual el HTML que SÍ
// hace falta pintar al instante. `videos` se mantiene: el botón de tráiler no
// tiene ruta de carga de respaldo en el cliente (se perdería, no solo se
// retrasaría) y su payload es pequeño.
const DETAILS_APPEND_TO_RESPONSE_EMBEDDED = "external_ids,images,videos";

export async function generateMetadata({ params }) {
  const p = await params;
  const type = String(p?.type || "").toLowerCase();
  const id = p?.id;

  if (!id || (type !== "movie" && type !== "tv")) {
    return { title: tr("Detalles") };
  }

  // Título + vista previa al compartir (Open Graph): backdrop con idioma y datos
  // básicos. Ver lib/share/shareMeta.js.
  const { tmdb: language, art: artLanguage } = await readRequestLanguage();
  const share = await getShareData({ kind: type, id, language, artLanguage }).catch(() => null);
  return shareMetadata(share, tr("Detalles"));
}

export default async function DetailsPage({ params, searchParams, embedded = false }) {
  const p = await params;
  const type = String(p?.type || "").toLowerCase();
  const id = p?.id;

  if (!id || (type !== "movie" && type !== "tv")) {
    notFound();
  }

  // Solo lo rellena la ficha móvil del drawer (`/embed/details/...`), con lo
  // que el DetailModal de escritorio ya sabía del título al abrir el iframe.
  // En una visita normal a `/details/...` no hay estos parámetros y el
  // resultado es `null`, igual que antes.
  const sp = searchParams ? await searchParams : null;
  const initialTraktStatus = readEmbeddedDetailsSeed(sp);

  // `throwOnUnavailable`: un fallo TEMPORAL de TMDb/red lanza en vez de
  // devolver `null`. Así `notFound()` (permanente) solo se dispara ante un 404
  // real; una caída temporal propaga el error al límite de error de la ruta,
  // que ofrece "reintentar" en lugar de un falso "página no encontrada".
  //
  // En paralelo con la comunidad (Trakt): no depende de `data`, así que
  // encadenarla DETRÁS solo sumaba su propia ida y vuelta al tiempo total de
  // respuesta sin necesidad.
  //
  // Las recomendaciones NO se esperan: Trakt + TMDb tardan hasta 2,5 s en frío
  // (medido en producción: 0,65–1,4 s habituales) y mientras tanto el móvil
  // enseñaba `details/loading.jsx` (pantalla negra). Van como promesa a
  // DetailsPageLoader, que las aplica al llegar; la ficha se pinta antes.
  const language = await readRequestLanguage();
  const messages = await loadMessages(language.lang);
  const recommendationsPromise = embedded
    ? null
    : fetchTitleRecommendations(type, id, language)
        .then((result) => (Array.isArray(result?.results) ? result.results : []))
        .catch(() => []);
  const [data, community] = await Promise.all([
    getDetails(type, id, {
      appendToResponse: embedded
        ? DETAILS_APPEND_TO_RESPONSE_EMBEDDED
        : DETAILS_APPEND_TO_RESPONSE,
      language: language.tmdb,
      // Solo con idioma elegido: sin sinopsis en él, la del otro.
      overviewFallback: language.art ? (language.lang === "en" ? "es-ES" : "en-US") : null,
      include_video_language: "en,es,null",
      throwOnUnavailable: true,
    }),
    // Tolerant: a null/slow community summary must never break the page render.
    fetchCommunitySummary({ type, id, artLanguage: language.art }).catch(() => null),
  ]);

  if (!data) {
    notFound();
  }

  // Pósters de «Temporadas» ya elegidos (escalera de idioma + más votado), con
  // un presupuesto corto. Tampoco se esperan (iban DETRÁS de `getDetails`,
  // hasta 350 ms más): llegan como promesa antes de que la sección se vea.
  // Ver seasonPosterSeeds.server.js.
  const seasonPosterSeedsPromise = fetchSeasonPosterSeeds(type, data, { language }).catch(() => null);

  const initialCastData = Array.isArray(data?.credits?.cast)
    ? data.credits.cast
    : [];

  return (
    <LanguageProvider {...language} messages={messages}>
      {/* Va antes que la ficha: el navegador empieza a bajar la portada móvil
          mientras todavía está leyendo el HTML, sin esperar a hidratar. */}
      <MobilePosterPreload data={data} communityArtwork={community?.artwork} />
      {/* Igual con las notas de Rotten Tomatoes, Metacritic y Letterboxd. */}
      <RatingScoresPreload type={type} id={id} />
      <DetailsPageLoader
        type={type}
        id={id}
        data={data}
        initialCastData={initialCastData}
        recommendationsPromise={recommendationsPromise}
        initialSentiment={community?.sentiment || null}
        initialComments={community?.comments || null}
        initialLists={community?.lists?.items || null}
        initialCommunityArtwork={community ? community.artwork || {} : null}
        initialTraktStatus={initialTraktStatus}
        seasonPosterSeedsPromise={seasonPosterSeedsPromise}
      />
    </LanguageProvider>
  );
}
