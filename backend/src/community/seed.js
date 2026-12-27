// backend/src/community/seed.js
import { db } from '../db/client.js';
import { titleCommunityState, titleComments, titleSentiment } from '../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { seedDecision, nextRetryDate, SEEDING_TIMEOUT_MS } from './state.js';
import { resolveTraktId, getComments, getListsContaining, getUserListItems, getSentiments } from './trakt.js';
import { posterUrl } from './normalize.js';
import { selectTraktListsToImport, TRAKT_LIST_CANDIDATES } from './listQuality.js';
import { collectTitleComments } from './commentsFetch.js';
import { createEnglishSentiment } from './englishSentiment.js';
import { buildHeuristicSentiment, needsEnglishSentiment, pairSentimentTexts, savedSpanishTexts } from './sentiment.js';
import { translateManyToEs } from './translate.js';
import { upsertSentiment, upsertCommunityList, insertListMemberships, syncCommunityListItemCounts } from './store.js';
import { tmdbDetails } from '../dashboard/tmdb.js';

const commentsCacheInflight = new Map();
// Los comentarios guardados se renuevan cada semana (en segundo plano, al abrir
// la sección): así llegan los nuevos y se actualizan los me gusta y las
// respuestas, que ordenan Populares. Sin esto, un título cacheado no volvía a
// preguntar a Trakt nunca.
const COMMENTS_CACHE_MAX_AGE_DAYS = 7;
const COMMENTS_CACHE_MAX_AGE_MS = COMMENTS_CACHE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

function commentsCacheKey(tmdbId, mediaType) {
  return `${mediaType}:${Number(tmdbId)}`;
}

function startCommentsCacheRefresh(args) {
  const key = commentsCacheKey(args.tmdbId, args.mediaType);
  const existing = commentsCacheInflight.get(key);
  if (existing) return existing;
  const promise = refreshCommentsCache(args).finally(() => {
    if (commentsCacheInflight.get(key) === promise) commentsCacheInflight.delete(key);
  });
  commentsCacheInflight.set(key, promise);
  return promise;
}

// Comentarios de Trakt del título (ver commentsFetch.js: hasta 500 por me
// gusta, más los últimos).
function fetchTitleComments({ type, traktId, tmdbId, mediaType }) {
  return collectTitleComments({ getComments, type, traktId, tmdbId, mediaType });
}

// Guarda los comentarios de Trakt. Los que ya estaban actualizan sus me gusta y
// respuestas (Populares y el orden por likes van por ellos) en vez de quedarse
// con los del primer día.
// El objetivo del conflicto es el índice único PARCIAL de external_id: hace
// falta su misma condición para que PostgreSQL lo reconozca.
async function saveTraktComments(rows) {
  if (!rows.length) return;
  await db.insert(titleComments).values(rows)
    .onConflictDoUpdate({
      target: titleComments.externalId,
      targetWhere: sql`${titleComments.externalId} IS NOT NULL`,
      set: { likes: sql`excluded.likes`, replies: sql`excluded.replies`, lang: sql`excluded.lang` },
    });
}

export async function getState({ tmdbId, mediaType }) {
  const [row] = await db
    .select().from(titleCommunityState)
    .where(and(eq(titleCommunityState.tmdbId, Number(tmdbId)), eq(titleCommunityState.mediaType, mediaType)))
    .limit(1);
  return row || null;
}

// Atomically claim the seed lock. Returns true if THIS caller should seed.
async function claimSeedLock({ tmdbId, mediaType }) {
  // Upsert a 'pending' row if absent, then flip pending/failed→seeding atomically.
  await db.insert(titleCommunityState)
    .values({ tmdbId: Number(tmdbId), mediaType, status: 'pending' })
    .onConflictDoNothing({ target: [titleCommunityState.tmdbId, titleCommunityState.mediaType] });

  const claimed = await db.execute(sql`
    UPDATE title_community_state
       SET status = 'seeding', updated_at = now()
     WHERE tmdb_id = ${Number(tmdbId)} AND media_type = ${mediaType}
       AND ( (status IN ('pending','failed') AND (next_retry_at IS NULL OR next_retry_at < now()))
             OR (status = 'seeding' AND updated_at < now() - interval '3 minutes') )
    RETURNING tmdb_id`);
  return (claimed?.rows?.length || claimed?.length || 0) > 0;
}

