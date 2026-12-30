// src/routes/widgets.js
// Widgets de la pantalla de inicio de Android.
//
//   POST   /widgets/token  { deviceId } → { token }   (con sesión)
//   DELETE /widgets/token                             (con el token del widget)
//   GET    /widgets?tz=Europe/Madrid                  (con el token del widget)
//
// El token es de solo lectura y solo sirve aquí. Tiene proveedor propio: con el
// de la sincronización ('netflix') se podría escribir en el historial.

import { and, desc, eq, gte, isNotNull, notExists, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';

import { parseCalendarRange } from '../dashboard/calendarRange.js';
import { getPool, getShowEpisodeSource } from '../dashboard/pools.js';
import { db } from '../db/client.js';
import {
  connectedAccounts, userRatings, users, watchHistory, watchlist, watchProgress,
} from '../db/schema.js';
import { hashToken } from '../lib/jwt.js';
import { ENGLISH_LABELS } from '../lib/localizeLabels.js';
import {
  localizeTitlesHook, titleNamesWithin, varyByLanguage, wantsEnglish,
} from '../lib/localizeTitles.js';
import {
  addDays, buildContinueWatching, buildRhythm, buildUpNext, dailyOrder, dayInZone,
  metadataOf, pickCountdown, pickOnThisDay, safeTimeZone, withoutBulkRows,
} from '../lib/widgetsCore.js';
import { resolveWidgetArt } from '../lib/widgetArt.js';
import { watchLocalParts } from '../lib/yearInReviewCore.js';
import { getLevelState } from '../level/store.js';
import { buildRangeItems as calendarRangeItems } from './calendar.js';
import { withoutShowLevelDuplicates } from './progress.js';
import {
  buildShowProgressItems, fallbackRuntimeMins, getProfileMetadataMap, readCachedRuntimeMins,
} from './stats.js';

const PROVIDER = 'android-widgets';
const MAX_ITEMS = 6;
const CALENDAR_DAYS = 62;
const HISTORY_LIMIT = 5000;
// Algo más que las 17 semanas de «Tu ritmo», por el cambio de zona horaria.
const RHYTHM_LOOKBACK_DAYS = 122;

// Lo que se espera a TMDb. Lo que no llegue sale en el siguiente refresco.
const ART_TIMEOUT_MS = 2500;

const tokenSchema = z.object({ deviceId: z.string().uuid() });

function bearerToken(req) {
  const auth = req.headers.authorization || '';
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

const ownsToken = (token) => and(
  eq(connectedAccounts.provider, PROVIDER),
  eq(connectedAccounts.accessToken, hashToken(token)),
);

async function userForToken(req) {
  const token = bearerToken(req);
  if (!token) return null;
  const [user] = await db
    .select({ id: users.id, timezone: users.timezone })
    .from(connectedAccounts)
    .innerJoin(users, eq(users.id, connectedAccounts.userId))
    .where(and(ownsToken(token), eq(users.isActive, true)))
    .limit(1);
  return user || null;
}

const watchColumns = {
  tmdbId: watchHistory.tmdbId,
  mediaType: watchHistory.mediaType,
  season: watchHistory.season,
  episode: watchHistory.episode,
  title: watchHistory.title,
  posterPath: watchHistory.posterPath,
  runtimeMins: watchHistory.runtimeMins,
  watchedAt: watchHistory.watchedAt,
};

async function loadContinueWatching(userId) {
  const rows = await db
    .select()
    .from(watchProgress)
    .where(eq(watchProgress.userId, userId))
    .orderBy(desc(watchProgress.updatedAt))
    .limit(50);
  const recent = withoutShowLevelDuplicates(rows).slice(0, MAX_ITEMS);
  return buildContinueWatching(recent, await getProfileMetadataMap(recent));
}

async function loadUpNext(userId) {
  const rows = await db
    .select(watchColumns)
    .from(watchHistory)
    .where(and(
      eq(watchHistory.userId, userId),
      eq(watchHistory.mediaType, 'tv'),
      isNotNull(watchHistory.season),
      isNotNull(watchHistory.episode),
    ))
    .orderBy(desc(watchHistory.watchedAt))
    .limit(HISTORY_LIMIT);
  return buildUpNext(buildShowProgressItems(rows, await getProfileMetadataMap(rows))).slice(0, MAX_ITEMS);
}

async function loadCalendar(userId, { today, language, buildRangeItems }) {
  const range = parseCalendarRange({ start: today, days: CALENDAR_DAYS });
  const [entries] = await buildRangeItems(userId, [range], {
    language, pool: getPool, episodeSource: getShowEpisodeSource,
  });
  return entries.map(({ show, episode }) => ({
    mediaType: 'tv',
    tmdbId: show.tmdbId,
    title: show.title,
    season: episode.season,
    episode: episode.number,
    episodeTitle: episode.title,
    airDate: episode.airDate,
    posterPath: show.posterPath || null,
    backdropPath: show.backdropPath || null,
  }));
}

// Pendientes sin empezar y ya estrenados: los mismos durante todo el día.
async function loadTonight(userId, today) {
  const rows = await db
    .select({
      tmdbId: watchlist.tmdbId,
      mediaType: watchlist.mediaType,
      title: watchlist.title,
      posterPath: watchlist.posterPath,
    })
    .from(watchlist)
    .where(and(
      eq(watchlist.userId, userId),
      notExists(db.select({ one: sql`1` }).from(watchHistory).where(and(
        eq(watchHistory.userId, userId),
        eq(watchHistory.tmdbId, watchlist.tmdbId),
        eq(watchHistory.mediaType, watchlist.mediaType),
      ))),
    ));
  const metadataByKey = await getProfileMetadataMap(rows);
  const released = rows.filter((row) => {
    const metadata = metadataOf(metadataByKey, row);
    const date = metadata?.release_date || metadata?.first_air_date;
    return !date || date <= today;
  });
  return dailyOrder(released, `${userId}:${today}`).slice(0, MAX_ITEMS).map((row) => {
    const metadata = metadataOf(metadataByKey, row);
    return {
      ...row,
      title: row.title || metadata?.title || metadata?.name || null,
      posterPath: row.posterPath || metadata?.poster_path || null,
      backdropPath: metadata?.backdrop_path || null,
      runtimeMins: readCachedRuntimeMins(row.mediaType, metadata),
      voteAverage: metadata?.vote_average || null,
      year: (metadata?.release_date || metadata?.first_air_date || '').slice(0, 4) || null,
    };
  });
}

async function loadRhythm(userId, { today, timeZone, level }) {
  const rows = withoutBulkRows(await db
    .select(watchColumns)
    .from(watchHistory)
    .where(and(
      eq(watchHistory.userId, userId),
      gte(watchHistory.watchedAt, new Date(`${addDays(today, -RHYTHM_LOOKBACK_DAYS)}T00:00:00Z`)),
    )));
  const metadataByKey = await getProfileMetadataMap(rows);
  const byDay = new Map();
  for (const row of rows) {
    const day = watchLocalParts(row.watchedAt, timeZone).dayKey;
    const entry = byDay.get(day) || { count: 0, minutes: 0 };
    entry.count += 1;
    entry.minutes += row.runtimeMins
      || readCachedRuntimeMins(row.mediaType, metadataOf(metadataByKey, row))
      || fallbackRuntimeMins(row.mediaType, Boolean(row.episode));
    byDay.set(day, entry);
  }
  return buildRhythm({ today, byDay, streaks: (await level).streaks });
}

async function loadOnThisDay(userId, { today, timeZone }) {
  // El día se decide en la zona del móvil: se leen también el anterior y el siguiente.
  const nearby = [-1, 0, 1].map((offset) => addDays(today, offset).slice(5));
  const [watched, rated] = await Promise.all([
    db.select(watchColumns).from(watchHistory).where(and(
      eq(watchHistory.userId, userId),
      sql`to_char(${watchHistory.watchedAt} AT TIME ZONE 'UTC', 'MM-DD') IN (${sql.join(nearby.map((day) => sql`${day}`), sql`, `)})`,
    )),
    db.select({ tmdbId: userRatings.tmdbId, mediaType: userRatings.mediaType, rating: userRatings.rating })
      .from(userRatings)
      .where(eq(userRatings.userId, userId)),
  ]);
  const best = pickOnThisDay(
    withoutBulkRows(watched).map(({ watchedAt, runtimeMins, ...row }) => ({
      ...row, day: watchLocalParts(watchedAt, timeZone).dayKey,
    })),
    new Map(rated.map((row) => [`${row.mediaType}:${row.tmdbId}`, row.rating])),
    today,
  );
  if (!best) return null;
  const metadata = metadataOf(await getProfileMetadataMap([best]), best);
  return {
    ...best,
    // Las filas de episodios pueden guardar el nombre del episodio.
    title: (best.mediaType === 'tv' && metadata?.name) || best.title || metadata?.title || null,
    posterPath: best.posterPath || metadata?.poster_path || null,
    backdropPath: metadata?.backdrop_path || null,
  };
}

// Logotipo de los widgets grandes; «Esta noche» lleva además géneros y sinopsis.
async function addArt({ tonight, countdown, continueWatching }, language) {
  const items = [...(tonight || []), ...(continueWatching || []), countdown].filter(Boolean);
  const keyOf = (item) => `${item.mediaType}:${item.tmdbId}`;
  const art = await titleNamesWithin(
    items.map(keyOf),
    (keys, resolved) => resolveWidgetArt(db, keys, language, resolved),
    ART_TIMEOUT_MS,
  );
  for (const item of items) item.logoPath = art.get(keyOf(item))?.logoPath || null;
  for (const item of tonight || []) {
    const { genres = [], overview = null } = art.get(keyOf(item)) || {};
    Object.assign(item, { genres, overview });
  }
}

function levelSummary({ progress, streaks }, english) {
  const { tier } = progress;
  return {
    level: progress.level,
    tier: { id: tier.id, name: english ? ENGLISH_LABELS.tiers[tier.id] : tier.name, color: tier.color },
    xp: progress.xp,
    xpToNextLevel: progress.xpToNextLevel,
    percent: progress.percent,
    isMax: progress.isMax,
    streak: streaks.current,
  };
}

export default async function widgetsRoutes(fastify, options = {}) {
  const { buildRangeItems = calendarRangeItems } = options.sources || {};
  fastify.addHook('preSerialization', localizeTitlesHook());

  fastify.post('/token', { preHandler: fastify.requireAuth }, async (req, reply) => {
    const parsed = tokenSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid deviceId' });
    const token = `tsv_widget_${nanoid(48)}`;
    // Una fila por móvil: renovar o cambiar de cuenta invalida el token anterior.
    const owner = {
      userId: req.user.id,
      accessToken: hashToken(token),
      metadata: { connectedAt: new Date().toISOString() },
    };
    await db
      .insert(connectedAccounts)
      .values({ provider: PROVIDER, providerUid: parsed.data.deviceId, ...owner })
      .onConflictDoUpdate({
        target: [connectedAccounts.provider, connectedAccounts.providerUid],
        set: owner,
      });
    return reply.header('Cache-Control', 'private, no-store').send({ token });
  });

  fastify.delete('/token', async (req, reply) => {
    const token = bearerToken(req);
    if (token) await db.delete(connectedAccounts).where(ownsToken(token));
    return reply.status(204).send();
  });

  fastify.get('/', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    varyByLanguage(reply);
    const user = await userForToken(req);
    if (!user) return reply.status(401).send({ error: 'Unauthorized' });

    const english = wantsEnglish(req);
    const timeZone = safeTimeZone(req.query?.tz, user.timezone);
    const today = dayInZone(new Date(), timeZone);
    const level = getLevelState(db, user.id);
    const calendar = loadCalendar(user.id, {
      today, language: english ? 'en-US' : 'es-ES', buildRangeItems,
    });

    const sections = {
      continueWatching: loadContinueWatching(user.id),
      upNext: loadUpNext(user.id),
      upcoming: calendar.then((items) => items.filter((item) => item.airDate >= today).slice(0, MAX_ITEMS)),
      countdown: calendar.then((items) => pickCountdown(items, today)),
      tonight: loadTonight(user.id, today),
      rhythm: loadRhythm(user.id, { today, timeZone, level }),
      onThisDay: loadOnThisDay(user.id, { today, timeZone }),
      level: level.then((state) => levelSummary(state, english)),
    };

    // Una parte que falla no deja sin datos a los demás widgets.
    const names = Object.keys(sections);
    const settled = await Promise.allSettled(Object.values(sections));
    const body = { generatedAt: new Date().toISOString(), today, timeZone, failed: [] };
    settled.forEach(({ status, value, reason }, index) => {
      body[names[index]] = status === 'fulfilled' ? value : null;
      if (status === 'fulfilled') return;
      body.failed.push(names[index]);
      req.log?.warn?.({ err: reason, section: names[index] }, 'widget section failed');
    });
    await addArt(body, english ? 'en' : 'es');
    return body;
  });
}
