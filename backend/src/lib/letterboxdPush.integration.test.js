import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Cola de envíos a Letterboxd (lib/letterboxdPush) y su vuelta por el RSS
// (letterboxdSync). Necesita una Postgres con las migraciones aplicadas:
// LISTS_TEST_DATABASE_URL (se salta sin ella). El feed es falso.
test('envío a Letterboxd: cola, confirmación y sin duplicados al volver por el RSS', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { letterboxdOutbox, titleComments, users, watchHistory, userRatings } = await import('../db/schema.js');
  const { and, eq } = await import('drizzle-orm');
  const push = await import('./letterboxdPush.js');
  const { getLetterboxdAccount, saveLetterboxdAccount, syncLetterboxdAccount } = await import('./letterboxdSync.js');

  const userId = randomUUID();
  await db.insert(users).values({ id: userId, username: `lbpush_${userId.slice(0, 8)}`, email: `${userId}@example.test`, timezone: 'Europe/Madrid' });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
    await closeDb();
  });
  const outbox = () => db.select().from(letterboxdOutbox).where(eq(letterboxdOutbox.userId, userId));

  // Sin cuenta de Letterboxd, o con la opción apagada: no se encola nada.
  assert.equal(await push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId: 550, mediaType: 'movie', payload: { rating: 8 } }), false);
  let account = await saveLetterboxdAccount(userId, 'lbpushtest');
  assert.equal(await push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId: 550, mediaType: 'movie', payload: { rating: 8 } }), false);
  assert.deepEqual(await push.pendingLetterboxdPush(userId), { enabled: false, items: [] });

  await push.setLetterboxdPush(account, true);
  account = await getLetterboxdAccount(userId);
  assert.equal(push.letterboxdPushSettings(account).enabled, true);

  // Series: fuera.
  assert.equal(await push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId: 1399, mediaType: 'tv', payload: { rating: 9 } }), false);

  // Nota: el último estado sustituye al pendiente anterior.
  await push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId: 550, mediaType: 'movie', payload: { rating: 6 } });
  await push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId: 550, mediaType: 'movie', payload: { rating: 7 } });
  await push.enqueueLetterboxdPush(userId, { action: 'like', tmdbId: 550, mediaType: 'movie', payload: { liked: true } });
  await push.enqueueLetterboxdPush(userId, { action: 'like', tmdbId: 550, mediaType: 'movie', payload: { liked: false } });
  await push.enqueueLetterboxdPush(userId, { action: 'watchlist', tmdbId: 603, mediaType: 'movie', payload: { inWatchlist: true } });

  // Visionado de hoy a las 00:30 de Madrid (día anterior en UTC), con nota y favorita.
  const watchedAt = new Date('2026-11-28T23:30:00Z');
  const [history] = await db.insert(watchHistory).values({ userId, tmdbId: 27205, mediaType: 'movie', watchedAt }).returning();
  await db.insert(userRatings).values({ userId, tmdbId: 27205, mediaType: 'movie', rating: 9 });
  account = await getLetterboxdAccount(userId);
  // Activada "ayer" para que el visionado cuente.
  await db.update((await import('../db/schema.js')).connectedAccounts)
    .set({ metadata: { ...account.metadata, push: { enabled: true, since: '2026-11-28T20:00:00Z' } } })
    .where(eq((await import('../db/schema.js')).connectedAccounts.id, account.id));
  await push.enqueueLetterboxdPush(userId, {
    action: 'watch', tmdbId: 27205, mediaType: 'movie', watchedAt,
    payload: async () => ({ historyId: history.id, rewatch: await push.isMovieRewatch(userId, 27205, history.id, watchedAt) }),
  });
  // Un visionado antiguo (Plex, importaciones): fuera.
  assert.equal(await push.enqueueLetterboxdPush(userId, { action: 'watch', tmdbId: 13, mediaType: 'movie', watchedAt: '2020-01-01T10:00:00Z', payload: {} }), false);
  // Reseña.
  const [comment] = await db.insert(titleComments).values({
    tmdbId: 27205, mediaType: 'movie', source: 'native', userId, authorName: 'P', body: 'Un  sueño   dentro de otro.', likes: 0,
  }).returning();
  await push.enqueueLetterboxdPush(userId, { action: 'review', tmdbId: 27205, mediaType: 'movie', payload: { commentId: comment.id, body: comment.body, spoiler: false } });

  // Recién encolados, visionado y reseña esperan el margen para salir juntos.
  let { enabled, items } = await push.pendingLetterboxdPush(userId);
  assert.equal(enabled, true);
  assert.deepEqual(items.map((item) => item.action), ['rate', 'like', 'watchlist']);
  ({ items } = await push.pendingLetterboxdPush(userId, { settleMs: 0 }));
  assert.deepEqual(items.map((item) => item.action), ['rate', 'like', 'watchlist', 'watch']);
  assert.equal(items[0].rating, 7);
  assert.equal(items[1].liked, false);
  const watch = items.find((item) => item.action === 'watch');
  assert.equal(watch.date, '2026-11-29');
  assert.equal(watch.rewatch, false);
  assert.equal(watch.rating, 9);
  assert.equal(watch.liked, false);
  // La reseña va dentro del visionado: una sola entrada del diario.
  assert.deepEqual(watch.review, { body: comment.body, spoiler: false });
  assert.equal(watch.mergedIds.length, 1);

  // Confirmación: lo enviado no vuelve; un fallo se reintenta y al agotar
  // los intentos (o con retry=false) queda como fallido.
  const rate = items[0];
  const watchlistItem = items[2];
  await push.ackLetterboxdPush(userId, [
    { id: watch.id, ok: true },
    { id: rate.id, ok: false, error: 'csrf' },
    { id: watchlistItem.id, ok: false, error: 'No existe en Letterboxd', retry: false },
    { id: randomUUID(), ok: true },
  ]);
  // El fallo espera su reintento (2 min) sin frenar al resto.
  ({ items } = await push.pendingLetterboxdPush(userId, { settleMs: 0 }));
  assert.deepEqual(items.map((item) => item.action), ['like', 'review']);
  const later = Date.now() + 3 * 60 * 1000;
  ({ items } = await push.pendingLetterboxdPush(userId, { settleMs: 0, now: later }));
  assert.deepEqual(items.map((item) => item.action), ['rate', 'like', 'review']);
  assert.equal(items[0].attempts, 1);
  assert.equal('retryAt' in items[0], false);
  const [rateRow] = (await outbox()).filter((row) => row.id === rate.id);
  assert.ok(Date.parse(rateRow.payload.retryAt) > Date.now() + 60 * 1000);
  for (let i = 1; i < push.MAX_ATTEMPTS; i += 1) await push.ackLetterboxdPush(userId, [{ id: rate.id, ok: false, error: 'csrf' }]);
  ({ items } = await push.pendingLetterboxdPush(userId, { settleMs: 0, now: Date.now() + 7 * 60 * 60 * 1000 }));
  assert.deepEqual(items.map((item) => item.action), ['like', 'review']);
  const view = await push.letterboxdPushView(account);
  assert.equal(view.failed, 2);
  assert.equal(view.sent, 1);
  assert.equal(view.pending, 2);

  // Reseña borrada antes de salir: se quita de la cola.
  assert.equal(await push.cancelLetterboxdPush(userId, 'review', 'commentId', comment.id), 1);

  // «Enviar ahora»: lo fallido vuelve a pendiente y nada espera margen ni reintento.
  await push.enqueueLetterboxdPush(userId, { action: 'like', tmdbId: 872585, mediaType: 'movie', payload: { liked: true } });
  // released = todo lo que queda en cola, incluido lo recién devuelto a pendiente.
  assert.deepEqual(await push.releaseLetterboxdPush(userId), { retried: 2, released: 4 });
  ({ items } = await push.pendingLetterboxdPush(userId));
  assert.deepEqual(items.map((item) => item.action).sort(), ['like', 'like', 'rate', 'watchlist']);
  assert.ok(items.every((item) => item.attempts === 0 && !('releasedAt' in item)));
  assert.equal((await push.letterboxdPushView(account)).failed, 0);

  // Ordenador y móvil a la vez: lo entregado a uno queda reservado para él
  // (ni el otro lo duplica) hasta que confirma, lo suelta o caduca la reserva.
  const pc = randomUUID();
  const phone = randomUUID();
  const afterLease = Date.now() + push.LETTERBOXD_LEASE_MS + 60 * 1000;
  ({ items } = await push.pendingLetterboxdPush(userId, { senderId: pc, now: afterLease }));
  assert.equal(items.length, 4);
  assert.ok(items.every((item) => !('leaseBy' in item) && !('leaseUntil' in item)));
  assert.deepEqual((await push.pendingLetterboxdPush(userId, { senderId: phone, now: afterLease })).items, []);
  assert.equal((await push.pendingLetterboxdPush(userId, { senderId: pc, now: afterLease })).items.length, 4);
  await push.ackLetterboxdPush(userId, [], { skipped: [items[0].id] });
  assert.deepEqual((await push.pendingLetterboxdPush(userId, { senderId: phone, now: afterLease })).items.map((item) => item.id), [items[0].id]);

  // Sin extensión del navegador vinculada (la app Android no cuenta), la tarjeta lo avisa.
  const { connectedAccounts } = await import('../db/schema.js');
  assert.equal((await push.letterboxdPushView(account)).extensionLinked, false);
  const [mobile] = await db.insert(connectedAccounts).values({ userId, provider: 'netflix', providerUid: `mobile:${userId}:a`, accessToken: 'x1', metadata: { syncMode: 'android-app' } }).returning();
  assert.equal((await push.letterboxdPushView(account)).extensionLinked, false);
  // La app Android que pide la cola también envía: deja de avisar.
  await push.pendingLetterboxdPush(userId, { senderId: mobile.id });
  assert.equal((await push.letterboxdPushView(account)).extensionLinked, true);
  await db.update(connectedAccounts).set({ metadata: { syncMode: 'android-app' } }).where(eq(connectedAccounts.id, mobile.id));
  assert.equal((await push.letterboxdPushView(account)).extensionLinked, false);
  await db.insert(connectedAccounts).values({ userId, provider: 'netflix', providerUid: `browser:${userId}:b`, accessToken: 'x2', metadata: { syncMode: 'browser-extension' } });
  assert.equal((await push.letterboxdPushView(account)).extensionLinked, true);

  // Vuelta por el RSS: el visionado enviado (2026-11-29) no se duplica aunque
  // en UTC sea del 28, y la reseña escrita aquí no se crea otra vez.
  const feed = [{
    guid: 'letterboxd-review-1', tmdbId: 27205, title: 'Inception', year: 2010,
    watchedAt: '2026-11-29T12:00:00.000Z', rewatch: false, rating: 9, liked: false,
    publishedAt: '2026-11-29T00:31:00.000Z',
    review: { body: 'Un sueño dentro de otro.', spoiler: false },
  }];
  account = await getLetterboxdAccount(userId);
  const result = await syncLetterboxdAccount(account, {
    fetchFeed: async () => feed,
    resolveTitle: async (item) => ({ tmdbId: item.tmdbId, mediaType: 'movie', title: item.title, posterPath: null }),
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.history, 0);
  assert.equal(result.reviews, 0);
  const watches = await db.select().from(watchHistory).where(and(eq(watchHistory.userId, userId), eq(watchHistory.tmdbId, 27205)));
  assert.equal(watches.length, 1);
  const comments = await db.select().from(titleComments).where(and(eq(titleComments.userId, userId), eq(titleComments.tmdbId, 27205)));
  assert.equal(comments.length, 1);

  // Apagarla vacía lo pendiente.
  await push.setLetterboxdPush(account, false);
  const left = await outbox();
  assert.ok(left.every((row) => row.status === 'sent'));
});
