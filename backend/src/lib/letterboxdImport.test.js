import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  letterboxdPreviewTitles,
  mapLetterboxdCollectionItem,
  mapLetterboxdHistoryItem,
  mapLetterboxdRatingItem,
  selectLetterboxdHistory,
  selectLetterboxdReviews,
} from './letterboxdImport.js';

const keyOf = (item) =>
  [item.tmdbId, item.mediaType, item.season ?? '', item.episode ?? '', new Date(item.watchedAt).toISOString()].join(':');

test('mapea visionados y descarta los que no tienen película o fecha', () => {
  const row = mapLetterboxdHistoryItem({ tmdbId: 603, watchedAt: '2023-05-14T12:00:00.000Z', title: 'Matrix' }, 'u1');
  assert.equal(row.mediaType, 'movie');
  assert.equal(row.season, null);
  assert.equal(row.watchedAt.toISOString(), '2023-05-14T12:00:00.000Z');
  assert.equal(mapLetterboxdHistoryItem({ tmdbId: 0, watchedAt: '2023-05-14' }, 'u1'), null);
  assert.equal(mapLetterboxdHistoryItem({ tmdbId: 603, watchedAt: 'nope' }, 'u1'), null);
});

test('mapea puntuaciones 1–10 con su fecha', () => {
  const now = new Date('2024-01-01T00:00:00Z');
  const row = mapLetterboxdRatingItem({ tmdbId: 603, rating: 9, ratedAt: '2022-02-02T12:00:00.000Z' }, 'u1', now);
  assert.equal(row.rating, 9);
  assert.equal(row.ratedAt.toISOString(), '2022-02-02T12:00:00.000Z');
  assert.equal(mapLetterboxdRatingItem({ tmdbId: 603, rating: 11 }, 'u1', now), null);
  assert.equal(mapLetterboxdRatingItem({ tmdbId: 603, rating: 7 }, 'u1', now).ratedAt, now);
});

