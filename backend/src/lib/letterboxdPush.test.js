import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://ci:ci@127.0.0.1:5432/ci_test';

const {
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
