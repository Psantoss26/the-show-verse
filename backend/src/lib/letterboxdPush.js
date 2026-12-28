// src/lib/letterboxdPush.js
// Envío a Letterboxd de lo que el usuario hace aquí (la otra dirección de
// letterboxdSync). Letterboxd no tiene API pública de escritura: lo registra
// la extensión con la sesión de letterboxd.com de ese navegador, igual que la
// propia web. El backend solo guarda la cola (letterboxd_outbox):
//
//   - Opción de Ajustes, apagada por defecto: metadata.push = { enabled, since }
//     en la cuenta de Letterboxd (connected_accounts). Apagada, no se encola nada.
//   - Desconectar la cuenta no vacía la cola: queda guardada para ese usuario
//     de Letterboxd (payload.heldFor) y sale si vuelve a conectarlo y activa el
//     envío. Con otro usuario de Letterboxd se descarta (claimLetterboxdQueue).
//   - Solo películas. Solo lo hecho desde la activación: no se rellena el pasado.
//   - Las rutas de escritura (history, ratings, favorites, watchlist y reseñas)
//     llaman a enqueueLetterboxdPush; los visionados de la detección de
//     plataformas y de «Continuar viendo» también (enqueueLetterboxdWatch).
//   - Visionado y reseña esperan unos minutos y salen juntos, con la nota y el
//     me gusta, en una sola entrada del diario (composeLetterboxdPushItems).
//   - Las importaciones escriben en la BD sin pasar por ellas, así que nunca
//     se reenvían a Letterboxd.
//   - Nota, me gusta y watchlist son un ESTADO: solo cuenta el último que el
//     usuario dejó (el pendiente anterior del mismo título se sustituye).
//     Visionados y reseñas son entradas: una por acción.
//   - La extensión pide los pendientes (GET /letterboxd/outbox con su token) y
//     confirma cada uno (POST /letterboxd/outbox/ack). Un fallo se reintenta
//     con espera creciente (payload.retryAt, letterboxdRetryDelayMs) hasta
//     MAX_ATTEMPTS y luego queda como 'failed' con su error.
//   - «Enviar ahora» libera la cola antes de pedir el envío a la extensión
//     (releaseLetterboxdPush): lo fallido vuelve a pendiente y nada espera ni
//     al margen de los visionados ni al reintento.
//   - Para que el RSS no lo traiga de vuelta duplicado, letterboxdSync se salta
//     los visionados del diario que salieron de aquí (pushedWatchKeys).

import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '../db/client.js';
import { connectedAccounts, favorites, letterboxdOutbox, userRatings, users, watchHistory } from '../db/schema.js';

export const LETTERBOXD_PUSH_ACTIONS = ['watch', 'rate', 'like', 'watchlist', 'review'];
/** Acciones que guardan un estado: el último pendiente sustituye a los anteriores. */
const STATE_ACTIONS = new Set(['rate', 'like', 'watchlist']);
export const MAX_ATTEMPTS = 12;
/** Espera tras el n-ésimo fallo: 2, 4, 8… minutos, como mucho 6 horas (12 intentos ≈ 1,5 días). */
const RETRY_BASE_MS = 2 * 60 * 1000;
const RETRY_MAX_MS = 6 * 60 * 60 * 1000;
export function letterboxdRetryDelayMs(attempts) {
  const n = Math.max(1, Number(attempts) || 1);
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (n - 1));
}
/** Marcas internas del payload que no viajan a la extensión. */
const INTERNAL_PAYLOAD_KEYS = ['retryAt', 'releasedAt', 'leaseUntil', 'leaseBy', 'heldFor'];
/**
 * Reserva de lo entregado (payload.leaseUntil / leaseBy): mientras dure, otro
 * dispositivo (la extensión del ordenador y la app Android envían los dos) no
 * recibe esas filas. Sin reserva, dos pasadas a la vez duplicarían entradas
 * del diario. Si quien la tiene no confirma, caduca y vuelven a salir.
 */
