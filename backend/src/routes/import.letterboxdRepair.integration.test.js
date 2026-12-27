import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Lo guardado en una homónima por importaciones anteriores se mueve a su
// película. Necesita una Postgres con las migraciones aplicadas:
// LISTS_TEST_DATABASE_URL (se salta sin ella).
test('la importación de Letterboxd corrige lo guardado en una homónima', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, titleComments, userRatings, users, watchHistory, watchlist } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { default: importRoutes } = await import('./import.js');

  const app = Fastify();
  app.addHook('onRequest', async (req) => {
    req.user = { id: req.headers['x-test-user'] };
  });
  app.decorate('requireAuth', async () => {});
  await app.register(importRoutes, { prefix: '/import' });

  const ana = randomUUID();
  const eva = randomUUID();
  for (const id of [ana, eva]) {
    await db.insert(users).values({ id, username: `test-${id}`, displayName: 'Test', email: `${id}@example.test` });
  }
  t.after(async () => {
    for (const id of [ana, eva]) await db.delete(users).where(eq(users.id, id));
    await app.close();
    await closeDb();
  });

  const day = (value) => new Date(`${value}T12:00:00.000Z`);
  const row = (tmdbId, extra = {}, userId = ana) => ({ userId, tmdbId, mediaType: 'movie', title: 'Homónima', ...extra });
  const [BAD, GOOD, BAD2, GOOD2, BAD3, GOOD3, BAD4, GOOD4] = Array.from({ length: 8 }, (_, i) => 2_000_000_301 + i);
  const D = day('2024-03-01');

  await db.insert(favorites).values([
    row(BAD, { addedAt: D }),
    row(BAD, { addedAt: D }, eva), // de otra persona: no se toca
    row(BAD2, { addedAt: new Date('2024-03-01T18:33:10Z') }), // añadida aquí a mano
    row(BAD3, { addedAt: D }),
    row(GOOD3, { addedAt: D, title: 'Buena' }), // la buena ya estaba
  ]);
  await db.insert(watchlist).values([
    row(GOOD, { addedAt: D }), // pasa a favorita: sale de pendientes
    row(BAD4, { addedAt: D }),
  ]);
  await db.insert(userRatings).values(row(BAD, { rating: 8, ratedAt: D }));
  await db.insert(watchHistory).values([
    row(BAD, { watchedAt: D }),
    row(BAD, { watchedAt: day('2024-04-01') }),
    row(BAD, { watchedAt: day('2024-05-01'), source: 'netflix' }), // de una plataforma
  ]);
  await db.insert(titleComments).values({ userId: ana, tmdbId: BAD, mediaType: 'movie', source: 'native', body: 'Muy buena', createdAt: D });

  const film = (tmdbId, wrong) => ({ tmdbId, mediaType: 'movie', title: 'Buena', posterPath: '/buena.jpg', replaces: [wrong] });
  const payload = {
    reset: true,
    history: [
      { ...film(GOOD, BAD), watchedAt: D },
      { ...film(GOOD, BAD), watchedAt: day('2024-04-01') },
      { ...film(GOOD, BAD), watchedAt: day('2024-05-01') },
    ],
    ratings: [{ ...film(GOOD, BAD), rating: 8, ratedAt: D }],
    favorites: [
      { ...film(GOOD, BAD), addedAt: D },
      { ...film(GOOD2, BAD2), addedAt: D },
      { ...film(GOOD3, BAD3), addedAt: D },
    ],
    watchlist: [{ ...film(GOOD4, BAD4), addedAt: D }],
    reviews: [{ ...film(GOOD, BAD), body: 'Muy buena', reviewedAt: D }],
  };
  const send = (extra = {}) => app.inject({
    method: 'POST', url: '/import/letterboxd/data/chunk', headers: { 'x-test-user': ana }, payload: { ...payload, ...extra },
  });
  const ids = async (table, userId = ana) =>
    (await db.select().from(table).where(eq(table.userId, userId))).map((r) => r.tmdbId).sort();

  // La simulación no corrige nada.
  assert.equal((await send({ dryRun: true })).statusCode, 200);
  assert.deepEqual(await ids(userRatings), [BAD]);

  const first = await send();
  assert.equal(first.statusCode, 200, first.body);
  // 7 movidas o quitadas, y la portada que le faltaba a la que ya estaba bien (GOOD3).
  assert.equal(first.json().chunk.repaired, 8);
  const saved = await db.select().from(favorites).where(eq(favorites.userId, ana));
  assert.equal(saved.find((r) => r.tmdbId === GOOD3).posterPath, '/buena.jpg');

  assert.deepEqual(await ids(favorites), [GOOD, BAD2, GOOD2, GOOD3]);
  assert.deepEqual(await ids(favorites, eva), [BAD]);
  assert.deepEqual(await ids(watchlist), [GOOD4]);
  assert.deepEqual(await ids(userRatings), [GOOD]);
  assert.deepEqual(await ids(watchHistory), [BAD, GOOD, GOOD]);
  assert.deepEqual(await ids(titleComments), [GOOD]);
  const [pending] = await db.select().from(watchlist).where(eq(watchlist.userId, ana));
  assert.deepEqual([pending.title, pending.posterPath, pending.addedAt.toISOString()], ['Buena', '/buena.jpg', D.toISOString()]);

  // Repetirla no cambia nada más.
  const again = (await send()).json().chunk;
  assert.deepEqual([again.repaired, again.history.imported, again.favorites.imported, again.reviews.imported], [0, 0, 0, 0]);

  // Una ficha casi vacía que nadie señala: la reconoce por la fecha y el título.
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  process.env.TMDB_API_KEY ||= 'test';
  let online = false;
  globalThis.fetch = async () => (online
    ? new Response(JSON.stringify({ title: 'Forgotten', release_date: '2016-01-01', vote_count: 0 }))
    : new Response('{}', { status: 401 }));
  await db.delete(favorites).where(eq(favorites.userId, ana));
  await db.insert(favorites).values(row(BAD, { title: 'Forgotten', addedAt: D }));
  const forgotten = { film: 'forgotten|2017', tmdbId: GOOD, mediaType: 'movie', title: 'Forgotten', posterPath: '/f.jpg', addedAt: D };
  const only = (extra) => send({ history: [], ratings: [], watchlist: [], reviews: [], favorites: [forgotten], ...extra });
  assert.deepEqual((await only()).json().chunk.unconfirmed, ['forgotten|2017']);
  online = true;
  await db.delete(favorites).where(eq(favorites.tmdbId, GOOD));
  assert.equal((await only({ rivals: ['forgotten|2016'] })).json().chunk.repaired, 0);
  const fixed = (await only()).json().chunk;
  assert.deepEqual([fixed.repaired, fixed.unconfirmed], [1, []]);
  assert.deepEqual(await ids(favorites), [GOOD]);
});
