import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Tarjetas de cabecera de las secciones del Perfil («Nota media» y «Este mes»).
// Necesita una Postgres con las migraciones aplicadas: LISTS_TEST_DATABASE_URL
// (se salta sin ella). Crea dos usuarios temporales y los borra al terminar.
test('las tarjetas de sección dan la media exacta y cuentan la actividad del mes', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  delete process.env.TMDB_API_KEY;
  const { db, closeDb } = await import('../db/client.js');
  const { favorites, follows, userLists, userRatings, users, watchHistory, watchlist } = await import('../db/schema.js');
  const { inArray } = await import('drizzle-orm');
  const { buildSectionCounts, buildSectionHighlights } = await import('../lib/userProfile.js');

  const [ana, bea] = [randomUUID(), randomUUID()];
  await db.insert(users).values([ana, bea].map((id) => ({
    id, username: `test-${id}`, displayName: 'Test', email: `${id}@example.test`,
  })));
  t.after(async () => {
    await db.delete(users).where(inArray(users.id, [ana, bea]));
    await closeDb();
  });

  const now = new Date('2026-12-15T10:00:00Z');
  const thisMonth = new Date('2026-12-01T00:00:00Z');
  const lastMonth = new Date('2026-11-30T23:59:59Z');

  // Media exacta 8,35: con la columna `real` y coma flotante salía 8,3.
  await db.insert(userRatings).values([
    { userId: ana, tmdbId: 1, mediaType: 'movie', rating: 8.3, ratedAt: thisMonth },
    { userId: ana, tmdbId: 2, mediaType: 'tv', rating: 8.4, ratedAt: lastMonth },
    // Temporadas y episodios no entran en la nota media.
    { userId: ana, tmdbId: 2, mediaType: 'season', season: 1, rating: 1, ratedAt: lastMonth },
    { userId: ana, tmdbId: 2, mediaType: 'episode', season: 1, episode: 1, rating: 1, ratedAt: lastMonth },
  ]);
  await db.insert(favorites).values([
    { userId: ana, tmdbId: 1, mediaType: 'movie', addedAt: thisMonth },
    { userId: ana, tmdbId: 2, mediaType: 'tv', addedAt: lastMonth },
    { userId: ana, tmdbId: 3, mediaType: 'movie', addedAt: lastMonth },
  ]);
  const group = randomUUID();
  await db.insert(watchHistory).values([
    // Dos episodios marcados a la vez son una sola actividad.
    { userId: ana, tmdbId: 2, mediaType: 'tv', season: 1, episode: 1, watchedAt: thisMonth, activityGroup: group },
    { userId: ana, tmdbId: 2, mediaType: 'tv', season: 1, episode: 2, watchedAt: thisMonth, activityGroup: group },
    { userId: ana, tmdbId: 1, mediaType: 'movie', watchedAt: lastMonth },
  ]);
  await db.insert(watchlist).values([
    { userId: ana, tmdbId: 4, mediaType: 'movie', addedAt: thisMonth },
    { userId: ana, tmdbId: 5, mediaType: 'movie', addedAt: lastMonth },
  ]);
  await db.insert(userLists).values({ userId: ana, name: 'Privada', isPublic: false, createdAt: thisMonth });
  await db.insert(follows).values({ followerId: bea, followingId: ana, createdAt: thisMonth });

  const own = await buildSectionHighlights(db, ana, now, { includePrivateLists: true });
  assert.equal(own.ratingsAverage, 8.4);
  assert.equal(own.favoritesAverage, 8.4);
  assert.equal(own.watchlistThisMonth, 1);
  // Nota, favorito, visionado agrupado, pendiente, lista y seguidor de este mes.
  assert.equal(own.activityThisMonth, 6);
  // La lista privada solo cuenta para su dueño, como en «Actividades».
  assert.equal((await buildSectionHighlights(db, ana, now)).activityThisMonth, 5);
  // Mismo universo que «Actividades»: lo del mes pasado solo suma al total.
  assert.equal((await buildSectionCounts(db, ana, { includePrivateLists: true })).activity, 13);
});
