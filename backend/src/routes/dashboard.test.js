import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import dashboardRoutes from './dashboard.js';
import { stableHash } from '../dashboard/ranking.js';
import { rankAnticipatedTitles } from '../dashboard/score.js';

const card = (id, mediaType, extra = {}) => ({ tmdbId: id, mediaType, title: `Title ${id}`, posterPath: '/poster.jpg',
  voteCount: 8000, voteAverage: 8, popularity: 100, genreIds: [18], ...extra });
const emptyLibrary = { favorites: [], ratings: [], history: [], watchlist: [] };
async function appFor({ lib = emptyLibrary, fail = false, platforms = [], platformTitles = {} } = {}) {
  const app = Fastify();
  app.decorateRequest('user', null);
  app.addHook('preHandler', async req => { if (req.headers['x-test-user']) req.user = { id: req.headers['x-test-user'] }; });
  await app.register(dashboardRoutes, { prefix: '/dashboard', sources: {
    loadLibrary: async () => lib,
    loadPlatforms: async () => platforms,
    getUserRecommendations: async (_, mt) => lib.favorites.length
      ? Array.from({ length: 160 }, (_, i) => card(i + 1, mt, { score: 100 / (1 + i / 30),
        reasons: [{ type: 'because', seedTmdbId: 900, seedMediaType: mt, seedTitle: 'Liked', strength: 10 }] })) : [],
    getPool: async (key, mt) => {
      if (key.startsWith('platform:')) return (platformTitles[key] || []).map(id => ({ tmdbId: id, mediaType: mt }));
      if (fail && (key === 'trending' || key === 'trending_section')) throw new Error('source unavailable');
      const offset = stableHash(key) % 100000 + 1000;
      return [...Array.from({ length: 45 }, (_, i) => card(i + 1, mt)),
        ...Array.from({ length: 100 }, (_, i) => card(offset + i, mt))];
    },
  } });
  return app;
}
// En Inicio, las filas con página dedicada (Recomendaciones, Más esperadas y
// Tendencias) llevan los 60 primeros de su lista; el resto, hasta 32.
// «Mejor valoradas» es un ranking fijo de 20 que tampoco entra en el reparto.
const SECTION_ROWS = new Set(['for_you', 'anticipated', 'trending']);
const FIXED_ROWS = new Set([...SECTION_ROWS, 'top_rated']);
function verifyRows(body, surface) {
  assert.ok(body.rows.length >= 12, `${surface}: ${body.rows.length} rows`);
  const used = new Map();
  body.rows.forEach((row, index) => {
    const isSectionRow = surface === 'home' && FIXED_ROWS.has(row.key);
    const max = surface === 'home' && SECTION_ROWS.has(row.key) ? 60 : 32;
    assert.ok(row.items.length >= 12 && row.items.length <= max, `${row.key}: ${row.items.length}`);
    // Las filas de sección son su lista verbatim (ver el test de abajo, que
    // además exige que las demás no repitan sus títulos): no cuentan aquí.
    if (isSectionRow) return;
    assert.equal(new Set(row.items.map(c => `${c.mediaType}:${c.tmdbId}`)).size, row.items.length);
    let repeats = 0;
    for (const c of row.items) {
      if (surface === 'movies') assert.equal(c.mediaType, 'movie');
      if (surface === 'series') assert.equal(c.mediaType, 'tv');
      const key = `${c.mediaType}:${c.tmdbId}`, prior = used.get(key) || [];
      if (prior.length) { repeats++; assert.ok(index - prior.at(-1) >= 3); }
      assert.ok(prior.length < 2);
      used.set(key, [...prior, index]);
    }
    assert.ok(repeats <= Math.floor(row.items.length * .125));
  });
}
for (const authenticated of [false, true]) {
  test(`all dashboards: representative volume, valid types, bounded duplicates (${authenticated ? 'personal' : 'anonymous'})`, async t => {
    const app = await appFor({ lib: authenticated ? { ...emptyLibrary, favorites: [{ tmdbId: 900, mediaType: 'movie' }],
      ratings: [{ tmdbId: 1, mediaType: 'movie', rating: 2 }, { tmdbId: 1, mediaType: 'tv', rating: 5 }] } : emptyLibrary });
    t.after(() => app.close());
    for (const surface of ['home', 'movies', 'series']) {
      const request = { url: `/dashboard/${surface}`, headers: authenticated ? { 'x-test-user': 'profile-a' } : {} };
      const response = await app.inject(request);
      assert.equal(response.statusCode, 200);
      const body = response.json();
      verifyRows(body, surface);
      assert.equal(body.personalized, authenticated);
      if (authenticated) assert.ok(body.rows.every(r => r.items.every(c => c.tmdbId !== 1)));
      assert.deepEqual(body.rows, (await app.inject(request)).json().rows);
      if (surface === 'home' && authenticated) assert.deepEqual(new Set(body.rows[0].items.map(c => c.mediaType)), new Set(['movie', 'tv']));
    }
  });
}
test('empty profiles and failed pools retain useful generic rows', async t => {
  const app = await appFor({ fail: true }); t.after(() => app.close());
  const body = (await app.inject({ url: '/dashboard/home', headers: { 'x-test-user': 'new' } })).json();
  assert.equal(body.personalized, false);
  assert.ok(!body.rows.some(r => r.key === 'trending'));
  verifyRows(body, 'home');
  assert.equal((await app.inject('/dashboard/invalid')).statusCode, 404);
});

