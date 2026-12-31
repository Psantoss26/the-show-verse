// backend/src/dashboard/pools.js
import { db } from '../db/client.js';
import { dashboardPools } from '../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { tmdbDiscover, tmdbList, tmdbDetails, tmdbSeason, toCard, MOVIE_GENRES, TV_GENRES } from './tmdb.js';
import { fetchAnticipated, mergeAnticipatedCandidates } from './anticipated.js';
import { fetchTraktTrending, mergeTrendingCandidates } from './trending.js';
import { PLATFORM_PROVIDER_IDS } from './platforms.js';
import { withinRange } from './calendarRange.js';
import { rankAnticipatedTitles, rankNewReleaseMovies } from './score.js';
import {
  balanceSoftLimitedContent,
  excludeKidsReality,
  capAsian,
  hasReliablePublicSignal,
  localePriorityWeight,
  TV_WITHOUT_GENRES,
} from './filters.js';

// ─── TTLs (ms) ────────────────────────────────────────────────────────────────
const TTL_12H  = 12 * 60 * 60 * 1000;
const TTL_24H  = 24 * 60 * 60 * 1000;
const TTL_7D   =  7 * 24 * 60 * 60 * 1000;
const TTL_30D  = 30 * 24 * 60 * 60 * 1000;

// ─── dedupeCards ──────────────────────────────────────────────────────────────
export function dedupeCards(cards) {
  const seen = new Set();
  const out = [];
  for (const c of cards || []) {
    if (!c) continue;
    const k = `${c.mediaType}:${c.tmdbId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

// ─── Filtros de calidad ───────────────────────────────────────────────────────
// Piso de votos por tipo para listas amplias. Después se aplica también
// hasReliablePublicSignal(), que combina votos + nota y endurece animación,
// documental y anime para evitar títulos con muestras demasiado pequeñas.
// Piso base subido (movie 500→800, tv 180→300) para que las filas por defecto
// sean más representativas: menos títulos de nicho con pocas muestras. TV sube
// menos porque acumula menos votos que cine.
const MIN_VOTES = { movie: 800, tv: 300 };

// Umbrales de vote_count por tipo para cada categoría discover.
const GENRE_VOTES = { movie: 500, tv: 150 };
const DECADE_VOTES = { movie: 800, tv: 150 };
const ACCLAIMED_VOTES = { movie: 3000, tv: 400 };
// "Mejor valoradas": solo títulos con MÁS de 5000 votos (películas y series).
// Con menos, la nota media de TMDB es demasiado volátil y la sección se
// llenaba de títulos de nicho con notas infladas por pocas muestras.
export const TOP_RATED_MIN_VOTES = 5001;
// "Mejor valoradas" de Inicio: los 20 títulos (películas y series juntas) con
// mejor nota de TMDB entre los que tienen MÁS de 8000 votos.
export const TOP_RATED_RANKING_MIN_VOTES = 8001;
export const TOP_RATED_RANKING_SIZE = 20;
const BLOCKBUSTER_VOTES = { movie: 5000, tv: 800 };
const GEM_VOTES = {
  movie: { gte: 800, lte: 6000 },
  tv: { gte: 300, lte: 2500 },
};

// Pisos de votos por sección, para afinar "lo conocido/representativo":
// - Tendencias: piso modesto (refleja lo que sube ahora sin colar basura).
// - Populares: piso alto (solo títulos populares realmente reconocibles).
// - Top en España: piso moderado (contenido reciente tiene menos votos).
// Subidos para filas más representativas (populares es el más exigente).
const TRENDING_VOTES = { movie: 800, tv: 300 };
const POPULAR_VOTES = { movie: 1200, tv: 400 };
const REGION_VOTES = { movie: 500, tv: 180 };
const CURATED_VOTES = {
  drama: { movie: 700, tv: 180 },
  actionAdventure: { movie: 900, tv: 220 },
  nostalgia: { movie: 1200, tv: 280 },
};

// Fecha YYYY-MM-DD desplazada `days` respecto a hoy (para ventanas de estrenos
// y de "lo reciente" del Top en España). Se recalcula en cada rebuild del pool.
function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Dedup + reglas de contenido (sin infantil/reality, anime/asiático no
// predominante) + piso de votos (descarta lo poco representativo).
function refine(cards, mediaType, floor) {
  const min = floor ?? MIN_VOTES[mediaType] ?? 0;
  const cleaned = excludeKidsReality(dedupeCards(cards)).filter(
    (c) => (c?.voteCount || 0) >= min && hasReliablePublicSignal(c),
  );
  return balanceSoftLimitedContent(capAsian(cleaned));
}

// Ejecuta `mapper` sobre `items` con concurrencia acotada. Preserva el orden.
export async function mapLimit(items, limit, mapper) {
  const out = new Array(items.length);
  let index = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length || 1));
  const workers = Array.from({ length: workerCount }, async () => {
    while (index < items.length) {
      const current = index++;
      out[current] = await mapper(items[current], current);
    }
  });
  await Promise.all(workers);
  return out;
}

// Parámetros de discover por tipo: en TV excluimos géneros no deseados
// (infantil/reality/talk/news) ya en la propia petición.
function discoverParams(mediaType, params) {
  return mediaType === 'tv'
    ? { without_genres: TV_WITHOUT_GENRES, ...params }
    : params;
}

// ─── Helper: discover across N pages ─────────────────────────────────────────
async function discoverPages(mediaType, params, pages) {
  // Páginas en paralelo (antes en serie): construir un pool baja de N×latencia
  // a ~1×latencia. Es un único pool, así que la concurrencia con TMDB es acotada.
  const results = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      tmdbDiscover({ mediaType, params: { ...params, page: i + 1 } }).catch(() => []),
    ),
  );
  return results.flat();
}

// ─── POOL_DEFS ────────────────────────────────────────────────────────────────
// Map keyed by `${poolKey}:${mediaType}`
export const POOL_DEFS = new Map();

// `version`: cambia la clave de almacenamiento de ESE pool cuando cambia su
// criterio, para que no se sigan sirviendo los items cacheados con el criterio
// anterior hasta que caduque su TTL (hasta 30 días).
function addPool(poolKey, mediaType, ttlMs, build, { version = null } = {}) {
  POOL_DEFS.set(`${poolKey}:${mediaType}`, { poolKey, mediaType, ttlMs, build, version });
}

export function poolStorageKey(def) {
  return def.version ? `${def.poolKey}:v2.${def.version}` : `${def.poolKey}:v2`;
}

// trending (12h) — pool profundo (5 págs): las tendencias de TV en TMDB traen
// mucho anime/reality; tras filtrar contenido y limitar el asiático necesitamos
// margen para conservar >= 15 tras la deduplicación cruzada.
for (const mediaType of ['movie', 'tv']) {
  addPool('trending', mediaType, TTL_12H, async () =>
    refine(
      await tmdbList({ path: `/trending/${mediaType}/week`, mediaType, pages: 7 }),
      mediaType,
      TRENDING_VOTES[mediaType],
    )
  );
}

// trending_section (12h) — Tendencias para la página dedicada y su fila en
// Inicio: Trakt (en su orden) + tendencias semanales de TMDb, sin mínimo de
// votos (los estrenos recientes son lo que es tendencia). Es la receta que
// usaba la página; el pool `trending` de arriba sigue alimentando las filas de
// Películas y Series con su filtro de calidad.
for (const mediaType of ['movie', 'tv']) {
  addPool('trending_section', mediaType, TTL_12H, async () => {
    const [traktIds, tmdbCards] = await Promise.all([
      fetchTraktTrending(mediaType),
      tmdbList({ path: `/trending/${mediaType}/week`, mediaType, pages: 5 }),
    ]);
    const merged = await mergeTrendingCandidates(traktIds, dedupeCards(tmdbCards), async (id) => {
      const details = await tmdbDetails(mediaType, id);
      return details ? toCard({ ...details, genre_ids: details.genres?.map((genre) => genre.id) }, mediaType) : null;
    });
    return excludeKidsReality(dedupeCards(merged));
  }, { version: 'trending-section-v1' });
}

// popular (24h) — pool profundo: trending/region_top/popular se solapan mucho,
// así que necesitamos suficientes títulos únicos para que tras la deduplicación
// "Populares" conserve >= 15 elementos.
for (const mediaType of ['movie', 'tv']) {
  addPool('popular', mediaType, TTL_24H, async () =>
    refine(
      await tmdbList({ path: `/${mediaType}/popular`, mediaType, pages: 10 }),
      mediaType,
      POPULAR_VOTES[mediaType],
    )
  );
}

// top_rated (7d) — "Mejor valoradas" (Inicio) y "Las más valoradas" (Películas
// y Series). Discover por nota con el piso de votos EN LA PETICIÓN, en lugar de
// filtrar /top_rated: de sus 6 páginas solo ~18 series superan los 5000 votos
// (y menos tras las reglas de contenido), mientras que discover ofrece todas
// las que lo cumplen. `refine` vuelve a aplicar el piso por si TMDB devolviera
// alguno por debajo.
for (const mediaType of ['movie', 'tv']) {
  addPool('top_rated', mediaType, TTL_7D, async () =>
    refine(await discoverPages(mediaType, discoverParams(mediaType, {
      sort_by: 'vote_average.desc',
      'vote_count.gte': TOP_RATED_MIN_VOTES,
    }), 6), mediaType, TOP_RATED_MIN_VOTES),
    { version: 'votes5000' },
  );
}

// top_rated_ranking (7d) — la fila "Mejor valoradas" de Inicio: el ranking de
// TMDB tal cual (nota media, más de 8000 votos), SIN las reglas de contenido de
// `refine`, que relegaban o quitaban animación y anime (Rick y Morty, El viaje
// de Chihiro…). Con una página por tipo basta: la ruta mezcla ambos y se queda
// con los TOP_RATED_RANKING_SIZE primeros.
for (const mediaType of ['movie', 'tv']) {
  addPool('top_rated_ranking', mediaType, TTL_7D, async () =>
    dedupeCards(await discoverPages(mediaType, {
      sort_by: 'vote_average.desc',
      'vote_count.gte': TOP_RATED_RANKING_MIN_VOTES,
    }, 2)).filter((card) => (card.voteCount || 0) >= TOP_RATED_RANKING_MIN_VOTES),
    { version: 'votes8000' },
  );
}

// acclaimed (7d) — vote_average alto + muchos votos
for (const mediaType of ['movie', 'tv']) {
  addPool('acclaimed', mediaType, TTL_7D, async () =>
    refine(await discoverPages(mediaType, discoverParams(mediaType, {
      sort_by: 'vote_average.desc',
      'vote_average.gte': 7.5,
      'vote_count.gte': ACCLAIMED_VOTES[mediaType],
    }), 6), mediaType, ACCLAIMED_VOTES[mediaType])
  );
}

// blockbusters (7d) — populares con muchísimos votos
for (const mediaType of ['movie', 'tv']) {
  addPool('blockbusters', mediaType, TTL_7D, async () =>
    refine(await discoverPages(mediaType, discoverParams(mediaType, {
      sort_by: 'popularity.desc',
      'vote_count.gte': BLOCKBUSTER_VOTES[mediaType],
    }), 6), mediaType, BLOCKBUSTER_VOTES[mediaType])
  );
}

// hidden_gems (7d) — bien valoradas con votos suficientes pero no masivos
for (const mediaType of ['movie', 'tv']) {
  addPool('hidden_gems', mediaType, TTL_7D, async () =>
    refine(await discoverPages(mediaType, discoverParams(mediaType, {
      sort_by: 'vote_average.desc',
      'vote_average.gte': 7.5,
      'vote_count.gte': GEM_VOTES[mediaType].gte,
      'vote_count.lte': GEM_VOTES[mediaType].lte,
    }), 6), mediaType, GEM_VOTES[mediaType].gte)
  );
}

// new_releases (24h) — PRÓXIMOS estrenos ordenados por popularidad (hype): los
// más esperados/importantes primero. El contenido sin estrenar no tiene votos,
// así que NO hay piso de votos y NO aplicamos el re-ranking por calidad (que se
// apoya en votos). Solo reglas de contenido (sin infantil/reality, asiático no
// predominante) preservando el orden de popularidad. La fila no rota
// (rotate:false en surfaces.js) para que se vean los más esperados primero.
function upcomingContentRules(cards) {
  const cleaned = capAsian(excludeKidsReality(dedupeCards(cards)));
  // Re-ranking SOLO por afinidad de idioma/país (en/es y US/ES arriba),
  // preservando el orden de popularidad dentro de cada nivel. No usamos el
  // re-ranking por calidad (se apoya en votos y los no estrenados no los tienen).
  // Así los estrenos relevantes para España encabezan y el cine regional
  // (turco, polaco, panyabí, urdu…) que capAsian no cubre baja de posición.
  return cleaned
    .map((card, index) => ({
      card,
      index,
      weightedRank: (cleaned.length - index) * localePriorityWeight(card),
    }))
    .sort((a, b) => b.weightedRank - a.weightedRank || a.index - b.index)
    .map(({ card }) => card);
}
// "Estrenos y novedades" (películas): ventana de recién estrenadas + próximas y
// ranking compuesto (popularidad + presupuesto + recaudación + proximidad de
// estreno) para que los títulos MÁS IMPORTANTES encabecen. Presupuesto/recaudación
// no vienen en discover: se enriquecen los candidatos más populares con detalles
// de TMDB. La fila no rota (NON_ROTATING_POOLS): se respeta este orden.
const NEW_RELEASES_ENRICH_LIMIT = 50;

async function enrichMoviesWithFinancials(cards, limit = NEW_RELEASES_ENRICH_LIMIT) {
  const head = await mapLimit(cards.slice(0, limit), 8, async (card) => {
    const details = await tmdbDetails('movie', card.tmdbId);
    if (!details) return card;
    return {
      ...card,
      budget: typeof details.budget === 'number' ? details.budget : 0,
      revenue: typeof details.revenue === 'number' ? details.revenue : 0,
      isFranchise: !!details.belongs_to_collection,
      // La fecha del detalle (estreno principal) es más fiable que la regional.
      releaseDate: details.release_date || card.releaseDate || null,
    };
  });
  return [...head, ...cards.slice(limit)];
}

addPool('new_releases', 'movie', TTL_24H, async () => {
  const cleaned = capAsian(excludeKidsReality(dedupeCards(
    await discoverPages('movie', {
      sort_by: 'popularity.desc',
      'primary_release_date.gte': dateOffset(-60),    // recién estrenadas…
      'primary_release_date.lte': dateOffset(120),    // …y próximas (~4 meses)
    }, 4),
  )));
  const enriched = await enrichMoviesWithFinancials(cleaned);
  return rankNewReleaseMovies(enriched);
});
addPool('new_releases', 'tv', TTL_24H, async () =>
  upcomingContentRules(await discoverPages('tv', discoverParams('tv', {
    sort_by: 'popularity.desc',
    'first_air_date.gte': dateOffset(-30),           // novedades muy recientes + próximas
    'first_air_date.lte': dateOffset(275),
  }), 4))
);

// Anticipation uses public list demand; TMDb provides metadata and a fallback.
// Do not apply locale/animation penalties to an already measured demand rank.
for (const mediaType of ['movie', 'tv']) {
  addPool('anticipated', mediaType, TTL_12H, async () => {
    const dateField = mediaType === 'movie' ? 'primary_release_date' : 'first_air_date';
    const [discovered, signals] = await Promise.all([
      discoverPages(mediaType, discoverParams(mediaType, {
        sort_by: 'popularity.desc',
        [dateField + '.gte']: dateOffset(1),
        [dateField + '.lte']: dateOffset(550),
      }), 6),
      fetchAnticipated(mediaType),
    ]);
    const candidates = await mergeAnticipatedCandidates(discovered, signals, async (id) => {
      const details = await tmdbDetails(mediaType, id);
      if (!details) return null;
      const card = toCard({ ...details, genre_ids: details.genres?.map((genre) => genre.id) }, mediaType);
      return card ? { ...card, budget: details.budget || 0, isFranchise: !!details.belongs_to_collection } : null;
    });
    const cleaned = excludeKidsReality(dedupeCards(candidates));
    // Financials are only a fallback signal; public list demand always wins.
    const enriched = mediaType === 'movie' && !signals.length
      ? await enrichMoviesWithFinancials(cleaned, 70)
      : cleaned;
    return rankAnticipatedTitles(enriched);
  }, { version: 'anticipated-public-demand-v4' });
}

// ─── Calendario: próximos episodios de series ─────────────────────────────────
// Ventana de emisión del calendario: desde hace 2 días (recién emitidos) hasta
// 45 días vista. La ventana amplia capta también estrenos de nueva temporada a
// 3-6 semanas (los "estrenos" que interesan), no solo los episodios inminentes.
export const CALENDAR_PAST_DAYS = 2;
export const CALENDAR_AHEAD_DAYS = 45;

export function withinCalendarWindow(airDate, now = Date.now()) {
  if (!airDate) return false;
  const t = new Date(`${airDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(t)) return false;
  // Diferencia en DÍAS DE CALENDARIO (ambos a medianoche UTC): así los bordes son
  // exactos e independientes de la hora del día de `now` (air_date es date-only).
  const d = new Date(now);
  const todayMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const days = Math.round((t - todayMidnight) / 86400000);
  return days >= -CALENDAR_PAST_DAYS && days <= CALENDAR_AHEAD_DAYS;
}

// Detalles mínimos de una serie para el calendario (título, imágenes y su
// next_episode_to_air), cacheados en memoria y COMPARTIDOS entre el build del pool
// base y las peticiones de /calendar del usuario, para no repetir GET /tv/{id}.
const CALENDAR_SHOW_TTL_MS = 60 * 60 * 1000; // 1h
const calendarShowCache = new Map(); // `idioma:tmdbId` -> { ts, value }

// Máximo de próximos episodios por serie: evita que una serie diaria (o con
// muchos episodios programados) inunde el calendario. Se muestran los N más
// cercanos por fecha.
export const MAX_EPISODES_PER_SHOW = 4;

export async function getCalendarShowDetails(tmdbId, { language = 'es-ES' } = {}) {
  if (!tmdbId) return null;
  const cacheKey = `${language}:${tmdbId}`;
  const cached = calendarShowCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CALENDAR_SHOW_TTL_MS) return cached.value;

  const details = await tmdbDetails('tv', tmdbId, { language });
  if (!details) {
    calendarShowCache.set(cacheKey, { ts: Date.now(), value: null });
    return null;
  }

  const nextEp = details.next_episode_to_air || null;

  // Varios próximos episodios: se lee la temporada del next_episode_to_air y se
  // filtran los que caen dentro de la ventana del calendario (ordenados por fecha
  // y acotados por serie). Fallback al episodio suelto si la temporada no ayuda.
  let upcomingEpisodes = [];
  const seasonNum = Number(nextEp?.season_number);
  if (nextEp?.air_date && Number.isFinite(seasonNum)) {
    const season = await tmdbSeason(tmdbId, seasonNum, { language });
    const eps = Array.isArray(season?.episodes) ? season.episodes : [];
    upcomingEpisodes = eps
      .filter((e) => e?.air_date && withinCalendarWindow(e.air_date))
      .map((e) => ({
        season_number: Number.isFinite(Number(e.season_number))
          ? Number(e.season_number)
          : seasonNum,
        episode_number: e.episode_number,
        air_date: e.air_date,
        name: e.name || null,
      }))
      .sort((a, b) => (a.air_date || '').localeCompare(b.air_date || ''))
      .slice(0, MAX_EPISODES_PER_SHOW);

    if (upcomingEpisodes.length === 0 && withinCalendarWindow(nextEp.air_date)) {
      upcomingEpisodes = [
        {
          season_number: seasonNum,
          episode_number: nextEp.episode_number,
          air_date: nextEp.air_date,
          name: nextEp.name || null,
        },
      ];
    }
  }

  const value = {
    tmdbId: Number(tmdbId),
    title: details.name || null,
    posterPath: details.poster_path || null,
    backdropPath: details.backdrop_path || null,
    nextEpisode: nextEp,
    upcomingEpisodes,
  };

  calendarShowCache.set(cacheKey, { ts: Date.now(), value });
  return value;
}

