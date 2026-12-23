import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderRelatedTitles, createTitleOrderer } from './titleOrder.js';
import { buildTasteProfile } from './taste.js';

const traits = (genre, person) => ({ genres: [genre], keywords: [], people: person ? [{ id: person, name: 'P', role: 'director' }] : [], language: 'en', decade: 2010 });
const keys = (n) => Array.from({ length: n }, (_, i) => `movie:${i + 1}`);

function profileOf(liked, disliked) {
  const signals = [], byKey = new Map();
  for (let i = 0; i < 12; i++) {
    signals.push({ mediaType: 'movie', tmdbId: 1000 + i, value: 1 }, { mediaType: 'movie', tmdbId: 2000 + i, value: -0.8 });
    byKey.set(`movie:${1000 + i}`, traits(liked, 7)).set(`movie:${2000 + i}`, traits(disliked));
  }
  return buildTasteProfile(signals, byKey);
}

test('orderRelatedTitles sube lo afín y baja lo que no encaja', () => {
  const list = keys(10);
  const byKey = new Map(list.map((key) => [key, traits(99)]));
  byKey.set('movie:1', traits(27)).set('movie:6', traits(18, 7));
  const order = orderRelatedTitles(list, { profile: profileOf(18, 27), traits: byKey });
  assert.ok(order.indexOf('movie:6') < 3);
  assert.ok(order.indexOf('movie:1') > 0);
  assert.deepEqual([...order].sort(), [...list].sort());
});

test('orderRelatedTitles sube lo más afín aunque toda la lista encaje', () => {
  const list = keys(10);
  const byKey = new Map(list.map((key) => [key, traits(18)]));
  byKey.set('movie:8', traits(18, 7));
  const order = orderRelatedTitles(list, { profile: profileOf(18, 27), traits: byKey });
  assert.ok(order.indexOf('movie:8') < 4, String(order));
});

test('orderRelatedTitles conserva el orden si no se sabe nada de los títulos', () => {
  assert.deepEqual(orderRelatedTitles(keys(5), { profile: profileOf(18, 27), traits: new Map() }), keys(5));
});

test('orderRelatedTitles manda al final lo rechazado', () => {
  const order = orderRelatedTitles(keys(4), { profile: profileOf(18, 27), traits: new Map(), rejected: new Set(['movie:1']) });
  assert.deepEqual(order, ['movie:2', 'movie:3', 'movie:4', 'movie:1']);
});

const rated = (n) => ({ favorites: [], history: [], watchlist: [], dismissals: [],
  ratings: Array.from({ length: n }, (_, i) => ({ tmdbId: 1000 + i, mediaType: 'movie', rating: i % 2 ? 9 : 3 })) });
const resolver = (calls = []) => async (list, options) => {
  calls.push(options);
  return new Map(list.map((key) => [key, traits(Number(key.split(':')[1]) % 2 ? 18 : 27)]));
};

test('con poca actividad no hay orden personal', async () => {
  const orderer = createTitleOrderer({ loadLibrary: async () => rated(4), resolveTraits: resolver() });
  assert.equal(await orderer('u', 'movie', keys(5)), null);
});

test('con actividad ordena por el perfil del usuario', async () => {
  const orderer = createTitleOrderer({ loadLibrary: async () => rated(30), resolveTraits: resolver() });
  const order = await orderer('u', 'movie', ['movie:2', 'movie:3', 'movie:4', 'movie:5']);
  assert.equal(order[0], 'movie:3');
});

test('un perfil sin calentar no espera a TMDb: se prepara detrás', async () => {
  const loads = [];
  const orderer = createTitleOrderer({
    loadLibrary: async () => rated(30),
    resolveTraits: async (list, { cachedOnly } = {}) => {
      loads.push(Boolean(cachedOnly));
      return cachedOnly ? new Map() : new Promise(() => {});
    },
  });
  assert.equal(await orderer('u', 'movie', keys(5)), null);
  assert.equal(await orderer('u', 'movie', keys(5)), null);
  assert.equal(loads.filter((cached) => !cached).length, 1);
});
