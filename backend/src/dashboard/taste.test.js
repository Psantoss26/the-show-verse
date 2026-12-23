// backend/src/dashboard/taste.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSignals, buildTasteProfile, tasteMatch, diversify } from './taste.js';

const NOW = new Date('2026-12-01T09:30:15.123Z');
const movie = (tmdbId, extra = {}) => ({ tmdbId, mediaType: 'movie', title: `T${tmdbId}`, ...extra });
const signalOf = (signals, id) => signals.find((s) => s.tmdbId === id);
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();

test('un 7 vale más para quien puntúa bajo que para quien lo puntúa todo alto', () => {
  const others = (rating) => Array.from({ length: 20 }, (_, i) => movie(100 + i, { rating }));
  const strict = buildSignals({ ratings: [movie(1, { rating: 7 }), ...others(5.5)] }, { now: NOW });
  const generous = buildSignals({ ratings: [movie(1, { rating: 7 }), ...others(9)] }, { now: NOW });
  assert.ok(signalOf(strict, 1).value > signalOf(generous, 1).value);
  assert.ok(signalOf(strict, 1).value > 0);
});

test('una nota de 1 a 5 resta aunque el título sea favorito o esté pendiente', () => {
  const signals = buildSignals({
    ratings: [movie(1, { rating: 4 })], favorites: [movie(1)], watchlist: [movie(1)],
  }, { now: NOW });
  assert.ok(signalOf(signals, 1).value < 0);
  assert.equal(signalOf(signals, 1).strongPositive, false);
});

test('pendiente pesa menos que lo que gustó y un descarte resta', () => {
  const signals = buildSignals({
    ratings: [movie(1, { rating: 9 })], favorites: [movie(2)], watchlist: [movie(3)], dismissals: [movie(4)],
  }, { now: NOW });
  assert.ok(signalOf(signals, 3).value > 0);
  assert.ok(signalOf(signals, 3).value < signalOf(signals, 2).value);
  assert.ok(signalOf(signals, 3).value < signalOf(signals, 1).value);
  assert.ok(signalOf(signals, 4).value < 0);
});

test('el favorito pesa más cuantos menos se marcan', () => {
  const history = Array.from({ length: 100 }, (_, i) => movie(i + 1));
  const few = buildSignals({ history, favorites: history.slice(0, 5) }, { now: NOW });
  const many = buildSignals({ history, favorites: history.slice(0, 95) }, { now: NOW });
  assert.ok(signalOf(few, 1).value > signalOf(many, 1).value);
});

test('lo reciente pesa más, pero una importación masiva no cuenta como reciente', () => {
  const bulk = '2026-11-30T10:11:12.000Z';
  const signals = buildSignals({
    favorites: [
      movie(1, { addedAt: daysAgo(3) }), movie(2, { addedAt: daysAgo(1500) }),
      ...[10, 11, 12].map((id) => movie(id, { addedAt: bulk })),
    ],
  }, { now: NOW });
  assert.ok(signalOf(signals, 1).value > signalOf(signals, 2).value);
  assert.ok(signalOf(signals, 1).value > signalOf(signals, 10).value);
});

test('los episodios repetidos de una serie cuentan como un solo título', () => {
  const episodes = Array.from({ length: 80 }, () => ({ tmdbId: 7, mediaType: 'tv', title: 'S' }));
  const signals = buildSignals({ history: episodes }, { now: NOW });
  assert.equal(signals.length, 1);
  assert.equal(signals[0].value, buildSignals({ history: [episodes[0]] }, { now: NOW })[0].value);
});

const traits = (extra = {}) => ({ genres: [18], keywords: [], people: [], language: 'en', decade: 2010, ...extra });
const nolan = { id: 525, name: 'Christopher Nolan', role: 'director' };

test('el perfil premia lo que se repite en lo que gustó y resta lo que no', () => {
  const signals = [
    { tmdbId: 1, mediaType: 'movie', value: 1 }, { tmdbId: 2, mediaType: 'movie', value: 1 },
    { tmdbId: 3, mediaType: 'movie', value: -1 }, { tmdbId: 4, mediaType: 'movie', value: -1 },
  ];
  const profile = buildTasteProfile(signals, new Map([
    ['movie:1', traits({ genres: [878], people: [nolan] })],
    ['movie:2', traits({ genres: [878], people: [nolan] })],
    ['movie:3', traits({ genres: [27] })],
    ['movie:4', traits({ genres: [27] })],
  ]));
  const liked = tasteMatch(profile, traits({ genres: [878], people: [nolan] }));
  const neutral = tasteMatch(profile, traits({ genres: [37] }));
  const bad = tasteMatch(profile, traits({ genres: [27] }));
  assert.ok(liked.score > neutral.score);
  assert.ok(neutral.score > bad.score);
  assert.deepEqual(liked.person, { id: 525, name: 'Christopher Nolan', role: 'director' });
});

test('con mucha actividad el encaje sigue distinguiendo lo bueno de lo mejor', () => {
  const signals = Array.from({ length: 200 }, (_, i) => ({ tmdbId: i + 1, mediaType: 'movie', value: 1 }));
  const byKey = new Map(signals.map((s) => [`movie:${s.tmdbId}`, traits({ genres: [s.tmdbId % 4 ? 18 : 878], people: s.tmdbId % 20 ? [] : [nolan] })]));
  const profile = buildTasteProfile(signals, byKey);
  const good = tasteMatch(profile, traits({ genres: [18, 878] })).score;
  const best = tasteMatch(profile, traits({ genres: [18, 878], people: [nolan] })).score;
  assert.ok(best - good > 0.1, `${best} frente a ${good}`);
});

test('una persona vista en un solo título no da motivo', () => {
  const profile = buildTasteProfile([{ tmdbId: 1, mediaType: 'movie', value: 1 }], new Map([
    ['movie:1', traits({ people: [nolan] })],
  ]));
  assert.equal(tasteMatch(profile, traits({ people: [nolan] })).person, null);
});

test('sin rasgos el encaje es neutro', () => {
  assert.deepEqual(tasteMatch(buildTasteProfile([], new Map()), null), { score: 0, person: null });
});

test('diversify intercala títulos distintos sin perder ninguno', () => {
  const items = [
    ...[1, 2, 3, 4].map((id) => ({ tmdbId: id, mediaType: 'movie', score: 10 - id * 0.1, traits: traits({ genres: [27], keywords: [1, 2, 3], people: [nolan] }) })),
    { tmdbId: 5, mediaType: 'movie', score: 9, traits: traits({ genres: [35], keywords: [9] }) },
  ];
  const ordered = diversify(items);
  assert.equal(ordered.length, 5);
  assert.equal(ordered[0].tmdbId, 1);
  assert.ok(ordered.findIndex((i) => i.tmdbId === 5) < 4);
  // La puntuación publicada respeta el orden: los consumidores reordenan por ella.
  assert.ok(ordered.every((item, i) => i === 0 || item.score <= ordered[i - 1].score));
});
