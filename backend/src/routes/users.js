// src/routes/users.js
// User-owned profile settings and preferences + capa social (Phase 1):
// búsqueda de usuarios, seguir/dejar de seguir, perfil público y favoritos
// curados del perfil.

import { publicPlanBadge } from '../lib/billing/plans.js';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import {
  userPreferences,
  users,
  follows,
  profileFavorites,
} from '../db/schema.js';
import {
  buildUserProfile,
  searchUsers,
  findUserByUsername,
  isFollowing,
  canFollow,
  normalizeProfileFavorites,
  PROFILE_FAVORITES_MAX,
  PROFILE_FAVORITES_TOTAL_MAX,
  getFollowingActivity,
  getSocialSummary,
  getUserReviews,
  getUserWatched,
  getUserWatchlist,
  getUserFavorites,
  getUserRatings,
  getUserLists,
  getUserActivity,
  applyResolvedEnglishPosterPaths,
  resolveEnglishPosterPaths,
} from '../lib/userProfile.js';
import { getLevelSummaries } from '../level/store.js';
import { getUserNotifications } from '../lib/notifications.js';
import { getUserNeuralGraph } from '../lib/neuralGraph.js';
import { getTodayActivity, invalidateTodayFollowing } from '../lib/todayActivity.js';
import { loadUserExport } from '../lib/userExport.js';
import { parseExportSections } from '../lib/userExportCore.js';
import { ARTWORK_LANGUAGES, artworkChangeLanguage, COMMON_ARTWORK_LANGUAGE, DEFAULT_ARTWORK_LANGUAGE } from '../lib/artworkLanguage.js';
import { applyArtworkVoteChanges } from '../lib/artworkVotes.js';
import { viewerArtLanguage } from '../lib/viewerLanguage.js';
import { localizeTitlesHook, wantsEnglish } from '../lib/localizeTitles.js';
import { localizeNeural, neuralSince } from '../lib/localizeNeural.js';

// `cardBackdrop`: backdrop CON idioma de la portada backdrop de la ficha y de
// las tarjetas backdrop de páginas y dashboards.
const ARTWORK_KINDS = ['poster', 'mobilePoster', 'backdrop', 'background', 'logo', 'cardBackdrop'];
export const artworkChangeSchema = z.object({
  // `collection`: póster y fondo elegidos para una colección de TMDb.
  // `season`: portada elegida para una temporada (id = el de la temporada en
  // TMDb, único entre todas las series).
  type: z.enum(['movie', 'tv', 'collection', 'season']),
  id: z.coerce.number().int().positive(),
  kind: z.enum(ARTWORK_KINDS),
  // Solo se guardan file_path relativos de TMDb; nunca URLs o data URI arbitrarias.
  filePath: z.string().max(512).regex(/^\/[A-Za-z0-9._/-]+$/).nullable(),
  // Idioma de portadas en el que se elige (sin él, español).
  language: z.enum(ARTWORK_LANGUAGES).optional(),
});

const preferencesSchema = z.object({
  defaultView: z.enum(['grid', 'list', 'compact']).optional(),
  language: z.string().min(2).max(16).optional(),
  adultContent: z.boolean().optional(),
  notificationSettings: z.record(z.any()).optional(),
  uiSettings: z.record(z.any()).optional(),
  artworkChanges: z.array(artworkChangeSchema).min(1).max(ARTWORK_KINDS.length).optional(),
});

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function withoutArtworkOverrides(uiSettings) {
  const otherSettings = { ...asRecord(uiSettings) };
  delete otherSettings.artworkOverrides;
  return otherSettings;
}

export function artworkKey(type, id) {
  return `${type}:${Number(id)}`;
}

// Mantiene el artwork dentro de uiSettings, pero lo aísla por usuario porque la
// fila user_preferences pertenece exclusivamente al usuario autenticado.
// Lo común y lo elegido en español va directo en la entrada; lo de otro idioma,
// en `langs`: { poster: '/es.jpg', langs: { en: { poster: '/en.jpg' } } }.
export function applyArtworkChanges(uiSettings, changes) {
  const current = asRecord(uiSettings);
  const overrides = { ...asRecord(current.artworkOverrides) };

  for (const change of changes) {
    const key = artworkKey(change.type, change.id);
    const entry = { ...asRecord(overrides[key]) };

    const language = artworkChangeLanguage(change);
    const isRoot = language === COMMON_ARTWORK_LANGUAGE || language === DEFAULT_ARTWORK_LANGUAGE;
    const langs = { ...asRecord(entry.langs) };
    const target = isRoot ? entry : { ...asRecord(langs[language]) };

    if (change.filePath) target[change.kind] = change.filePath;
    else delete target[change.kind];

    if (!isRoot) {
      if (Object.keys(target).length > 0) langs[language] = target;
      else delete langs[language];
      if (Object.keys(langs).length > 0) entry.langs = langs;
      else delete entry.langs;
    }

    if (Object.keys(entry).length > 0) overrides[key] = entry;
    else delete overrides[key];
  }

  return { ...current, artworkOverrides: overrides };
}