export const LETTERBOXD_LEASE_MS = 10 * 60 * 1000;
/** Pidió la cola hace menos de esto: cuenta como «hay quien envía». */
const SENDER_RECENT_MS = 2 * 60 * 60 * 1000;
const publicPayload = (payload) => {
  const out = { ...(payload || {}) };
  for (const key of INTERNAL_PAYLOAD_KEYS) delete out[key];
  return out;
};
const BATCH_LIMIT = 20;
const ERROR_MAX = 300;

/** Estado de la opción guardado en metadata. */
export function letterboxdPushSettings(account) {
  const push = account?.metadata?.push || {};
  return { enabled: push.enabled === true, since: push.since || null };
}

/**
 * Nota de aquí (1-10) → valor de Letterboxd (1-10 en medias estrellas:
 * 7 = 3,5 estrellas). null = quitar la nota.
 */
export function letterboxdRatingValue(rating) {
  if (rating == null) return null;
  const value = Number(rating);
  if (!Number.isFinite(value)) return null;
  return Math.min(10, Math.max(1, Math.round(value)));
}

/** Día del visionado en la zona horaria del usuario (YYYY-MM-DD), como lo apunta Letterboxd. */
export function letterboxdViewingDate(watchedAt, timeZone = 'Europe/Madrid') {
  const date = new Date(watchedAt);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * ¿Entra esta acción en la cola? Solo películas, solo con la opción activada
 * y, para los visionados, solo los posteriores a la activación (un visionado
 * con fecha antigua es pasado: no se rellena el diario de Letterboxd).
 */
export function shouldQueueLetterboxdPush(settings, { action, mediaType, tmdbId, watchedAt } = {}) {
  if (!settings?.enabled || !settings.since) return false;
  if (mediaType !== 'movie' || !LETTERBOXD_PUSH_ACTIONS.includes(action)) return false;
  if (!Number.isInteger(Number(tmdbId)) || Number(tmdbId) <= 0) return false;
  if (action === 'watch') {
    const at = new Date(watchedAt).getTime();
    // Margen de un día: marcar como visto "ayer" justo después de activarla.
    if (!Number.isFinite(at) || at < new Date(settings.since).getTime() - 24 * 60 * 60 * 1000) return false;
  }
  return true;
}

/** Clave día de un visionado enviado, igual que el RSS lo devuelve: "tmdbId:YYYY-MM-DD". */
export const pushedWatchKey = (tmdbId, date) => `${Number(tmdbId)}:${String(date || '').slice(0, 10)}`;

async function getAccount(userId) {
  const [account] = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, 'letterboxd')))
    .limit(1);
  return account || null;
}

async function userTimeZone(userId) {
  const [row] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.timezone || 'Europe/Madrid';
}

/** Lo que aún no ha salido: pendiente de enviar o fallido. */
const unsent = (userId) => and(eq(letterboxdOutbox.userId, userId), inArray(letterboxdOutbox.status, ['pending', 'failed']));

async function deleteQueuedState(conn, userId, action, tmdbId) {
  await conn
    .delete(letterboxdOutbox)
    .where(and(unsent(userId), eq(letterboxdOutbox.action, action), eq(letterboxdOutbox.tmdbId, tmdbId)));
}

/** Se desconecta la cuenta: lo que no ha salido queda guardado para ese usuario de Letterboxd. */
export async function holdLetterboxdQueue(conn, userId, username) {
  await conn
    .update(letterboxdOutbox)
    .set({ payload: sql`${letterboxdOutbox.payload} || ${JSON.stringify({ heldFor: username })}::jsonb` })
    .where(unsent(userId));
}

/** Se conecta una cuenta: recupera lo guardado para ella y descarta lo demás. */
export async function claimLetterboxdQueue(conn, userId, username) {
  await conn
    .delete(letterboxdOutbox)
    .where(and(unsent(userId), sql`${letterboxdOutbox.payload}->>'heldFor' IS DISTINCT FROM ${username}`));
  await conn
    .update(letterboxdOutbox)
    .set({ payload: sql`${letterboxdOutbox.payload} - 'heldFor'` })
    .where(unsent(userId));
}