// Temas oficiales de Trakt, con el original en inglés y su traducción. Devuelve
// si se han guardado. `saved` es la fila que ya hay en español: se aprovecha, y un
// fallo del traductor (devuelve el original) no puede pisarla.
async function saveTraktSentiment({ tmdbId, mediaType, traktId, commentCount = 0, saved = null }) {
  const ts = await getSentiments({ type: mediaType, traktId }).catch(() => null);
  if (!ts) return false;
  let untranslated = false;
  const [good, bad] = await Promise.all(['good', 'bad'].map(async (side) => {
    const texts = ts[side].map((x) => String(x?.sentiment || '').trim()).filter(Boolean);
    const kept = saved && savedSpanishTexts(saved[side], texts);
    if (kept) return pairSentimentTexts(texts, kept);
    const pairs = pairSentimentTexts(texts, await translateManyToEs(texts));
    if (pairs.some((x) => x.text_es === x.text_en)) untranslated = true;
    return pairs;
  }));
  if (!good.length && !bad.length) return false;
  if (saved && untranslated) return false;
  await upsertSentiment({
    tmdbId, mediaType, good, bad,
    provider: 'trakt', model: null,
    sourceCommentCount: ts.commentCount || commentCount, isProvisional: false,
  });
  return true;
}

async function getSentimentRow({ tmdbId, mediaType }) {
  const [row] = await db.select().from(titleSentiment)
    .where(and(eq(titleSentiment.tmdbId, Number(tmdbId)), eq(titleSentiment.mediaType, mediaType)))
    .limit(1);
  return row || null;
}

export const ensureEnglishSentiment = createEnglishSentiment({
  needsEnglish: async (target) => needsEnglishSentiment(await getSentimentRow(target)),
  async refresh({ tmdbId, mediaType }) {
    const [state, saved] = await Promise.all([getState({ tmdbId, mediaType }), getSentimentRow({ tmdbId, mediaType })]);
    if (!state?.traktId || !saved) return false;
    return saveTraktSentiment({
      tmdbId: Number(tmdbId), mediaType, traktId: state.traktId,
      commentCount: state.commentCount || 0, saved,
    });
  },
});

