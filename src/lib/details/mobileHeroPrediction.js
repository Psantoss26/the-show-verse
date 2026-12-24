// /src/lib/details/mobileHeroPrediction.js
// LA PORTADA DE LA CABECERA MÓVIL DE LA FICHA, SABIDA ANTES DE QUE LLEGUE.
//
// Al tocar un título en el móvil la ficha tarda lo que tarde el servidor en
// responder (1–3 s con el NAS cargado). Mientras, la capa instantánea
// (navigation/detailsTapShell) solo podía pintar una superficie oscura: el
// póster de la tarjeta tocada NO vale, porque la cabecera móvil elige otro
// (arte sin texto, la selección propia o la más votada) y se veía el cambio.
//
// Aquí se calcula, con las mismas fuentes y la misma política que la ficha, la
// portada que va a pintar `DetailsClient` (`mobileNeutralPosterPath` →
// `heroBackgroundPath`):
//   1. la selección propia de «Portadas y fondos» (`mobilePoster`), leída como
//      la lee la ficha: instantánea de la cuenta, copia local del título o, si
//      la ficha va a esperar a la red, la misma consulta remota;
//   2. la más votada por todos (`mobilePoster` de la comunidad);
//   3. la automática: la del SSR (`pickMobileHeroPosterPath`, la misma que
//      precarga `MobilePosterPreload`) sobre la MISMA petición de detalles con
//      imágenes que hace el servidor.
// Si alguna fuente falla no se adivina: `null`, y la capa se queda oscura.
//
// Temporada y episodio tienen su propia cabecera, y se calcula igual:
//   - temporada (`SeasonDetailsClient`): la propia, la más votada, la de la
//     escalera de idioma y la de TMDb;
//   - episodio: las imágenes apiladas de `EpisodeStillStack` (la ruta
//     `hero-stills` hace la misma selección que la página).
//
// Las peticiones salen al apoyar el dedo (`prefetchDetailsMobileHero`) y la
// portada (w500, la URL exacta que pide la ficha) se descarga en ese momento,
// así que al llegar la ficha su portada sale de la caché.

import {
  fetchArtworkOverride,
  fetchCommunityArtwork,
  readArtworkPreference,
  readPersistedArtworkOverride,
  shouldSkipRemoteArtwork,
  readPersistedArtworkOverrides,
} from "../artworkApi.js";
import { requestSeasonArtwork } from "../tmdb/artworkBatch.js";
import { requestCommunitySeasonPoster } from "./communitySeasonPosters.js";
import { episodeStillSrc } from "./episodeHeroStills.js";
import { readSeasonCustomPoster } from "./seasonArtwork.js";
import { readCoverContrastScrim } from "./coverContrast.js";
import { pickMobileHeroPosterPath } from "./tmdbImages.js";
import { contentLocaleQuery } from "../language/activeLanguage.js";
import { languageCacheKey } from "../language/contentLanguage.js";
import { readClientLanguage } from "../language/languageCookiesClient.js";

// Ancho con el que la ficha pide la portada móvil visible (`posterLowUrl`) y
// el de `MobilePosterPreload`: otra anchura sería otra descarga.
const MOBILE_HERO_WIDTH = "w500";
// Mismo corte que `isMobileViewport` de DetailsClient.
const MOBILE_VIEWPORT_QUERY = "(max-width: 640px)";
// Una predicción ya hecha vale un rato (volver a tocar el mismo título).
const PREDICTION_TTL_MS = 60000;
// Mismas imágenes que la ficha: `append_to_response` del SSR con `images`
// (getDetails pide `include_image_language=es,en,null` y añade aparte las del
// idioma original).
const DETAILS_IMAGES_APPEND = "images";

const DETAILS_PATH = /^\/details\/(movie|tv)\/(\d+)\/?$/;
const SUBROUTE_PATH = /^\/details\/tv\/(\d+)\/season\/(\d+)(?:\/episode\/(\d+))?\/?$/;

const predictions = new Map(); // `tipo:id:temporada:episodio` -> { at, promise, images }

export function detailsMobileHeroTarget(href, origin) {
  try {
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "http://localhost");
    const url = new URL(href, base);
    if (url.origin !== base) return null;
    const match = url.pathname.match(DETAILS_PATH);
    if (match) return { type: match[1], id: match[2] };
    const sub = url.pathname.match(SUBROUTE_PATH);
    if (!sub) return null;
    const [, id, season, episode] = sub;
    return episode ? { type: "episode", id, season, episode } : { type: "season", id, season };
  } catch {
    return null;
  }
}

export function mobileHeroImageUrl(path) {
  return path ? `https://image.tmdb.org/t/p/${MOBILE_HERO_WIDTH}${path}` : null;
}

// Política de la cabecera móvil de DetailsClient sin estado de React. `undefined`
// en una fuente = no se sabe (falló): no se adivina.
export function resolveMobileHeroPoster({ selected, community, details } = {}) {
  if (selected === undefined || community === undefined) return null;
  if (selected) return selected;
  if (community?.mobilePoster) return community.mobilePoster;
  if (!details) return null;
  return pickMobileHeroPosterPath({
    posterPath: details.poster_path,
    profilePath: details.profile_path,
    posters: details.images?.posters,
  });
}