/** Vacía lo que no ha salido; lo ya enviado se queda (lo necesita el RSS). */
export async function clearLetterboxdQueue(conn, userId) {
  await conn.delete(letterboxdOutbox).where(unsent(userId));
}

/**
 * Encola una acción del usuario si la opción está activada. Nunca lanza: un
 * fallo aquí no puede tumbar la acción en The Show Verse.
 *
 * @param entry { action, tmdbId, mediaType, payload, watchedAt }
 */
export async function enqueueLetterboxdPush(userId, entry, log) {
  try {
    if (entry?.mediaType !== 'movie') return false;
    const account = await getAccount(userId);
    const settings = letterboxdPushSettings(account);
    const tmdbId = Number(entry.tmdbId);
    if (!shouldQueueLetterboxdPush(settings, entry)) {
      // Sin cuenta o con el envío apagado puede quedar un estado guardado de
      // antes: ya no es el actual y no debe salir al volver a conectar.
      if (!settings.enabled && STATE_ACTIONS.has(entry.action) && Number.isInteger(tmdbId)) {
        await deleteQueuedState(db, userId, entry.action, tmdbId);
      }
      return false;
    }

    const payload = { ...((typeof entry.payload === 'function' ? await entry.payload() : entry.payload) || {}) };
    if (entry.action === 'watch') {
      payload.date = letterboxdViewingDate(entry.watchedAt, await userTimeZone(userId));
    }
    await db.transaction(async (tx) => {
      if (STATE_ACTIONS.has(entry.action)) {
        await deleteQueuedState(tx, userId, entry.action, tmdbId);
      }
      await tx.insert(letterboxdOutbox).values({ userId, action: entry.action, tmdbId, payload });
    });
    return true;
  } catch (err) {
    log?.warn?.({ err }, 'letterboxd push enqueue failed');
    return false;
  }
}

/**
 * Visionado recién guardado en watch_history (a mano, por la detección de una
 * plataforma o al cerrar «Continuar viendo») → cola. Las importaciones no
 * pasan por aquí: nunca se reenvían a Letterboxd.
 */
export function enqueueLetterboxdWatch(userId, item, log) {
  if (!item?.id) return Promise.resolve(false);
  return enqueueLetterboxdPush(userId, {
    action: 'watch',
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    watchedAt: item.watchedAt,
    payload: async () => ({
      historyId: item.id,
      rewatch: await isMovieRewatch(userId, item.tmdbId, item.id, item.watchedAt),
    }),
  }, log);
}

/**
 * Deshacer antes de que salga: un visionado o una reseña borrados aquí que
 * aún no se enviaron se quitan de la cola (lo ya enviado se queda en
 * Letterboxd). `ids` son ids de watch_history o de title_comments.
 */
export async function cancelLetterboxdPush(userId, action, key, ids, log) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(String);
  if (!list.length) return 0;
  try {
    const rows = await db
      .delete(letterboxdOutbox)
      .where(and(
        eq(letterboxdOutbox.userId, userId),
        eq(letterboxdOutbox.action, action),
        inArray(letterboxdOutbox.status, ['pending', 'failed']),
        inArray(sql`${letterboxdOutbox.payload}->>${key}`, list),
      ))
      .returning({ id: letterboxdOutbox.id });
    return rows.length;
  } catch (err) {
    log?.warn?.({ err }, 'letterboxd push cancel failed');
    return 0;
  }
}

/**
 * Margen antes de enviar un visionado o una reseña: la nota, el me gusta y la
 * reseña de una película suelen llegar unos minutos después del visionado
 * (sobre todo si lo registró la detección de una plataforma). Esperando, el
 * visionado sale como UNA entrada del diario con todo, que es lo que se ve en
 * Letterboxd; la nota y el me gusta sueltos no aparecen en el diario.
 */
export const LETTERBOXD_ENTRY_SETTLE_MS = 10 * 60 * 1000;