// Próximos episodios de una serie DENTRO de un rango arbitrario (para /calendar,
// vistas Día/Semana/Mes). No usa el caché de ventana fija de getCalendarShowDetails
// porque el rango es variable; sí reutiliza tmdbDetails/tmdbSeason.
// Lo que hace falta de una serie para sacar sus episodios de CUALQUIER rango:
// la ficha y la temporada de su próximo episodio (dos lecturas de TMDb). Se
// separa del filtrado para que el Calendario, que pide varios rangos a la vez
// (?ranges=), lea cada serie UNA vez y no una por rango.
export async function getShowEpisodeSource(tmdbId, { language = 'es-ES' } = {}) {
  const details = await tmdbDetails('tv', tmdbId, { language });
  if (!details) return null;
  const show = {
    tmdbId: Number(tmdbId),
    title: details.name || null,
    posterPath: details.poster_path || null,
    backdropPath: details.backdrop_path || null,
  };
  const nextEp = details.next_episode_to_air || null;
  const seasonNum = Number(nextEp?.season_number);
  let episodes = [];
  if (Number.isFinite(seasonNum)) {
    const season = await tmdbSeason(tmdbId, seasonNum, { language });
    episodes = Array.isArray(season?.episodes) ? season.episodes : [];
  }
  return { show, nextEp, seasonNum, episodes };
}

