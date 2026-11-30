import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Simulación de una tanda de Letterboxd (aviso antes de confirmar): cuenta lo
// mismo que la importación real y no escribe nada. Necesita una Postgres con
// las migraciones aplicadas: LISTS_TEST_DATABASE_URL (se salta sin ella).
test('la simulación de Letterboxd avisa de lo que entraría sin escribir', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, userRatings, users, watchHistory, watchlist } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { default: importRoutes } = await import('./import.js');

  const app = Fastify();
  app.addHook('onRequest', async (req) => {
    const id = req.headers['x-test-user'];
    if (id) req.user = { id };
  });
  app.decorate('requireAuth', async (req, reply) => {
    if (!req.user) return reply.code(401).send({ error: 'unauthorized' });
  });
  await app.register(importRoutes, { prefix: '/import' });

  const ana = randomUUID();
  await db.insert(users).values({ id: ana, username: `test-${ana}`, displayName: 'Ana', email: `${ana}@example.test` });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, ana));
    await app.close();
    await closeDb();
  });

  const SEEN = 2_000_000_201; // ya vista aquí: no recibe nada
  const NEW = 2_000_000_202;
  await db.insert(watchHistory).values({
    userId: ana, tmdbId: SEEN, mediaType: 'movie', watchedAt: new Date('2024-01-01T20:00:00Z'), title: 'Vista',
  });
  await db.insert(userRatings).values({ userId: ana, tmdbId: SEEN, mediaType: 'movie', rating: 6, ratedAt: new Date() });

  const payload = {
    history: [
      { tmdbId: SEEN, title: 'Vista', watchedAt: '2024-01-03T12:00:00.000Z' },
      { tmdbId: NEW, title: 'Nueva', watchedAt: '2024-02-01T12:00:00.000Z' },
      { tmdbId: NEW, title: 'Nueva', watchedAt: '2024-05-01T12:00:00.000Z' },
    ],
    ratings: [
      { tmdbId: SEEN, title: 'Vista', rating: 9 },
      { tmdbId: NEW, title: 'Nueva', rating: 8 },
    ],
    favorites: [{ tmdbId: NEW, title: 'Nueva' }],
    watchlist: [{ tmdbId: 2_000_000_203, title: 'Pendiente' }],
  };
  const send = (extra) => app.inject({
    method: 'POST',
    url: '/import/letterboxd/data/chunk',
    headers: { 'x-test-user': ana },
    payload: { ...payload, ...extra },
  });

  const dry = await send({ dryRun: true, reset: true });
  assert.equal(dry.statusCode, 200);
  const { preview } = dry.json();
  assert.deepEqual(
    { ...preview, titles: preview.titles.map((row) => row.title) },
    { history: 2, ratings: 1, favorites: 1, watchlist: 1, reviews: 0, titleCount: 2, titles: ['Nueva', 'Pendiente'] },
  );

  // Nada escrito.
  const count = async (table) => (await db.select().from(table).where(eq(table.userId, ana))).length;
  assert.equal(await count(watchHistory), 1);
  assert.equal(await count(userRatings), 1);
  assert.equal(await count(favorites), 0);
  assert.equal(await count(watchlist), 0);

  // La importación real añade exactamente lo avisado.
  const real = (await send({ reset: true })).json().chunk;
  assert.deepEqual(
    [real.history.imported, real.ratings.imported, real.favorites.imported, real.watchlist.imported],
    [preview.history, preview.ratings, preview.favorites, preview.watchlist],
  );
});