/**
 * Filas pendientes de la cola (en orden) → lo que la extensión envía.
 *   - Visionados y reseñas esperan LETTERBOXD_ENTRY_SETTLE_MS desde que entraron.
 *   - Cada visionado lleva la nota y el me gusta actuales del título y, si hay
 *     una reseña pendiente de esa película, su texto: una sola entrada del
 *     diario. `mergedIds` son las filas que esa entrada confirma también.
 *   - Una reseña cuya película tiene un visionado pendiente espera a ir con él.
 *     Sin visionado, sale sola con la nota y el me gusta actuales.
 */
export function composeLetterboxdPushItems(allRows, {
  ratings = new Map(),
  liked = new Set(),
  now = Date.now(),
  settleMs = LETTERBOXD_ENTRY_SETTLE_MS,
} = {}) {
  // Liberada con «Enviar ahora» (payload.releasedAt): no espera el margen.
  const settled = (row) => Boolean(row.payload?.releasedAt) || now - new Date(row.createdAt).getTime() >= settleMs;
  // Falló hace poco: espera a su reintento (payload.retryAt).
  const waiting = (row) => {
    const at = new Date(row.payload?.retryAt || 0).getTime();
    return Number.isFinite(at) && at > now;
  };
  const rows = allRows.filter((row) => !waiting(row));
  const state = (tmdbId) => ({ rating: ratings.get(tmdbId) ?? null, liked: liked.has(tmdbId) });
  // Con todas las filas: una reseña espera también al visionado que aguarda su reintento.
  const watchFilms = new Set(allRows.filter((row) => row.action === 'watch').map((row) => row.tmdbId));

  // Reseña que acompaña a cada visionado listo (la más antigua de su película).
  const reviewFor = new Map();
  const merged = new Set();
  for (const row of rows) {
    if (row.action !== 'watch' || !settled(row)) continue;
    const review = rows.find((other) => other.action === 'review' && other.tmdbId === row.tmdbId && !merged.has(other.id));
    if (review) {
      merged.add(review.id);
      reviewFor.set(row.id, review);
    }
  }

  const items = [];
  for (const row of rows) {
    const base = { id: row.id, action: row.action, tmdbId: row.tmdbId, attempts: row.attempts, ...publicPayload(row.payload) };
    if (row.action === 'watch') {
      if (!settled(row)) continue;
      const review = reviewFor.get(row.id);
      items.push({
        ...base,
        ...state(row.tmdbId),
        ...(review
          ? { review: { body: review.payload?.body, spoiler: Boolean(review.payload?.spoiler) }, mergedIds: [review.id] }
          : {}),
      });
    } else if (row.action === 'review') {
      if (merged.has(row.id) || watchFilms.has(row.tmdbId) || !settled(row)) continue;
      items.push({ ...base, ...state(row.tmdbId) });
    } else if (row.action === 'rate') {
      items.push({ ...base, rating: letterboxdRatingValue(row.payload?.rating) });
    } else {
      items.push(base);
    }
  }
  return items;
}