export async function runSeed({ tmdbId, mediaType }) {
  const numId = Number(tmdbId);
  try {
    const resolved = await resolveTraktId({ type: mediaType, tmdbId: numId });
    if (!resolved.ok) throw new Error('trakt resolve failed');
    // Title confirmed not on Trakt → ready but empty (works with natives going forward).
    if (!resolved.traktId) {
      await markReady({ tmdbId: numId, mediaType, traktId: null, commentCount: 0 });
      return;
    }
    // Hasta 500 por me gusta y los 100 más recientes (commentsFetch.js). Las
    // pestañas posteriores consultan PostgreSQL, sin volver a Trakt.
    const rows = await fetchTitleComments({
      type: mediaType,
      traktId: resolved.traktId,
      tmdbId: numId,
      mediaType,
    });
    await saveTraktComments(rows);

    // Sentiment: copia el sentimiento OFICIAL de Trakt (calidad "como Trakt": temas que
    // Trakt precomputa a partir de los comentarios), en inglés y traducido a español. Es rápido (1-2
    // llamadas HTTP) y va ANTES de las listas (más lentas) para que aparezca cuanto antes.
    // Fallback al heurístico sobre los comentarios copiados si Trakt no tiene sentimiento.
    const sentimentDone = await saveTraktSentiment({
      tmdbId: numId, mediaType, traktId: resolved.traktId, commentCount: rows.length,
    });
    if (!sentimentDone && rows.length) {
      const heur = buildHeuristicSentiment(rows.map((r) => ({ body: r.body })));
      await upsertSentiment({
        tmdbId: numId, mediaType, good: heur.good, bad: heur.bad,
        provider: 'heuristic', model: null, sourceCommentCount: rows.length, isProvisional: false,
      });
    }

    // Copy up to 12 lists that contain this title (las que enseña la ficha), solo
    // las populares y apropiadas (listQuality.js) (best-effort: a list-copy failure must not
    // fail the whole seed — comments/sentiment already succeeded by this point). Slower than
    // the rest (fetches list items + hydrates preview posters), so it runs last before ready.
    try {
      const { items: listItems } = await getListsContaining({ type: mediaType, traktId: resolved.traktId, tab: 'popular', page: 1, limit: TRAKT_LIST_CANDIDATES });
      for (const listRow of selectTraktListsToImport(listItems)) {
        // preview posters (best-effort): first 5 items of the list
        let members = [];
        if (listRow.ownerUsername && listRow.slug) {
          const its = await getUserListItems({ username: listRow.ownerUsername, listSlug: listRow.slug, page: 1, limit: 150 });
          members = its.map((it) => {
            const m = it.movie || it.show; const isTv = !!it.show;
            const itemTmdbId = m?.ids?.tmdb; if (!itemTmdbId) return null;
            return { tmdbId: itemTmdbId, mediaType: isTv ? 'tv' : 'movie', title: m?.title || null,
              posterPath: null, voteAverage: null }; // hydrated below for the first 5 (preview posters); rest stay null
          }).filter(Boolean).slice(0, 150);
        }
        // Hidrata el poster de los primeros 5 miembros vía TMDb (coste acotado);
        // el resto se queda con posterPath:null (hidratación completa es mejora futura).
        for (const m of members.slice(0, 5)) {
          try {
            const d = await tmdbDetails(m.mediaType === 'tv' ? 'tv' : 'movie', m.tmdbId);
            m.posterPath = d?.poster_path || null;
            m.voteAverage = Number.isFinite(Number(d?.vote_average)) ? Number(d.vote_average) : null;
          } catch {
            // best-effort: deja posterPath en null si TMDb falla
          }
        }
        const previews = members.slice(0, 5).map((m) => posterUrl(m.posterPath)).filter(Boolean);
        const listId = await upsertCommunityList({ ...listRow, copiedItemCount: members.length, previewPosters: previews });
        // Always record the seeding title's own membership in the copied list, even when it
        // isn't among the (possibly truncated to 150) fetched members — otherwise a title that
        // sits beyond position 150 in a large list would never show up in getListsForTitle for
        // that list, permanently, since ready titles are frozen.
        const membershipItems = [...members];
        if (!membershipItems.some((m) => Number(m.tmdbId) === numId && m.mediaType === mediaType)) {
          membershipItems.push({ tmdbId: numId, mediaType, position: members.length });
        }
        await insertListMemberships(listId, membershipItems);
        // `item_count` = lo copiado, no el total de Trakt (ver store.js).
        await syncCommunityListItemCounts([listId]);
      }
    } catch (listErr) {
      // Swallow: list-copy is a bonus feature, not core to community seeding.
      console.error(`[community/seed] list copy failed for ${mediaType}:${numId}:`, listErr?.message || listErr);
    }

    // Title is READY: comments + lists + sentiment all persisted.
    await markReady({ tmdbId: numId, mediaType, traktId: resolved.traktId, commentCount: rows.length });
  } catch (err) {
    await markFailed({ tmdbId: numId, mediaType, error: String(err?.message || err).slice(0, 300) });
  }
}

async function markReady({ tmdbId, mediaType, traktId, commentCount }) {
  await db.update(titleCommunityState)
    .set({ status: 'ready', traktId, commentCount, commentsCachedAt: new Date(), seededAt: new Date(), error: null, updatedAt: new Date() })
    .where(and(eq(titleCommunityState.tmdbId, tmdbId), eq(titleCommunityState.mediaType, mediaType)));
}

async function markFailed({ tmdbId, mediaType, error }) {
  const cur = await getState({ tmdbId, mediaType });
  const attempts = (cur?.attempts || 0) + 1;
  await db.update(titleCommunityState)
    .set({ status: 'failed', error, attempts, nextRetryAt: nextRetryDate(attempts), updatedAt: new Date() })
    .where(and(eq(titleCommunityState.tmdbId, tmdbId), eq(titleCommunityState.mediaType, mediaType)));
}

