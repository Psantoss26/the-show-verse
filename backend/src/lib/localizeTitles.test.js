import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { localizeTitles, localizeTitlesHook } from './localizeTitles.js';

const NAMES = {
  'movie:603': { en: 'The Matrix' },
  'tv:1396': { en: 'Breaking Bad' },
};
const resolveNames = async (keys, resolved) => {
  for (const key of keys) resolved.set(key, NAMES[key] || null);
};

test('traduce sobre una copia los títulos por mediaType, type o detailsHref', async () => {
  const payload = {
    title: 'Mi lista',
    items: [
      { mediaType: 'movie', tmdbId: 603, title: 'Matrix', at: new Date(0) },
      { type: 'show', tmdbId: 1396, title: 'Rompiendo mal', name: 'Rompiendo mal', episode: { season: 1, title: 'Rompiendo mal' } },
      { tmdbId: 1396, title: 'Rompiendo mal', title_es: 'Rompiendo mal', detailsHref: '/details/tv/1396', lastEpisode: { title: 'Piloto' } },
      { plays: 2, movie: { title: 'Matrix', ids: { tmdb: 603 } } },
      { mediaType: 'movie', tmdbId: 9, title: 'Sin nombre inglés' },
    ],
  };
  const before = structuredClone(payload);
  const { items, title } = await localizeTitles(payload, resolveNames);

  assert.equal(title, 'Mi lista');
  assert.equal(items[0].title, 'The Matrix');
  assert.ok(items[0].at instanceof Date);
  assert.deepEqual(items[1], { type: 'show', tmdbId: 1396, title: 'Breaking Bad', name: 'Breaking Bad', episode: { season: 1, title: 'Breaking Bad' } });
  assert.equal(items[2].title_es, 'Breaking Bad');
  assert.equal(items[2].lastEpisode.title, 'Piloto');
  assert.equal(items[3].movie.title, 'The Matrix');
  assert.equal(items[4].title, 'Sin nombre inglés');
  assert.deepEqual(payload, before);
});

test('si los nombres tardan, responde con lo que haya', async () => {
  const slow = (keys, resolved) => {
    resolved.set('movie:603', NAMES['movie:603']);
    return new Promise(() => {});
  };
  const items = await localizeTitles([
    { mediaType: 'movie', tmdbId: 603, title: 'Matrix' },
    { mediaType: 'tv', tmdbId: 1396, title: 'Rompiendo mal' },
  ], slow, 10);
  assert.deepEqual(items.map((item) => item.title), ['The Matrix', 'Rompiendo mal']);
});

test('el gancho solo traduce las lecturas que piden inglés', async () => {
  const app = Fastify();
  const reply = { items: [{ mediaType: 'movie', tmdbId: 603, title: 'Matrix' }] };
  await app.register(async (scope) => {
    scope.addHook('preSerialization', localizeTitlesHook(resolveNames));
    scope.get('/', async () => reply);
    scope.post('/', async () => reply);
  });
  const titleOf = async (method, headers) =>
    (await app.inject({ method, url: '/', headers })).json().items[0].title;
  const en = { 'x-showverse-language': 'en' };
  assert.equal(await titleOf('GET', en), 'The Matrix');
  assert.equal(await titleOf('GET', {}), 'Matrix');
  assert.equal(await titleOf('POST', en), 'Matrix');
  await app.close();
});

test('reconoce las tarjetas del resumen del año por su clave', async () => {
  const items = await localizeTitles([{ key: 'movie:603', title: 'Matrix' }, { key: 'otra', title: 'Matrix' }], resolveNames);
  assert.deepEqual(items.map((item) => item.title), ['The Matrix', 'Matrix']);
});

test('traduce también el título anterior de la saga en las alertas', async () => {
  const [item] = await localizeTitles([
    { type: 'collection_next', mediaType: 'movie', tmdbId: 604, title: 'Matrix 2', afterTitle: 'Matrix', afterTmdbId: 603 },
  ], resolveNames);
  assert.equal(item.title, 'Matrix 2');
  assert.equal(item.afterTitle, 'The Matrix');
});
