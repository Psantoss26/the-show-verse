import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Lo que una importación guardó en otra película pasa a la suya, sin repetir y
// sin tocar lo del usuario. Necesita una Postgres con las migraciones
// (LISTS_TEST_DATABASE_URL).
test('corrección de títulos de Letterboxd', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, userRatings, users, watchHistory, watchlist } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { repairLetterboxdMatches } = await import('./letterboxdRepair.js');

  const ana = randomUUID();
  await db.insert(users).values({ id: ana, username: `test-${ana}`, displayName: 'Ana', email: `${ana}@example.test` });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, ana));
    await closeDb();
  });

  const WRONG = 2_000_000_501;
  const RIGHT = 2_000_000_502;
  const DAY = '2024-02-02T12:00:00.000Z';
  const OTHER_DAY = '2025-05-05T18:30:00.000Z';
  const repair = (parts) => repairLetterboxdMatches(db, ana, { history: [], ratings: [], likes: [], queue: [], reviews: [], ...parts });
  const rowsOf = async (table) => (await db.select().from(table).where(eq(table.userId, ana)))
    .map(({ tmdbId, mediaType, title, posterPath }) => ({ tmdbId, mediaType, title, posterPath }))
    .sort((a, b) => a.tmdbId - b.tmdbId || a.mediaType.localeCompare(b.mediaType));
  const clear = (table) => db.delete(table).where(eq(table.userId, ana));
  const row = (tmdbId, extra) => ({ userId: ana, tmdbId, mediaType: 'movie', title: 'Mal', posterPath: null, ...extra });
  const good = { tmdbId: RIGHT, mediaType: 'movie', title: 'Bien', posterPath: '/bien.jpg' };

  await t.test('pasa a su película en favoritos y pendientes', async () => {
    const item = { ...good, addedAt: DAY, replaces: [WRONG] };
    for (const [table, part] of [[watchlist, 'queue'], [favorites, 'likes']]) {
      await clear(table);
      await db.insert(table).values(row(WRONG, { addedAt: new Date(DAY) }));
      assert.equal(await repair({ [part]: [item] }), 1);
      assert.deepEqual(await rowsOf(table), [good]);
      // Repetirlo no cambia nada más.
      assert.equal(await repair({ [part]: [item] }), 0);
    }
    // Un favorito no sigue en pendientes.
    assert.deepEqual(await rowsOf(watchlist), []);
  });

  await t.test('si la buena ya estaba, la equivocada se quita', async () => {
    await clear(favorites);
    await db.insert(favorites).values([row(WRONG, { addedAt: new Date(DAY) }), { ...good, userId: ana, addedAt: new Date(OTHER_DAY) }]);
    await repair({ likes: [{ ...good, addedAt: DAY, replaces: [WRONG] }] });
    assert.deepEqual(await rowsOf(favorites), [good]);
  });

  await t.test('lo añadido a mano se queda', async () => {
    await clear(favorites);
    await db.insert(favorites).values(row(WRONG, { title: 'A mano', posterPath: '/mano.jpg', addedAt: new Date(OTHER_DAY) }));
    assert.equal(await repair({ likes: [{ ...good, addedAt: DAY, replaces: [WRONG] }] }), 0);
    assert.equal((await rowsOf(favorites))[0].title, 'A mano');
  });

  await t.test('una serie guardada como película pasa a ser serie', async () => {
    await clear(watchlist);
    await db.insert(watchlist).values(row(RIGHT, { addedAt: new Date(DAY) }));
    await db.insert(watchHistory).values(row(RIGHT, { watchedAt: new Date(DAY) }));
    const series = { ...good, mediaType: 'tv', replaces: [RIGHT] };
    await repair({ queue: [{ ...series, addedAt: DAY }], history: [{ ...series, watchedAt: DAY }] });
    assert.deepEqual(await rowsOf(watchlist), [{ ...good, mediaType: 'tv' }]);
    // Una serie entera no es un visionado.
    assert.deepEqual(await rowsOf(watchHistory), []);
  });

  await t.test('pone la portada que falta y respeta la de lo añadido a mano', async () => {
    await clear(favorites);
    await db.insert(favorites).values(row(RIGHT, { title: 'A mano', addedAt: new Date(OTHER_DAY) }));
    await db.insert(userRatings).values(row(RIGHT, { title: 'A mano', posterPath: '/mano.jpg', rating: 8, ratedAt: new Date(OTHER_DAY) }));
    assert.equal(await repair({ likes: [{ ...good, addedAt: DAY }], ratings: [{ ...good, rating: 8, ratedAt: DAY }] }), 1);
    assert.deepEqual(await rowsOf(favorites), [{ ...good, title: 'A mano' }]);
    assert.equal((await rowsOf(userRatings))[0].posterPath, '/mano.jpg');
  });
});
