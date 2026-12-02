import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Reseñas literalmente repetidas (community/reviewText): el mismo usuario no
// guarda dos veces el mismo texto en un título, ni escribiéndola aquí ni por el
// RSS de Letterboxd; con distinto texto sí. Reproduce los duplicados de las
// cuentas espejo: la importación completa la guardó con espacio duro y un
// espacio antes del salto de párrafo, y el RSS la traía sin ellos. Necesita una
// Postgres con las migraciones (LISTS_TEST_DATABASE_URL).
test('reseñas con el mismo texto no se duplican', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { titleComments, users } = await import('../db/schema.js');
  const { and, eq } = await import('drizzle-orm');
  const { insertNativeComment } = await import('./store.js');
  const { getLetterboxdAccount, saveLetterboxdAccount, syncLetterboxdAccount } = await import('../lib/letterboxdSync.js');

  const ana = randomUUID();
  await db.insert(users).values({ id: ana, username: `test-${ana}`, displayName: 'Ana', email: `${ana}@example.test` });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, ana));
    await closeDb();
  });
  const FILM = 2_000_000_401;
  const reviewsOf = (tmdbId) => db.select().from(titleComments)
    .where(and(eq(titleComments.userId, ana), eq(titleComments.tmdbId, tmdbId)));

  // Escrita aquí: el doble envío devuelve la misma y no guarda otra.
  const first = await insertNativeComment({ tmdbId: FILM, mediaType: 'movie', userId: ana, author: null, body: 'Muy buena.', spoiler: false });
  assert.equal(first.duplicate, undefined);
  const again = await insertNativeComment({ tmdbId: FILM, mediaType: 'movie', userId: ana, author: null, body: ' Muy  buena. ', spoiler: false });
  assert.equal(again.duplicate, true);
  assert.equal(again.id, first.id);
  // Otra con distinto texto del mismo título sí entra.
  const other = await insertNativeComment({ tmdbId: FILM, mediaType: 'movie', userId: ana, author: null, body: 'Muy buena. La segunda vez, mejor.', spoiler: false });
  assert.notEqual(other.id, first.id);
  assert.equal((await reviewsOf(FILM)).length, 2);

  // Por el RSS: ya importada con espacio duro; el feed la trae con espacios
  // normales y además otra reseña distinta de la misma película.
  const LB = 2_000_000_402;
  const imported = 'Sentimientos encontrados. El final \n\nse veía venir.';
  await db.insert(titleComments).values({ tmdbId: LB, mediaType: 'movie', source: 'native', userId: ana, body: imported, createdAt: new Date('2026-10-12T12:00:00Z') });
  await saveLetterboxdAccount(ana, `ana${ana.slice(0, 8)}`);
  const entry = (guid, body) => ({
    guid, tmdbId: LB, mediaType: 'movie', title: 'Peli', watchedAt: null, publishedAt: '2026-10-12T19:40:33.000Z',
    rating: null, liked: false, review: { body, spoiler: false },
  });
  const fetchFeed = async () => [
    entry('letterboxd-review-1', 'Sentimientos encontrados. El final\n\nse veía venir.'),
    entry('letterboxd-review-2', 'Segunda vez: mejor de lo que recordaba.'),
  ];
  const resolveTitle = async (item) => ({ tmdbId: item.tmdbId, mediaType: 'movie', title: item.title, posterPath: null });
  const result = await syncLetterboxdAccount(await getLetterboxdAccount(ana), { fetchFeed, resolveTitle });
  assert.equal(result.ok, true, result.error);
  const rows = await reviewsOf(LB);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row.body).sort(), [imported, 'Segunda vez: mejor de lo que recordaba.'].sort());
});
