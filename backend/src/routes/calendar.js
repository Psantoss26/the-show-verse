// src/routes/calendar.js
// GET /v1/calendar/episodes — próximos episodios de series para el "Calendario"
// del home. Auth OPCIONAL (como /v1/dashboard): anónimo devuelve la base de series
// populares; autenticado prioriza las series del usuario (en progreso, favoritos y
// pendientes) leídas de la BBDD propia. NUNCA consulta Trakt.

import { db } from '../db/client.js';
import { favorites, watchlist, watchHistory } from '../db/schema.js';
import { and, eq, desc } from 'drizzle-orm';
import {
  getPool,
  getCalendarShowDetails,
  buildUpcomingEpisodeEntries,
  mapLimit,
  getShowEpisodeSource,
  showEpisodesInRange,
} from '../dashboard/pools.js';
import { loadLibrary, libraryBasisHash } from '../dashboard/library.js';
import { getUserRecommendations } from '../dashboard/recommendations.js';
import { wantsEnglish } from '../lib/localizeTitles.js';
import { parseCalendarRange, parseCalendarRanges } from '../dashboard/calendarRange.js';

const MAX_ITEMS = 30;
// Series "en progreso" a considerar: las más recientes del historial. Evita
// enriquecer cientos de series con detalles de TMDB por petición.
const MAX_IN_PROGRESS = 60;
// Series recomendadas (fuera de la base popular) a enriquecer con TMDB por
// petición: acota el coste de llamadas al detalle de próximos episodios.
const MAX_RECOMMENDED_ENRICH = 24;
// Tope de series del usuario a enriquecer en fresco por petición (ordenadas por
// prioridad de fuente). Cubre bibliotecas grandes sin disparar el coste a TMDB.
const MAX_USER_ENRICH = 150;

// Orden canónico de prioridad de las fuentes (para el badge del cliente).
// "recommended" va tras las del usuario: relleno personalizado por delante de
// lo meramente popular.
const SOURCE_ORDER = ['in_progress', 'favorite', 'watchlist', 'recommended'];
function orderSources(set) {
  if (!set) return [];
  return SOURCE_ORDER.filter((source) => set.has(source));
}

// Rango de una serie del usuario por su mejor fuente (in_progress < favorite <
// watchlist), para priorizar el enriquecido cuando la biblioteca es grande.
function sourceRank(set) {
  for (let i = 0; i < SOURCE_ORDER.length; i += 1) {
    if (set?.has(SOURCE_ORDER[i])) return i;
  }
  return SOURCE_ORDER.length;
}

const byAirDate = (a, b) =>
  (a?.episode?.airDate || '').localeCompare(b?.episode?.airDate || '');

function airMs(entry) {
  const t = Date.parse(entry?.episode?.airDate || '');
  return Number.isFinite(t) ? t : Infinity;
}

// UNA entrada por SERIE (no por episodio). Antes se deduplicaba por id de
// episodio, así que una diaria como "El Señor de los Cielos" aparecía tantas
// veces como episodios tuviera en el rango. Ahora cada serie sale una sola vez,
// representada por su episodio de fecha MÁS PRÓXIMA: el próximo por estrenar
// (airDate ≥ ahora, el más cercano) o, si no hay ninguno futuro en el rango, el
// más reciente ya emitido. Entre entradas de la misma serie de distinta fuente
// (raro), gana la de mejor prioridad (`_prio` menor). Como cada serie ocupa un
// único hueco, además caben MÁS series distintas dentro de MAX_ITEMS.
function dedupeByShowNearest(list, nowMs) {
  const byShow = new Map();
  const better = (a, b) => {
    const pa = a?._prio ?? 99;
    const pb = b?._prio ?? 99;
    if (pa !== pb) return pa < pb; // mejor prioridad (menor) primero
    const ta = airMs(a);
    const tb = airMs(b);
    const aFut = ta >= nowMs;
    const bFut = tb >= nowMs;
    if (aFut !== bFut) return aFut; // un futuro gana a un pasado
    if (aFut) return ta < tb; // dos futuros → el más cercano
    return ta > tb; // dos pasados → el más reciente
  };
  for (const entry of list) {
    const showId = Number(entry?.show?.tmdbId);
    if (!Number.isFinite(showId)) continue;
    const cur = byShow.get(showId);
    if (!cur || better(entry, cur)) byShow.set(showId, entry);
  }
  return [...byShow.values()];
}

