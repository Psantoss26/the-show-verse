import assert from 'node:assert/strict';
import test from 'node:test';

import {
  backfillSlugs,
  buildLetterboxdBackfill,
  isSpoilerPlaceholder,
  parseLetterboxdFilmTmdb,
  parseLetterboxdReviewPage,
  resolveLetterboxdBackfill,
  reviewPageCandidates,
} from './letterboxdBackfill.js';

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
    { tmdbId: 862, mediaType: 'movie', title: 'Toy Story', year: 1995, watchedAt: '2025-03-02T12:00:00.000Z' },
    { tmdbId: 862, mediaType: 'movie', title: 'Toy Story', year: 1995, watchedAt: '2024-01-10T12:00:00.000Z' },
    { tmdbId: 14160, mediaType: 'movie', title: 'Up', year: 2009, watchedAt: '2024-01-08T12:00:00.000Z', undated: true },
    { tmdbId: 949, mediaType: 'movie', title: null, year: null, watchedAt: '2024-01-08T12:00:00.000Z', undated: true },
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
  assert.deepEqual(data.favorites, [{ tmdbId: 14160, mediaType: 'movie', title: null, year: null }]);
  assert.deepEqual(data.watchlist, [{ tmdbId: 949, mediaType: 'movie', title: 'Heat', year: 1995 }]);
  // La reseña toma el nombre de las otras listas (Heat; Up no lo trae en ninguna).
  assert.deepEqual(data.reviews, [
    { tmdbId: 14160, mediaType: 'movie', title: null, year: null, body: 'Preciosa.\n\nLloré.', spoiler: true, reviewedAt: '2024-05-01T12:00:00.000Z' },
  ]);
  assert.equal(data.undatedAt, '2026-11-29T12:00:00.000Z');
});

test('slugs y ficha de Letterboxd → TMDb (películas y series)', () => {
  assert.deepEqual(backfillSlugs({ diary: [{ slug: 'a' }], likes: [{ slug: 'a' }, { slug: 'b' }] }), ['a', 'b']);
  assert.equal(parseLetterboxdFilmTmdb('<body class="film" data-tmdb-type="movie" data-tmdb-id="862">'), 862);
  assert.deepEqual(parseLetterboxdFilmTmdb('<body class="film" data-tmdb-type="tv" data-tmdb-id="1399">'), { tmdbId: 1399, mediaType: 'tv' });
  assert.equal(parseLetterboxdFilmTmdb('<html>Just a moment...</html>'), null);
});

const PLACEHOLDER =
  '<p>This review may contain spoilers. <a href="#" class="trigger" data-js-trigger="spoiler.reveal">I can handle the truth.</a></p>';

test('reseñas con spoiler: el aviso no se importa como texto y &nbsp; se decodifica', () => {
  const data = buildLetterboxdBackfill(
    {
      reviews: [
        { slug: 'up', date: '2024-05-01', html: PLACEHOLDER },
        { slug: 'heat', date: '2024-05-02', html: '<p>que película tan increíble&nbsp;<br>verla en el cine</p>' },
      ],
    },
    ids,
  );
  assert.deepEqual(
    data.reviews.map((r) => r.body),
    ['que película tan increíble\nverla en el cine'],
  );
  assert.equal(isSpoilerPlaceholder(PLACEHOLDER), true);
  assert.equal(isSpoilerPlaceholder('<p>Preciosa.</p>'), false);
});

test('página de una reseña: texto completo y si lleva spoilers', () => {
  const page = `<div class="body-text -small"> ${PLACEHOLDER} </div>
    <div class="body-text -prose" hidden data-js-reveal-on-trigger="spoiler.reveal">
      <p><em>This review may contain spoilers.</em></p>
      <div class=""><h3 class="hidden">Irene’s review published on Letterboxd:</h3>
        <div class="js-review-body" lang="es" data-is-translatable="true">
          <p>Intentar comparar <i>esto</i>.</p><p>Final&nbsp;sorpresa.</p>
        </div>
      </div>
    </div>`;
  assert.deepEqual(parseLetterboxdReviewPage(page), {
    html: '<p>Intentar comparar <i>esto</i>.</p><p>Final&nbsp;sorpresa.</p>',
    spoiler: true,
  });
  assert.deepEqual(parseLetterboxdReviewPage('<div class="js-review-body"><p>Sin aviso.</p></div>'), {
    html: '<p>Sin aviso.</p>',
    spoiler: false,
  });
  assert.equal(parseLetterboxdReviewPage('<html>Just a moment...</html>'), null);
  // Varias reseñas de la misma película: /film/<slug>/, /1/, /2/…
  assert.deepEqual(reviewPageCandidates('ireneimd', 'la-la-land', 3), [
    'https://letterboxd.com/ireneimd/film/la-la-land/',
    'https://letterboxd.com/ireneimd/film/la-la-land/1/',
    'https://letterboxd.com/ireneimd/film/la-la-land/2/',
    'https://letterboxd.com/ireneimd/film/la-la-land/3/',
  ]);
});

test('series de la caché y títulos repetidos tras corregir el id en TMDb', async () => {
  const data = buildLetterboxdBackfill(
    {
      diary: [{ slug: 'planet-earth-2006', name: 'Planet Earth (2006)', date: '2024-02-01', rating: 8 }],
      likes: [{ slug: 'band-of-brothers', name: 'Band of Brothers (2001)' }, { slug: 'lorfeo', name: "L'Orfeo (1978)" }, { slug: 'lorfeo-2', name: "L'Orfeo (1978)" }],
    },
    new Map([['planet-earth-2006', 192040], ['band-of-brothers', { tmdbId: 4613, mediaType: 'tv' }], ['lorfeo', 454923], ['lorfeo-2', 377754]]),
  );
  assert.deepEqual(data.favorites.map((item) => [item.mediaType, item.tmdbId]), [['tv', 4613], ['movie', 454923], ['movie', 377754]]);

  // 192040 y 454923 ya no existen en TMDb: el primero es la serie 1044 y el
  // segundo la película 377754 (que ya estaba): queda una sola favorita.
  const fixed = { '192040': { tmdbId: 1044, mediaType: 'tv' }, '454923': { tmdbId: 377754, mediaType: 'movie' } };
  const resolve = async (item) => ({ ...item, ...(fixed[item.tmdbId] || {}), posterPath: '/p.jpg' });
  const { data: checked } = await resolveLetterboxdBackfill(data, resolve);
  assert.deepEqual(checked.favorites.map((item) => [item.mediaType, item.tmdbId]), [['tv', 4613], ['movie', 377754]]);
  assert.deepEqual(checked.ratings.map((item) => [item.mediaType, item.tmdbId, item.posterPath]), [['tv', 1044, '/p.jpg']]);
  // El visionado pasa a la serie: mapLetterboxdHistoryItem lo deja fuera (sin episodio).
  assert.deepEqual(checked.history.map((item) => [item.mediaType, item.tmdbId]), [['tv', 1044]]);

  const gone = await resolveLetterboxdBackfill(data, async (item) => (item.mediaType === 'tv' ? undefined : null));
  assert.equal(gone.data.favorites.length, 0);
  assert.equal(gone.unresolved, 1);
  assert.deepEqual(gone.dropped, ['Planet Earth', "L'Orfeo"]);
});
