// src/lib/letterboxdRepair.js
// Corrección de lo que importaciones anteriores de Letterboxd guardaron en otra
// película (o sin portada): el front manda en cada elemento `replaces`, los ids que el
// emparejador antiguo habría elegido en su lugar (src/lib/letterboxd/resolve.js).
//
// Esa ficha equivocada también puede estar ahí porque el usuario la añadió. Se
// distingue por la fecha: la importación guarda la de Letterboxd (el día a las
// 12:00 UTC exactas), así que solo se mueve la fila cuya fecha es la misma.
//
// Hay fichas equivocadas que la búsqueda de TMDb de hoy ya no devuelve y que
// nadie puede señalar en `replaces`: findLetterboxdMismatches las encuentra en
// lo que el usuario tiene guardado.

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { favorites, titleComments, userRatings, watchHistory, watchlist } from '../db/schema.js';
import { defaultFetchJson } from './letterboxdTmdb.js';

const MAX_REPLACES = 10;
// Una ficha con menos votos que estos está casi vacía: con la misma fecha y el
// mismo título que la buena, no es una película que alguien haya visto aparte.
const FEW_VOTES = 25;
const DETAILS_CONCURRENCY = 8;

const typeOf = (item) => (item?.mediaType === 'tv' ? 'tv' : 'movie');
const titleKey = (item) => `${typeOf(item)}:${item.tmdbId}`;

/** Elementos que corrigen algo: { item, wrongIds, date } (puro). */
export function letterboxdRepairs(items, dateField) {
  const repairs = [];
  for (const item of Array.isArray(items) ? items : []) {
    const tmdbId = Number(item?.tmdbId);
    const date = item?.[dateField] ? new Date(item[dateField]) : null;
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) continue;
    if (!date || Number.isNaN(date.getTime()) || !Array.isArray(item.replaces)) continue;
    const wrongIds = [...new Set(item.replaces.map(Number))]
      // `replaces` son películas: el mismo número en una serie es otro título.
      .filter((id) => Number.isInteger(id) && id > 0 && (typeOf(item) === 'tv' || id !== tmdbId))
      .slice(0, MAX_REPLACES);
    if (wrongIds.length) repairs.push({ item: { ...item, tmdbId, mediaType: typeOf(item) }, wrongIds, date });
  }
  return repairs;
}

/** Palabras del título, como en las claves `título|año` del front (normalizeText). */
const normalizeTitle = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[×✕⨯╳]/g, 'x')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** "paprika|2006" → { key, title: 'paprika', year: 2006 }. */
function parseFilm(key) {
  const [title = '', year = ''] = String(key || '').split('|');
  return { key: String(key || ''), title, year: Number(year) || null };
}

const containsTitle = (title, part) => ` ${title} `.includes(` ${part} `);

/** Ficha de una película en TMDb: null si ya no existe, undefined si no se pudo saber. */
function tmdbMovie(tmdbId) {
  const apiKey = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!apiKey) return undefined;
  return defaultFetchJson(`https://api.themoviedb.org/3/movie/${tmdbId}?${new URLSearchParams({ api_key: apiKey })}`);
}

/** ¿Lo guardado en esa ficha (`saved`) es en realidad `film`? */
function isMismatch(film, title, saved, rivals) {
  const titles = [title, normalizeTitle(saved?.title), normalizeTitle(saved?.original_title)].filter(Boolean);
  if (!titles.some((name) => containsTitle(name, film.title))) return false;
  const year = Number(String(saved?.release_date || '').slice(0, 4)) || null;
  if (saved) {
    if (Number(saved.vote_count || 0) >= FEW_VOTES) return false;
    if (!year || !film.year || Math.abs(year - film.year) > 1) return false;
  }
  // Otra película de su cuenta de Letterboxd que puede ser esta misma ficha.
  return !rivals.some((rival) =>
    rival.key !== film.key && titles.includes(rival.title) &&
    (!year || !rival.year || Math.abs(year - rival.year) <= 1));
}

/**
 * Añade a `replaces` las fichas casi vacías (o ya borradas de TMDb) en las que
 * una importación antigua guardó una película de la tanda: misma fecha, título
 * que contiene el suyo y año igual o contiguo.
 * @param rivals   claves `título|año` de las demás películas de la cuenta de
 *                 Letterboxd con título parecido: lo suyo no se toca.
 * @param details  (tmdbId) → ficha, null (no existe) o undefined (sin respuesta).
 * @returns {Promise<{ parts, unconfirmed: string[] }>} `unconfirmed`: películas
 *          que no se pudieron comprobar, para volver a enviarlas.
 */
