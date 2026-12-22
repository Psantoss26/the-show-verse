// backend/src/lib/accountDeletion.js
// Borrado de datos de la cuenta desde Ajustes: por categorías (la cuenta sigue)
// o la cuenta entera.
//
// Casi todas las tablas cuelgan de `users` con ON DELETE CASCADE, así que
// eliminar la cuenta es borrar su fila. Lo que la cascada no cubre se hace aquí:
//   · `subscriptions` no tiene cascada (historial de cobros): se cancela en
//     Stripe y luego se borra a mano.
//   · Los contadores de me gusta de comentarios y listas ajenos
//     (title_comments.likes, community_lists.likes) se descuentan antes de
//     borrar los me gusta, igual que al quitar uno a mano.
//   · Las cachés de Redis con el id del usuario se borran al final (best-effort:
//     caducan solas igualmente).
// `request_log` no tiene clave foránea a propósito y caduca sola (90 días).

import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { db as defaultDb } from '../db/client.js';
import {
  actorLikes,
  artworkVotes,
  collectionLikes,
  commentLikes,
  communityLists,
  detectionCorrections,
  follows,
  favorites,
  letterboxdOutbox,
  listLikes,
  profileFavorites,
  streamingContentIds,
  streamingDetections,
  streamingDiscards,
  streamingEvents,
  subscriptions,
  titleComments,
  userAchievements,
  userLevelState,
  userListCollaborators,
  userLists,
  userRatings,
  userRecommendations,
  users,
  watchHistory,
  watchProgress,
  watchlist,
} from '../db/schema.js';
import { getRedis } from './redis.js';

/**
 * Categorías que se pueden borrar sin eliminar la cuenta. `outbox` son las
 * acciones de la cola de Letterboxd que dejan de tener sentido: si se borra el
 * historial, no debe salir luego hacia Letterboxd un visionado pendiente.
 */
export const DATA_CATEGORIES = Object.freeze([
  'history',
  'streaming',
  'ratings',
  'favorites',
  'watchlist',
  'lists',
  'social',
  'achievements',
]);

const OUTBOX_ACTIONS = {
  history: ['watch', 'review'],
  ratings: ['rate'],
  favorites: ['like'],
  watchlist: ['watchlist'],
};

// Estados de Stripe que aún pueden cobrar: hay que cancelarlos antes de borrar.
const CANCELLABLE_STATUSES = new Set(['trialing', 'active', 'past_due', 'unpaid', 'incomplete', 'paused']);

/** Normaliza la lista pedida: solo categorías conocidas, sin repetir. */
export function normalizeCategories(input) {
  if (!Array.isArray(input)) return [];
  const wanted = new Set(input.map((value) => String(value || '').trim()));
  return DATA_CATEGORIES.filter((category) => wanted.has(category));
}

/**
 * La confirmación es escribir el nombre de usuario. Sin distinguir mayúsculas
 * (se guardan en minúsculas) ni espacios alrededor; una @ inicial también vale.
 */
export function confirmationMatches(username, typed) {
  const expected = String(username || '').trim().toLowerCase();
  const given = String(typed || '').trim().replace(/^@/, '').toLowerCase();
  return Boolean(expected) && expected === given;
}

// Descuenta los contadores de los comentarios y listas que el usuario marcó
// con me gusta. Va antes de borrar los me gusta (lo usa también la eliminación
// de la cuenta, cuya cascada los borraría sin tocar los contadores).
async function releaseLikeCounters(tx, userId) {
  await tx
    .update(titleComments)
    .set({ likes: sql`GREATEST(0, ${titleComments.likes} - 1)` })
    .where(inArray(
      titleComments.id,
      tx.select({ id: commentLikes.commentId }).from(commentLikes).where(eq(commentLikes.userId, userId)),
    ));
  await tx
    .update(communityLists)
    .set({ likes: sql`GREATEST(0, ${communityLists.likes} - 1)` })
    .where(inArray(
      communityLists.id,
      tx.select({ id: listLikes.listId }).from(listLikes).where(eq(listLikes.userId, userId)),
    ));
}