test('home delivers the demand ranking end to end, without alternating formats', async t => {
  const app = Fastify();
  t.after(() => app.close());
  const candidates = Array.from({ length: 40 }, (_, i) => card(i + 1, i < 25 ? 'movie' : 'tv', {
    releaseDate: '2027-03-01', anticipatedListCount: 50000 - i * 1000,
  }));
  const ranked = rankAnticipatedTitles(candidates, { now: '2026-10-11' });
  await app.register(dashboardRoutes, { prefix: '/dashboard', sources: {
    getPool: async (key, type) => key === 'anticipated' ? ranked.filter(c => c.mediaType === type) : [],
  } });
  const response = await app.inject('/dashboard/home');
  assert.equal(response.statusCode, 200);
  const row = response.json().rows.find(r => r.key === 'anticipated');
  // Los 40 candidatos caben en la fila (hasta 60), en el orden de demanda.
  assert.deepEqual(row.items.map(c => c.tmdbId), ranked.map(c => c.tmdbId));
  assert.equal(row.items.filter(c => c.mediaType === 'movie').length, 25);
});

// ─── Páginas dedicadas de sección (/dashboard/sections/:key) ──────────────────
// Mismos pools y criterio que las filas del dashboard, pero completas: sin el
// recorte a 32 de la fila ni la rotación diaria.
test('section anticipated: full global demand ranking, far beyond the 32 of the row', async t => {
  const app = Fastify();
  t.after(() => app.close());
  const candidates = Array.from({ length: 260 }, (_, i) => card(i + 1, i % 3 === 0 ? 'tv' : 'movie', {
    releaseDate: '2027-03-01', anticipatedListCount: 90000 - i * 300,
  }));
  const ranked = rankAnticipatedTitles(candidates, { now: '2026-10-11' });
  await app.register(dashboardRoutes, { prefix: '/dashboard', sources: {
    getPool: async (key, type) => key === 'anticipated' ? ranked.filter(c => c.mediaType === type) : [],
  } });
  const response = await app.inject('/dashboard/sections/anticipated');
  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.items.length, 200);
  assert.deepEqual(body.items.map(c => c.tmdbId), ranked.slice(0, 200).map(c => c.tmdbId));
  assert.deepEqual(new Set(body.items.map(c => c.mediaType)), new Set(['movie', 'tv']));
});

