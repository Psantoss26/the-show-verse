// backend/src/dashboard/surfaces.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SURFACES, orderSurfaceRows, personalizedRowDefs } from './surfaces.js';

const rec = (id, mt, score, reasons = []) => ({
  tmdbId: id, mediaType: mt, title: `T${id}`, score, reasons, genreIds: [],
});

test('each surface defines media types and generic rows', () => {
  for (const key of ['home', 'movies', 'series']) {
    const s = SURFACES[key];
    assert.ok(Array.isArray(s.mediaTypes) && s.mediaTypes.length >= 1);
    assert.ok(s.genericRows.length >= 4);
    for (const r of s.genericRows) assert.ok(r.key && r.title && r.source?.kind);
  }
  assert.deepEqual(SURFACES.movies.mediaTypes, ['movie']);
  assert.deepEqual(SURFACES.series.mediaTypes, ['tv']);
});

test('home exposes a multimedia anticipated row backed by the own TMDB pool', () => {
  const row = SURFACES.home.genericRows.find((candidate) => candidate.key === 'anticipated');
  assert.deepEqual(row, {
    key: 'anticipated',
    title: 'Más esperadas',
    mediaType: 'mixed',
    source: { kind: 'pool', poolKey: 'anticipated' },
  });
  assert.equal(
    SURFACES.home.genericRows.some((candidate) => candidate.title === 'Estrenos y novedades'),
    false,
  );
});

test('personalizedRowDefs builds a rotating, seen-capped, mixed daily recommendations row on home', () => {
  const recs = Array.from({ length: 30 }, (_, i) => rec(i + 1, i % 2 ? 'tv' : 'movie', 30 - i));
  const rows = personalizedRowDefs(
    { movie: recs.filter((r) => r.mediaType === 'movie'), tv: recs.filter((r) => r.mediaType === 'tv') },
    SURFACES.home,
  );
  const forYou = rows.find((r) => r.key === 'for_you');
  assert.ok(forYou);
  assert.equal(forYou.title, 'Recomendaciones de hoy para ti');
  assert.equal(forYou.rotate, true);                 // rotación → variedad entre superficies
  assert.equal(forYou.mediaType, 'mixed');
  assert.ok(forYou.seenRatioLimit > 0 && forYou.seenRatioLimit < 1); // límite de vistos
  const types = new Set(forYou.items.map((i) => i.mediaType));
  assert.ok(types.has('movie') && types.has('tv'));  // mezcla pelis y series en Inicio
});

test('personalizedRowDefs "Porque te gustó" only with a because-reason and >=12 items, capped tighter than daily recommendations', () => {
  const liked = Array.from({ length: 16 }, (_, i) =>
    rec(100 + i, 'movie', 50 - i, [{ type: 'because', seedTmdbId: 99, seedTitle: 'Origen' }]));
  const noReason = Array.from({ length: 5 }, (_, i) => rec(200 + i, 'movie', 10 - i));
  const rows = personalizedRowDefs({ movie: [...liked, ...noReason] }, SURFACES.movies);
  const because = rows.find((r) => r.key === 'because_movie_99');
  const forYou = rows.find((r) => r.key === 'for_you');
  assert.ok(because, 'crea la fila porque hay >=12 candidatos con razón');
  assert.equal(because.title, 'Porque te gustó Origen');
  assert.ok(because.seenRatioLimit <= forYou.seenRatioLimit); // "porque te gustó" admite menos vistos
});

test('personalizedRowDefs drops a "Porque te gustó" group below 12 items', () => {
  const liked = Array.from({ length: 10 }, (_, i) =>
    rec(100 + i, 'movie', 50 - i, [{ type: 'because', seedTmdbId: 99, seedTitle: 'Origen' }]));
  const rows = personalizedRowDefs({ movie: liked }, SURFACES.movies);
  assert.equal(rows.find((r) => r.key === 'because_movie_99'), undefined);
});

const spec = (key) => ({ key });
const keys = (rows) => rows.map((row) => row.key);

test('orderSurfaceRows keeps home lead rows first and spreads "Porque te gustó" rows', () => {
  const personal = ['for_you', 'because_movie_1', 'because_tv_2', 'because_movie_3', 'genre_fill'].map(spec);
  const generic = SURFACES.home.genericRows.map((row) => spec(row.key));
  const ordered = keys(orderSurfaceRows(personal, generic, SURFACES.home));
  assert.deepEqual(ordered.slice(0, 6), ['for_you', 'trending', 'popular', 'top_rated', 'anticipated', 'acclaimed']);
  assert.equal(ordered.length, personal.length + generic.length);
  // Nunca dos personalizadas secundarias seguidas, y la de géneros va primero.
  const secondary = ordered.map((key, i) => [key, i]).filter(([key]) => key === 'genre_fill' || key.startsWith('because_'));
  assert.equal(secondary[0][0], 'genre_fill');
  for (let i = 1; i < secondary.length; i += 1) assert.ok(secondary[i][1] - secondary[i - 1][1] > 1);
});

test('orderSurfaceRows promotes trending and new releases on movies and appends leftover personal rows', () => {
  const personal = ['for_you', 'because_movie_1', 'because_movie_2'].map(spec);
  const generic = ['trending', 'region_top', 'popular', 'drama', 'new_releases'].map(spec);
  assert.deepEqual(keys(orderSurfaceRows(personal, generic, SURFACES.movies)), [
    'for_you', 'trending', 'new_releases', 'region_top', 'popular', 'drama', 'because_movie_1', 'because_movie_2',
  ]);
});

test('orderSurfaceRows without personal rows keeps generic lead order', () => {
  const generic = SURFACES.series.genericRows.map((row) => spec(row.key));
  const ordered = keys(orderSurfaceRows([], generic, SURFACES.series));
  assert.deepEqual(ordered.slice(0, 6), SURFACES.series.leadRowKeys);
});

test('personalizedRowDefs reúne en una fila los títulos de personas que gustan y nombra a las dos con más peso', () => {
  const by = (id, name, score) => ({ tmdbId: id, mediaType: 'movie', title: `M${id}`, score, reasons: [{ type: 'by_person', personId: name.length, name, role: 'director' }] });
  const items = [
    ...Array.from({ length: 6 }, (_, i) => by(i + 1, 'Denis Villeneuve', 5)),
    ...Array.from({ length: 5 }, (_, i) => by(i + 20, 'Christopher Nolan', 9)),
    by(40, 'Otra', 1),
  ];
  const row = personalizedRowDefs({ movie: items }, SURFACES.movies).find((r) => r.key === 'by_person');
  assert.equal(row.title, 'Nombres que te gustan: Christopher Nolan, Denis Villeneuve y más');
  assert.equal(row.items.length, 12);
  assert.equal(row.items[0].tmdbId, 20);
  assert.ok(row.seenRatioLimit > 0);
  const short = personalizedRowDefs({ movie: items.slice(0, 11) }, SURFACES.movies);
  assert.ok(!short.some((r) => r.key === 'by_person'));
});
