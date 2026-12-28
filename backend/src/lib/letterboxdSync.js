// src/lib/letterboxdSync.js
// Sincronización con Letterboxd por su feed RSS público (ver letterboxdRss).
// La cuenta se guarda en connected_accounts (provider 'letterboxd'); el
// usuario de Letterboxd y el estado de las pasadas van en metadata.
//
//   - Cada pocas horas (server.js) y al pulsar "Sincronizar ahora" se lee el
//     feed: visionados nuevos del diario (con su fecha y rewatch) y sus
//     puntuaciones. Cada entrada se procesa una vez (guid).
//   - "Me gusta" → Favoritas, una vez por entrada (si luego la quitas de
//     Favoritas, no vuelve).
//   - Reseñas → reseñas de la comunidad en la ficha, a tu nombre y con su
//     aviso de spoilers. Si la borras aquí, no se vuelve a crear.
//   - La watchlist no tiene feed: llega con la exportación oficial.
//   - NUNCA se modifica lo que ya tienes aquí: un título que ya tiene nota
//     conserva la suya y una reseña ya creada no se reescribe, aunque cambien
//     en Letterboxd. Solo se AÑADE lo que falta.
//   - El RSS solo trae las últimas ~50 entradas: el historial completo entra
//     con la exportación oficial (ZIP, o la extensión, que la descarga sola).

import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { connectedAccounts, favorites, titleComments, userRatings, users, watchHistory } from '../db/schema.js';
import {
  letterboxdPreviewTitles,
  letterboxdReviewKey,
  mapLetterboxdCollectionItem,
  mapLetterboxdRatingItem,
  selectLetterboxdHistory,
} from './letterboxdImport.js';
import {
  fetchLetterboxdFeed,
  letterboxdReviewHash,
  nextSeenGuids,
  nextSeenRatings,
  pendingLetterboxdEntries,
  pendingLetterboxdLikes,
  pendingLetterboxdReviews,
} from './letterboxdRss.js';
import {
  claimLetterboxdQueue,
  clearLetterboxdQueue,
  holdLetterboxdQueue,
  pushedWatchKey,
  pushedWatchKeys,
} from './letterboxdPush.js';
import { resolveLetterboxdItems, resolveLetterboxdTitle } from './letterboxdTmdb.js';
import { reviewTextKey } from '../community/reviewText.js';
import { withUserLock } from './userLock.js';

export const LETTERBOXD_PROVIDER = 'letterboxd';

const ratingKey = (item) => `${Number(item.tmdbId)}:${item.mediaType}`;

/**
 * Mezcla `patch` en metadata en la propia BD (jsonb ||): la pasada del RSS y
 * el registro de la exportación escriben campos distintos y ninguna debe
 * pisar los de la otra con una copia vieja.
 */