/** Lo que la extensión tiene que enviar, en orden (ver composeLetterboxdPushItems). */
export async function pendingLetterboxdPush(userId, { limit = BATCH_LIMIT, now = Date.now(), settleMs, senderId = null } = {}) {
  if (senderId) await markLetterboxdSender(senderId, now);
  const settings = letterboxdPushSettings(await getAccount(userId));
  if (!settings.enabled) return { enabled: false, items: [] };
  const nowIso = new Date(now).toISOString();
  const lessor = senderId || 'anon';

  const rows = await db
    .select()
    .from(letterboxdOutbox)
    .where(and(
      eq(letterboxdOutbox.userId, userId),
      eq(letterboxdOutbox.status, 'pending'),
      // Las que esperan su reintento no ocupan el lote: no frenan a las demás.
      sql`(${letterboxdOutbox.payload}->>'retryAt' IS NULL OR (${letterboxdOutbox.payload}->>'retryAt')::timestamptz <= ${nowIso}::timestamptz)`,
      // Reservadas por otro dispositivo que aún las está enviando: fuera.
      notLeasedByOther(lessor, nowIso),
    ))
    .orderBy(asc(letterboxdOutbox.createdAt))
    .limit(limit);

  const entryIds = [...new Set(rows.filter((row) => row.action === 'watch' || row.action === 'review').map((row) => row.tmdbId))];
  const ratings = new Map();
  const liked = new Set();
  if (entryIds.length) {
    const ratingRows = await db
      .select({ tmdbId: userRatings.tmdbId, rating: userRatings.rating })
      .from(userRatings)
      .where(and(
        eq(userRatings.userId, userId),
        eq(userRatings.mediaType, 'movie'),
        inArray(userRatings.tmdbId, entryIds),
        sql`${userRatings.season} IS NULL AND ${userRatings.episode} IS NULL`,
      ));
    for (const row of ratingRows) ratings.set(row.tmdbId, letterboxdRatingValue(row.rating));
    const favoriteRows = await db
      .select({ tmdbId: favorites.tmdbId })
      .from(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.mediaType, 'movie'), inArray(favorites.tmdbId, entryIds)));
    for (const row of favoriteRows) liked.add(row.tmdbId);
  }

  const composed = composeLetterboxdPushItems(rows, { ratings, liked, now, ...(settleMs != null ? { settleMs } : {}) });
  if (!composed.length) return { enabled: true, items: [] };

  // Reserva atómica: si otro dispositivo se adelantó con alguna fila, esa
  // entrada no sale en esta pasada.
  const ids = composed.flatMap((item) => [item.id, ...(item.mergedIds || [])]);
  const lease = JSON.stringify({ leaseUntil: new Date(now + LETTERBOXD_LEASE_MS).toISOString(), leaseBy: lessor });
  const leasedRows = await db
    .update(letterboxdOutbox)
    .set({ payload: sql`${letterboxdOutbox.payload} || ${lease}::jsonb` })
    .where(and(
      eq(letterboxdOutbox.userId, userId),
      eq(letterboxdOutbox.status, 'pending'),
      inArray(letterboxdOutbox.id, ids),
      notLeasedByOther(lessor, nowIso),
    ))
    .returning({ id: letterboxdOutbox.id });
  const leased = new Set(leasedRows.map((row) => row.id));
  return {
    enabled: true,
    items: composed.filter((item) => [item.id, ...(item.mergedIds || [])].every((id) => leased.has(id))),
  };
}

function notLeasedByOther(lessor, nowIso) {
  return sql`(${letterboxdOutbox.payload}->>'leaseUntil' IS NULL OR (${letterboxdOutbox.payload}->>'leaseUntil')::timestamptz <= ${nowIso}::timestamptz OR ${letterboxdOutbox.payload}->>'leaseBy' = ${lessor})`;
}

/** Apunta en la fila del dispositivo (connected_accounts netflix) que pidió la cola. */
async function markLetterboxdSender(accountId, now) {
  await db
    .update(connectedAccounts)
    .set({ metadata: sql`coalesce(${connectedAccounts.metadata}, '{}'::jsonb) || ${JSON.stringify({ letterboxdPushPolledAt: new Date(now).toISOString() })}::jsonb` })
    .where(eq(connectedAccounts.id, accountId));
}

/**
 * Resultado de la extensión: [{ id, ok, error?, retry? }]. retry=false (p. ej.
 * la película no existe en Letterboxd) lo da por fallido sin más intentos.
 */
