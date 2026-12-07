// Disponibilidad del título en la ficha: plataformas de JustWatch (con cines) y
// servidor Plex propio. Cálculos puros que usa `useStreamingAvailability`.

export const STREAMING_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 horas
// Con cines la caché dura menos: la cartelera cambia cada semana.
export const STREAMING_CINEMA_CACHE_TTL = 6 * 60 * 60 * 1000; // 6 horas
export const PLEX_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 días

// v3: solo guarda respuestas frescas del servidor (ver streamingClient). La v2
// pudo guardar copias del service worker o fallos de JustWatch como «sin
// plataformas»; cambiar la clave las descarta.
export const streamingCacheKey = (endpointType, id) => `streaming:v3:${endpointType}:${id}`;

// La versión fuerza la recarga cuando cambian las URLs que devuelve /api/plex.
export const plexCacheKey = (endpointType, id) => `plex-v13:${endpointType}:${id}`;

// Lee una entrada de caché ya parseada: la devuelve si no ha caducado.
// `ttlFor` recibe la entrada para que la de cines caduque antes.
export const freshCacheEntry = (entry, ttlFor, now = Date.now()) => {
  if (!entry || typeof entry !== "object") return null;
  const ttl = typeof ttlFor === "function" ? ttlFor(entry) : ttlFor;
  return now - entry.timestamp < ttl ? entry : null;
};

export const streamingTtlFor = (entry) =>
  entry?.cinema ? STREAMING_CINEMA_CACHE_TTL : STREAMING_CACHE_TTL;

// Parámetros de /api/streaming.
export const streamingQuery = ({ title, endpointType, yearIso, imdbId, id }) => {
  const params = new URLSearchParams({ title, type: endpointType });
  if (yearIso) params.append("year", yearIso);
  if (imdbId) params.append("imdbId", imdbId);
  params.append("tmdbId", id);
  return params;
};

// Parámetros de /api/plex (el tmdbId sirve para el slug de Android).
export const plexQuery = ({ title, endpointType, yearIso, imdbId, id }) => {
  const params = new URLSearchParams({ title, type: endpointType, tmdbId: String(id) });
  if (yearIso) params.append("year", yearIso);
  if (imdbId) params.append("imdbId", imdbId);
  return params;
};

// Enlaces de Plex de la respuesta de /api/plex, con la forma que guarda la
// caché y lee getPlexLink.
export const plexUrlFromResponse = (result) => ({
  web: result?.plexUrl || null,
  mobile: result?.plexMobileUrl || null, // preplay legacy
  mobileAlt: result?.plexMobileAltUrl || null, // preplay alt
  mobileRaw: result?.plexMobileRawUrl || null, // preplay raw key
  play: result?.plexPlayUrl || null, // play
  playLegacy: result?.plexPlayLegacyUrl || null, // play + metadataType
  playRaw: result?.plexPlayRawUrl || null, // play raw key
  androidIntent: result?.plexAndroidIntentUrl || null, // intent preplay
  androidIntentPlay: result?.plexAndroidIntentPlayUrl || null, // intent play
  universal: result?.plexUniversalUrl || null, // watch.plex.tv Universal Link
  slug: result?.plexSlugUrl || null, // plex://movie|show/{slug}
  androidSlugIntent: result?.plexAndroidSlugIntentUrl || null, // intent slug Android
});

// Plataformas de JustWatch con Plex al final cuando está en el servidor.
export const withPlexProvider = (streamingProviders, plexAvailable, plexUrl) => {
  const providers = Array.isArray(streamingProviders) ? [...streamingProviders] : [];
  if (plexAvailable && plexUrl) {
    providers.push({
      provider_id: "plex",
      provider_name: "Plex",
      logo_path: "/logo-Plex.png",
      url: plexUrl,
      isPlex: true,
    });
  }
  return providers;
};