test('section for_you (personal): every recommendation by score, without anything already seen, rated or favorited', async t => {
  const lib = {
    ...emptyLibrary,
    favorites: [{ tmdbId: 900, mediaType: 'movie' }, { tmdbId: 3, mediaType: 'movie' }],
    history: [{ tmdbId: 5, mediaType: 'movie' }, { tmdbId: 8, mediaType: 'tv' }],
    ratings: [{ tmdbId: 7, mediaType: 'tv', rating: 9 }, { tmdbId: 1, mediaType: 'movie', rating: 2 }],
  };
  const app = await appFor({ lib });
  t.after(() => app.close());
  const request = { url: '/dashboard/sections/for_you', headers: { 'x-test-user': 'profile-a' } };
  const response = await app.inject(request);
  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.personalized, true);
  assert.equal(body.items.length, 200);
  const keys = body.items.map(c => `${c.mediaType}:${c.tmdbId}`);
  assert.equal(new Set(keys).size, keys.length);
  for (const seen of ['movie:900', 'movie:3', 'movie:5', 'tv:8', 'tv:7', 'movie:1']) {
    assert.ok(!keys.includes(seen), `${seen} ya está en la biblioteca`);
  }
  // Películas y series alternas, cada una en su orden de puntuación.
  assert.deepEqual(body.items.slice(0, 4).map(c => c.mediaType), ['movie', 'tv', 'movie', 'tv']);
  for (const type of ['movie', 'tv']) {
    const scores = body.items.filter(c => c.mediaType === type).map(c => c.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  }
  // Orden fijo: sin rotación diaria.
  assert.deepEqual(keys, (await app.inject(request)).json().items.map(c => `${c.mediaType}:${c.tmdbId}`));
});

test('section for_you (anonymous): generic popular + top rated, also far beyond 32', async t => {
  const app = await appFor();
  t.after(() => app.close());
  const body = (await app.inject('/dashboard/sections/for_you')).json();
  assert.equal(body.personalized, false);
  assert.ok(body.items.length > 32 && body.items.length <= 200, `${body.items.length}`);
  const keys = body.items.map(c => `${c.mediaType}:${c.tmdbId}`);
  assert.equal(new Set(keys).size, keys.length);
});

test('unknown section key is a 404', async t => {
  const app = await appFor();
  t.after(() => app.close());
  assert.equal((await app.inject('/dashboard/sections/whatever')).statusCode, 404);
});

test('section trending: the same mixed list the home row shows', async t => {
  const app = await appFor();
  t.after(() => app.close());
  const body = (await app.inject('/dashboard/sections/trending')).json();
  assert.ok(body.items.length > 60 && body.items.length <= 200, `${body.items.length}`);
  assert.deepEqual(body.items.slice(0, 4).map(c => c.mediaType), ['movie', 'tv', 'movie', 'tv']);
});

for (const authenticated of [false, true]) {
  test(`home section rows = first 60 of their dedicated page, same order, not repeated elsewhere (${authenticated ? 'personal' : 'anonymous'})`, async t => {
    const lib = authenticated ? { ...emptyLibrary, favorites: [{ tmdbId: 900, mediaType: 'movie' }],
      history: [{ tmdbId: 5, mediaType: 'movie' }], ratings: [{ tmdbId: 7, mediaType: 'tv', rating: 9 }] } : emptyLibrary;
    const app = await appFor({ lib });
    t.after(() => app.close());
    const headers = authenticated ? { 'x-test-user': 'profile-a' } : {};
    const home = (await app.inject({ url: '/dashboard/home', headers })).json();
    const keysOf = items => items.map(c => `${c.mediaType}:${c.tmdbId}`);
    const expected = authenticated ? ['for_you', 'anticipated', 'trending'] : ['anticipated', 'trending'];
    const pinned = new Set();
    for (const key of expected) {
      const row = home.rows.find(r => r.key === key);
      assert.ok(row, `${key} row`);
      const page = (await app.inject({ url: `/dashboard/sections/${key}`, headers })).json();
      assert.equal(row.items.length, 60, key);
      assert.deepEqual(keysOf(row.items), keysOf(page.items).slice(0, 60), `${key}: same order as its page`);
      keysOf(row.items).forEach(k => pinned.add(k));
    }
    assert.equal(home.rows.some(r => r.key === 'for_you'), authenticated);
    for (const row of home.rows.filter(r => !expected.includes(r.key) && r.key !== 'top_rated')) {
      assert.ok(row.items.every(c => !pinned.has(`${c.mediaType}:${c.tmdbId}`)), `${row.key} repeats a section title`);
      assert.ok(row.items.length <= 32);
    }
  });
}

