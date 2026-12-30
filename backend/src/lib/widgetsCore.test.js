import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addDays, buildContinueWatching, buildRhythm, buildUpNext, dailyOrder,
  dayInZone, pickCountdown, pickOnThisDay, safeTimeZone, withoutBulkRows,
} from './widgetsCore.js';

test('el día se cuenta en la zona del móvil y una zona inventada cae en Madrid', () => {
  const late = new Date('2026-12-30T23:30:00Z');
  assert.equal(dayInZone(late, 'Europe/Madrid'), '2026-12-31');
  assert.equal(dayInZone(late, 'America/New_York'), '2026-12-30');
  assert.equal(safeTimeZone('Luna/Base'), 'Europe/Madrid');
  assert.equal(safeTimeZone(undefined, 'Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('Continuar viendo da el porcentaje y los minutos que quedan', () => {
  const [item, noRuntime] = buildContinueWatching([
    { mediaType: 'tv', tmdbId: 1, title: 'Silo', season: 2, episode: 4, percent: 0.58, positionSeconds: 1740, runtimeSeconds: 3000, posterPath: '/p.jpg' },
    { mediaType: 'movie', tmdbId: 2, title: 'Heat', season: 0, episode: 0, percent: 0, positionSeconds: 0, runtimeSeconds: 0 },
  ], new Map([['tmdb:tv:1', { backdrop_path: '/b.jpg' }]]));
  assert.deepEqual(item, {
    mediaType: 'tv', tmdbId: 1, title: 'Silo', season: 2, episode: 4, percent: 58, minutesLeft: 21,
    posterPath: '/p.jpg', backdropPath: '/b.jpg',
  });
  assert.equal(noRuntime.minutesLeft, null);
  assert.equal(noRuntime.season, null);
  assert.equal(noRuntime.backdropPath, null);
});

test('Te toca solo lleva series con episodio siguiente y cuenta los que faltan', () => {
  const shows = [
    { tmdbId: 1, title: 'A', runActive: true, hasKnownAired: true, aired: 10, completed: 5, pct: 50, nextEpisode: { season: 1, number: 6 }, poster_path: '/a.jpg' },
    { tmdbId: 2, title: 'B', runActive: false, hasKnownAired: true, aired: 10, completed: 10, nextEpisode: null },
    { tmdbId: 3, title: 'C', runActive: true, hasKnownAired: true, aired: 4, completed: 4, nextEpisode: null },
  ];
  assert.deepEqual(buildUpNext(shows), [{
    mediaType: 'tv', tmdbId: 1, title: 'A', season: 1, episode: 6, remaining: 5, percent: 50, posterPath: '/a.jpg',
  }]);
});

test('la cuenta atrás prefiere el estreno de temporada más cercano, y nunca uno ya pasado', () => {
  const ep = (tmdbId, episode, airDate) => ({ tmdbId, season: 2, episode, airDate });
  const items = [ep(1, 5, '2026-12-31'), ep(2, 1, '2027-01-04'), ep(3, 1, '2027-02-01'), ep(4, 1, '2026-12-29')];
  assert.equal(pickCountdown(items, '2026-12-30').tmdbId, 2);
  assert.equal(pickCountdown(items.slice(0, 1), '2026-12-30').tmdbId, 1);
  assert.equal(pickCountdown([], '2026-12-30'), null);
});

test('Esta noche no cambia durante el día y sí de un día a otro', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ mediaType: 'movie', tmdbId: i + 1 }));
  const today = dailyOrder(rows, 'u1:2026-12-30');
  assert.deepEqual(dailyOrder([...rows].reverse(), 'u1:2026-12-30'), today);
  assert.notDeepEqual(dailyOrder(rows, 'u1:2026-12-31'), today);
  assert.equal(new Set(today.map((r) => r.tmdbId)).size, 30);
});

test('Tu ritmo: 17 semanas de lunes a hoy, sin huecos, con los minutos del mes', () => {
  const rhythm = buildRhythm({
    // 2026-12-30 es miércoles.
    today: '2026-12-30',
    byDay: new Map([['2026-12-30', { count: 2, minutes: 90 }], ['2026-12-01', { count: 1, minutes: 30 }], ['2026-11-30', { count: 1, minutes: 500 }]]),
    streaks: { current: 12, longest: 31 },
  });
  assert.equal(rhythm.days.length, 16 * 7 + 3);
  assert.equal(new Date(`${rhythm.startDate}T00:00:00Z`).getUTCDay(), 1);
  assert.equal(rhythm.days.at(-1), 2);
  assert.equal(rhythm.monthMinutes, 120);
  assert.equal(rhythm.streak, 12);
  assert.equal(rhythm.longest, 31);
});

test('Tal día como hoy: mismo día y mes de otro año; gana lo mejor puntuado', () => {
  const rows = [
    { mediaType: 'movie', tmdbId: 1, title: 'Hoy', day: '2026-12-30' },
    { mediaType: 'movie', tmdbId: 2, title: 'Floja', day: '2025-12-30' },
    { mediaType: 'movie', tmdbId: 3, title: 'Interstellar', day: '2023-12-30', posterPath: '/i.jpg' },
    { mediaType: 'movie', tmdbId: 4, title: 'Otro día', day: '2023-12-29' },
  ];
  const ratings = new Map([['movie:3', 10], ['movie:2', 5]]);
  const pick = pickOnThisDay(rows, ratings, '2026-12-30');
  assert.equal(pick.tmdbId, 3);
  assert.equal(pick.yearsAgo, 3);
  assert.equal(pick.rating, 10);
  assert.equal(pickOnThisDay(rows.slice(0, 1), ratings, '2026-12-30'), null);
});

test('lo marcado o importado en bloque no cuenta como visto ese día', () => {
  const at = (iso, tmdbId) => ({ mediaType: 'tv', tmdbId, watchedAt: new Date(iso) });
  const season = [1, 2, 3].map(() => at('2026-12-01T20:14:03.120Z', 7));
  const pair = [at('2026-12-02T20:14:03Z', 8), at('2026-12-02T20:14:03Z', 8)];
  assert.deepEqual(withoutBulkRows([...season, ...pair]), pair);
});