export async function ensureSeeded({ tmdbId, mediaType, waitForCommentsCache = false }) {
  const state = await getState({ tmdbId, mediaType });
  const cacheKey = commentsCacheKey(tmdbId, mediaType);
  const cacheExpired = !!state?.commentsCachedAt
    && Date.now() - new Date(state.commentsCachedAt).getTime() > COMMENTS_CACHE_MAX_AGE_MS;
  if (state?.status === 'ready' && (!state.commentsCachedAt || cacheExpired)) {
    const claimed = await claimCommentsCache({ tmdbId, mediaType });
    let refresh = commentsCacheInflight.get(cacheKey);
    if (claimed) {
      refresh = startCommentsCacheRefresh({ tmdbId, mediaType, traktId: state.traktId });
    }
    // Solo se espera la PRIMERA vez (sin caché todavía); la renovación semanal
    // va en segundo plano y se sirve lo guardado.
    if (waitForCommentsCache && !state.commentsCachedAt) await refresh?.catch(() => {});
    return { status: 'ready' };
  }
  if (state?.status === 'comments_seeding') {
    const stale = Date.now() - new Date(state.updatedAt || 0).getTime() > SEEDING_TIMEOUT_MS;
    let refresh = commentsCacheInflight.get(cacheKey);
    if (stale) {
      const claimed = await claimCommentsCache({ tmdbId, mediaType });
      if (claimed) {
        refresh = startCommentsCacheRefresh({ tmdbId, mediaType, traktId: state.traktId });
      }
    }
    if (waitForCommentsCache) await refresh?.catch(() => {});
    // El contenido base sigue listo; la ampliación del caché es en segundo plano.
    return { status: 'ready' };
  }
  const decision = seedDecision(state);
  if (decision !== 'seed') return { status: state?.status || 'pending' };
  const shouldSeed = await claimSeedLock({ tmdbId, mediaType });
  if (shouldSeed) {
    // Fire-and-forget: don't block the request.
    runSeed({ tmdbId, mediaType }).catch(() => {});
  }
  return { status: 'seeding' };
}

async function claimCommentsCache({ tmdbId, mediaType }) {
  const claimed = await db.execute(sql`
    UPDATE title_community_state
       SET status = 'comments_seeding', updated_at = now()
     WHERE tmdb_id = ${Number(tmdbId)} AND media_type = ${mediaType}
       AND (
         (status = 'ready' AND (
           comments_cached_at IS NULL
           OR comments_cached_at < now() - ${`${COMMENTS_CACHE_MAX_AGE_DAYS} days`}::interval
         ))
         OR (status = 'comments_seeding' AND updated_at < now() - interval '3 minutes')
       )
    RETURNING tmdb_id`);
  return (claimed?.rows?.length || claimed?.length || 0) > 0;
}

async function refreshCommentsCache({ tmdbId, mediaType, traktId }) {
  try {
    if (!traktId) {
      await db.update(titleCommunityState)
        .set({ status: 'ready', commentsCachedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(titleCommunityState.tmdbId, Number(tmdbId)), eq(titleCommunityState.mediaType, mediaType)));
      return;
    }
    const rows = await fetchTitleComments({
      type: mediaType,
      traktId,
      tmdbId,
      mediaType,
    });
    await saveTraktComments(rows);
    await db.update(titleCommunityState)
      .set({
        status: 'ready',
        commentCount: rows.length,
        commentsCachedAt: new Date(),
        updatedAt: new Date(),
        error: null,
      })
      .where(and(eq(titleCommunityState.tmdbId, Number(tmdbId)), eq(titleCommunityState.mediaType, mediaType)));
  } catch (error) {
    // Mantener el estado recuperable; tras el lease de 3 minutos otra visita
    // podrá reintentar si Trakt falla temporalmente.
    await db.update(titleCommunityState)
      .set({ status: 'comments_seeding', updatedAt: new Date(), error: String(error?.message || error).slice(0, 300) })
      .where(and(eq(titleCommunityState.tmdbId, Number(tmdbId)), eq(titleCommunityState.mediaType, mediaType)))
      .catch(() => {});
  }
}