test('home «Mejor valoradas»: the 20 best rated titles, movies and series together, verbatim', async t => {
  const ranked = { movie: [card(11, 'movie', { voteAverage: 8.7 }), card(12, 'movie', { voteAverage: 8.6 }),
    ...Array.from({ length: 20 }, (_, i) => card(100 + i, 'movie', { voteAverage: 8 - i / 100 }))],
  tv: [card(21, 'tv', { voteAverage: 8.9 }), card(22, 'tv', { voteAverage: 8.7, voteCount: 9000 }), card(23, 'tv', { voteAverage: 8.5 })] };
  const lib = { ...emptyLibrary, ratings: [{ tmdbId: 12, mediaType: 'movie', rating: 3 }] };
  const app = Fastify();
  app.decorateRequest('user', null);
  app.addHook('preHandler', async req => { if (req.headers['x-test-user']) req.user = { id: req.headers['x-test-user'] }; });
  await app.register(dashboardRoutes, { prefix: '/dashboard', sources: {
    loadLibrary: async () => lib,
    getUserRecommendations: async () => [],
    getPool: async (key, mt) => key === 'top_rated_ranking' ? ranked[mt]
      : Array.from({ length: 145 }, (_, i) => card(i + 1, mt)),
  } });
  t.after(() => app.close());
  for (const headers of [{}, { 'x-test-user': 'profile-a' }]) {
    const row = (await app.inject({ url: '/dashboard/home', headers })).json().rows.find(r => r.key === 'top_rated');
    const keys = row.items.map(c => `${c.mediaType}:${c.tmdbId}`);
    assert.equal(keys.length, 20);
    // Por nota y, a igual nota, por votos; lo valorado mal por el usuario se salta.
    const head = headers['x-test-user'] ? ['tv:21', 'tv:22', 'movie:11', 'tv:23'] : ['tv:21', 'tv:22', 'movie:11', 'movie:12', 'tv:23'];
    assert.deepEqual(keys.slice(0, head.length), head);
  }
});

test('POST /title-order: solo con sesión y con claves válidas', async (t) => {
  const app = Fastify();
  app.decorateRequest('user', null);
  app.addHook('preHandler', async (req) => { if (req.headers['x-test-user']) req.user = { id: req.headers['x-test-user'] }; });
  const calls = [];
  await app.register(dashboardRoutes, { prefix: '/dashboard', sources: {
    orderTitles: async (...args) => { calls.push(args); return ['movie:2', 'movie:1']; },
  } });
  t.after(() => app.close());
  const post = (payload, headers = {}) => app.inject({ method: 'POST', url: '/dashboard/title-order', payload, headers });
  const body = { type: 'movie', keys: ['movie:1', 'movie:2'] };
  assert.deepEqual((await post(body)).json(), { order: null });
  assert.equal(calls.length, 0);
  assert.deepEqual((await post(body, { 'x-test-user': 'u1' })).json(), { order: ['movie:2', 'movie:1'] });
  assert.deepEqual(calls[0], ['u1', 'movie', ['movie:1', 'movie:2']]);
  assert.equal((await post({ type: 'movie', keys: ['person:1'] }, { 'x-test-user': 'u1' })).statusCode, 400);
  assert.equal((await post({ type: 'movie', keys: Array(61).fill('movie:1') }, { 'x-test-user': 'u1' })).statusCode, 400);
});