async function clearCategory(tx, userId, category) {
  switch (category) {
    case 'history':
      await tx.delete(watchHistory).where(eq(watchHistory.userId, userId));
      await tx.delete(watchProgress).where(eq(watchProgress.userId, userId));
      return;
    case 'streaming':
      await tx.delete(detectionCorrections).where(eq(detectionCorrections.userId, userId));
      await tx.delete(streamingDetections).where(eq(streamingDetections.userId, userId));
      await tx.delete(streamingEvents).where(eq(streamingEvents.userId, userId));
      await tx.delete(streamingDiscards).where(eq(streamingDiscards.userId, userId));
      await tx.delete(streamingContentIds).where(eq(streamingContentIds.userId, userId));
      return;
    case 'ratings':
      await tx.delete(userRatings).where(eq(userRatings.userId, userId));
      return;
    case 'favorites':
      await tx.delete(favorites).where(eq(favorites.userId, userId));
      await tx.delete(profileFavorites).where(eq(profileFavorites.userId, userId));
      return;
    case 'watchlist':
      await tx.delete(watchlist).where(eq(watchlist.userId, userId));
      return;
    case 'lists':
      // Arrastra sus elementos, su copia publicada (community_lists) y los
      // me gusta que otros le dieron.
      await tx.delete(userLists).where(eq(userLists.userId, userId));
      // Y sale de las ajenas en las que colabora: lo que añadió se queda.
      await tx.delete(userListCollaborators).where(eq(userListCollaborators.userId, userId));
      return;
    case 'social':
      await releaseLikeCounters(tx, userId);
      await tx.delete(commentLikes).where(eq(commentLikes.userId, userId));
      await tx.delete(listLikes).where(eq(listLikes.userId, userId));
      await tx.delete(collectionLikes).where(eq(collectionLikes.userId, userId));
      await tx.delete(actorLikes).where(eq(actorLikes.userId, userId));
      await tx.delete(titleComments).where(eq(titleComments.userId, userId));
      await tx.delete(artworkVotes).where(eq(artworkVotes.userId, userId));
      await tx.delete(follows).where(or(eq(follows.followerId, userId), eq(follows.followingId, userId)));
      return;
    case 'achievements':
      await tx.delete(userAchievements).where(eq(userAchievements.userId, userId));
      return;
    default:
      throw new Error(`Unknown data category: ${category}`);
  }
}

/**
 * Borra las categorías pedidas en una transacción: o todo o nada. Las cachés
 * derivadas (nivel y recomendaciones) se tiran siempre, para que el perfil se
 * recalcule ya con lo que queda.
 */
export async function clearUserData(userId, categories, { db = defaultDb } = {}) {
  const selected = normalizeCategories(categories);
  if (!userId || selected.length === 0) return { cleared: [] };

  await db.transaction(async (tx) => {
    for (const category of selected) {
      await clearCategory(tx, userId, category);
    }
    const outboxActions = selected.flatMap((category) => OUTBOX_ACTIONS[category] || []);
    if (outboxActions.length > 0) {
      await tx
        .delete(letterboxdOutbox)
        .where(and(eq(letterboxdOutbox.userId, userId), inArray(letterboxdOutbox.action, outboxActions)));
    }
    await tx.delete(userLevelState).where(eq(userLevelState.userId, userId));
    await tx.delete(userRecommendations).where(eq(userRecommendations.userId, userId));
  });

  await purgeUserCaches(userId);
  return { cleared: selected };
}

/**
 * Cancela en Stripe las suscripciones que aún pueden cobrar. Si Stripe falla,
 * lanza: no se elimina una cuenta que seguiría pagando.
 */
export async function cancelBillableSubscriptions(userId, { db = defaultDb, stripe = null } = {}) {
  const rows = await db
    .select({ id: subscriptions.stripeSubscriptionId, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId));
  const billable = rows.filter((row) => row.id && CANCELLABLE_STATUSES.has(row.status));
  if (billable.length === 0) return { cancelled: 0 };
  if (!stripe) {
    const error = new Error('Stripe is not configured; cannot cancel an active subscription');
    error.code = 'STRIPE_UNAVAILABLE';
    throw error;
  }
  for (const row of billable) {
    try {
      await stripe.subscriptions.cancel(row.id);
    } catch (err) {
      // Ya cancelada o inexistente en Stripe: no cobra, se puede seguir.
      if (err?.code === 'resource_missing') continue;
      const error = new Error(`Stripe cancellation failed: ${err?.message || err}`);
      error.code = 'STRIPE_CANCEL_FAILED';
      throw error;
    }
  }
  return { cancelled: billable.length };
}

/**
 * Elimina la cuenta y todo lo que cuelga de ella. Llamar antes a
 * cancelBillableSubscriptions.
 */
export async function deleteUserAccount(userId, { db = defaultDb } = {}) {
  if (!userId) return { deleted: false };
  const deleted = await db.transaction(async (tx) => {
    await releaseLikeCounters(tx, userId);
    await tx.delete(subscriptions).where(eq(subscriptions.userId, userId));
    const rows = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
    return rows.length > 0;
  });
  await purgeUserCaches(userId);
  return { deleted };
}

/** Borra las claves de Redis que llevan el id del usuario (grafo, resumen anual, Hoy). */
export async function purgeUserCaches(userId) {
  const redis = getRedis();
  if (!redis || !userId) return;
  const patterns = [`neural:${userId}:*`, `recap:*:${userId}:*`, `today:*:following:${userId}:*`];
  try {
    for (const match of patterns) {
      let cursor = '0';
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', match, 'COUNT', 500);
        cursor = next;
        if (keys.length > 0) await redis.del(...keys);
      } while (cursor !== '0');
    }
  } catch {
    // Sin Redis o caído: las claves caducan solas.
  }
}