// Episodios de la serie (de getShowEpisodeSource) dentro de [startMs, endMs].
export function showEpisodesInRange(source, { startMs, endMs, max = 6 }) {
  if (!source) return [];
  const { show, nextEp, seasonNum, episodes } = source;
  const out = [];
  if (Number.isFinite(seasonNum)) {
    for (const e of episodes) {
      if (!e?.air_date || !withinRange(e.air_date, startMs, endMs)) continue;
      const entry = buildUpcomingEpisodeEntry(show, {
        season_number: Number.isFinite(Number(e.season_number)) ? Number(e.season_number) : seasonNum,
        episode_number: e.episode_number, air_date: e.air_date, name: e.name || null,
      }, []);
      if (entry) out.push(entry);
    }
  }
  // Fallback: the lone next_episode_to_air if the season yielded nothing but it fits.
  if (out.length === 0 && nextEp?.air_date && withinRange(nextEp.air_date, startMs, endMs)) {
    const entry = buildUpcomingEpisodeEntry(show, nextEp, []);
    if (entry) out.push(entry);
  }
  return out
    .sort((a, b) => (a.episode.airDate || '').localeCompare(b.episode.airDate || ''))
    .slice(0, max);
}

export async function getShowEpisodesInRange(tmdbId, range) {
  return showEpisodesInRange(await getShowEpisodeSource(tmdbId), range);
}

