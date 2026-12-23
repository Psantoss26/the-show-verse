// Precalienta el título al que llevan las flechas Anterior/Siguiente.
//
// Descarga las variantes ligeras que se mostrarán primero. La mejora a
// original pertenece a la ficha visible y no compite con la navegación.
import { getDetails } from "@/lib/api/tmdb";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import { readPersistedArtworkOverride } from "@/lib/artworkApi";
import { pickHeroBackdropPath, pickLadderPoster } from "@/lib/details/tmdbImages";

const warmed = new Map();
// Fondo elegido para cada destino ya calentado (href → file_path). La ficha
// nueva lo usa como fondo provisional y la transición lo funde al pulsar: así
// el fondo que entra es desde el principio el definitivo, sin relevo después.
const warmedBackdrops = new Map();
// Mantiene vivas las peticiones en curso: un `Image` sin referencias puede
// recogerse antes de terminar la descarga.
const inFlight = new Set();

function parseDetailsHref(href) {
  const match = href?.match(/^\/details\/(movie|tv)\/(\d+)$/);
  return match ? { type: match[1], id: match[2] } : null;
}

function preloadImage(size, path) {
  if (!path) return;
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = "low";
  inFlight.add(image);
  const done = () => inFlight.delete(image);
  image.src = `https://image.tmdb.org/t/p/${size}${path}`;
  // Descargar no basta: la transición también espera a que estén
  // DECODIFICADAS, y en las `original` eso son ~100ms. Decodificarlas aquí
  // deja el mapa de bits en la caché del navegador antes del clic.
  if (typeof image.decode === "function") image.decode().then(done, done);
  else {
    image.onload = done;
    image.onerror = done;
  }
}

/**
 * Selección de imágenes que pintará la ficha en escritorio, según los datos
 * de TMDb y la selección guardada del usuario.
 */
// Primeras tarjetas visibles del Reparto Principal: solo intérpretes, en el
// orden de la ficha (sin dirección ni creadores, como el carrusel).
const CAST_WARMUP_COUNT = 7;

export function pickSequenceWarmupArtwork(data, override = {}, artLanguage = null) {
  if (!data) return { posters: [], backdrop: null, profiles: [] };
  const ladderPoster = pickLadderPoster(data.images?.posters, { originalLanguage: data.original_language, artLanguage })?.file_path || null;
  const posters = [...new Set([override?.poster, ladderPoster, data.poster_path].filter(Boolean))];
  const backdrop = pickHeroBackdropPath({
    backdropPath: data.backdrop_path,
    backdrops: data.images?.backdrops,
    preferredPaths: [override?.background],
  });
  const cast = [...(data.credits?.cast || [])].sort((a, b) => (a?.order ?? 999) - (b?.order ?? 999));
  const profiles = [...new Set(cast.map((person) => person?.profile_path).filter(Boolean))]
    .slice(0, CAST_WARMUP_COUNT);
  return { posters, backdrop, profiles };
}

export function warmDetailsSequenceTarget(href) {
  if (typeof window === "undefined" || warmed.has(href)) return warmed.get(href);
  const parsed = parseDetailsHref(href);
  if (!parsed) return undefined;

  const task = getDetails(parsed.type, parsed.id, {
    appendToResponse: "images,credits",
    language: readClientLanguage().tmdb,
  })
    .then((data) => {
      const override = readPersistedArtworkOverride(parsed) || {};
      const { posters, backdrop, profiles } = pickSequenceWarmupArtwork(data, override, readClientLanguage().art);
      // Coincide con las primeras capas que pinta DetailsClient.
      posters.forEach((path) => preloadImage("w342", path));
      preloadImage("w1280", backdrop);
      if (backdrop) warmedBackdrops.set(href, backdrop);
      // Fotos de las tarjetas del Reparto Principal (misma URL que la ficha).
      profiles.forEach((path) => preloadImage("w342", path));
    })
    .catch(() => {
      // Sin red o TMDb caído: se reintentará en el siguiente hover.
      warmed.delete(href);
    });

  warmed.set(href, task);
  return task;
}

/** Fondo ya elegido (y precargado en w1280) para un destino de la secuencia. */
export function getWarmedSequenceBackdrop(href) {
  return warmedBackdrops.get(href) || null;
}