test('no duplica visionados ni marca otra vez las películas ya vistas', () => {
  const existing = [
    { tmdbId: 1, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2023-01-01T12:00:00Z') },
    { tmdbId: 2, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2020-01-01T12:00:00Z') },
  ];
  const items = [
    { tmdbId: 1, watchedAt: '2023-01-01T12:00:00.000Z' }, // ya está
    { tmdbId: 1, watchedAt: '2024-03-01T12:00:00.000Z' }, // ya vista aquí: no entra
    { tmdbId: 2, watchedAt: '2021-06-01T12:00:00.000Z', undated: true }, // ya vista
    { tmdbId: 3, watchedAt: '2021-06-01T12:00:00.000Z', undated: true }, // nueva
    { tmdbId: 4, watchedAt: '2022-02-02T12:00:00.000Z' }, // nueva, con rewatch
    { tmdbId: 4, watchedAt: '2023-02-02T12:00:00.000Z' },
    { tmdbId: 4, watchedAt: '2023-02-02T12:00:00.000Z' }, // repetido en la tanda
  ];
  const values = selectLetterboxdHistory(items, existing, 'u1', keyOf);
  // Por día (por defecto): el de las 23:00 del mismo día ya está.
  const sameDay = selectLetterboxdHistory(
    [{ tmdbId: 1, watchedAt: '2023-01-01T12:00:00.000Z' }],
    [{ tmdbId: 1, mediaType: 'movie', watchedAt: new Date('2023-01-01T21:30:00Z') }],
    'u1',
  );
  assert.equal(sameDay.length, 0);
  assert.deepEqual(
    values.map((row) => [row.tmdbId, row.watchedAt.toISOString()]),
    [
      [3, '2021-06-01T12:00:00.000Z'],
      [4, '2022-02-02T12:00:00.000Z'],
      [4, '2023-02-02T12:00:00.000Z'],
    ],
  );
});

test('una película ya en el historial no se vuelve a añadir aunque Letterboxd tenga otra fecha', () => {
  // Caso real: marcada aquí el 15/08 y anotada en el diario de Letterboxd el 17/08.
  const values = selectLetterboxdHistory(
    [{ tmdbId: 808, watchedAt: '2026-08-17T12:00:00.000Z', title: 'Shrek' }],
    [{ tmdbId: 808, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2026-08-15T00:00:00Z') }],
    'u1',
  );
  assert.deepEqual(values, []);
});

test('mapea favoritas y pendientes', () => {
  const now = new Date('2024-01-01T00:00:00Z');
  const row = mapLetterboxdCollectionItem({ tmdbId: 603, title: 'Matrix', addedAt: '2023-02-02T12:00:00.000Z' }, 'u1', now);
  assert.equal(row.mediaType, 'movie');
  assert.equal(row.addedAt.toISOString(), '2023-02-02T12:00:00.000Z');
  assert.equal(mapLetterboxdCollectionItem({ tmdbId: 603 }, 'u1', now).addedAt, now);
  assert.equal(mapLetterboxdCollectionItem({ tmdbId: 'x' }, 'u1', now), null);
});

test('reseñas: no duplica las que ya llegaron por el RSS aunque cambien los espacios', () => {
  const author = { username: 'ana', displayName: 'Ana', avatarUrl: 'a.png' };
  const existing = [{ tmdbId: 603, body: 'Still perfect & loud.\n\nSecond line\nthird' }];
  const rows = selectLetterboxdReviews(
    [
      { tmdbId: 603, body: 'Still perfect & loud.\nSecond line third', reviewedAt: '2024-01-02T12:00:00.000Z' },
      { tmdbId: 603, body: 'First watch', reviewedAt: '2019-03-04T12:00:00.000Z', spoiler: true },
      { tmdbId: 603, body: 'first   watch', reviewedAt: '2019-03-04T12:00:00.000Z' },
      { tmdbId: 0, body: 'Sin película' },
      { tmdbId: 194, body: '   ' },
    ],
    existing,
    'u1',
    author,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, 'First watch');
  assert.equal(rows[0].source, 'native');
  assert.equal(rows[0].mediaType, 'movie');
  assert.equal(rows[0].spoiler, true);
  assert.equal(rows[0].authorName, 'Ana');
  assert.equal(rows[0].authorUsername, 'ana');
  assert.equal(rows[0].createdAt.toISOString(), '2019-03-04T12:00:00.000Z');
});

test('reseñas: el texto se recorta al máximo y se reconoce la versión recortada del RSS', () => {
  const long = 'x'.repeat(2100);
  const [row] = selectLetterboxdReviews([{ tmdbId: 1, body: long, reviewedAt: '2024-01-01' }], [], 'u1');
  assert.equal(row.body.length, 2000);
  assert.ok(row.body.endsWith('…'));
  const again = selectLetterboxdReviews([{ tmdbId: 1, body: long, reviewedAt: '2024-01-01' }], [row], 'u1');
  assert.equal(again.length, 0);
});

test('series (ids corregidos en TMDb): notas, favoritas y reseñas sí; historial no', () => {
  const tv = { tmdbId: 1044, mediaType: 'tv', title: 'Planet Earth', posterPath: '/pe.jpg' };
  assert.equal(mapLetterboxdHistoryItem({ ...tv, watchedAt: '2024-01-01T12:00:00Z' }, 'u'), null);
  assert.equal(mapLetterboxdRatingItem({ ...tv, rating: 8 }, 'u').mediaType, 'tv');
  assert.equal(mapLetterboxdCollectionItem(tv, 'u').mediaType, 'tv');
  assert.equal(mapLetterboxdCollectionItem({ tmdbId: 550 }, 'u').mediaType, 'movie');
  assert.equal(selectLetterboxdReviews([{ ...tv, body: 'Bonita.' }], [], 'u')[0].mediaType, 'tv');
});

test('vista previa: títulos únicos por ficha, visionados primero y con tope', () => {
  const preview = letterboxdPreviewTitles(
    [
      [{ tmdbId: 603, title: 'Matrix' }, { tmdbId: 603, title: 'Matrix' }],
      [{ tmdbId: 1044, mediaType: 'tv', title: 'Planet Earth' }, { tmdbId: 603, title: 'Matrix' }, { tmdbId: 0 }],
      [{ tmdbId: 550, title: 'Fight Club' }],
    ],
    2,
  );
  assert.equal(preview.count, 3);
  assert.deepEqual(
    preview.titles.map((row) => [row.tmdbId, row.mediaType, row.title]),
    [
      [603, 'movie', 'Matrix'],
      [1044, 'tv', 'Planet Earth'],
    ],
  );
  assert.deepEqual(letterboxdPreviewTitles([]), { count: 0, titles: [] });
});

test('un visionado sin fecha no entra si el diario trae la película, vengan en el orden que vengan', () => {
  const values = selectLetterboxdHistory(
    [
      { tmdbId: 1578, watchedAt: '2021-06-01T12:00:00.000Z', title: 'Raging Bull', undated: true },
      { tmdbId: 1578, watchedAt: '2024-02-02T12:00:00.000Z', title: 'Raging Bull' },
      { tmdbId: 9, watchedAt: '2021-06-01T12:00:00.000Z', undated: true },
      { tmdbId: 9, watchedAt: '2021-06-03T12:00:00.000Z', undated: true },
    ],
    [],
    'u1',
  );
  assert.deepEqual(
    values.map((row) => [row.tmdbId, row.watchedAt.toISOString().slice(0, 10)]).sort((a, b) => a[0] - b[0]),
    [[9, '2021-06-01'], [1578, '2024-02-02']],
  );
});