// Construye una entrada de episodio próximo (forma consumida por el cliente).
export function buildUpcomingEpisodeEntry(show, nextEp, sources = []) {
  if (!show?.tmdbId || !nextEp?.air_date) return null;
  const season = Number(nextEp.season_number);
  const number = Number(nextEp.episode_number);
  if (!Number.isFinite(season) || !Number.isFinite(number)) return null;
  return {
    id: `tv:${show.tmdbId}:${season}:${number}`,
    show: {
      tmdbId: Number(show.tmdbId),
      title: show.title || null,
      posterPath: show.posterPath || null,
      backdropPath: show.backdropPath || null,
    },
    episode: {
      season,
      number,
      title: nextEp.name || null,
      airDate: nextEp.air_date,
    },
    sources,
  };
}

// Construye TODAS las entradas de próximos episodios de una serie (varias por
// serie) a partir de sus detalles de calendario (details.upcomingEpisodes).
export function buildUpcomingEpisodeEntries(details, show = null, sources = []) {
  if (!details?.upcomingEpisodes?.length) return [];
  const showObj = {
    tmdbId: details.tmdbId ?? show?.tmdbId,
    title: details.title || show?.title || null,
    posterPath: details.posterPath || show?.posterPath || null,
    backdropPath: details.backdropPath || show?.backdropPath || null,
  };
  return details.upcomingEpisodes
    .map((ep) => buildUpcomingEpisodeEntry(showObj, ep, sources))
    .filter(Boolean);
}

