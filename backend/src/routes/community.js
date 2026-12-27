// backend/src/routes/community.js
import { artworkQueryLanguage } from '../lib/artworkLanguage.js';
import { z } from 'zod';
import { ensureEnglishSentiment, ensureSeeded } from '../community/seed.js';
import {
  getCommentsPage, getViewerComments, getSentiment, getListsForTitle, discoverListsPage, getCommunityListWithItems,
  insertNativeComment, updateNativeComment, deleteNativeComment,
  likeComment, unlikeComment, likeCommunityList, unlikeCommunityList,
  getCommentOwnerId, getCommunityListOwnerId,
} from '../community/store.js';
import {
  getCollectionLikes, likeCollection, unlikeCollection, parseCollectionId, parseCollectionIds,
} from '../community/collectionLikes.js';
import {
  getActorLikes, likeActor, unlikeActor, parsePersonId, parsePersonIds,
} from '../community/actorLikes.js';
import { getTitleRatingStats } from '../community/ratingStats.js';
import { db } from '../db/client.js';
import { cancelLetterboxdPush, enqueueLetterboxdPush } from '../lib/letterboxdPush.js';
import { invalidateLevelState } from '../level/store.js';
import { getFollowingTitleActivity } from '../lib/followingTitleActivity.js';
import { getArtworkVoteCounts, getCommunityArtwork, getCommunityArtworkForTitles, getCommunitySeasonPosters } from '../lib/artworkVotes.js';
import { localizeTitlesHook, varyByLanguage, wantsEnglish } from '../lib/localizeTitles.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Espera máxima a que Trakt y el traductor completen el inglés de un título.
const ENGLISH_SENTIMENT_TIMEOUT_MS = 5000;

const TYPES = new Set(['movie', 'tv']);
const ARTWORK_TYPES = new Set(['movie', 'tv', 'collection']);
const ARTWORK_VOTE_TYPES = new Set([...ARTWORK_TYPES, 'season']);
function parseTarget(req, reply) {
  const type = String(req.params.type || '').toLowerCase();
  const tmdbId = Number(req.params.tmdbId);
  if (!TYPES.has(type) || !Number.isFinite(tmdbId)) {
    reply.status(400).send({ error: 'Invalid type or tmdbId' });
    return null;
  }
  return { type, tmdbId };
}

const commentBody = z.object({ comment: z.string().min(1).max(2000), spoiler: z.boolean().optional().default(false) });

