import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// «Sincronizar ahora» avisa antes de confirmar: la vista previa del RSS cuenta
// lo que entraría con las mismas reglas que la sincronización y no escribe
// nada. Necesita una Postgres con las migraciones (LISTS_TEST_DATABASE_URL).
test('vista previa del RSS de Letterboxd sin escribir', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, userRatings, users, watchHistory } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { previewLetterboxdSync, saveLetterboxdAccount, getLetterboxdAccount } = await import('./letterboxdSync.js');

  const ana = randomUUID();
  await db.insert(users).values({ id: ana, username: `test-${ana}`, displayName: 'Ana', email: `${ana}@example.test` });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, ana));
    await closeDb();
  });
  await saveLetterboxdAccount(ana, `ana${ana.slice(0, 8)}`);
  const SEEN = 2_000_000_301;
  const NEW = 2_000_000_302;
  await db.insert(watchHistory).values({
    userId: ana, tmdbId: SEEN, mediaType: 'movie', watchedAt: new Date('2026-08-15T20:00:00Z'), title: 'Shrek',
  });

  const entry = (guid, tmdbId, title, watchedAt, extra = {}) => ({
    guid, tmdbId, mediaType: 'movie', title, watchedAt, publishedAt: watchedAt, rating: null, liked: false, review: null, ...extra,
  });
  const fetchFeed = async () => [
    entry('g1', SEEN, 'Shrek', '2026-08-17T12:00:00.000Z', { rating: 8 }),
    entry('g2', NEW, 'Nueva', '2026-09-01T12:00:00.000Z', { liked: true }),
  ];
  const resolveTitle = async (item) => ({ tmdbId: item.tmdbId, mediaType: 'movie', title: item.title, posterPath: null });

  const account = await getLetterboxdAccount(ana);
  const preview = await previewLetterboxdSync(account, { fetchFeed, resolveTitle });
  assert.equal(preview.ok, true);
  assert.deepEqual(
    [preview.entries, preview.history, preview.ratings, preview.favorites, preview.titleCount],
    [2, 1, 1, 1, 2],
  );
  assert.deepEqual(preview.titles.map((row) => row.title), ['Nueva', 'Shrek']);

  // Nada escrito: ni datos ni el estado del feed.
  assert.equal((await db.select().from(watchHistory).where(eq(watchHistory.userId, ana))).length, 1);
  assert.equal((await db.select().from(userRatings).where(eq(userRatings.userId, ana))).length, 0);
  assert.equal((await db.select().from(favorites).where(eq(favorites.userId, ana))).length, 0);
  const after = await getLetterboxdAccount(ana);
  assert.deepEqual(after.metadata?.seenGuids, []);
  assert.equal(after.metadata?.lastSyncedAt, undefined);
});