export async function findLetterboxdMismatches(db, userId, parts, { rivals = [], details = tmdbMovie } = {}) {
  const all = Object.values(parts).flat();
  const wanted = new Set(all.filter((item) => typeOf(item) === 'movie').map((item) => Number(item?.tmdbId)));
  const others = [...new Set([...rivals, ...all.map((item) => item?.film).filter(Boolean)])].map(parseFilm);

  const candidates = [];
  for (const { table, dateColumn, items, dateField, extra = [] } of [
    {
      table: watchHistory, dateColumn: watchHistory.watchedAt, items: parts.history, dateField: 'watchedAt',
      extra: [isNull(watchHistory.source), isNull(watchHistory.detectionId)],
    },
    { table: userRatings, dateColumn: userRatings.ratedAt, items: parts.ratings, dateField: 'ratedAt' },
    { table: favorites, dateColumn: favorites.addedAt, items: parts.likes, dateField: 'addedAt' },
    { table: watchlist, dateColumn: watchlist.addedAt, items: parts.queue, dateField: 'addedAt' },
  ]) {
    const byDate = new Map();
    for (const item of items || []) {
      const film = parseFilm(item?.film);
      const time = item?.[dateField] ? new Date(item[dateField]).getTime() : NaN;
      if (!film.title || Number.isNaN(time)) continue;
      if (!byDate.has(time)) byDate.set(time, new Map());
      byDate.get(time).set(film.key, film);
    }
    if (!byDate.size) continue;
    const rows = await db
      .select({ tmdbId: table.tmdbId, title: table.title, date: dateColumn })
      .from(table)
      .where(and(
        eq(table.userId, userId),
        eq(table.mediaType, 'movie'),
        inArray(dateColumn, [...byDate.keys()].map((time) => new Date(time))),
        ...extra,
      ));
    for (const row of rows) {
      if (wanted.has(row.tmdbId)) continue;
      const title = normalizeTitle(row.title);
      for (const film of byDate.get(new Date(row.date).getTime())?.values() || []) {
        if (!title || containsTitle(title, film.title)) candidates.push({ film, title, tmdbId: row.tmdbId });
      }
    }
  }

  const pages = new Map();
  const queue = [...new Set(candidates.map((candidate) => candidate.tmdbId))];
  await Promise.all(Array.from({ length: Math.min(DETAILS_CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const tmdbId = queue.shift();
      pages.set(tmdbId, await details(tmdbId));
    }
  }));

  const found = new Map();
  const unconfirmed = new Set();
  for (const { film, title, tmdbId } of candidates) {
    const saved = pages.get(tmdbId);
    if (saved === undefined) unconfirmed.add(film.key);
    else if (isMismatch(film, title, saved, others)) {
      if (!found.has(film.key)) found.set(film.key, new Set());
      found.get(film.key).add(tmdbId);
    }
  }
  if (!found.size) return { parts, unconfirmed: [...unconfirmed] };
  // En todas las listas: las reseñas, por ejemplo, no guardan el título.
  const mark = (item) => {
    const wrong = found.get(item?.film);
    return wrong ? { ...item, replaces: [...wrong, ...(Array.isArray(item.replaces) ? item.replaces : [])] } : item;
  };
  return {
    parts: Object.fromEntries(Object.entries(parts).map(([name, items]) => [name, (items || []).map(mark)])),
    unconfirmed: [...unconfirmed],
  };
}

async function repairTable(tx, { table, dateColumn, items, dateField, userId, extra = [], withArtwork = true, single = true }) {
  const repairs = letterboxdRepairs(items, dateField);
  if (!repairs.length) return 0;
  const mine = [eq(table.userId, userId), ...extra];
  // Las que ya están bien guardadas: la equivocada sobra, no se duplica.
  const targets = [...new Set(repairs.map(({ item }) => item.tmdbId))];
  const present = new Set(
    (await tx
      .select({ tmdbId: table.tmdbId, mediaType: table.mediaType })
      .from(table)
      .where(and(...mine, inArray(table.tmdbId, targets))))
      .map(titleKey),
  );
  let repaired = 0;
  for (const { item, wrongIds, date } of repairs) {
    const rows = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(...mine, eq(table.mediaType, 'movie'), inArray(table.tmdbId, wrongIds), eq(dateColumn, date)));
    for (const { id } of rows) {
      // Una serie entera no es un visionado: del historial, la película
      // equivocada solo se quita (igual que en mapLetterboxdHistoryItem).
      const noPlace = table === watchHistory && item.mediaType === 'tv';
      if (noPlace || (single && present.has(titleKey(item)))) {
        await tx.delete(table).where(eq(table.id, id));
      } else {
        await tx
          .update(table)
          .set({
            tmdbId: item.tmdbId,
            mediaType: item.mediaType,
            ...(withArtwork ? { title: item.title || null, posterPath: item.posterPath || null } : {}),
          })
          .where(eq(table.id, id));
        // Del historial se mueven todos los visionados de la misma película.
        if (table !== watchHistory) present.add(titleKey(item));
      }
      repaired += 1;
    }
  }
  return repaired;
}

