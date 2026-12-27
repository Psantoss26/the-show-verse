import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Ningún título repetido al obtener ni al sincronizar datos: dos pasadas a la
// vez no guardan lo mismo dos veces y las páginas no repiten filas con la misma
// fecha. Necesita una Postgres con las migraciones (LISTS_TEST_DATABASE_URL).
test('ningún título repetido', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, titleComments, userRatings, users, watchHistory, watchlist } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { getLetterboxdAccount, saveLetterboxdAccount, syncLetterboxdAccount } = await import('./letterboxdSync.js');
  const { getUserFavorites, getUserRatings, getUserWatchlist } = await import('./userProfile.js');

  const app = Fastify();
  app.addHook('onRequest', async (req) => {
    const id = req.headers['x-test-user'];
    if (id) req.user = { id };
  });
  app.decorate('requireAuth', async (req, reply) => {
    if (!req.user) return reply.code(401).send({ error: 'unauthorized' });
  });
  for (const name of ['import', 'history', 'favorites', 'watchlist', 'ratings']) {
    const { default: routes } = await import(`../routes/${name}.js`);
    await app.register(routes, { prefix: `/${name}` });
  }

  const created = [];
  const newUser = async () => {
    const id = randomUUID();
    await db.insert(users).values({ id, username: `test-${id}`, displayName: 'Ana', email: `${id}@example.test` });
    created.push(id);
    return id;
  };
  t.after(async () => {
    for (const id of created) await db.delete(users).where(eq(users.id, id));
    await app.close();
    await closeDb();
  });
  const post = (user, url, payload) => app.inject({ method: 'POST', url, headers: { 'x-test-user': user }, payload });
  const historyOf = (user) => db.select().from(watchHistory).where(eq(watchHistory.userId, user));
  const FILM = 2_000_000_401;
  const times = (count, fn) => Promise.all(Array.from({ length: count }, (_, index) => fn(index)));

  await t.test('pasadas simultáneas del RSS', async () => {
    const ana = await newUser();
    await saveLetterboxdAccount(ana, `ana${ana.slice(0, 8)}`);
    const account = await getLetterboxdAccount(ana);
    const fetchFeed = async () => [{
      guid: 'g1', tmdbId: FILM, mediaType: 'movie', title: 'Raging Bull', watchedAt: '2026-09-01T12:00:00.000Z',
      publishedAt: '2026-09-01T12:00:00.000Z', rating: 8, liked: true, review: { body: 'Enorme', spoiler: false },
    }];
    const resolveTitle = async (item) => ({ tmdbId: item.tmdbId, mediaType: 'movie', title: item.title, posterPath: null });
    const results = await times(5, () => syncLetterboxdAccount(account, { fetchFeed, resolveTitle }));
    assert.deepEqual(results.map((row) => row.ok), [true, true, true, true, true]);
    assert.equal((await historyOf(ana)).length, 1);
    assert.equal((await db.select().from(titleComments).where(eq(titleComments.userId, ana))).length, 1);
    assert.equal(results.reduce((sum, row) => sum + row.history, 0), 1);
  });

  await t.test('tandas simultáneas de una importación', async () => {
    const ana = await newUser();
    const letterboxd = {
      history: [
        { tmdbId: FILM, title: 'Raging Bull', watchedAt: '2020-01-01T12:00:00.000Z', undated: true },
        { tmdbId: FILM, title: 'Raging Bull', watchedAt: '2024-02-02T12:00:00.000Z' },
      ],
      reviews: [{ tmdbId: FILM, title: 'Raging Bull', body: 'Enorme', reviewedAt: '2024-02-02T12:00:00.000Z' }],
    };
    const responses = await times(5, () => post(ana, '/import/letterboxd/data/chunk', letterboxd));
    assert.deepEqual(responses.map((res) => res.statusCode), [200, 200, 200, 200, 200]);
    assert.equal((await historyOf(ana)).length, 1);
    assert.equal((await db.select().from(titleComments).where(eq(titleComments.userId, ana))).length, 1);
  });

  await t.test('marcar visto dos veces seguidas', async () => {
    const ana = await newUser();
    const responses = await times(4, () => post(ana, '/history', { tmdbId: FILM, mediaType: 'movie', title: 'Raging Bull' }));
    assert.deepEqual(responses.map((res) => res.statusCode), [201, 201, 201, 201]);
    assert.equal((await historyOf(ana)).length, 1);
    // Otro visionado con otra fecha sí es un visionado más.
    await post(ana, '/history', { tmdbId: FILM, mediaType: 'movie', watchedAt: '2020-05-05T12:00:00.000Z' });
    assert.equal((await historyOf(ana)).length, 2);

    const episode = { tmdbId: FILM, season: 1, episode: 1, watched: true };
    await times(4, () => post(ana, '/history/episodes', episode));
    const season = { tmdbId: FILM, season: 2, watched: true, episodes: [{ episode: 1 }, { episode: 1 }, { episode: 2 }] };
    await times(4, () => post(ana, '/history/seasons', season));
    assert.equal((await historyOf(ana)).filter((row) => row.mediaType === 'tv').length, 3);
  });

  await t.test('páginas con la misma fecha', async () => {
    const ana = await newUser();
    const at = new Date('2026-08-15T20:00:00Z');
    const base = Array.from({ length: 300 }, (_, i) => ({ userId: ana, tmdbId: FILM + i, mediaType: 'movie', title: `T${i}` }));
    await db.insert(favorites).values(base.map((row) => ({ ...row, addedAt: at })));
    await db.insert(watchlist).values(base.map((row) => ({ ...row, addedAt: at })));
    await db.insert(userRatings).values(base.map((row) => ({ ...row, rating: 8, ratedAt: at })));
    await db.insert(watchHistory).values(base.map((row) => ({ ...row, watchedAt: at })));

    const distinct = async (readPage) => {
      const seen = new Set();
      for (let page = 0; page < 10; page += 1) for (const row of await readPage(page)) seen.add(row.tmdbId);
      return seen.size;
    };
    for (const read of [getUserFavorites, getUserWatchlist, getUserRatings]) {
      const size = await distinct(async (page) => (await read(db, ana, { limit: 30, offset: page * 30 })).items);
      assert.equal(size, 300, read.name);
    }
    for (const name of ['favorites', 'watchlist', 'ratings', 'history']) {
      const size = await distinct(async (page) => {
        const res = await app.inject({ url: `/${name}?page=${page + 1}&limit=30`, headers: { 'x-test-user': ana } });
        return res.json().results;
      });
      assert.equal(size, 300, `/${name}`);
    }
  });
});