// Tamaño máximo del pool base del calendario. Con varios episodios por serie hay
// más entradas; se acota tras ordenar por fecha para no crecer sin límite.
// Subido de 80 a 200: con más series candidatas (on_the_air incluidas) hay más
// episodios en la ventana; este tope guarda entradas suficientes para que, tras
// deduplicar por serie en la ruta, queden bastantes series distintas (>15).
const CALENDAR_POOL_MAX = 200;

const byEntryAirDate = (a, b) =>
  (a?.episode?.airDate || '').localeCompare(b?.episode?.airDate || '');

// calendar_episodes (12h) — base ANÓNIMA: próximos episodios de las series más
// populares (popular ∪ trending ∪ top España), dentro de la ventana del calendario,
// VARIOS por serie y ordenados por fecha de emisión.
addPool('calendar_episodes_v3', 'tv', TTL_12H, async () => {
  const [popular, trending, region, onAir] = await Promise.all([
    getPool('popular', 'tv').catch(() => []),
    getPool('trending', 'tv').catch(() => []),
    getPool('region_top', 'tv').catch(() => []),
    // Series EN EMISIÓN AHORA: por definición tienen episodios próximos, así que
    // son la mejor fuente para llenar el calendario. Las populares/trending están
    // en su mayoría entre temporadas y no aportan episodios; por eso antes solo
    // salían ~5 series. `on_the_air` garantiza muchas más candidatas con episodio.
    tmdbList({ path: '/tv/on_the_air', mediaType: 'tv', pages: 4 }).catch(() => []),
  ]);

  // `on_the_air` PRIMERO (refine→dedupeCards conserva la primera aparición): así
  // las series en emisión no se pierden aunque tengan menos popularidad que las
  // populares entre temporadas. El resto se ordena por popularidad.
  //
  // FILTRO DE POPULARIDAD/CALIDAD: `refine` aplica el mismo criterio que el resto
  // de filas — votos + nota vía hasReliablePublicSignal — y excluye infantil y
  // reality. Sin esto, `/tv/on_the_air` colaba MUCHA serie en emisión sin
  // relevancia (culebrones diarios, nicho con pocos votos). Con el piso de
  // "popular" (POPULAR_VOTES.tv) solo pasan series reputadas y masivas.
  const shows = refine(
    [
      ...onAir,
      ...[...popular, ...trending, ...region].sort(
        (a, b) => (b.popularity || 0) - (a.popularity || 0),
      ),
    ],
    'tv',
    POPULAR_VOTES.tv,
  ).slice(0, 90);

  // Concurrencia moderada (5): enriquecer cada serie dispara 2 llamadas TMDB
  // (detalle + temporada); con reintentos en tmdbGet se obtienen varios episodios
  // sin rate-limit. Es un pool cacheado 12h, así que el coste es puntual.
  const entries = (
    await mapLimit(shows, 5, async (show) => {
      const details = await getCalendarShowDetails(show.tmdbId);
      return buildUpcomingEpisodeEntries(details, show, []);
    })
  ).flat();

  return entries.sort(byEntryAirDate).slice(0, CALENDAR_POOL_MAX);
});