/**
 * Portada y título de lo ya guardado con su id: se pone la portada que falta y,
 * en lo que trajo la importación (misma fecha), se cambia la que ya no es la suya.
 */
async function refreshArtwork(tx, { table, dateColumn, items, dateField, userId }) {
  const known = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const tmdbId = Number(item?.tmdbId);
    // El historial de una serie son episodios, con su propia imagen.
    if (!item?.posterPath || !Number.isInteger(tmdbId) || tmdbId <= 0) continue;
    if (table === watchHistory && typeOf(item) === 'tv') continue;
    const key = titleKey({ ...item, tmdbId });
    if (!known.has(key)) known.set(key, { item, tmdbId, dates: new Set() });
    if (item[dateField]) known.get(key).dates.add(new Date(item[dateField]).getTime());
  }
  if (!known.size) return 0;
  const rows = await tx
    .select({
      id: table.id, tmdbId: table.tmdbId, mediaType: table.mediaType, title: table.title,
      posterPath: table.posterPath, date: dateColumn,
    })
    .from(table)
    .where(and(
      eq(table.userId, userId),
      // Las notas de temporadas y episodios llevan el id de su serie.
      inArray(table.mediaType, ['movie', 'tv']),
      inArray(table.tmdbId, [...new Set([...known.values()].map((entry) => entry.tmdbId))]),
    ));
  let refreshed = 0;
  for (const row of rows) {
    const entry = known.get(titleKey(row));
    if (!entry) continue;
    const imported = entry.dates.has(new Date(row.date).getTime());
    if (row.posterPath && !imported) continue;
    const title = (imported && entry.item.title) || row.title || entry.item.title || null;
    if (row.posterPath === entry.item.posterPath && row.title === title) continue;
    await tx.update(table).set({ posterPath: entry.item.posterPath, title }).where(eq(table.id, row.id));
    refreshed += 1;
  }
  return refreshed;
}

/**
 * Mueve a su película lo que la importación guardó en otra y pone al día las
 * portadas. Va antes de importar la tanda, para que lo movido cuente ya como existente.
 * @returns {Promise<number>} filas corregidas.
 */
export function repairLetterboxdMatches(db, userId, { history, ratings, likes, queue, reviews }) {
  return db.transaction(async (tx) => {
    let repaired = 0;
    repaired += await repairTable(tx, {
      table: watchHistory, dateColumn: watchHistory.watchedAt, items: history, dateField: 'watchedAt', userId,
      // Lo que guardó una plataforma de streaming no vino de Letterboxd.
      extra: [isNull(watchHistory.source), isNull(watchHistory.detectionId)],
    });
    repaired += await repairTable(tx, {
      table: userRatings, dateColumn: userRatings.ratedAt, items: ratings, dateField: 'ratedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: favorites, dateColumn: favorites.addedAt, items: likes, dateField: 'addedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: watchlist, dateColumn: watchlist.addedAt, items: queue, dateField: 'addedAt', userId,
    });
    repaired += await repairTable(tx, {
      table: titleComments, dateColumn: titleComments.createdAt, items: reviews, dateField: 'reviewedAt', userId,
      extra: [eq(titleComments.source, 'native')], withArtwork: false, single: false,
    });
    // Un favorito no sigue en pendientes: el trigger de la BD solo salta al
    // añadirlo, no al cambiarlo de película.
    const movedItems = [...letterboxdRepairs(likes, 'addedAt'), ...letterboxdRepairs(queue, 'addedAt')];
    for (const mediaType of ['movie', 'tv']) {
      const moved = movedItems.filter(({ item }) => item.mediaType === mediaType).map(({ item }) => item.tmdbId);
      if (!moved.length) continue;
      await tx.delete(watchlist).where(and(
        eq(watchlist.userId, userId),
        eq(watchlist.mediaType, mediaType),
        inArray(watchlist.tmdbId, tx
          .select({ tmdbId: favorites.tmdbId })
          .from(favorites)
          .where(and(eq(favorites.userId, userId), eq(favorites.mediaType, mediaType), inArray(favorites.tmdbId, moved)))),
      ));
    }
    for (const [table, dateColumn, items, dateField] of [
      [watchHistory, watchHistory.watchedAt, history, 'watchedAt'],
      [userRatings, userRatings.ratedAt, ratings, 'ratedAt'],
      [favorites, favorites.addedAt, likes, 'addedAt'],
      [watchlist, watchlist.addedAt, queue, 'addedAt'],
    ]) {
      repaired += await refreshArtwork(tx, { table, dateColumn, items, dateField, userId });
    }
    return repaired;
  });
}
