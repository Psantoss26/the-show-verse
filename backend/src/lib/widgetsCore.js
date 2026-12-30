// Datos de los widgets de Android a partir de lo que ya hay en la base de datos.
// Módulo puro: las lecturas están en routes/widgets.js.

import { createHash } from 'node:crypto';

import { BULK_GROUP_MIN } from './yearInReviewCore.js';

const DAY_MS = 86_400_000;
const DEFAULT_TIME_ZONE = 'Europe/Madrid';
// Semanas completas del calendario de «Tu ritmo», más la que está en curso.
const RHYTHM_FULL_WEEKS = 16;

const isTimeZone = (value) => {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** La primera zona horaria válida de las que se pasan; si no hay, Madrid. */
export function safeTimeZone(...candidates) {
  return candidates.find(isTimeZone) || DEFAULT_TIME_ZONE;
}

/** Día ('AAAA-MM-DD') de una fecha en una zona. */
export function dayInZone(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

export function addDays(day, amount) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * DAY_MS).toISOString().slice(0, 10);
}

/** Ficha de TMDb guardada de un título (null si no la hay). */
export function metadataOf(metadataByKey, { mediaType, tmdbId }) {
  return metadataByKey.get(`tmdb:${mediaType === 'movie' ? 'movie' : 'tv'}:${tmdbId}`) || null;
}

/** Sin lo marcado o importado en bloque (varias filas con el mismo instante). */
export function withoutBulkRows(rows) {
  const byInstant = new Map();
  for (const { watchedAt } of rows) {
    const at = watchedAt.getTime();
    byInstant.set(at, (byInstant.get(at) || 0) + 1);
  }
  return rows.filter(({ watchedAt }) => byInstant.get(watchedAt.getTime()) < BULK_GROUP_MIN);
}

export function buildContinueWatching(rows, metadataByKey) {
  return rows.map((row) => {
    const metadata = metadataOf(metadataByKey, row);
    const left = row.runtimeSeconds - row.positionSeconds;
    return {
      mediaType: row.mediaType,
      tmdbId: row.tmdbId,
      title: row.title || metadata?.title || metadata?.name || null,
      season: row.season || null,
      episode: row.episode || null,
      percent: Math.round(Math.min(Math.max(row.percent || 0, 0), 1) * 100),
      minutesLeft: row.runtimeSeconds > 0 && left > 0 ? Math.ceil(left / 60) : null,
      posterPath: row.posterPath || metadata?.poster_path || null,
      backdropPath: metadata?.backdrop_path || null,
    };
  });
}

/** Series a medias (de buildShowProgressItems) con su episodio siguiente. */
export function buildUpNext(shows) {
  return shows
    .filter((show) => show.runActive && show.nextEpisode)
    .map((show) => ({
      mediaType: 'tv',
      tmdbId: show.tmdbId,
      title: show.title,
      season: show.nextEpisode.season,
      episode: show.nextEpisode.number,
      remaining: Math.max(show.aired - show.completed, 0),
      percent: show.pct,
      posterPath: show.poster_path || null,
    }));
}

/** El estreno de temporada más cercano o, si no hay, el episodio más cercano. */
export function pickCountdown(items, today) {
  const ahead = items
    .filter((item) => item.airDate >= today)
    .sort((a, b) => a.airDate.localeCompare(b.airDate));
  return ahead.find((item) => item.episode === 1) || ahead[0] || null;
}

/** Orden al azar pero fijo para una misma semilla, venga como venga la lista. */
export function dailyOrder(rows, seed) {
  const rank = (row) => createHash('sha256').update(`${seed}:${row.mediaType}:${row.tmdbId}`).digest('hex');
  return rows
    .map((row) => [rank(row), row])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, row]) => row);
}

/** Visionados por día desde el lunes de hace 16 semanas y minutos del mes. */
export function buildRhythm({ today, byDay, streaks }) {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const total = RHYTHM_FULL_WEEKS * 7 + weekday + 1;
  const startDate = addDays(today, 1 - total);
  const days = Array.from({ length: total }, (_, i) => byDay.get(addDays(startDate, i))?.count || 0);
  let monthMinutes = 0;
  for (const [day, { minutes }] of byDay) {
    if (day.slice(0, 7) === today.slice(0, 7) && day <= today) monthMinutes += minutes;
  }
  return {
    startDate,
    days,
    monthMinutes,
    streak: streaks?.current || 0,
    longest: streaks?.longest || 0,
  };
}

/** Lo mejor puntuado de lo que se vio este mismo día otro año. */
export function pickOnThisDay(rows, ratings, today) {
  const ratingOf = (row) => ratings.get(`${row.mediaType}:${row.tmdbId}`) ?? null;
  const [best] = rows
    .filter((row) => row.day.slice(5) === today.slice(5) && row.day < today)
    .sort((a, b) => (ratingOf(b) || 0) - (ratingOf(a) || 0) || b.day.localeCompare(a.day));
  if (!best) return null;
  return {
    ...best,
    yearsAgo: Number(today.slice(0, 4)) - Number(best.day.slice(0, 4)),
    rating: ratingOf(best),
  };
}
