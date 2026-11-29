import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanLetterboxdTitle, createLetterboxdTmdbResolver, pickTmdbMatch, resolveLetterboxdItems } from './letterboxdTmdb.js';

test('título de Letterboxd sin el año', () => {
  assert.deepEqual(cleanLetterboxdTitle('La La Land (2016)'), { title: 'La La Land', year: 2016 });
  assert.deepEqual(cleanLetterboxdTitle('The Backrooms (Found Footage) (2022)'), { title: 'The Backrooms (Found Footage)', year: 2022 });
  assert.deepEqual(cleanLetterboxdTitle('Heat', 1995), { title: 'Heat', year: 1995 });
  assert.deepEqual(cleanLetterboxdTitle(null), { title: null, year: null });
});

test('búsqueda: mismo nombre y año con un año de margen', () => {
  const results = [
    { id: 1, title: 'Final Days of Planet Earth', release_date: '2006-01-01' },
    { id: 2, title: "L'Orfeo", original_title: "L'Orfeo", release_date: '1979-03-01' },
  ];
  assert.equal(pickTmdbMatch(results, { title: 'Planet Earth', year: 2006 }, 'movie'), null);
  assert.equal(pickTmdbMatch(results, { title: "L'Orfeo", year: 1978 }, 'movie').id, 2);
  assert.equal(pickTmdbMatch(results, { title: "L'Orfeo", year: 1990 }, 'movie'), null);
  assert.equal(pickTmdbMatch([{ id: 3, name: 'Milk and Serial', first_air_date: '' }], { title: 'Milk & Serial', year: 2024 }, 'tv').id, 3);
});

function fakeTmdb(routes) {
  const calls = [];
  const fetchJson = async (url) => {
    const { pathname, searchParams } = new URL(url);
    calls.push(pathname);
    const value = routes[`${pathname.replace('/3', '')}${searchParams.get('query') ? `?${searchParams.get('query')}` : ''}`];
    return typeof value === 'function' ? value(searchParams) : value === undefined ? null : value;
  };
  return { calls, resolve: createLetterboxdTmdbResolver({ apiKey: 'k', fetchJson }) };
}

test('id válido: se queda, con la portada de TMDb y el título sin año', async () => {
  const { resolve, calls } = fakeTmdb({ '/movie/313369': { id: 313369, title: 'La La Land', poster_path: '/ll.jpg' } });
  const item = { tmdbId: 313369, title: 'La La Land (2016)' };
  assert.deepEqual(await resolve(item), { tmdbId: 313369, mediaType: 'movie', title: 'La La Land', posterPath: '/ll.jpg' });
  await resolve(item);
  assert.equal(calls.length, 1, 'se recuerda');
});

test('id muerto: se busca como película y luego como serie; si no está, null', async () => {
  const { resolve } = fakeTmdb({
    '/movie/192040': null,
    '/search/movie?Planet Earth': { results: [{ id: 16067, title: 'Final Days of Planet Earth', release_date: '2006-05-01' }] },
    '/search/tv?Planet Earth': { results: [{ id: 1044, name: 'Planet Earth', first_air_date: '2006-03-05', poster_path: '/pe.jpg' }] },
    '/movie/495401': null,
    '/search/movie?Black Mirror: Be Right Back': { results: [] },
    '/search/tv?Black Mirror: Be Right Back': { results: [] },
  });
  assert.deepEqual(await resolve({ tmdbId: 192040, title: 'Planet Earth (2006)' }), {
    tmdbId: 1044, mediaType: 'tv', title: 'Planet Earth', posterPath: '/pe.jpg',
  });
  assert.equal(await resolve({ tmdbId: 495401, title: 'Black Mirror: Be Right Back (2013)' }), null);
});

test('TMDb sin responder: undefined y no se recuerda', async () => {
  let up = false;
  const resolve = createLetterboxdTmdbResolver({
    apiKey: 'k',
    fetchJson: async () => (up ? { id: 550, title: 'Fight Club', poster_path: '/fc.jpg' } : undefined),
  });
  assert.equal(await resolve({ tmdbId: 550, title: 'Fight Club (1999)' }), undefined);
  up = true;
  assert.equal((await resolve({ tmdbId: 550, title: 'Fight Club (1999)' })).posterPath, '/fc.jpg');
});

test('lista: corrige, descarta lo que no existe y aparta lo no comprobado', async () => {
  const answers = { 1: { tmdbId: 10, mediaType: 'tv', title: 'Serie', posterPath: '/s.jpg' }, 2: null, 3: undefined };
  const result = await resolveLetterboxdItems(
    [{ tmdbId: 1, guid: 'a', title: 'Serie (2001)' }, { tmdbId: 2, guid: 'b' }, { tmdbId: 3, guid: 'c' }],
    async (item) => answers[item.tmdbId],
  );
  assert.deepEqual(result.items, [{ tmdbId: 10, guid: 'a', mediaType: 'tv', title: 'Serie', posterPath: '/s.jpg' }]);
  assert.deepEqual(result.dropped.map((item) => item.guid), ['b']);
  assert.deepEqual(result.unresolved.map((item) => item.guid), ['c']);
});
