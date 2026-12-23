import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.TMDB_API_KEY ||= 'test';
const { buildRecommendationItems } = await import('./personalCandidates.js');

const raw = (id, extra = {}) => ({
  id, title: `T${id}`, poster_path: '/p.jpg', vote_average: 7.5, vote_count: 5000,
  release_date: '2015-01-01', original_language: 'en', genre_ids: [18], popularity: 50, ...extra,
});
const details = (id, person, extra = {}) => ({
  ...raw(id), genres: [{ id: 18 }], keywords: { keywords: [] },
  credits: { cast: [], crew: person ? [{ id: person, name: `P${person}`, job: 'Director' }] : [] }, ...extra,
});

let routes;
beforeEach(() => {
  routes = {};
  globalThis.fetch = async (url) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace('/3', '');
    const body = typeof routes[path] === 'function' ? routes[path](searchParams) : routes[path];
    return body
      ? new Response(JSON.stringify(body), { status: 200 })
      : new Response('{}', { status: path.startsWith('/discover') || /recommendations|similar/.test(path) ? 200 : 404 });
  };
});

const liked = (id) => ({ tmdbId: id, mediaType: 'movie', title: `T${id}`, rating: 9 });
const library = (extra = {}) => ({ favorites: [], ratings: [], history: [], watchlist: [], dismissals: [], ...extra });
const find = (items, id) => items.find((item) => item.tmdbId === id);

test('entre dos parecidos iguales gana el que comparte director con lo que gustó', async () => {
  routes['/movie/101/recommendations'] = { results: [raw(201), raw(202)] };
  routes['/movie/102/recommendations'] = { results: [raw(202), raw(201)] };
  for (const [id, person] of [[101, 7], [102, 7], [103, 8], [201, 9], [202, 7]]) routes[`/movie/${id}`] = details(id, person);
  const items = await buildRecommendationItems(library({ ratings: [liked(101), liked(102), { ...liked(103), rating: 6 }] }), 'movie');
  assert.ok(find(items, 202).score > find(items, 201).score);
  assert.ok(find(items, 202).reasons.some((r) => r.type === 'by_person' && r.name === 'P7' && r.role === 'director'));
  assert.ok(find(items, 202).reasons.some((r) => r.type === 'because' && r.seedTmdbId === 101));
  assert.deepEqual(items.map((i) => i.score), items.map((i) => i.score).sort((a, b) => b - a));
  assert.ok(items.every((item) => !('traits' in item)), 'los rasgos no se guardan con la tarjeta');
});

test('no propone lo que no gustó ni lo descartado', async () => {
  routes['/movie/111/recommendations'] = { results: [raw(211), raw(212), raw(213)] };
  for (const id of [111, 211, 212, 213]) routes[`/movie/${id}`] = details(id);
  const items = await buildRecommendationItems(library({
    ratings: [liked(111), { ...liked(211), rating: 3 }],
    dismissals: [{ tmdbId: 212, mediaType: 'movie' }],
  }), 'movie');
  assert.deepEqual(items.map((i) => i.tmdbId), [213]);
});

test('busca títulos de la dirección que más gusta aunque no salgan como parecidos', async () => {
  routes['/movie/121/recommendations'] = { results: [raw(221)] };
  routes['/discover/movie'] = (params) => ({ results: params.get('with_people') === '17' ? [raw(222)] : [] });
  for (const [id, person] of [[121, 17], [122, 17], [221, 18], [222, 17]]) routes[`/movie/${id}`] = details(id, person);
  const items = await buildRecommendationItems(library({ ratings: [liked(121), liked(122)] }), 'movie');
  assert.ok(find(items, 222));
});

test('sin señales positivas no hay recomendaciones y con TMDb caído avisa', async () => {
  assert.deepEqual(await buildRecommendationItems(library(), 'movie'), []);
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  await assert.rejects(buildRecommendationItems(library({ ratings: [liked(131)] }), 'movie'), /unavailable/);
});

test('sin rasgos disponibles sigue recomendando por parecido', async () => {
  routes['/movie/141/recommendations'] = { results: [raw(241)] };
  const items = await buildRecommendationItems(library({ ratings: [liked(141)] }), 'movie');
  assert.deepEqual(items.map((i) => i.tmdbId), [241]);
});

// 251 sale como parecido de dos títulos; 252 solo de uno, pero comparte dirección y temas con lo que gustó.
async function repeatedAgainstTaste({ themed, others }) {
  const themes = { keywords: { keywords: [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: `K${id}` })) } };
  const range = (from, length) => Array.from({ length }, (_, i) => from + i);
  const [liking, rest] = [range(1500, themed), range(1700, others)];
  for (const id of liking) routes[`/movie/${id}`] = details(id, 27, themes);
  for (const id of rest) routes[`/movie/${id}`] = details(id, 1000 + id);
  routes['/movie/1500/recommendations'] = { results: [raw(251), raw(252)] };
  routes['/movie/1501/recommendations'] = { results: [raw(251)] };
  routes['/movie/251'] = { ...details(251, 28), genres: [{ id: 27 }] };
  routes['/movie/252'] = details(252, 27, themes);
  // Lo afín tiene mejor nota que el resto, con fechas recientes y distintas.
  const ratings = [...liking, ...rest].map((id, i) => ({ ...liked(id), rating: i < themed ? 9 : 7, ratedAt: new Date(Date.now() - (i + 1) * 86400000 - 1234) }));
  const items = await buildRecommendationItems(library({ ratings }), 'movie');
  return find(items, 252).score - find(items, 251).score;
}

test('con mucho historial, el gusto supera a repetirse entre los parecidos', async () => {
  assert.ok(await repeatedAgainstTaste({ themed: 20, others: 50 }) > 0);
});

test('con poco historial, manda repetirse entre los parecidos', async () => {
  assert.ok(await repeatedAgainstTaste({ themed: 2, others: 1 }) < 0);
});

test('entre parecidos con el mismo encaje manda la calidad', async () => {
  routes['/movie/161/recommendations'] = { results: [raw(261, { vote_count: 9000, vote_average: 7 }), raw(262, { vote_count: 9000, vote_average: 8.5 })] };
  for (const id of [161, 261, 262]) routes[`/movie/${id}`] = details(id);
  const items = await buildRecommendationItems(library({ ratings: [liked(161)] }), 'movie');
  assert.ok(find(items, 262).score > find(items, 261).score);
});