async function patchMetadata(accountId, patch, conn = db) {
  await conn
    .update(connectedAccounts)
    .set({ metadata: sql`coalesce(${connectedAccounts.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
    .where(eq(connectedAccounts.id, accountId));
}

export async function getLetterboxdAccount(userId) {
  const [account] = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, LETTERBOXD_PROVIDER)))
    .limit(1);
  return account || null;
}

/** Lo que ve el front de la conexión. */
export function letterboxdConnectionView(account) {
  if (!account) return { connected: false };
  const meta = account.metadata || {};
  return {
    connected: true,
    username: meta.username || null,
    connectedAt: account.createdAt,
    lastSyncedAt: meta.lastSyncedAt || null,
    lastResult: meta.lastResult || null,
    lastError: meta.lastError || null,
    extensionSync: meta.extensionSync || null,
    pull: { enabled: letterboxdPullEnabled(account) },
  };
}

/**
 * «Traer de Letterboxd»: si está apagado, ni la pasada periódica del RSS ni
 * la exportación diaria de la extensión traen nada. Sin el campo (cuentas de
 * antes de la opción) cuenta como encendido.
 */
export function letterboxdPullEnabled(account) {
  return account?.metadata?.pull?.enabled !== false;
}

export async function setLetterboxdPull(account, enabled) {
  const pull = { enabled: enabled === true };
  await patchMetadata(account.id, { pull });
  return pull;
}

/**
 * La web importó la exportación completa (descargada por la extensión): se
 * guarda el resumen para mostrarlo en Ajustes.
 */
export async function recordLetterboxdExtensionSync(account, summary = {}) {
  const count = (value) => Math.max(0, Math.floor(Number(value) || 0));
  await patchMetadata(account.id, {
    extensionSync: {
      finishedAt: new Date().toISOString(),
      films: count(summary.films),
      history: count(summary.history),
      ratings: count(summary.ratings),
      missing: count(summary.missing),
    },
  });
}

export async function saveLetterboxdAccount(userId, username, { pull = false } = {}) {
  const existing = await getLetterboxdAccount(userId);
  const sameUser = existing?.metadata?.username === username;
  const metadata = sameUser ? existing.metadata : { username, seenGuids: [], seenRatings: {}, pull: { enabled: pull } };
  if (existing) {
    return db.transaction(async (tx) => {
      const [account] = await tx
        .update(connectedAccounts)
        .set({ metadata })
        .where(eq(connectedAccounts.id, existing.id))
        .returning();
      // Otro usuario de Letterboxd: lo pendiente era para el anterior.
      if (!sameUser) await clearLetterboxdQueue(tx, userId);
      return account;
    });
  }
  // providerUid por usuario de The Show Verse: el nombre de Letterboxd es
  // público y no puede bloquear a nadie que lo use.
  return db.transaction(async (tx) => {
    const [account] = await tx
      .insert(connectedAccounts)
      .values({ userId, provider: LETTERBOXD_PROVIDER, providerUid: `user:${userId}`, metadata })
      .returning();
    await claimLetterboxdQueue(tx, userId, username);
    return account;
  });
}

/**
 * Desconecta la cuenta. Lo pendiente de enviar no se pierde: queda guardado
 * por si se vuelve a conectar el mismo usuario de Letterboxd.
 */
export async function deleteLetterboxdAccount(userId) {
  await db.transaction(async (tx) => {
    const [account] = await tx
      .delete(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, LETTERBOXD_PROVIDER)))
      .returning();
    const username = account?.metadata?.username;
    if (username) await holdLetterboxdQueue(tx, userId, username);
  });
}


/**
 * Puntuaciones del feed: solo las de títulos que aún no tienen nota aquí. Una
 * importación NUNCA modifica lo que el usuario ya tiene (tampoco si la nota
 * cambia luego en Letterboxd): su nota de aquí manda.
 */
async function applyRatings(conn, userId, items) {
  const values = items
    .map((item) => mapLetterboxdRatingItem({ ...item, ratedAt: item.publishedAt }, userId))
    .filter(Boolean);
  if (!values.length) return { imported: 0, updated: 0 };
  const existing = await conn.select().from(userRatings).where(eq(userRatings.userId, userId));
  const rated = new Set(
    existing.filter((row) => row.season == null && row.episode == null).map(ratingKey),
  );
  let imported = 0;
  for (const value of values) {
    if (rated.has(ratingKey(value))) continue;
    const rows = await conn.insert(userRatings).values(value).onConflictDoNothing().returning({ id: userRatings.id });
    rated.add(ratingKey(value));
    imported += rows.length;
  }
  return { imported, updated: 0 };
}

async function applyLikes(conn, userId, items) {
  if (!items.length) return 0;
  const byTitle = new Map(items.map((item) => [ratingKey(item), item]));
  const values = [...byTitle.values()]
    .map((item) => mapLetterboxdCollectionItem({ ...item, addedAt: item.publishedAt }, userId))
    .filter(Boolean);
  if (!values.length) return 0;
  const rows = await conn.insert(favorites).values(values).onConflictDoNothing().returning({ id: favorites.id });
  return rows.length;
}

/**
 * Reseñas del feed → reseñas nativas de la ficha (title_comments). Devuelve
 * el nuevo estado { guid: { id, hash } } (solo de entradas del feed actual:
 * las que salen del feed ya no pueden volver) y cuántas creó o actualizó.
 */
async function applyReviews(conn, userId, items, previous = {}) {
  const state = {};
  for (const item of items) if (previous[item.guid]) state[item.guid] = previous[item.guid];
  const { create, update } = pendingLetterboxdReviews(items, state);
  if (!create.length && !update.length) return { state, created: 0, updated: 0 };

  const [author] = await conn.select().from(users).where(eq(users.id, userId)).limit(1);
  // Reseñas escritas aquí (también las enviadas a Letterboxd, que vuelven por
  // el feed con otros espacios o recortadas): se reconocen por su clave.
  const ownReviews = new Map();
  // Y las que ya tiene con el mismo texto entero (community/reviewText).
  const sameText = new Map();
  const nativeRows = await conn
    .select({ id: titleComments.id, tmdbId: titleComments.tmdbId, mediaType: titleComments.mediaType, body: titleComments.body })
    .from(titleComments)
    .where(and(eq(titleComments.userId, userId), eq(titleComments.source, 'native')));
  for (const row of nativeRows) {
    const key = letterboxdReviewKey(row.tmdbId, row.body);
    if (key && !ownReviews.has(key)) ownReviews.set(key, row.id);
    const full = `${row.tmdbId}|${row.mediaType}|${reviewTextKey(row.body)}`;
    if (!sameText.has(full)) sameText.set(full, row.id);
  }
  let created = 0;
  let updated = 0;
  for (const item of create) {
    // Ya escrita aquí con el mismo texto (p. ej. a mano, o llegada por la
    // importación completa): se enlaza, no se duplica.
    const fullKey = `${item.tmdbId}|${item.mediaType}|${reviewTextKey(item.review.body)}`;
    const existing = sameText.has(fullKey) ? { id: sameText.get(fullKey) } : null;
    let id = existing?.id || ownReviews.get(letterboxdReviewKey(item.tmdbId, item.review.body)) || null;
    if (!id) {
      const [row] = await conn
        .insert(titleComments)
        .values({
          tmdbId: item.tmdbId,
          mediaType: item.mediaType,
          source: 'native',
          userId,
          authorName: author?.displayName || author?.username || 'Usuario',
          authorUsername: author?.username || null,
          authorAvatarUrl: author?.avatarUrl || null,
          authorIsVip: false,
          body: item.review.body,
          likes: 0,
          spoiler: Boolean(item.review.spoiler),
          createdAt: new Date(item.publishedAt),
        })
        .returning({ id: titleComments.id });
      id = row?.id || null;
      if (id) {
        created += 1;
        sameText.set(fullKey, id);
      }
    }
    state[item.guid] = { id, hash: letterboxdReviewHash(item.review) };
  }
  // Una reseña que ya existe aquí NO se toca aunque cambie en Letterboxd: una
  // importación nunca modifica lo que el usuario ya tiene (podría haberla
  // editado aquí). Solo se recuerda el nuevo texto para no volver a mirarla.
  for (const { item, commentId } of update) {
    state[item.guid] = { id: commentId || null, hash: letterboxdReviewHash(item.review) };
  }
  return { state, created, updated };
}

/**
 * Una pasada para una cuenta: lee el feed, añade los visionados nuevos, aplica
 * las puntuaciones nuevas o editadas y guarda el estado en metadata.
 */
export async function syncLetterboxdAccount(
  account,
  { fetchFeed = fetchLetterboxdFeed, resolveTitle = resolveLetterboxdTitle } = {},
) {
  const meta = account.metadata || {};
  const userId = account.userId;
  const now = new Date();
  try {
    // Cada entrada se comprueba en TMDb (id muerto → se busca por título; sin
    // ficha → fuera). Las que no se pudieron comprobar se quedan fuera de esta
    // pasada, sin marcar como vistas: la siguiente las reintenta.
    const { items } = await resolveLetterboxdItems(await fetchFeed(meta.username), resolveTitle);
    // Lo que salió de aquí hacia Letterboxd (lib/letterboxdPush) vuelve en el
    // feed: ese visionado ya está aquí, aunque la fecha en UTC no coincida.
    const pushed = items.length ? await pushedWatchKeys(userId) : new Set();

    const lastResult = await withUserLock(userId, async (tx) => {
      // El estado se vuelve a leer con el turno cogido: otra pasada ha podido
      // guardar estas mismas entradas mientras se leía el feed.
      const [current] = await tx
        .select({ metadata: connectedAccounts.metadata })
        .from(connectedAccounts)
        .where(eq(connectedAccounts.id, account.id))
        .limit(1);
      const state = current?.metadata || meta;
      const { fresh, ratings, edited } = pendingLetterboxdEntries(items, state.seenGuids || [], state.seenRatings);

      let historyImported = 0;
      const freshHistory = fresh.filter((item) => !pushed.has(pushedWatchKey(item.tmdbId, item.watchedAt)));
      if (freshHistory.length) {
        const existing = await tx.select().from(watchHistory).where(eq(watchHistory.userId, userId));
        const values = selectLetterboxdHistory(freshHistory, existing, userId);
        if (values.length) {
          const rows = await tx.insert(watchHistory).values(values).onConflictDoNothing().returning({ id: watchHistory.id });
          historyImported = rows.length;
        }
      }
      const ratingsResult = await applyRatings(tx, userId, ratings);
      const favoritesAdded = await applyLikes(tx, userId, pendingLetterboxdLikes(items, state.likedGuids || []));
      const reviews = await applyReviews(tx, userId, items, state.reviews || {});

      const result = {
        entries: fresh.length,
        edited: edited.length,
        history: historyImported,
        ratings: ratingsResult.imported + ratingsResult.updated,
        favorites: favoritesAdded,
        reviews: reviews.created + reviews.updated,
      };
      await patchMetadata(account.id, {
        seenGuids: nextSeenGuids(items, state.seenGuids || []),
        seenRatings: nextSeenRatings(items),
        likedGuids: items.filter((item) => item.liked).map((item) => item.guid),
        reviews: reviews.state,
        lastSyncedAt: now.toISOString(),
        lastResult: result,
        lastError: null,
      }, tx);
      return result;
    });
    return { ok: true, ...lastResult };
  } catch (err) {
    await patchMetadata(account.id, {
      lastSyncedAt: now.toISOString(),
      lastError: err?.message || 'Error al sincronizar',
    }).catch(() => {});
    return { ok: false, error: err?.message || 'Error al sincronizar', code: err?.code || null };
  }
}

/**
 * Lo que haría «Sincronizar ahora» SIN escribir nada (ni datos ni el estado
 * del feed), para avisar antes de confirmar: cuántos visionados, notas,
 * favoritas y reseñas entrarían y qué títulos. Mismas reglas que
 * syncLetterboxdAccount.
 */
export async function previewLetterboxdSync(
  account,
  { fetchFeed = fetchLetterboxdFeed, resolveTitle = resolveLetterboxdTitle } = {},
) {
  const meta = account.metadata || {};
  const userId = account.userId;
  try {
    const { items } = await resolveLetterboxdItems(await fetchFeed(meta.username), resolveTitle);
    const { fresh, ratings } = pendingLetterboxdEntries(items, meta.seenGuids || [], meta.seenRatings);

    let history = [];
    const pushed = fresh.length ? await pushedWatchKeys(userId) : new Set();
    const freshHistory = fresh.filter((item) => !pushed.has(pushedWatchKey(item.tmdbId, item.watchedAt)));
    if (freshHistory.length) {
      const existing = await db.select().from(watchHistory).where(eq(watchHistory.userId, userId));
      history = selectLetterboxdHistory(freshHistory, existing, userId);
    }

    let newRatings = [];
    const ratingValues = ratings
      .map((item) => mapLetterboxdRatingItem({ ...item, ratedAt: item.publishedAt }, userId))
      .filter(Boolean);
    if (ratingValues.length) {
      const existing = await db.select().from(userRatings).where(eq(userRatings.userId, userId));
      const rated = new Set(existing.filter((row) => row.season == null && row.episode == null).map(ratingKey));
      newRatings = ratingValues.filter((value) => {
        if (rated.has(ratingKey(value))) return false;
        rated.add(ratingKey(value));
        return true;
      });
    }

    let newFavorites = [];
    const likes = pendingLetterboxdLikes(items, meta.likedGuids || []);
    if (likes.length) {
      const existing = await db
        .select({ tmdbId: favorites.tmdbId, mediaType: favorites.mediaType })
        .from(favorites)
        .where(eq(favorites.userId, userId));
      const known = new Set(existing.map(ratingKey));
      newFavorites = likes
        .map((item) => mapLetterboxdCollectionItem(item, userId))
        .filter((value) => {
          if (!value || known.has(ratingKey(value))) return false;
          known.add(ratingKey(value));
          return true;
        });
    }

    let newReviews = [];
    const previous = meta.reviews || {};
    const state = {};
    for (const item of items) if (previous[item.guid]) state[item.guid] = previous[item.guid];
    const { create } = pendingLetterboxdReviews(items, state);
    if (create.length) {
      const own = await db
        .select({ tmdbId: titleComments.tmdbId, body: titleComments.body })
        .from(titleComments)
        .where(and(eq(titleComments.userId, userId), eq(titleComments.source, 'native')));
      const known = new Set(own.map((row) => letterboxdReviewKey(row.tmdbId, row.body)));
      newReviews = create.filter((item) => {
        const key = letterboxdReviewKey(item.tmdbId, item.review.body);
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
    }

    const { count, titles } = letterboxdPreviewTitles([history, newRatings, newFavorites, newReviews]);
    return {
      ok: true,
      entries: fresh.length,
      history: history.length,
      ratings: newRatings.length,
      favorites: newFavorites.length,
      reviews: newReviews.length,
      titleCount: count,
      titles,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'No se pudo leer el feed de Letterboxd', code: err?.code || null };
  }
}

/** Pasada periódica: todas las cuentas conectadas, una detrás de otra. */
export async function syncAllLetterboxdAccounts(log) {
  const accounts = await db
    .select()
    .from(connectedAccounts)
    .where(eq(connectedAccounts.provider, LETTERBOXD_PROVIDER));
  let history = 0;
  let failed = 0;
  for (const account of accounts) {
    if (!account.metadata?.username || !letterboxdPullEnabled(account)) continue;
    const result = await syncLetterboxdAccount(account);
    if (result.ok) history += result.history;
    else failed += 1;
    // Sin ráfagas contra Letterboxd.
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  log?.info?.({ accounts: accounts.length, history, failed }, 'letterboxd rss sync done');
  return { accounts: accounts.length, history, failed };
}