test('?language=en: títulos en inglés, y lo que no llega a tiempo queda en español', async (t) => {
  const app = Fastify();
  app.decorateRequest('user', null);
  app.addHook('preHandler', async (req) => { if (req.headers['x-test-user']) req.user = { id: req.headers['x-test-user'] }; });
  const asked = [];
  await app.register(dashboardRoutes, { prefix: '/dashboard', titleNamesTimeoutMs: 20, sources: {
    loadLibrary: async () => ({ ...emptyLibrary, favorites: [card(900, 'movie')] }),
    getUserRecommendations: async (_, mt) => Array.from({ length: 160 }, (_, i) => card(i + 1, mt, { score: 100 - i / 2,
      reasons: [{ type: 'because', seedTmdbId: 900, seedMediaType: 'movie', seedTitle: 'Gustada', strength: 10 }] })),
    getPool: async (key, mt) => Array.from({ length: 145 }, (_, i) => card(stableHash(key) % 100000 + 1000 + i, mt)),
    // Resuelve uno y no termina nunca: el motor no puede quedarse esperando.
    resolveTitleNames: (keys, resolved) => {
      asked.push(keys);
      for (const key of keys) if (key !== keys.at(-1)) resolved.set(key, { en: `EN ${key}`, es: 'x', original: 'x' });
      return new Promise(() => {});
    },
  } });
  t.after(() => app.close());
  const get = async (url) => (await app.inject({ url, headers: { 'x-test-user': 'u1' } })).json();

  const spanish = await get('/dashboard/home');
  assert.equal(asked.length, 0);
  assert.ok(spanish.rows.every((row) => row.items.every((c) => c.title.startsWith('Title '))));

  const english = await get('/dashboard/home?language=en');
  assert.equal(asked.length, 1);
  assert.equal(new Set(asked[0]).size, asked[0].length);
  for (const row of english.rows) {
    for (const c of row.items) {
      const key = `${c.mediaType}:${c.tmdbId}`;
      assert.equal(c.title, key === asked[0].at(-1) ? `Title ${c.tmdbId}` : `EN ${key}`);
    }
  }
  assert.ok(english.rows.some((row) => row.title === 'Porque te gustó EN movie:900'));
  // Los pools son compartidos: traducir no puede tocarlos.
  assert.deepEqual((await get('/dashboard/home')).rows.map((r) => r.title), spanish.rows.map((r) => r.title));
});

test('section en inglés: títulos traducidos sobre copias, y sin la cabecera siguen en español', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  const pools = { movie: [card(1, 'movie')], tv: [card(2, 'tv')] };
  await app.register(dashboardRoutes, { prefix: '/dashboard', titleNamesTimeoutMs: 20, sources: {
    getPool: async (_, mediaType) => pools[mediaType],
    resolveTitleNames: async (keys, resolved) => {
      for (const key of keys) resolved.set(key, { en: `EN ${key}`, es: 'x', original: 'x' });
    },
  } });
  const get = (headers = {}) => app.inject({ url: '/dashboard/sections/trending', headers });

  const english = await get({ 'x-showverse-language': 'en' });
  assert.deepEqual(english.json().items.map((c) => c.title), ['EN movie:1', 'EN tv:2']);
  assert.match(english.headers.vary, /x-showverse-language/);
  assert.deepEqual((await get()).json().items.map((c) => c.title), ['Title 1', 'Title 2']);
});

test('mis plataformas: empujón moderado en Recomendaciones, igual en la página y en Inicio', async t => {
  const lib = { ...emptyLibrary, favorites: [{ tmdbId: 900, mediaType: 'movie' }] };
  const options = { lib, platformTitles: { 'platform:netflix': [30, 150] } };
  const headers = { 'x-test-user': 'profile-a' };
  const movies = async (platforms, url, who = headers) => {
    const app = await appFor({ ...options, platforms });
    t.after(() => app.close());
    const body = (await app.inject({ url, headers: who })).json();
    const items = body.items || body.rows.find(r => r.key === 'for_you').items;
    return items.filter(c => c.mediaType === 'movie').map(c => c.tmdbId);
  };
  const page = '/dashboard/sections/for_you';
  const before = await movies([], page);
  const after = await movies(['netflix'], page);
  assert.ok(after.indexOf(30) < before.indexOf(30), 'lo mío sube');
  assert.ok(after.indexOf(30) > 5, 'pero no salta a lo más afín');
  assert.deepEqual(after.slice(0, 5), before.slice(0, 5));
  assert.deepEqual([...after].sort(), [...before].sort(), 'no se esconde nada');
  assert.deepEqual(await movies(['plex'], page), before, 'una clave desconocida no cuenta');
  const row = await movies(['netflix'], '/dashboard/home');
  assert.deepEqual(row, after.slice(0, row.length));
  assert.deepEqual(await movies(['netflix'], page, {}), await movies([], page, {}), 'sin sesión, como siempre');
});