// region_top (24h) — "Top hoy en España": lo más popular AHORA en streaming en
// España, RECIENTE (no histórico). Antes usaba popularidad GLOBAL con region=ES,
// lo que colaba clásicos muy conocidos y antiguos. Ahora filtramos por
// disponibilidad de streaming en ES (watch_region) y por recencia.
addPool('region_top', 'movie', TTL_24H, async () =>
  refine(await discoverPages('movie', {
    watch_region: 'ES',
    with_watch_monetization_types: 'flatrate|free|ads',
    sort_by: 'popularity.desc',
    'primary_release_date.gte': dateOffset(-900),    // ~2,5 años (excluye histórico)
    'primary_release_date.lte': dateOffset(0),
    'vote_count.gte': REGION_VOTES.movie,
  }, 4), 'movie', REGION_VOTES.movie)
);
addPool('region_top', 'tv', TTL_24H, async () =>
  refine(await discoverPages('tv', discoverParams('tv', {
    watch_region: 'ES',
    with_watch_monetization_types: 'flatrate|free|ads',
    sort_by: 'popularity.desc',
    'first_air_date.lte': dateOffset(0),
    'first_air_date.gte': dateOffset(-1095),         // ~3 años
    'vote_count.gte': REGION_VOTES.tv,
  }), 4), 'tv', REGION_VOTES.tv)
);

// platform:* (24h) — qué hay en cada plataforma en España, para «mis plataformas».
// No es una fila: solo dice si un título está en ella, así que guarda lo mínimo.
// Por votos salen los conocidos (los que se recomiendan) y por popularidad lo
// reciente; un título fuera de estas páginas simplemente no recibe el empujón.
for (const [key, ids] of Object.entries(PLATFORM_PROVIDER_IDS)) {
  for (const mediaType of ['movie', 'tv']) {
    addPool(`platform:${key}`, mediaType, TTL_24H, async () => {
      const params = {
        watch_region: 'ES',
        with_watch_providers: ids.join('|'),
        with_watch_monetization_types: 'flatrate|free|ads',
      };
      const known = await discoverPages(mediaType, { ...params, sort_by: 'vote_count.desc' }, 15);
      const recent = await discoverPages(mediaType, { ...params, sort_by: 'popularity.desc' }, 5);
      return dedupeCards([...known, ...recent]).map(({ tmdbId }) => ({ tmdbId, mediaType }));
    });
  }
}