// Con sesión, la respuesta lleva el `liked` de ESTE visitante: no puede quedarse
// en una caché compartida o un usuario vería los corazones de otro. Sin sesión la
// respuesta es idéntica para todos y se sigue pudiendo cachear como antes.
// `?ids=1,2,3` de las consultas de artwork por lotes: enteros positivos, 100
// como mucho.
export function parseArtworkIds(value) {
  return String(value || '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 100);
}

// La caché compartida va por URL, así que solo guarda la versión española.
function setCommunityCache(req, reply, viewerId, publicValue) {
  varyByLanguage(reply);
  if (viewerId) reply.header('Cache-Control', 'private, no-store');
  else reply.header('Cache-Control', wantsEnglish(req) ? 'private, no-cache' : publicValue);
}

export default async function communityRoutes(fastify) {
  fastify.addHook('preSerialization', localizeTitlesHook());
  // GET comments — public; triggers seed if needed.
  fastify.get('/:type/:tmdbId/comments', async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    // tab: popular | recent (y los nombres antiguos); sort=likes reordena por me gusta.
    const { tab = 'popular', sort = '', page = '1', limit = '5', mine = '' } = req.query || {};
    const viewerId = req.user?.id || null;
    // ?mine=1 → solo las reseñas del visitante (estado del botón de reseña).
    if (mine === '1' || mine === 'true') {
      reply.header('Cache-Control', 'private, no-store');
      const items = await getViewerComments({ tmdbId: t.tmdbId, mediaType: t.type, userId: viewerId });
      return { items };
    }
    const seed = await ensureSeeded({ tmdbId: t.tmdbId, mediaType: t.type, waitForCommentsCache: true });
    const data = await getCommentsPage({ tmdbId: t.tmdbId, mediaType: t.type, tab, sort, page, limit, viewerId });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=60, stale-while-revalidate=600');
    return { ...data, state: seed.status };
  });

  // GET sentiment — public; triggers seed. Con ?language=en espera un poco a que
  // se complete el inglés de los títulos guardados solo en español.
  fastify.get('/:type/:tmdbId/sentiment', async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const seed = await ensureSeeded({ tmdbId: t.tmdbId, mediaType: t.type });
    if (wantsEnglish(req) || req.query?.language === 'en') await ensureEnglishSentiment({ tmdbId: t.tmdbId, mediaType: t.type }, ENGLISH_SENTIMENT_TIMEOUT_MS);
    const data = await getSentiment({ tmdbId: t.tmdbId, mediaType: t.type });
    setCommunityCache(req, reply, null, 'public, s-maxage=300, stale-while-revalidate=86400');
    return { ...data, state: seed.status };
  });

  // GET /:type/:tmdbId/ratings — puntuaciones de los usuarios de The Show Verse
  // para el título: { count, average, histogram: [{ score: 1..10, count }] }.
  // Pública. Sin caché: el modal de puntuación la vuelve a pedir justo después
  // de guardar y debe incluir ya la nota recién dada.
  fastify.get('/:type/:tmdbId/ratings', async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const stats = await getTitleRatingStats(db, { mediaType: t.type, tmdbId: t.tmdbId });
    reply.header('Cache-Control', 'no-store');
    return stats;
  });

  // POST native comment — requires auth.
  fastify.post('/:type/:tmdbId/comments', { preHandler: fastify.requireAuth }, async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const parsed = commentBody.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    const item = await insertNativeComment({
      tmdbId: t.tmdbId, mediaType: t.type, userId: req.user.id, author: req.user,
      body: parsed.data.comment, spoiler: parsed.data.spoiler,
    });
    // Ya tenía esta misma reseña en el título: no se guarda otra ni se reenvía.
    if (item?.duplicate) {
      const { duplicate, ...comment } = item;
      return reply.status(200).send({ comment, duplicate });
    }
    // Reseña de película → reseña en Letterboxd (lib/letterboxdPush).
    if (item?.id) {
      await enqueueLetterboxdPush(req.user.id, {
        action: 'review', tmdbId: t.tmdbId, mediaType: t.type,
        payload: { commentId: item.id, body: parsed.data.comment, spoiler: Boolean(parsed.data.spoiler) },
      }, req.log);
    }
    return reply.status(201).send({ comment: item });
  });

  // PATCH native comment (owner only).
  fastify.patch('/:type/:tmdbId/comments/:id', { preHandler: fastify.requireAuth }, async (req, reply) => {
    if (!UUID_RE.test(req.params.id)) return reply.status(404).send({ error: 'Comment not found' });
    const t = parseTarget(req, reply); if (!t) return;
    const parsed = commentBody.partial().safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    const item = await updateNativeComment({
      id: req.params.id, userId: req.user.id,
      body: parsed.data.comment, spoiler: parsed.data.spoiler,
    });
    if (!item) return reply.status(404).send({ error: 'Comment not found' });
    return reply.send({ comment: item });
  });

  // DELETE native comment (owner only).
  fastify.delete('/:type/:tmdbId/comments/:id', { preHandler: fastify.requireAuth }, async (req, reply) => {
    if (!UUID_RE.test(req.params.id)) return reply.status(404).send({ error: 'Comment not found' });
    const t = parseTarget(req, reply); if (!t) return;
    const ok = await deleteNativeComment({ id: req.params.id, userId: req.user.id });
    if (!ok) return reply.status(404).send({ error: 'Comment not found' });
    await cancelLetterboxdPush(req.user.id, 'review', 'commentId', req.params.id, req.log);
    return reply.send({ ok: true });
  });

  // ── ME GUSTA en reseñas ──────────────────────
  // Idempotentes: repetir la llamada devuelve el mismo estado sin inflar el
  // contador. El XP de quien la escribió y de quien la valora quedan invalidados
  // para que el nivel se vea al momento.
  async function toggleCommentLike(req, reply, action) {
    if (!UUID_RE.test(req.params.id)) return reply.status(404).send({ error: 'Comment not found' });
    if (!parseTarget(req, reply)) return undefined;
    const result = await action({ commentId: req.params.id, userId: req.user.id });
    if (!result) return reply.status(404).send({ error: 'Comment not found' });

    // El nivel de quien da el me gusta lo invalida el hook global; aquí solo hace
    // falta el de quien lo RECIBE, que el hook no puede conocer.
    const ownerId = await getCommentOwnerId(req.params.id);
    if (ownerId && ownerId !== req.user.id) await invalidateLevelState(db, ownerId);
    return reply.send(result);
  }

  fastify.post('/:type/:tmdbId/comments/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleCommentLike(req, reply, likeComment));

  fastify.delete('/:type/:tmdbId/comments/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleCommentLike(req, reply, unlikeComment));

  // ── ME GUSTA en listas de la comunidad ───────
  async function toggleListLike(req, reply, action) {
    if (!UUID_RE.test(req.params.id)) return reply.status(404).send({ error: 'List not found' });
    const result = await action({ listId: req.params.id, userId: req.user.id });
    if (!result) return reply.status(404).send({ error: 'List not found' });

    // Las listas importadas de Trakt no tienen dueño en nuestra base de datos.
    const ownerId = await getCommunityListOwnerId(req.params.id);
    if (ownerId && ownerId !== req.user.id) await invalidateLevelState(db, ownerId);
    return reply.send(result);
  }

  fastify.post('/lists/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleListLike(req, reply, likeCommunityList));

  fastify.delete('/lists/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleListLike(req, reply, unlikeCommunityList));

  // ── ME GUSTA en colecciones de TMDb ─────────
  // Recuentos públicos de varias a la vez (el índice de /lists los pide todos
  // en una petición para mostrarlos y ordenar por likes).
  fastify.get('/collections/likes', async (req, reply) => {
    const ids = parseCollectionIds(req.query?.ids);
    const viewerId = req.user?.id || null;
    const likes = await getCollectionLikes({ ids, viewerId });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=60, stale-while-revalidate=600');
    return { likes };
  });

  async function toggleCollectionLike(req, reply, action) {
    const collectionId = parseCollectionId(req.params.id);
    if (!collectionId) return reply.status(404).send({ error: 'Collection not found' });
    return reply.send(await action({ collectionId, userId: req.user.id }));
  }

  fastify.post('/collections/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleCollectionLike(req, reply, likeCollection));

  fastify.delete('/collections/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleCollectionLike(req, reply, unlikeCollection));

  // ── ME GUSTA en actores / personas de TMDb ───
  fastify.get('/actors/likes', async (req, reply) => {
    const ids = parsePersonIds(req.query?.ids);
    const viewerId = req.user?.id || null;
    const likes = await getActorLikes({ ids, viewerId });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=60, stale-while-revalidate=600');
    return { likes };
  });

  async function toggleActorLike(req, reply, action) {
    const personId = parsePersonId(req.params.id);
    if (!personId) return reply.status(404).send({ error: 'Person not found' });
    return reply.send(await action({ personId, userId: req.user.id }));
  }

  fastify.post('/actors/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleActorLike(req, reply, likeActor));

  fastify.delete('/actors/:id/like', { preHandler: fastify.requireAuth }, (req, reply) =>
    toggleActorLike(req, reply, unlikeActor));

  // GET /:type/:tmdbId/following — "Tus amigos": qué han hecho con este título
  // las cuentas que sigue el usuario. Solo con sesión; nunca se cachea en el borde.
  fastify.get('/:type/:tmdbId/following', { preHandler: fastify.requireAuth }, async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const activity = await getFollowingTitleActivity(db, req.user.id, { mediaType: t.type, tmdbId: t.tmdbId });
    reply.header('Cache-Control', 'private, no-store');
    return activity;
  });

  // Combined summary for SSR (one round-trip).
  fastify.get('/:type/:tmdbId/summary', async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const viewerId = req.user?.id || null;
    const seed = await ensureSeeded({ tmdbId: t.tmdbId, mediaType: t.type });
    const [sentiment, comments, lists, artwork] = await Promise.all([
      getSentiment({ tmdbId: t.tmdbId, mediaType: t.type }),
      getCommentsPage({ tmdbId: t.tmdbId, mediaType: t.type, tab: 'top', page: 1, limit: 5, viewerId }),
      getListsForTitle({ tmdbId: t.tmdbId, mediaType: t.type, limit: 12, viewerId }),
      // Imágenes más votadas: van aquí para que la ficha las tenga en el SSR
      // sin otra ida y vuelta. Un fallo no tumba el resto del resumen.
      getCommunityArtwork({ mediaType: t.type, tmdbId: t.tmdbId, language: artworkQueryLanguage(req.query) }).catch(() => ({})),
    ]);
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=60, stale-while-revalidate=600');
    return { sentiment, comments, lists: { items: lists }, artwork, state: seed.status };
  });

  // Las rutas de imágenes más votadas aceptan `&lang=…&art=…` (idioma de
  // portadas); va en la URL porque la caché pública es por URL.

  // GET /seasons/artwork?ids=1,2,3 — póster más votado de cada TEMPORADA (id
  // de TMDb de la temporada): { posters: { [id]: '/x.jpg' } }, solo las que
  // tienen votos. En lote: todas las tarjetas de «Temporadas» de una serie.
  fastify.get('/seasons/artwork', async (req, reply) => {
    const ids = parseArtworkIds(req.query?.ids);
    const posters = await getCommunitySeasonPosters(ids, artworkQueryLanguage(req.query));
    reply.header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return { posters };
  });

  // GET /artwork?type=movie&ids=1,2,3[&kinds=poster,cardBackdrop] — imagen
  // más votada de cada tipo para VARIOS títulos: { artwork: { [id]: { … } } },
  // solo los que tienen votos. En lote: las tarjetas de las páginas de usuario,
  // dashboards y DetailModal (portada `poster`, backdrop `cardBackdrop`…).
  fastify.get('/artwork', async (req, reply) => {
    const type = String(req.query?.type || '').toLowerCase();
    if (!ARTWORK_TYPES.has(type)) return reply.status(400).send({ error: 'Invalid type' });
    const tmdbIds = parseArtworkIds(req.query?.ids);
    const kinds = String(req.query?.kinds || '').split(',').map((kind) => kind.trim()).filter(Boolean);
    const artwork = await getCommunityArtworkForTitles({ mediaType: type, tmdbIds, kinds, language: artworkQueryLanguage(req.query) });
    reply.header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return { artwork };
  });

  // GET /:type/:tmdbId/artwork/votes — cuántas veces está elegida cada imagen
  // del título, por tipo: { votes: { poster: { '/x.jpg': 3 } } }. Lo enseñan
  // las tarjetas de «Portadas y fondos» (también temporadas: `season`).
  fastify.get('/:type/:tmdbId/artwork/votes', async (req, reply) => {
    const type = String(req.params.type || '').toLowerCase();
    const tmdbId = Number(req.params.tmdbId);
    if (!ARTWORK_VOTE_TYPES.has(type) || !Number.isInteger(tmdbId) || tmdbId <= 0) {
      return reply.status(400).send({ error: 'Invalid type or tmdbId' });
    }
    const votes = await getArtworkVoteCounts({ mediaType: type, tmdbId, language: artworkQueryLanguage(req.query) });
    reply.header('Cache-Control', 'no-store');
    return { votes };
  });

  // GET /:type/:tmdbId/artwork — imagen más votada de cada tipo (poster,
  // mobilePoster, backdrop, background, logo). Pública: la usan DetailModal,
  // que no pasa por el SSR de la ficha, y la página de una colección.
  fastify.get('/:type/:tmdbId/artwork', async (req, reply) => {
    // También colecciones («Editar colección»): sus elecciones son votos igual.
    const type = String(req.params.type || '').toLowerCase();
    const tmdbId = Number(req.params.tmdbId);
    if (!ARTWORK_TYPES.has(type) || !Number.isFinite(tmdbId)) {
      return reply.status(400).send({ error: 'Invalid type or tmdbId' });
    }
    const t = { type, tmdbId };
    const artwork = await getCommunityArtwork({ mediaType: t.type, tmdbId: t.tmdbId, language: artworkQueryLanguage(req.query) });
    reply.header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return { artwork };
  });

  // Surface B: lists containing this title.
  fastify.get('/:type/:tmdbId/lists', async (req, reply) => {
    const t = parseTarget(req, reply); if (!t) return;
    const viewerId = req.user?.id || null;
    const seed = await ensureSeeded({ tmdbId: t.tmdbId, mediaType: t.type });
    const items = await getListsForTitle({ tmdbId: t.tmdbId, mediaType: t.type, limit: req.query?.limit || 12, viewerId });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=300, stale-while-revalidate=86400');
    return { items, state: seed.status };
  });

  // Surface A: discover.
  fastify.get('/lists/discover', async (req, reply) => {
    // `preview=N`: los N primeros títulos de cada lista, para pintar las
    // vistas previas del índice sin una petición por lista.
    // `q`: búsqueda por nombre. `hasMore`/`total`: para recorrer TODAS las
    // listas guardadas, no solo la primera página.
    const { sort = 'items_desc', page = '1', limit = '30', preview = '0', q = '' } = req.query || {};
    const viewerId = req.user?.id || null;
    const { results, hasMore, total, totals } = await discoverListsPage({
      sort, page, limit, query: q, viewerId, previewItems: preview,
    });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=300, stale-while-revalidate=86400');
    return { results, hasMore, total, totals };
  });

  // List detail.
  fastify.get('/lists/:id', async (req, reply) => {
    if (!UUID_RE.test(req.params.id)) return reply.status(404).send({ error: 'List not found' });
    const { page = '1', limit = '50' } = req.query || {};
    const viewerId = req.user?.id || null;
    const data = await getCommunityListWithItems({ id: req.params.id, page, limit, viewerId });
    if (!data) return reply.status(404).send({ error: 'List not found' });
    setCommunityCache(req, reply, viewerId, 'public, s-maxage=300');
    return data;
  });
}