export function getArtworkOverrides(uiSettings, { type, ids, kind }) {
  const overrides = asRecord(asRecord(uiSettings).artworkOverrides);
  const result = {};

  for (const id of ids) {
    const entry = asRecord(overrides[artworkKey(type, id)]);
    result[String(id)] = kind ? entry[kind] || null : entry;
  }

  return result;
}

function serializeProfileFavorite(favorite) {
  return {
    tmdbId: favorite.tmdbId,
    mediaType: favorite.mediaType,
    title: favorite.title,
    posterPath: favorite.posterPath,
  };
}

function profileFavoritesByType(items) {
  const movies = normalizeProfileFavorites(
    items.filter((item) => item.mediaType === 'movie'),
    PROFILE_FAVORITES_MAX,
    'movie',
  );
  const series = normalizeProfileFavorites(
    items.filter((item) => item.mediaType === 'tv'),
    PROFILE_FAVORITES_MAX,
    'tv',
  );
  return { movies, series };
}

function normalizePreferences(row) {
  return {
    defaultView: row?.defaultView || 'compact',
    language: row?.language || 'es-ES',
    adultContent: Boolean(row?.adultContent),
    notificationSettings: row?.notificationSettings || {},
    uiSettings: row?.uiSettings || {},
    updatedAt: row?.updatedAt || null,
  };
}

async function ensurePreferences(userId) {
  const [existing] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(userPreferences)
    .values({ userId })
    .onConflictDoNothing()
    .returning();

  return created || {
    userId,
    defaultView: 'compact',
    language: 'es-ES',
    adultContent: false,
    notificationSettings: {},
    uiSettings: {},
    updatedAt: new Date(),
  };
}

async function updateArtworkPreferences(userId, changes) {
  // El bloqueo de fila evita perder una selección cuando dos dispositivos
  // cambian artwork distinto a la vez. Es especialmente importante para el
  // restablecimiento, que borra varios tipos de imagen en una única operación.
  return db.transaction(async (tx) => {
    await tx.insert(userPreferences).values({ userId }).onConflictDoNothing();

    const [current] = await tx
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .for('update')
      .limit(1);

    const [preferences] = await tx
      .update(userPreferences)
      .set({
        uiSettings: applyArtworkChanges(current?.uiSettings, changes),
        updatedAt: new Date(),
      })
      .where(eq(userPreferences.userId, userId))
      .returning();

    // Cada selección es también un voto para la imagen por defecto de todos.
    await applyArtworkVoteChanges(tx, userId, changes);

    return preferences;
  });
}