export async function ackLetterboxdPush(userId, results, { skipped = [] } = {}) {
  // Lo que no llegó a intentarse (p. ej. sin sesión en Letterboxd) suelta su
  // reserva: otro dispositivo puede enviarlo ya.
  const skippedIds = (Array.isArray(skipped) ? skipped : []).filter((id) => typeof id === 'string');
  if (skippedIds.length) {
    await db
      .update(letterboxdOutbox)
      .set({ payload: sql`${letterboxdOutbox.payload} - 'leaseUntil' - 'leaseBy'` })
      .where(and(eq(letterboxdOutbox.userId, userId), eq(letterboxdOutbox.status, 'pending'), inArray(letterboxdOutbox.id, skippedIds)));
  }
  let sent = 0;
  let failed = 0;
  for (const result of Array.isArray(results) ? results : []) {
    if (!result?.id || typeof result.id !== 'string') continue;
    const where = and(eq(letterboxdOutbox.id, result.id), eq(letterboxdOutbox.userId, userId), eq(letterboxdOutbox.status, 'pending'));
    if (result.ok) {
      const rows = await db
        .update(letterboxdOutbox)
        .set({
          status: 'sent',
          sentAt: new Date(),
          lastError: null,
          attempts: sql`${letterboxdOutbox.attempts} + 1`,
          payload: sql`${letterboxdOutbox.payload} - 'retryAt' - 'releasedAt' - 'leaseUntil' - 'leaseBy'`,
        })
        .where(where)
        .returning({ id: letterboxdOutbox.id });
      sent += rows.length;
      continue;
    }
    const error = String(result.error || 'Error al enviar').slice(0, ERROR_MAX);
    const giveUp = result.retry === false;
    const rows = await db
      .update(letterboxdOutbox)
      .set({
        attempts: sql`${letterboxdOutbox.attempts} + 1`,
        lastError: error,
        status: giveUp
          ? 'failed'
          : sql`CASE WHEN ${letterboxdOutbox.attempts} + 1 >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'pending' END`,
        // Siguiente intento con espera creciente: un fallo pasajero (Letterboxd
        // caído, el CSRF caducado, un reto de Cloudflare) ya no agota los
        // intentos en unos minutos. Sin releasedAt: vuelve a su ritmo normal.
        payload: sql`(${letterboxdOutbox.payload} - 'releasedAt' - 'leaseUntil' - 'leaseBy') || jsonb_build_object('retryAt', to_char((now() + least(${RETRY_BASE_MS}::bigint * power(2, ${letterboxdOutbox.attempts})::bigint, ${RETRY_MAX_MS}::bigint) * interval '1 millisecond') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`,
      })
      .where(where)
      .returning({ id: letterboxdOutbox.id });
    failed += rows.length;
  }
  return { sent, failed };
}

/**
 * «Enviar ahora»: todo lo de la cola sale en la próxima pasada de la
 * extensión. Lo fallido vuelve a pendiente con los intentos a cero, y lo
 * pendiente deja de esperar el margen de los visionados y su reintento.
 */
export async function releaseLetterboxdPush(userId, { now = new Date() } = {}) {
  const releasedAt = JSON.stringify({ releasedAt: new Date(now).toISOString() });
  const retried = await db
    .update(letterboxdOutbox)
    .set({
      status: 'pending',
      attempts: 0,
      lastError: null,
      payload: sql`(${letterboxdOutbox.payload} - 'retryAt') || ${releasedAt}::jsonb`,
    })
    .where(and(eq(letterboxdOutbox.userId, userId), eq(letterboxdOutbox.status, 'failed')))
    .returning({ id: letterboxdOutbox.id });
  const released = await db
    .update(letterboxdOutbox)
    .set({ payload: sql`(${letterboxdOutbox.payload} - 'retryAt') || ${releasedAt}::jsonb` })
    .where(and(eq(letterboxdOutbox.userId, userId), eq(letterboxdOutbox.status, 'pending')))
    .returning({ id: letterboxdOutbox.id });
  return { retried: retried.length, released: released.length };
}

/** Claves "tmdbId:YYYY-MM-DD" de los visionados ya enviados (para el RSS). */
export async function pushedWatchKeys(userId) {
  const rows = await db
    .select({ tmdbId: letterboxdOutbox.tmdbId, payload: letterboxdOutbox.payload })
    .from(letterboxdOutbox)
    .where(and(eq(letterboxdOutbox.userId, userId), eq(letterboxdOutbox.action, 'watch'), eq(letterboxdOutbox.status, 'sent')));
  return new Set(rows.filter((row) => row.payload?.date).map((row) => pushedWatchKey(row.tmdbId, row.payload.date)));
}

