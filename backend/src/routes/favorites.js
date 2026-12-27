// src/routes/favorites.js
// CRUD completo de favoritos

import { z } from 'zod';
import { db } from '../db/client.js';
import { favorites, userRatings, watchlist } from '../db/schema.js';
import { enqueueLetterboxdPush } from '../lib/letterboxdPush.js';
import { eq, and, desc, inArray } from 'drizzle-orm';
import {
  getMediaMetadataMap,
  hydrateMediaRow,
  LIST_ROW_METADATA_FIELDS,
  USER_LIST_METADATA_BLOCKING_AGE_MS,
  USER_LIST_METADATA_MAX_AGE_MS,
  USER_LIST_METADATA_REFRESH_BUDGET_MS,
} from '../utils/mediaMetadata.js';
import {
  resolveEnglishPosterPaths,
  titleKey,
} from '../lib/userProfile.js';
import { localizeTitlesHook } from '../lib/localizeTitles.js';

const itemSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().optional(),
  posterPath: z.string().optional(),
});

function clampPageLimit(value, { fallback = 100, max = 1000 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.floor(n));
}

export default async function favoritesRoutes(fastify) {
  fastify.addHook('preSerialization', localizeTitlesHook());
  // Todas las rutas requieren autenticación
  fastify.addHook('preHandler', fastify.requireAuth);

  // ──────────────────────────────────────────────
  // GET /favorites — Listar favoritos del usuario
  // ──────────────────────────────────────────────
  fastify.get('/', async (req, reply) => {
    const { type, page = 1, limit = 50 } = req.query;
    const safeLimit = clampPageLimit(limit);
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const offset = (safePage - 1) * safeLimit;

    const conditions = [eq(favorites.userId, req.user.id)];
    if (type === 'movie' || type === 'tv') {
      conditions.push(eq(favorites.mediaType, type));
    }

    const items = await db
      .select()
      .from(favorites)
      .where(and(...conditions))
      .orderBy(desc(favorites.addedAt), desc(favorites.id))
      .limit(safeLimit)
      .offset(offset);

    const tmdbIds = [...new Set(items.map((item) => item.tmdbId).filter(Boolean))];
    const [metadataByKey, ratings] = await Promise.all([
      getMediaMetadataMap(items, {
        fields: LIST_ROW_METADATA_FIELDS,
        maxAgeMs: USER_LIST_METADATA_MAX_AGE_MS,
        blockingAgeMs: USER_LIST_METADATA_BLOCKING_AGE_MS,
        refreshBudgetMs: USER_LIST_METADATA_REFRESH_BUDGET_MS,
      }),
      tmdbIds.length
        ? db
            .select({
              tmdbId: userRatings.tmdbId,
              mediaType: userRatings.mediaType,
              rating: userRatings.rating,
            })
            .from(userRatings)
            .where(and(eq(userRatings.userId, req.user.id), inArray(userRatings.tmdbId, tmdbIds)))
        : [],
    ]);
    const ratingByKey = new Map(
      ratings.map((rating) => [`${rating.mediaType}:${rating.tmdbId}`, rating.rating])
    );
    const results = items.map((item) => ({
      ...hydrateMediaRow(item, metadataByKey),
      userRating: ratingByKey.get(`${item.mediaType}:${item.tmdbId}`) ?? null,
    }));

    return reply.send({ results, page: safePage, limit: safeLimit });
  });

  // ──────────────────────────────────────────────
  // POST /favorites — Añadir a favoritos
  // ──────────────────────────────────────────────
  fastify.post('/', async (req, reply) => {
    const parsed = itemSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    const { tmdbId, mediaType, title } = parsed.data;
    const resolvedPosters = await resolveEnglishPosterPaths(db, [{
      tmdbId,
      mediaType,
    }]);
    const posterKey = titleKey(mediaType, tmdbId);
    const hasEnglishPosterDecision = resolvedPosters.has(posterKey);
    const englishPosterPath = resolvedPosters.get(posterKey) || null;

    // Al entrar en favoritos sale de pendientes: lo hace la BD (trigger
    // favorites_leave_watchlist); aquí solo se mira antes para avisar a
    // Letterboxd y al cliente.
    const [pending] = await db
      .select({ id: watchlist.id })
      .from(watchlist)
      .where(and(eq(watchlist.userId, req.user.id), eq(watchlist.tmdbId, tmdbId), eq(watchlist.mediaType, mediaType)))
      .limit(1);

    const [item] = await db
      .insert(favorites)
      .values({
        userId: req.user.id,
        tmdbId,
        mediaType,
        title: title || null,
        posterPath: englishPosterPath,
      })
      .onConflictDoUpdate({
        target: [favorites.userId, favorites.tmdbId, favorites.mediaType],
        set: {
          addedAt: new Date(),
          ...(title ? { title } : {}),
          // Una mutación nueva nunca vuelve a persistir el póster recibido por
          // el cliente: si TMDb no puede decidir el idioma, se guarda sin él.
          posterPath: hasEnglishPosterDecision ? englishPosterPath : null,
        },
      })
      .returning();

    // Favorita = "me gusta" en Letterboxd (lib/letterboxdPush).
    await enqueueLetterboxdPush(req.user.id, { action: 'like', tmdbId, mediaType, payload: { liked: true } }, req.log);
    if (pending) {
      await enqueueLetterboxdPush(req.user.id, { action: 'watchlist', tmdbId, mediaType, payload: { inWatchlist: false } }, req.log);
    }

    return reply.status(201).send({
      item: {
        ...item,
        posterPath: hasEnglishPosterDecision ? englishPosterPath : null,
      },
      removedFromWatchlist: !!pending,
    });
  });

  // ──────────────────────────────────────────────
  // DELETE /favorites/:tmdbId/:mediaType — Quitar de favoritos
  // ──────────────────────────────────────────────
  fastify.delete('/:tmdbId/:mediaType', async (req, reply) => {
    const tmdbId = Number(req.params.tmdbId);
    const { mediaType } = req.params;

    if (!['movie', 'tv'].includes(mediaType)) {
      return reply.status(400).send({ error: 'Invalid mediaType' });
    }

    await db
      .delete(favorites)
      .where(
        and(
          eq(favorites.userId, req.user.id),
          eq(favorites.tmdbId, tmdbId),
          eq(favorites.mediaType, mediaType)
        )
      );

    await enqueueLetterboxdPush(req.user.id, { action: 'like', tmdbId, mediaType, payload: { liked: false } }, req.log);
    return reply.send({ ok: true });
  });

  // ──────────────────────────────────────────────
  // GET /favorites/check/:tmdbId/:mediaType — ¿Está en favoritos?
  // ──────────────────────────────────────────────
  fastify.get('/check/:tmdbId/:mediaType', async (req, reply) => {
    const tmdbId = Number(req.params.tmdbId);
    const { mediaType } = req.params;

    const [item] = await db
      .select({ id: favorites.id, addedAt: favorites.addedAt })
      .from(favorites)
      .where(
        and(
          eq(favorites.userId, req.user.id),
          eq(favorites.tmdbId, tmdbId),
          eq(favorites.mediaType, mediaType)
        )
      )
      .limit(1);

    return reply.send({ favorite: !!item, item: item || null });
  });
}