// curated rows (7d) — filas editoriales inspiradas en plataformas de streaming:
// temas amplios, reconocibles y con suficiente validación social para que sean
// útiles como recomendación general, no solo como clasificación por género.
addPool('curated:drama', 'movie', TTL_7D, async () =>
  refine(await discoverPages('movie', {
    with_genres: 18,
    sort_by: 'popularity.desc',
    'vote_average.gte': 6.6,
    'vote_count.gte': CURATED_VOTES.drama.movie,
  }, 4), 'movie', CURATED_VOTES.drama.movie)
);
addPool('curated:drama', 'tv', TTL_7D, async () =>
  refine(await discoverPages('tv', discoverParams('tv', {
    with_genres: 18,
    sort_by: 'popularity.desc',
    'vote_average.gte': 6.8,
    'vote_count.gte': CURATED_VOTES.drama.tv,
  }), 4), 'tv', CURATED_VOTES.drama.tv)
);

addPool('curated:action_adventure', 'movie', TTL_7D, async () =>
  refine(dedupeCards([
    ...(await discoverPages('movie', {
      with_genres: 28,
      sort_by: 'popularity.desc',
      'vote_average.gte': 6.4,
      'vote_count.gte': CURATED_VOTES.actionAdventure.movie,
    }, 3)),
    ...(await discoverPages('movie', {
      with_genres: 12,
      sort_by: 'popularity.desc',
      'vote_average.gte': 6.4,
      'vote_count.gte': CURATED_VOTES.actionAdventure.movie,
    }, 3)),
  ]), 'movie', CURATED_VOTES.actionAdventure.movie)
);
addPool('curated:action_adventure', 'tv', TTL_7D, async () =>
  refine(await discoverPages('tv', discoverParams('tv', {
    with_genres: 10759,
    sort_by: 'popularity.desc',
    'vote_average.gte': 6.7,
    'vote_count.gte': CURATED_VOTES.actionAdventure.tv,
  }), 6), 'tv', CURATED_VOTES.actionAdventure.tv)
);

addPool('curated:nostalgia_millennial', 'movie', TTL_30D, async () =>
  refine(await discoverPages('movie', {
    'primary_release_date.gte': '1995-01-01',
    'primary_release_date.lte': '2012-12-31',
    sort_by: 'popularity.desc',
    'vote_average.gte': 6.6,
    'vote_count.gte': CURATED_VOTES.nostalgia.movie,
  }, 5), 'movie', CURATED_VOTES.nostalgia.movie)
);
addPool('curated:nostalgia_millennial', 'tv', TTL_30D, async () =>
  refine(await discoverPages('tv', discoverParams('tv', {
    'first_air_date.gte': '1995-01-01',
    'first_air_date.lte': '2012-12-31',
    sort_by: 'popularity.desc',
    'vote_average.gte': 6.8,
    'vote_count.gte': CURATED_VOTES.nostalgia.tv,
  }), 5), 'tv', CURATED_VOTES.nostalgia.tv)
);

// genre pools (7d) — por género en MOVIE_GENRES y TV_GENRES.
// Pool más profundo (4 págs): tras limitar el contenido asiático (p. ej. el
// género Animación es mayoritariamente anime) necesitamos margen para >= 15.
for (const { id } of MOVIE_GENRES) {
  const poolKey = `genre:${id}`;
  addPool(poolKey, 'movie', TTL_7D, async () =>
    refine(await discoverPages('movie', {
      with_genres: id,
      sort_by: 'popularity.desc',
      'vote_count.gte': GENRE_VOTES.movie,
    }, 8), 'movie', GENRE_VOTES.movie)
  );
}
for (const { id } of TV_GENRES) {
  const poolKey = `genre:${id}`;
  addPool(poolKey, 'tv', TTL_7D, async () =>
    refine(await discoverPages('tv', discoverParams('tv', {
      with_genres: id,
      sort_by: 'popularity.desc',
      'vote_count.gte': GENRE_VOTES.tv,
    }), 8), 'tv', GENRE_VOTES.tv)
  );
}

// decade pools (30d) — 1980, 1990, 2000, 2010, 2020 × movie + tv
const DECADES = [1980, 1990, 2000, 2010, 2020];
for (const year of DECADES) {
  const poolKey = `decade:${year}`;
  const dateGte = `${year}-01-01`;
  const dateLte = `${year + 9}-12-31`;

  // Pool profundo (5 págs): las décadas recientes (2010/2020) se solapan mucho
  // con tendencias/populares/géneros, así que necesitan títulos suficientes para
  // que tras la deduplicación conserven >= 15 elementos.
  addPool(poolKey, 'movie', TTL_30D, async () =>
    refine(await discoverPages('movie', {
      'primary_release_date.gte': dateGte,
      'primary_release_date.lte': dateLte,
      sort_by: 'popularity.desc',
      'vote_count.gte': DECADE_VOTES.movie,
    }, 8), 'movie', DECADE_VOTES.movie)
  );

  addPool(poolKey, 'tv', TTL_30D, async () =>
    refine(await discoverPages('tv', discoverParams('tv', {
      'first_air_date.gte': dateGte,
      'first_air_date.lte': dateLte,
      sort_by: 'popularity.desc',
      'vote_count.gte': DECADE_VOTES.tv,
    }), 8), 'tv', DECADE_VOTES.tv)
  );
}