/** Resumen para Ajustes. */
export async function letterboxdPushView(account) {
  const settings = letterboxdPushSettings(account);
  if (!account) return { ...settings, pending: 0, failed: 0, lastSentAt: null, lastError: null };
  const counts = await db
    .select({ status: letterboxdOutbox.status, n: count() })
    .from(letterboxdOutbox)
    .where(eq(letterboxdOutbox.userId, account.userId))
    .groupBy(letterboxdOutbox.status);
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, Number(row.n)]));
  const [lastSent] = await db
    .select({ sentAt: letterboxdOutbox.sentAt })
    .from(letterboxdOutbox)
    .where(and(eq(letterboxdOutbox.userId, account.userId), eq(letterboxdOutbox.status, 'sent')))
    .orderBy(desc(letterboxdOutbox.sentAt))
    .limit(1);
  const [lastFailure] = await db
    .select({ lastError: letterboxdOutbox.lastError })
    .from(letterboxdOutbox)
    .where(and(eq(letterboxdOutbox.userId, account.userId), sql`${letterboxdOutbox.lastError} IS NOT NULL`, inArray(letterboxdOutbox.status, ['pending', 'failed'])))
    .orderBy(desc(letterboxdOutbox.createdAt))
    .limit(1);
  // Envían la extensión del navegador y la app Android. Sin extensión
  // vinculada ni ningún dispositivo que haya pedido la cola hace poco (p. ej.
  // tras «Desvincular» en todos y volver a vincular solo una app Android sin
  // sesión de Letterboxd) la cola no sale, y la tarjeta lo avisa.
  const [sender] = await db
    .select({ id: connectedAccounts.id })
    .from(connectedAccounts)
    .where(and(
      eq(connectedAccounts.userId, account.userId),
      eq(connectedAccounts.provider, 'netflix'),
      sql`(${connectedAccounts.metadata}->>'syncMode' = 'browser-extension' OR (${connectedAccounts.metadata}->>'letterboxdPushPolledAt')::timestamptz > ${new Date(Date.now() - SENDER_RECENT_MS).toISOString()}::timestamptz)`,
    ))
    .limit(1);
  return {
    ...settings,
    extensionLinked: Boolean(sender),
    pending: byStatus.pending || 0,
    failed: byStatus.failed || 0,
    sent: byStatus.sent || 0,
    lastSentAt: lastSent?.sentAt || null,
    lastError: lastFailure?.lastError || null,
  };
}

/**
 * Enciende o apaga la opción. Al encenderla se fija `since` (desde cuándo
 * cuenta); al apagarla se vacía lo pendiente: nada sale sin la opción.
 */
export async function setLetterboxdPush(account, enabled) {
  const current = letterboxdPushSettings(account);
  const push = enabled
    ? { enabled: true, since: current.enabled && current.since ? current.since : new Date().toISOString() }
    : { enabled: false, since: null };
  await db
    .update(connectedAccounts)
    .set({ metadata: sql`coalesce(${connectedAccounts.metadata}, '{}'::jsonb) || ${JSON.stringify({ push })}::jsonb` })
    .where(eq(connectedAccounts.id, account.id));
  if (!enabled) await clearLetterboxdQueue(db, account.userId);
  return push;
}

/** ¿Hubo otro visionado de esta película antes que este? (rewatch en Letterboxd). */
export async function isMovieRewatch(userId, tmdbId, historyId, watchedAt) {
  const [row] = await db
    .select({ n: count() })
    .from(watchHistory)
    .where(and(
      eq(watchHistory.userId, userId),
      eq(watchHistory.mediaType, 'movie'),
      eq(watchHistory.tmdbId, Number(tmdbId)),
      sql`${watchHistory.id} <> ${historyId}`,
      sql`${watchHistory.watchedAt} <= ${new Date(watchedAt).toISOString()}::timestamptz`,
    ));
  return Number(row?.n || 0) > 0;
}