// Series TV del usuario (BBDD) → Map<tmdbId, Set<source>>.
async function loadUserShowSources(userId) {
  const sourcesByShow = new Map();
  const add = (tmdbId, source) => {
    const id = Number(tmdbId);
    if (!Number.isFinite(id)) return;
    if (!sourcesByShow.has(id)) sourcesByShow.set(id, new Set());
    sourcesByShow.get(id).add(source);
  };

  const [favRows, wlRows, histRows] = await Promise.all([
    db
      .select({ tmdbId: favorites.tmdbId })
      .from(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.mediaType, 'tv'))),
    db
      .select({ tmdbId: watchlist.tmdbId })
      .from(watchlist)
      .where(and(eq(watchlist.userId, userId), eq(watchlist.mediaType, 'tv'))),
    db
      .select({ tmdbId: watchHistory.tmdbId, watchedAt: watchHistory.watchedAt })
      .from(watchHistory)
      .where(and(eq(watchHistory.userId, userId), eq(watchHistory.mediaType, 'tv')))
      .orderBy(desc(watchHistory.watchedAt))
      .limit(400),
  ]);

  for (const row of favRows) add(row.tmdbId, 'favorite');
  for (const row of wlRows) add(row.tmdbId, 'watchlist');

  // "En progreso": series distintas del historial, las más recientes primero.
  const seenHistory = new Set();
  for (const row of histRows) {
    const id = Number(row.tmdbId);
    if (!Number.isFinite(id) || seenHistory.has(id)) continue;
    seenHistory.add(id);
    if (seenHistory.size > MAX_IN_PROGRESS) break;
    add(id, 'in_progress');
  }

  return sourcesByShow;
}

// Episodios de cada rango pedido. Las series se leen UNA vez (ficha + temporada
// de su próximo episodio) y luego se filtran por rango: el resultado de cada
// rango es el mismo que pedirlo solo, pero sin repetir las lecturas por rango.
//  - Anónimo: series de la base popular (pool cacheado).
//  - Autenticado: las series del usuario, priorizadas por fuente.
export async function buildRangeItems(userId, ranges, { language, pool, episodeSource }) {
  let showIds;
  let sourcesFor = () => [];
  let concurrency;
  if (!userId) {
    const base = await pool('calendar_episodes_v3', 'tv').catch(() => []);
    showIds = [
      ...new Set(base.map((e) => Number(e?.show?.tmdbId)).filter(Boolean)),
    ].slice(0, 80);
    concurrency = 6;
  } else {
    const sourcesByShow = await loadUserShowSources(userId);
    showIds = [...sourcesByShow.entries()]
      .sort(([, a], [, b]) => sourceRank(a) - sourceRank(b))
      .map(([id]) => id)
      .slice(0, MAX_USER_ENRICH);
    sourcesFor = (id) => orderSources(sourcesByShow.get(id));
    concurrency = 8;
  }

  const shows = await mapLimit(showIds, concurrency, (id) => episodeSource(id, { language }));

  return ranges.map(({ startMs, endMs }) =>
    dedupeByShowNearest(
      shows.flatMap((source, index) => {
        const eps = showEpisodesInRange(source, { startMs, endMs });
        if (!userId) return eps;
        const src = sourcesFor(showIds[index]);
        return eps.map((e) => ({ ...e, sources: src }));
      }),
      startMs,
    )
      .sort(byAirDate)
      .slice(0, MAX_ITEMS),
  );
}

