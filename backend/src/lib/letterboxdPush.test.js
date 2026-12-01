import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://ci:ci@127.0.0.1:5432/ci_test';

const {
  composeLetterboxdPushItems,
  letterboxdRatingValue,
  letterboxdViewingDate,
  pushedWatchKey,
  shouldQueueLetterboxdPush,
} = await import('./letterboxdPush.js');

test('nota de aquí (1-10) → medias estrellas de Letterboxd', () => {
  assert.equal(letterboxdRatingValue(7), 7); // 3,5 estrellas
  assert.equal(letterboxdRatingValue(10), 10);
  assert.equal(letterboxdRatingValue(1), 1); // media estrella
  assert.equal(letterboxdRatingValue(7.5), 8);
  assert.equal(letterboxdRatingValue(6.4), 6);
  assert.equal(letterboxdRatingValue(0.2), 1);
  assert.equal(letterboxdRatingValue(12), 10);
  assert.equal(letterboxdRatingValue(null), null);
  assert.equal(letterboxdRatingValue('x'), null);
});

test('día del visionado en la zona del usuario', () => {
  // 00:30 en Madrid es el día anterior en UTC: Letterboxd apunta el día local.
  assert.equal(letterboxdViewingDate('2026-11-28T23:30:00Z', 'Europe/Madrid'), '2026-11-29');
  assert.equal(letterboxdViewingDate('2026-11-28T23:30:00Z', 'UTC'), '2026-11-28');
  assert.equal(letterboxdViewingDate('2026-11-28T10:00:00Z', 'Zona/Inventada'), '2026-11-28');
  assert.equal(letterboxdViewingDate('nope'), null);
});

test('solo películas, solo con la opción y solo desde la activación', () => {
  const on = { enabled: true, since: '2026-11-29T10:00:00Z' };
  const base = { action: 'rate', mediaType: 'movie', tmdbId: 550 };
  assert.equal(shouldQueueLetterboxdPush(on, base), true);
  assert.equal(shouldQueueLetterboxdPush({ enabled: false, since: null }, base), false);
  assert.equal(shouldQueueLetterboxdPush(null, base), false);
  assert.equal(shouldQueueLetterboxdPush(on, { ...base, mediaType: 'tv' }), false);
  assert.equal(shouldQueueLetterboxdPush(on, { ...base, mediaType: 'episode' }), false);
  assert.equal(shouldQueueLetterboxdPush(on, { ...base, action: 'list' }), false);
  assert.equal(shouldQueueLetterboxdPush(on, { ...base, tmdbId: 0 }), false);

  const watch = { action: 'watch', mediaType: 'movie', tmdbId: 550 };
  assert.equal(shouldQueueLetterboxdPush(on, { ...watch, watchedAt: '2026-11-29T21:00:00Z' }), true);
  // "Ayer", marcado justo después de activarla: entra.
  assert.equal(shouldQueueLetterboxdPush(on, { ...watch, watchedAt: '2026-11-28T21:00:00Z' }), true);
  // Un visionado del pasado (p. ej. una sincronización de Plex) no rellena el diario.
  assert.equal(shouldQueueLetterboxdPush(on, { ...watch, watchedAt: '2025-03-01T21:00:00Z' }), false);
  assert.equal(shouldQueueLetterboxdPush(on, { ...watch, watchedAt: 'nope' }), false);
});

test('clave de visionado enviado = la del RSS', () => {
  assert.equal(pushedWatchKey('550', '2026-11-29'), '550:2026-11-29');
  // El RSS da watchedAt como ISO del día.
  assert.equal(pushedWatchKey(550, '2026-11-29T00:00:00.000Z'), '550:2026-11-29');
});

test('visionado y reseña: esperan su margen y salen en una sola entrada del diario', () => {
  const now = Date.parse('2026-11-30T22:00:00Z');
  const ago = (min) => new Date(now - min * 60 * 1000);
  const rows = [
    // Reseña escrita antes de terminar la película: espera al visionado.
    { id: 'r1', action: 'review', tmdbId: 116745, attempts: 0, createdAt: ago(70), payload: { body: 'Muros', spoiler: false, commentId: 'c1' } },
    { id: 'n1', action: 'rate', tmdbId: 116745, attempts: 0, createdAt: ago(20), payload: { rating: 7.5 } },
    { id: 'w1', action: 'watch', tmdbId: 116745, attempts: 0, createdAt: ago(20), payload: { date: '2026-11-30', rewatch: false, historyId: 'h1' } },
    // Visionado recién registrado: aún dentro del margen (la nota y el me gusta suelen llegar justo después).
    { id: 'w2', action: 'watch', tmdbId: 862, attempts: 0, createdAt: ago(2), payload: { date: '2026-11-30', rewatch: false, historyId: 'h2' } },
    // Reseña de una película con el visionado aún en el margen: espera para ir con él.
    { id: 'r2', action: 'review', tmdbId: 862, attempts: 0, createdAt: ago(30), payload: { body: 'Juguetes', spoiler: true, commentId: 'c2' } },
    // Reseña sin visionado pendiente: sale sola, con la nota y el me gusta actuales.
    { id: 'r3', action: 'review', tmdbId: 324857, attempts: 0, createdAt: ago(30), payload: { body: 'Locura', spoiler: false, commentId: 'c3' } },
    // Reseña recién escrita: espera por si llega su visionado.
    { id: 'r4', action: 'review', tmdbId: 550, attempts: 0, createdAt: ago(1), payload: { body: 'Jabón', spoiler: false, commentId: 'c4' } },
  ];
  const items = composeLetterboxdPushItems(rows, {
    now,
    ratings: new Map([[116745, 8], [324857, 8]]),
    liked: new Set([116745, 324857]),
  });
  assert.deepEqual(items.map((item) => item.id), ['n1', 'w1', 'r3']);
  assert.equal(items[0].rating, 8);
  assert.deepEqual(items[1], {
    id: 'w1', action: 'watch', tmdbId: 116745, attempts: 0, date: '2026-11-30', rewatch: false, historyId: 'h1',
    rating: 8, liked: true, review: { body: 'Muros', spoiler: false }, mergedIds: ['r1'],
  });
  assert.equal(items[2].rating, 8);
  assert.equal(items[2].liked, true);
  assert.equal(items[2].mergedIds, undefined);

  // Pasado el margen, Toy Story sale con su reseña dentro.
  const later = composeLetterboxdPushItems(rows, { now: now + 15 * 60 * 1000 });
  const toyStory = later.find((item) => item.id === 'w2');
  assert.deepEqual(toyStory.review, { body: 'Juguetes', spoiler: true });
  assert.deepEqual(toyStory.mergedIds, ['r2']);
  assert.equal(later.some((item) => item.id === 'r2'), false);
  assert.equal(later.some((item) => item.id === 'r4'), true);
});