export default async function usersRoutes(fastify) {
  fastify.addHook('preSerialization', localizeTitlesHook());

  fastify.addHook('preHandler', fastify.requireAuth);

  // GET /users/feed?scope=following|me — feed de la sección social.
  //
  // `following` fusiona la actividad de las cuentas que sigo; `me`, la mía. Es
  // el mismo tipo de evento en ambos casos (visto, reseña, favorito, pendiente,
  // puntuación, lista), así que la página los pinta con un solo componente.
  fastify.get('/feed', async (req, reply) => {
    const scope = req.query?.scope === 'me' ? 'me' : 'following';
    const opts = {
      limit: req.query?.limit,
      offset: req.query?.offset,
      artLanguage: await viewerArtLanguage(db, req.user.id),
    };

    const page =
      scope === 'me'
        ? await getUserActivity(db, req.user.id, opts)
        : await getFollowingActivity(db, req.user.id, opts);

    return reply.send({ ...page, scope });
  });

  // GET /users/feed/summary — cifras de la cabecera de la sección social.
  //
  // Va aparte del feed a propósito: la cabecera no cambia al paginar ni al
  // alternar entre "siguiendo" y "yo", así que se pide una sola vez y no se
  // recalcula en cada página del feed.
  fastify.get('/feed/summary', async (req, reply) => {
    const summary = await getSocialSummary(db, req.user.id);
    return reply.send({ summary });
  });

  // GET /users/today?scope=following|community&day=today|yesterday|week|YYYY-MM-DD
  //
  // Página Hoy: vistos, notas y reseñas de la ventana elegida, de las cuentas
  // que sigo o de toda la comunidad, más los recuentos de cada pestaña de día.
  // Los días se cortan en la zona horaria del usuario.
  fastify.get('/today', async (req, reply) => {
    const [row] = await db
      .select({ timezone: users.timezone })
      .from(users)
      .where(eq(users.id, req.user.id))
      .limit(1);
    const today = await getTodayActivity(db, { id: req.user.id, timezone: row?.timezone }, {
      scope: req.query?.scope,
      day: req.query?.day,
      artLanguage: await viewerArtLanguage(db, req.user.id),
    });
    if (!today) return reply.status(400).send({ error: 'Día no válido' });
    return reply.send(today);
  });

  // GET /users/notifications — sección de alertas del navbar: actividad propia
  // reciente, recordatorios de puntuar/reseñar lo visto y lo que ha pasado solo
  // de "Continuar viendo" a visto.
  fastify.get('/notifications', async (req, reply) => {
    const notifications = await getUserNotifications(db, req.user.id);
    return reply.send(notifications);
  });

  fastify.get('/preferences', async (req, reply) => {
    const preferences = await ensurePreferences(req.user.id);
    return reply.send({ preferences: normalizePreferences(preferences) });
  });

  fastify.patch('/preferences', async (req, reply) => {
    const parsed = preferencesSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    const next = parsed.data;

    if (next.artworkChanges?.length) {
      const preferences = await updateArtworkPreferences(
        req.user.id,
        next.artworkChanges,
      );
      return reply.send({ preferences: normalizePreferences(preferences) });
    }

    const current = await ensurePreferences(req.user.id);
    const values = {
      userId: req.user.id,
      defaultView: next.defaultView ?? current.defaultView ?? 'compact',
      language: next.language ?? current.language ?? 'es-ES',
      adultContent: next.adultContent ?? Boolean(current.adultContent),
      notificationSettings: next.notificationSettings ?? current.notificationSettings ?? {},
      uiSettings: {
        ...(current.uiSettings || {}),
        // El artwork solo se modifica con artworkChanges, que bloquea la fila
        // durante la escritura. Así, una pestaña con preferencias antiguas no
        // puede resucitar una portada que se restableció en otro dispositivo.
        ...withoutArtworkOverrides(next.uiSettings),
      },
      updatedAt: new Date(),
    };

    const [preferences] = await db
      .insert(userPreferences)
      .values(values)
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: values,
      })
      .returning();

    return reply.send({ preferences: normalizePreferences(preferences) });
  });

  // ══════════════════════════════════════════════
  // SOCIAL (Phase 1): búsqueda, follow, perfil público, favoritos del perfil
  // ══════════════════════════════════════════════

  // GET /users/search?q= — descubrimiento de miembros.
  fastify.get('/search', async (req, reply) => {
    const q = String(req.query?.q || '').trim();
    if (q.length < 1) return reply.send({ results: [] });
    const results = await searchUsers(db, {
      query: q,
      viewerId: req.user.id,
      limit: req.query?.limit,
    });
    return reply.send({ results });
  });

  // GET /users/me/export?include=favorites,watchlist,ratings — exportación
  // completa de favoritos, pendientes y puntuaciones (el navegador la convierte
  // en CSV, JSON o el formato de Letterboxd). Lee toda la biblioteca de una vez:
  // límite propio porque es la lectura más pesada de la API.
  fastify.get(
    '/me/export',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const sections = parseExportSections(req.query?.include);
      const data = await loadUserExport(db, req.user, sections);
      reply.header('Cache-Control', 'private, no-store');
      return reply.send(data);
    },
  );

  // GET /users/me/profile-favorites — 5 películas y 5 series destacadas.
  fastify.get('/me/profile-favorites', async (req, reply) => {
    const rows = await db
      .select()
      .from(profileFavorites)
      .where(eq(profileFavorites.userId, req.user.id))
      .orderBy(profileFavorites.position)
      .limit(PROFILE_FAVORITES_TOTAL_MAX);
    const englishPosters = await resolveEnglishPosterPaths(db, rows, {
      artLanguage: await viewerArtLanguage(db, req.user.id),
    });
    const resolvedRows = applyResolvedEnglishPosterPaths(
      rows,
      englishPosters,
      { strict: true },
    );
    const { movies, series } = profileFavoritesByType(resolvedRows);
    return reply.send({
      movies: movies.map(serializeProfileFavorite),
      series: series.map(serializeProfileFavorite),
      // Compatibilidad con la versión anterior de la configuración.
      favorites: [...movies, ...series]
        .slice(0, PROFILE_FAVORITES_MAX)
        .map(serializeProfileFavorite),
    });
  });

  // PUT /users/me/profile-favorites — reemplaza ambas filas (≤5 por tipo).
  const profileFavoriteSchema = z.object({
    tmdbId: z.coerce.number().int().positive(),
    mediaType: z.enum(['movie', 'tv']),
    title: z.string().max(512).nullish(),
    posterPath: z.string().max(512).nullish(),
  });
  const favoritesBodySchema = z.object({
    movies: z.array(profileFavoriteSchema).max(PROFILE_FAVORITES_MAX).optional(),
    series: z.array(profileFavoriteSchema).max(PROFILE_FAVORITES_MAX).optional(),
    // Aceptamos temporalmente el payload previo para no romper una pestaña
    // abierta con la versión antigua de la interfaz.
    items: z.array(profileFavoriteSchema).max(PROFILE_FAVORITES_MAX).optional(),
  }).refine(
    (value) => Array.isArray(value.movies) || Array.isArray(value.series) || Array.isArray(value.items),
    { message: 'Indica las películas o series favoritas' },
  );

  fastify.put('/me/profile-favorites', async (req, reply) => {
    const parsed = favoritesBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }
    const groupedPayload = Array.isArray(parsed.data.movies) || Array.isArray(parsed.data.series);
    const legacyItems = groupedPayload ? [] : parsed.data.items || [];
    const movies = normalizeProfileFavorites(
      groupedPayload ? parsed.data.movies || [] : legacyItems.filter((item) => item.mediaType === 'movie'),
      PROFILE_FAVORITES_MAX,
      'movie',
    );
    const series = normalizeProfileFavorites(
      groupedPayload ? parsed.data.series || [] : legacyItems.filter((item) => item.mediaType === 'tv'),
      PROFILE_FAVORITES_MAX,
      'tv',
    );
    const englishPosters = await resolveEnglishPosterPaths(db, [...movies, ...series]);
    const clean = applyResolvedEnglishPosterPaths(
      [...movies, ...series],
      englishPosters,
      { strict: true },
    );
    const resolvedMovies = clean.filter((item) => item.mediaType === 'movie');
    const resolvedSeries = clean.filter((item) => item.mediaType === 'tv');

    await db.transaction(async (tx) => {
      await tx.delete(profileFavorites).where(eq(profileFavorites.userId, req.user.id));
      if (clean.length) {
        await tx.insert(profileFavorites).values(
          clean.map((f) => ({ ...f, userId: req.user.id })),
        );
      }
    });

    return reply.send({
      movies: resolvedMovies.map(serializeProfileFavorite),
      series: resolvedSeries.map(serializeProfileFavorite),
      favorites: clean.slice(0, PROFILE_FAVORITES_MAX).map(serializeProfileFavorite),
    });
  });

  // GET /users/:username/profile — perfil público agregado.
  fastify.get('/:username/profile', async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    const profile = await buildUserProfile(db, target, req.user.id, {
      artLanguage: await viewerArtLanguage(db, req.user.id),
    });
    return reply.send({ profile });
  });

  // POST /users/:username/follow — seguir (idempotente).
  fastify.post('/:username/follow', async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    if (!canFollow(req.user.id, target.id)) {
      return reply.status(400).send({ error: 'No puedes seguirte a ti mismo' });
    }
    await db
      .insert(follows)
      .values({ followerId: req.user.id, followingId: target.id })
      .onConflictDoNothing();
    // También el seguido: su columna «Seguimientos» de Hoy lo cuenta.
    await Promise.all([invalidateTodayFollowing(req.user.id), invalidateTodayFollowing(target.id)]);
    // El seguido recibe la alerta «ha empezado a seguirte» (y su push).
    req.pushUserId = target.id;
    return reply.send({ following: true });
  });

  // DELETE /users/:username/follow — dejar de seguir (idempotente).
  fastify.delete('/:username/follow', async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    await db
      .delete(follows)
      .where(and(eq(follows.followerId, req.user.id), eq(follows.followingId, target.id)));
    await Promise.all([invalidateTodayFollowing(req.user.id), invalidateTodayFollowing(target.id)]);
    return reply.send({ following: false });
  });

  // GET /users/:username/followers — quién sigue a este usuario.
  // GET /users/:username/following — a quién sigue este usuario.
  const listFollowRelation = async (req, reply, relation) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });

    const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 30));
    const offset = Math.max(0, Number(req.query?.offset) || 0);

    // followers: usuarios cuyo followingId = target (join por followerId).
    // following: usuarios que target sigue (join por followingId).
    const joinCol = relation === 'followers' ? follows.followerId : follows.followingId;
    const filterCol = relation === 'followers' ? follows.followingId : follows.followerId;

    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        plan: users.plan,
        planExpiresAt: users.planExpiresAt,
        createdAt: follows.createdAt,
      })
      .from(follows)
      .innerJoin(users, eq(users.id, joinCol))
      .where(and(eq(filterCol, target.id), eq(users.isActive, true)))
      .orderBy(desc(follows.createdAt), desc(follows.id))
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);

    // Estado de seguimiento del visor respecto a cada usuario listado.
    const viewerId = req.user.id;
    const followingSet = new Set();
    let levels = new Map();
    if (page.length) {
      const ids = page.map((r) => r.id);
      const [viewerFollows, levelSummaries] = await Promise.all([
        db
          .select({ followingId: follows.followingId })
          .from(follows)
          .where(and(eq(follows.followerId, viewerId), inArray(follows.followingId, ids))),
        // Solo lo ya cacheado: el listado no recalcula perfiles ajenos.
        getLevelSummaries(db, ids).catch(() => new Map()),
      ]);
      for (const r of viewerFollows) followingSet.add(r.followingId);
      levels = levelSummaries;
    }

    return reply.send({
      users: page.map((r) => ({
        username: r.username,
        displayName: r.displayName || r.username,
        avatarUrl: r.avatarUrl || null,
        isFollowing: followingSet.has(r.id),
        isSelf: r.id === viewerId,
        level: levels.get(r.id) || null,
        plan: publicPlanBadge(r),
      })),
      hasMore,
      offset: offset + page.length,
    });
  };

  fastify.get('/:username/followers', (req, reply) =>
    listFollowRelation(req, reply, 'followers'),
  );
  fastify.get('/:username/following', (req, reply) =>
    listFollowRelation(req, reply, 'following'),
  );

  // ── Secciones del perfil (Phase 2): lectores paginados por username ──
  const sectionEndpoint = (fetcher) => async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    const page = await fetcher(db, target.id, {
      limit: req.query?.limit,
      offset: req.query?.offset,
      artLanguage: await viewerArtLanguage(db, req.user.id),
    });
    return reply.send(page);
  };

  fastify.get('/:username/reviews', sectionEndpoint(getUserReviews));
  fastify.get('/:username/watched', sectionEndpoint(getUserWatched));
  fastify.get('/:username/watchlist', sectionEndpoint(getUserWatchlist));
  fastify.get('/:username/favorites', sectionEndpoint(getUserFavorites));
  fastify.get('/:username/ratings', sectionEndpoint(getUserRatings));
  fastify.get('/:username/lists', async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    const page = await getUserLists(db, target.id, {
      limit: req.query?.limit,
      offset: req.query?.offset,
      includePrivateLists: target.id === req.user.id,
    });
    return reply.send(page);
  });
  fastify.get('/:username/activity', sectionEndpoint(getUserActivity));

  // GET /users/:username/neural?v=<firma> — vista neuronal: todos los títulos del
  // usuario con sus géneros y sagas. Con la firma que ya tiene el cliente
  // responde `{ unchanged: true }` sin reconstruir nada.
  fastify.get('/:username/neural', async (req, reply) => {
    const target = await findUserByUsername(db, req.params.username);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    const since = typeof req.query?.v === 'string' ? req.query.v.slice(0, 64) : null;
    const english = wantsEnglish(req);
    const graph = await getUserNeuralGraph(db, target.id, {
      since: neuralSince(since, english),
      log: req.log,
      // Las listas privadas solo cuentan en la red de uno mismo.
      includePrivateLists: target.id === req.user?.id,
    });
    return reply.send(english ? await localizeNeural(graph) : graph);
  });
}
