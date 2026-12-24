import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import calendarRoutes from './calendar.js';

const airDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const names = {
  'es-ES': { show: 'La casa del dragón', episode: 'Episodio 3' },
  'en-US': { show: 'House of the Dragon', episode: 'Episode 3' },
};
const pool = [{
  id: 'tv:7:1:3',
  show: { tmdbId: 7, title: names['es-ES'].show, posterPath: '/es.jpg', backdropPath: null },
  episode: { season: 1, number: 3, title: names['es-ES'].episode, airDate },
  sources: [],
}];

async function appFor() {
  const app = Fastify();
  app.decorateRequest('user', null);
  await app.register(calendarRoutes, { sources: {
    getPool: async () => pool,
    getShowEpisodeSource: async (tmdbId, { language = 'es-ES' } = {}) => ({
      show: { tmdbId, title: names[language].show, posterPath: null, backdropPath: null },
      nextEp: null,
      seasonNum: 1,
      episodes: [{ season_number: 1, episode_number: 3, air_date: airDate, name: names[language].episode }],
    }),
    getCalendarShowDetails: async (tmdbId, { language = 'es-ES' } = {}) => ({
      tmdbId,
      title: names[language].show,
      upcomingEpisodes: [{ season_number: 1, episode_number: 3, air_date: airDate, name: names[language].episode }],
    }),
  } });
  return app;
}

const today = new Date().toISOString().slice(0, 10);
const CASES = {
  'sin rango': ['/episodes', (body) => body.items],
  'con start y days': [`/episodes?start=${today}&days=7`, (body) => body.items],
  'con ranges': [`/episodes?ranges=${today}:7`, (body) => body.ranges[0].items],
};

for (const [name, [url, itemsOf]] of Object.entries(CASES)) {
  test(`el calendario ${name} sale en el idioma de quien mira`, async () => {
    const app = await appFor();
    const get = (headers) => app.inject({ url, headers });

    const english = await get({ 'x-showverse-language': 'en' });
    const [item] = itemsOf(english.json());
    assert.equal(item.show.title, 'House of the Dragon');
    assert.equal(item.episode.title, 'Episode 3');
    assert.match(english.headers['cache-control'], /private/);

    // La base es compartida: pedirla en inglés no la cambia para los demás.
    const spanish = await get({});
    assert.equal(itemsOf(spanish.json())[0].show.title, 'La casa del dragón');
    assert.equal(itemsOf(spanish.json())[0].episode.title, 'Episodio 3');
    assert.match(spanish.headers['cache-control'], /public/);
    await app.close();
  });
}

test('sin la serie en inglés, el calendario conserva el título que tenía', async () => {
  const app = Fastify();
  app.decorateRequest('user', null);
  await app.register(calendarRoutes, { sources: {
    getPool: async () => pool,
    getCalendarShowDetails: async () => null,
  } });
  const res = await app.inject({ url: '/episodes', headers: { 'x-showverse-language': 'en' } });
  assert.equal(res.json().items[0].show.title, 'La casa del dragón');
  await app.close();
});