// Las mismas entradas con la serie y el episodio en inglés. La base popular está
// en es-ES y es compartida: se traduce sobre copias. Lo que no se pueda leer se
// queda como estaba.
async function itemsInEnglish(items, showDetails) {
  return mapLimit(items, 8, async (item) => {
    const details = await showDetails(item.show.tmdbId, { language: 'en-US' });
    if (!details) return item;
    const episode = details.upcomingEpisodes?.find((e) =>
      Number(e.season_number) === item.episode.season
      && Number(e.episode_number) === item.episode.number);
    return {
      ...item,
      show: { ...item.show, title: details.title || item.show.title },
      episode: { ...item.episode, title: episode?.name || item.episode.title },
    };
  });
}

export default async function calendarRoutes(fastify, options = {}) {
  const {
    getPool: pool = getPool,
    getShowEpisodeSource: episodeSource = getShowEpisodeSource,
    getCalendarShowDetails: showDetails = getCalendarShowDetails,
  } = options.sources || {};

  // GET /v1/calendar/episodes
  fastify.get('/episodes', async (req, reply) => {
    const userId = req.user?.id || null;
    const english = wantsEnglish(req);
    const language = english ? 'en-US' : 'es-ES';
    const rangeOptions = { language, pool, episodeSource };
    // Misma URL en los dos idiomas: solo el español anónimo es de caché pública.
    const cacheControl = userId || english ? 'private, no-store' : 'public, max-age=300';

    // Varios rangos (`ranges=AAAA-MM-DD:días,…`): la ventana del Calendario
    // dedicado en una sola petición. Responde `{ ranges: [{ start, days,
    // items }] }`, cada rango como si se hubiera pedido solo.
    if (req.query?.ranges != null) {
      const ranges = parseCalendarRanges(req.query.ranges);
      try {
        const lists = await buildRangeItems(userId, ranges, rangeOptions);
        reply.header('Cache-Control', cacheControl);
        return {
          ranges: ranges.map((range, index) => ({
            start: range.startDate,
            days: range.days,
            items: lists[index],
          })),
        };
      } catch (err) {
        req.log?.warn?.({ err }, 'calendar episodes ranges failed');
        return {
          ranges: ranges.map((range) => ({ start: range.startDate, days: range.days, items: [] })),
        };
      }
    }

    // Rango explícito (`start`/`days`): usado por el Calendario dedicado para
    // navegar semanas/meses. Devuelve pronto, sin caer en la lógica de pool
    // fijo (45 días) usada por el carrusel del home cuando no hay parámetros.
    const hasRange = req.query?.start != null || req.query?.days != null;
    if (hasRange) {
      try {
        const range = parseCalendarRange({
          start: req.query.start,
          days: req.query.days,
        });
        const [items] = await buildRangeItems(userId, [range], rangeOptions);
        reply.header('Cache-Control', cacheControl);
        return { items };
      } catch (err) {
        req.log?.warn?.({ err }, 'calendar episodes range failed');
        return { items: [] };
      }
    }

    try {
      const base = await pool('calendar_episodes_v3', 'tv').catch(() => []);

      if (!userId) {
        reply.header('Cache-Control', cacheControl);
        // La base es un pool compartido/cacheado: se copian las entradas y se
        // normaliza `sources` a [] (el anónimo no tiene fuentes de usuario). Se
        // deduplica por SERIE (una entrada por serie) antes de acotar, para que
        // no salga la misma serie varias veces.
        const items = dedupeByShowNearest(
          base.map((e) => ({ ...e, sources: [] })),
          Date.now(),
        )
          .sort(byAirDate)
          .slice(0, MAX_ITEMS);
        return { items: english ? await itemsInEnglish(items, showDetails) : items };
      }

      // Biblioteca del usuario (una sola carga) para fuentes + recomendaciones.
      const [sourcesByShow, lib] = await Promise.all([
        loadUserShowSources(userId),
        loadLibrary(userId),
      ]);

      // Recomendaciones de series (personalizadas), ordenadas por score. Se usan
      // como relleno tras las series del usuario y por delante de las populares.
      // Degradación elegante: si fallan, seguimos solo con la base.
      let recommendedIds = [];
      try {
        const recs = await getUserRecommendations(userId, 'tv', {
          lib,
          basisHash: libraryBasisHash(lib),
        });
        recommendedIds = (recs || [])
          .map((c) => Number(c?.tmdbId))
          .filter((id) => Number.isFinite(id) && !sourcesByShow.has(id));
      } catch (e) {
        req.log?.warn?.({ e }, 'calendar recommendations failed');
      }
      const recommendedSet = new Set(recommendedIds);

      // TODAS las series del usuario se enriquecen SIEMPRE en fresco (varios
      // episodios por serie), SIN depender del pool base cacheado —que puede
      // traer datos antiguos de 1 solo episodio para una serie popular como
      // "La casa del dragón"—. Se ordenan por prioridad de fuente y se acotan.
      const userIds = [...sourcesByShow.entries()]
        .sort(([, a], [, b]) => sourceRank(a) - sourceRank(b))
        .map(([id]) => id)
        .slice(0, MAX_USER_ENRICH);
      const userEntries = (
        await mapLimit(userIds, 8, async (tmdbId) => {
          const details = await showDetails(tmdbId, { language });
          return buildUpcomingEpisodeEntries(
            details,
            { tmdbId },
            orderSources(sourcesByShow.get(tmdbId)),
          );
        })
      ).flat();

      // La base (pool popular cacheado) se usa SOLO para relleno: se excluyen las
      // series del usuario (ya cubiertas en fresco) y se separan recomendadas y
      // populares, con COPIAS (nunca se muta el pool compartido).
      const userIdSet = new Set(userIds);
      const recommendedBaseEntries = [];
      const popularBaseEntries = [];
      for (const entry of base) {
        const id = Number(entry?.show?.tmdbId);
        if (userIdSet.has(id)) continue;
        if (recommendedSet.has(id)) {
          recommendedBaseEntries.push({ ...entry, sources: ['recommended'] });
        } else {
          popularBaseEntries.push({ ...entry, sources: [] });
        }
      }

      // Series recomendadas que NO están en la base: se enriquecen (con tope).
      const recBaseIds = new Set(
        recommendedBaseEntries.map((entry) => Number(entry?.show?.tmdbId)),
      );
      const recOnlyIds = recommendedIds
        .filter((id) => !recBaseIds.has(id))
        .slice(0, MAX_RECOMMENDED_ENRICH);
      const recOnlyEntries = (
        await mapLimit(recOnlyIds, 8, async (tmdbId) => {
          const details = await showDetails(tmdbId, { language });
          return buildUpcomingEpisodeEntries(details, { tmdbId }, ['recommended']);
        })
      ).flat();

      // Prioridad de INCLUSIÓN (para el corte a MAX_ITEMS): 0 = tus series
      // (progreso/favoritos/pendientes), 1 = recomendadas, 2 = populares.
      const withPriority = (entries, prio) =>
        entries.map((e) => ({ ...e, _prio: prio }));
      const candidates = dedupeByShowNearest(
        [
          ...withPriority(userEntries, 0),
          ...withPriority([...recOnlyEntries, ...recommendedBaseEntries], 1),
          ...withPriority(popularBaseEntries, 2),
        ],
        Date.now(),
      );

      // Se eligen por prioridad (tus series entran primero si hay más candidatos
      // que el límite) y luego se muestran en ORDEN CRONOLÓGICO GLOBAL por fecha.
      const items = candidates
        .sort((a, b) => a._prio - b._prio || byAirDate(a, b))
        .slice(0, MAX_ITEMS)
        .sort(byAirDate);
      // Se quita el campo interno de prioridad antes de responder (son copias).
      for (const entry of items) delete entry._prio;

      reply.header('Cache-Control', 'private, no-store');
      return { items: english ? await itemsInEnglish(items, showDetails) : items };
    } catch (err) {
      req.log?.warn?.({ err }, 'calendar episodes failed');
      return { items: [] };
    }
  });
}