// ─── getPool ──────────────────────────────────────────────────────────────────
// Reconstrucciones en curso por pool: si varias peticiones (o el precalentado y
// un usuario) piden el MISMO pool frío a la vez, solo se reconstruye una vez y el
// resto espera esa promesa. Evita trabajo duplicado y ráfagas a TMDB.
const inFlightBuilds = new Map(); // defKey -> Promise<items>

// Caché en MEMORIA de los items de cada pool. Los pools son grandes (jsonb de
// decenas de KB) y cambian como mucho cada 12h-30d, pero se leían de Postgres en
// CADA request (20-40 lecturas por carga de dashboard) → muchísimo egress. Con
// una TTL corta en RAM servimos casi todo sin tocar la BD. Se invalida sola al
// caducar y se refresca al reconstruir el pool.
const POOL_MEM_TTL_MS = Number(
  process.env.DASHBOARD_POOL_MEM_TTL_MS ?? 5 * 60 * 1000,
);
const poolMemCache = new Map(); // defKey -> { items, dbExpiresAt: Date, memExpiresAt: number }

function poolMemGet(defKey) {
  const entry = poolMemCache.get(defKey);
  if (!entry) return null;
  const now = Date.now();
  // Inválido si venció la TTL de memoria o si el pool de BD ya caducó.
  if (entry.memExpiresAt <= now || entry.dbExpiresAt.getTime() <= now) {
    poolMemCache.delete(defKey);
    return null;
  }
  return entry.items;
}

function poolMemSet(defKey, items, dbExpiresAt) {
  poolMemCache.set(defKey, {
    items,
    dbExpiresAt,
    memExpiresAt: Date.now() + POOL_MEM_TTL_MS,
  });
}

export async function getPool(poolKey, mediaType) {
  const defKey = `${poolKey}:${mediaType}`;
  const def = POOL_DEFS.get(defKey);
  if (!def) return [];
  const storageKey = poolStorageKey(def);

  // 1) Caché en memoria (sin egress).
  const cached = poolMemGet(defKey);
  if (cached) return cached;

  // 2) Leer de la BD SOLO las columnas necesarias (no todo el row).
  const [row] = await db
    .select({ items: dashboardPools.items, expiresAt: dashboardPools.expiresAt })
    .from(dashboardPools)
    .where(and(eq(dashboardPools.poolKey, storageKey), eq(dashboardPools.mediaType, mediaType)))
    .limit(1);

  // Return cached if still fresh
  if (row && row.expiresAt > new Date()) {
    // These cards already passed the section-specific rules at build time.
    // Reapplying a generic vote floor here changed warm vs cold responses.
    const items = row.items;
    poolMemSet(defKey, items, row.expiresAt);
    return items;
  }

  // ¿Ya hay una reconstrucción en curso para este pool? Reutilízala.
  const existing = inFlightBuilds.get(defKey);
  if (existing) return existing;

  const build = (async () => {
    try {
      const items = await def.build();
      if (!items.length) throw new Error('Empty dashboard pool');
      const builtAt = new Date();
      const expiresAt = new Date(Date.now() + def.ttlMs);

      await db
        .insert(dashboardPools)
        .values({ poolKey: storageKey, mediaType, items, builtAt, expiresAt })
        .onConflictDoUpdate({
          target: [dashboardPools.poolKey, dashboardPools.mediaType],
          set: { items, builtAt, expiresAt },
        });

      poolMemSet(defKey, items, expiresAt); // cachea lo recién construido
      return items;
    } catch {
      // On error return stale data if available, else []
      return row ? row.items : [];
    } finally {
      inFlightBuilds.delete(defKey);
    }
  })();

  inFlightBuilds.set(defKey, build);
  return build;
}

// ─── refreshAllPools ──────────────────────────────────────────────────────────
export async function refreshAllPools() {
  let built = 0;

  // Solo necesitamos las claves y la caducidad para saber qué reconstruir; NO
  // traemos la columna `items` (jsonb grande) de todas las filas.
  const rows = await db
    .select({
      poolKey: dashboardPools.poolKey,
      mediaType: dashboardPools.mediaType,
      expiresAt: dashboardPools.expiresAt,
    })
    .from(dashboardPools);
  const rowMap = new Map();
  for (const row of rows) rowMap.set(`${row.poolKey}|${row.mediaType}`, row);

  const now = new Date();
  const stale = [];
  for (const def of POOL_DEFS.values()) {
    const row = rowMap.get(`${poolStorageKey(def)}|${def.mediaType}`);
    if (!row || row.expiresAt <= now) stale.push(def);
  }

  // Reconstruimos en lotes paralelos (concurrencia acotada) para calentar rápido
  // sin saturar TMDB.
  const BATCH = 4;
  for (let i = 0; i < stale.length; i += BATCH) {
    const batch = stale.slice(i, i + BATCH);
    await Promise.all(batch.map((def) => getPool(def.poolKey, def.mediaType).catch(() => [])));
    built += batch.length;
  }

  return { built };
}
