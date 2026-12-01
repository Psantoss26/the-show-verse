import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Favoritos y pendientes nunca a la vez (migración 0035 + lib/favoriteWatchlist).
// Necesita una Postgres con las migraciones aplicadas: LISTS_TEST_DATABASE_URL
// (se salta sin ella).
test('al entrar en favoritos, el título sale de pendientes (cualquier vía)', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, users, watchlist } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { withoutFavorited, isFavorited } = await import('./favoriteWatchlist.js');

  const userId = randomUUID();
  const otherId = randomUUID();
  for (const id of [userId, otherId]) {
    await db.insert(users).values({ id, username: `favwl_${id.slice(0, 8)}`, email: `${id}@example.test` });
  }
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(users).where(eq(users.id, otherId));
    await closeDb();
  });
  const pendingOf = async (id) =>
    (await db.select().from(watchlist).where(eq(watchlist.userId, id)))
      .map((row) => `${row.mediaType}:${row.tmdbId}`)
      .sort();

  await db.insert(watchlist).values([
    { userId, tmdbId: 550, mediaType: 'movie' },
    { userId, tmdbId: 550, mediaType: 'tv' },
    { userId, tmdbId: 603, mediaType: 'movie' },
    { userId, tmdbId: 13, mediaType: 'movie' },
    { userId: otherId, tmdbId: 550, mediaType: 'movie' },
  ]);

  // Alta directa (importaciones, Letterboxd, bots): solo sale ese título y
  // tipo, y solo de ese usuario.
  await db.insert(favorites).values({ userId, tmdbId: 550, mediaType: 'movie' });
  assert.deepEqual(await pendingOf(userId), ['movie:13', 'movie:603', 'tv:550']);
  assert.deepEqual(await pendingOf(otherId), ['movie:550']);

  // Upsert de la ruta POST /favorites sobre un favorito existente que se
  // había vuelto a añadir a pendientes a mano.
  await db.insert(watchlist).values({ userId, tmdbId: 550, mediaType: 'movie' });
  await db.insert(favorites).values({ userId, tmdbId: 550, mediaType: 'movie' })
    .onConflictDoUpdate({ target: [favorites.userId, favorites.tmdbId, favorites.mediaType], set: { addedAt: new Date() } });
  assert.deepEqual(await pendingOf(userId), ['movie:13', 'movie:603', 'tv:550']);

  // Refrescar metadatos de un favorito no toca pendientes.
  await db.insert(watchlist).values({ userId, tmdbId: 550, mediaType: 'movie' });
  await db.update(favorites).set({ posterPath: '/p.jpg' }).where(eq(favorites.userId, userId));
  assert.ok((await pendingOf(userId)).includes('movie:550'));

  // Lote de favoritos (insertInChunks / applyLikes).
  await db.insert(favorites).values([
    { userId, tmdbId: 603, mediaType: 'movie' },
    { userId, tmdbId: 13, mediaType: 'movie' },
  ]).onConflictDoNothing();
  assert.deepEqual(await pendingOf(userId), ['movie:550', 'tv:550']);

  // Altas en lote de pendientes: lo que ya es favorito no entra.
  const batch = await withoutFavorited(db, [
    { userId, tmdbId: 603, mediaType: 'movie' },
    { userId, tmdbId: 680, mediaType: 'movie' },
    { userId: otherId, tmdbId: 603, mediaType: 'movie' },
  ]);
  assert.deepEqual(batch.map((row) => `${row.userId === userId ? 'me' : 'other'}:${row.tmdbId}`), ['me:680', 'other:603']);
  assert.equal(await isFavorited(db, userId, 603, 'movie'), true);
  assert.equal(await isFavorited(db, userId, 603, 'tv'), false);
});