// La selección propia del título tal y como la aplica la ficha al montar
// (efecto de artwork de DetailsClient). `undefined` = la ficha esperará a una
// consulta que ha fallado y no se sabe qué pintará.
async function ownMobilePoster({ type, id }) {
  const persisted = readPersistedArtworkOverride({ type, id });
  if (persisted) return persisted.mobilePoster || null;
  const local = readArtworkPreference(`showverse:${type}:${id}:mobilePoster`) || null;
  const skip = shouldSkipRemoteArtwork({
    mobileViewport: window.matchMedia(MOBILE_VIEWPORT_QUERY).matches,
  });
  if (skip) return local;
  const remote = await fetchArtworkOverride({ type, id, prefetch: true });
  if (remote == null) return local;
  return remote.mobilePoster || null;
}

async function fetchDetailsImages({ type, id }) {
  const { getDetails } = await import("../api/tmdb.js");
  return getDetails(type, id, { appendToResponse: DETAILS_IMAGES_APPEND, language: readClientLanguage().tmdb });
}

// Descarga y decodifica una imagen; queda retenida en la predicción (caché de
// memoria del navegador) para que la ficha la pinte al instante.
function loadImage(entry, src) {
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = "high";
  image.src = src;
  entry.images.push(image);
  const ready = typeof image.decode === "function"
    ? image.decode()
    : new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
  return ready.then(() => src);
}

// Portada de la cabecera de una temporada, como `posterPath` de
// SeasonDetailsClient. `undefined` en `community` o `ladder` = falló.
export function resolveSeasonHeroPoster({ custom, community, ladder, posterPath } = {}) {
  if (custom) return custom;
  if (community === undefined) return null;
  if (community) return community;
  if (ladder === undefined) return null;
  return ladder.poster || posterPath || null;
}

async function fetchJson(url) {
  const res = await fetch(url);
  return res.ok ? res.json() : null;
}

async function predictTitle(entry, target) {
  const [selected, community, details] = await Promise.all([
    ownMobilePoster(target).catch(() => undefined),
    fetchCommunityArtwork(target).then((artwork) => artwork ?? undefined),
    fetchDetailsImages(target).catch(() => null),
  ]);
  const path = resolveMobileHeroPoster({ selected, community, details });
  if (!path) return null;
  // Con su velo de contraste ya medido: la capa la pinta igual que la ficha.
  const [src] = await Promise.all([
    loadImage(entry, mobileHeroImageUrl(path)),
    readCoverContrastScrim(mobileHeroImageUrl(path)),
  ]);
  return { kind: "title", lowSrc: src };
}

// Las mismas dos anchuras que la página: w342 primero (con ella se revela) y
// w780 encima.
async function predictSeason(entry, { id, season }) {
  const [data, ladder] = await Promise.all([
    fetchJson(`/api/tmdb/tv/${id}/season/${season}${contentLocaleQuery()}`),
    requestSeasonArtwork(id, season),
  ]);
  if (!data?.id) return null;
  const custom = readSeasonCustomPoster(
    { uiSettings: { artworkOverrides: readPersistedArtworkOverrides() } },
    data.id,
  );
  const community = custom ? null : await requestCommunitySeasonPoster(data.id);
  const path = resolveSeasonHeroPoster({ custom, community, ladder, posterPath: data.poster_path });
  if (!path) return null;
  const src = `https://image.tmdb.org/t/p/w780${path}`;
  loadImage(entry, src).catch(() => {});
  return { kind: "season", src, lowSrc: await loadImage(entry, `https://image.tmdb.org/t/p/w342${path}`) };
}

async function predictEpisode(entry, { id, season, episode }) {
  const data = await fetchJson(`/api/tmdb/tv/${id}/season/${season}/episode/${episode}/hero-stills`);
  const stills = data?.stills;
  if (!stills?.length) return null;
  await Promise.all(stills.map((path) => loadImage(entry, episodeStillSrc(path))));
  return { kind: "episode", stills };
}

// Empieza (o reutiliza) la predicción de una ficha. Promesa de la portada ya
// decodificada (`kind` y sus imágenes), o `null`.
export function prefetchDetailsMobileHero(href) {
  if (typeof window === "undefined") return null;
  const target = detailsMobileHeroTarget(href);
  if (!target) return null;
  if (!window.matchMedia(MOBILE_VIEWPORT_QUERY).matches) return null;
  if (navigator.connection?.saveData) return null;
  const key = languageCacheKey(
    [target.type, target.id, target.season, target.episode].join(":"),
    readClientLanguage(),
  );
  const cached = predictions.get(key);
  if (cached && Date.now() - cached.at < PREDICTION_TTL_MS) return cached.promise;

  const entry = { at: Date.now(), promise: null, images: [] };
  const predict = { season: predictSeason, episode: predictEpisode }[target.type] || predictTitle;
  entry.promise = predict(entry, target).catch(() => null);
  entry.promise.then((result) => { if (!result) predictions.delete(key); });
  predictions.set(key, entry);
  return entry.promise;
}
