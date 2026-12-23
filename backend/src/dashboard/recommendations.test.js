import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecommendationStore } from './recommendations.js';

const card = (tmdbId) => ({
  tmdbId, mediaType: 'movie', title: `T${tmdbId}`, voteCount: 5000, voteAverage: 8, score: 10, reasons: [],
});
const lib = { favorites: [], ratings: [], history: [], watchlist: [], dismissals: [] };
const future = () => new Date(Date.now() + 60_000);

function setup({ row = null, build }) {
  const written = [];
  const store = createRecommendationStore({
    loadLibrary: async () => lib,
    readRow: async () => row,
    writeRow: async (entry) => { written.push(entry); },
    build,
  });
  return { store, written };
}
const ids = (items) => items.map((item) => item.tmdbId);
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('una fila vigente se sirve sin recalcular', async () => {
  const { store } = setup({
    row: { items: [card(1)], basisHash: 'h', expiresAt: future() },
    build: async () => assert.fail('no debe recalcular'),
  });
  assert.deepEqual(ids(await store('u', 'movie', { lib, basisHash: 'h' })), [1]);
});

test('si la biblioteca cambió, sirve lo anterior sin los rechazados y recalcula detrás', async () => {
  let finish;
  const { store, written } = setup({
    row: { items: [card(1), card(2), card(3)], basisHash: 'viejo', expiresAt: future() },
    build: () => new Promise((resolve) => { finish = resolve; }),
  });
  const changed = {
    ...lib,
    ratings: [{ tmdbId: 1, mediaType: 'movie', rating: 2 }],
    dismissals: [{ tmdbId: 2, mediaType: 'movie' }],
  };
  assert.deepEqual(ids(await store('u', 'movie', { lib: changed, basisHash: 'nuevo' })), [3]);
  finish([card(9)]);
  await flush();
  assert.equal(written[0].basisHash, 'nuevo');
  assert.deepEqual(ids(await store('u', 'movie', { lib: changed, basisHash: 'nuevo' })), [9]);
});

test('sin lista anterior espera al cálculo, y dos peticiones comparten uno', async () => {
  let builds = 0;
  const { store } = setup({ build: async () => { builds += 1; return [card(7)]; } });
  const both = await Promise.all([1, 2].map(() => store('u', 'movie', { lib, basisHash: 'h' })));
  assert.deepEqual(both.map(ids), [[7], [7]]);
  assert.equal(builds, 1);
});

test('si el cálculo falla no guarda nada y devuelve lista vacía', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { store, written } = setup({ build: async () => { throw new Error('TMDb caído'); } });
  assert.deepEqual(await store('u', 'movie', { lib, basisHash: 'h' }), []);
  assert.equal(written.length, 0);
});
