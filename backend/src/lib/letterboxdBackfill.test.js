import assert from 'node:assert/strict';
import test from 'node:test';

import { backfillSlugs, buildLetterboxdBackfill, parseLetterboxdFilmTmdb } from './letterboxdBackfill.js';

const ids = new Map([['toy-story', 862], ['up', 14160], ['heat', 949]]);

test('diario con fecha, última nota del diario y vistas sin fecha', () => {
  const data = buildLetterboxdBackfill(
    {
      diary: [
        { slug: 'toy-story', name: 'Toy Story (1995)', date: '2025-03-02', rating: 9, rewatch: true },
        { slug: 'toy-story', name: 'Toy Story (1995)', date: '2024-01-10', rating: 6 },
        { slug: 'serie-tv', name: 'Serie', date: '2024-01-09', rating: 4 },
      ],
      watched: [{ slug: 'toy-story', rating: 9 }, { slug: 'up', name: 'Up (2009)', rating: 8 }, { slug: 'heat', rating: null }],
    },
    ids,
  );
  assert.equal(data.undatedAt, '2024-01-08T12:00:00.000Z');
  assert.deepEqual(data.history, [
    { tmdbId: 862, title: 'Toy Story (1995)', watchedAt: '2025-03-02T12:00:00.000Z' },
    { tmdbId: 862, title: 'Toy Story (1995)', watchedAt: '2024-01-10T12:00:00.000Z' },
    { tmdbId: 14160, title: 'Up (2009)', watchedAt: '2024-01-08T12:00:00.000Z', undated: true },
    { tmdbId: 949, title: null, watchedAt: '2024-01-08T12:00:00.000Z', undated: true },
  ]);
  assert.deepEqual(
    data.ratings.map((r) => [r.tmdbId, r.rating]),
    [[862, 9], [14160, 8]],
  );
});

test('favoritas, pendientes sin repetir y reseñas con spoiler', () => {
  const data = buildLetterboxdBackfill(
    {
      likes: [{ slug: 'up' }, { slug: 'up' }, { slug: 'nada' }],
      watchlist: [{ slug: 'heat', name: 'Heat (1995)' }],
      reviews: [
        { slug: 'up', date: '2024-05-01', html: '<p>Preciosa.</p><p>Lloré.</p>', spoiler: true },
        { slug: 'heat', date: '2024-05-02', html: '' },
      ],
    },
    ids,
    new Date('2026-11-29T10:00:00Z'),
  );
  assert.deepEqual(data.favorites, [{ tmdbId: 14160, title: null }]);
  assert.deepEqual(data.watchlist, [{ tmdbId: 949, title: 'Heat (1995)' }]);
  assert.deepEqual(data.reviews, [{ tmdbId: 14160, body: 'Preciosa.\n\nLloré.', spoiler: true, reviewedAt: '2024-05-01T12:00:00.000Z' }]);
  assert.equal(data.undatedAt, '2026-11-29T12:00:00.000Z');
});

test('slugs y ficha de Letterboxd → TMDb solo para películas', () => {
  assert.deepEqual(backfillSlugs({ diary: [{ slug: 'a' }], likes: [{ slug: 'a' }, { slug: 'b' }] }), ['a', 'b']);
  assert.equal(parseLetterboxdFilmTmdb('<body class="film" data-tmdb-type="movie" data-tmdb-id="862">'), 862);
  assert.equal(parseLetterboxdFilmTmdb('<body class="film" data-tmdb-type="tv" data-tmdb-id="1399">'), null);
  assert.equal(parseLetterboxdFilmTmdb('<html>Just a moment...</html>'), null);
});
