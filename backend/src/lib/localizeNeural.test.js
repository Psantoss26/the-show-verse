import test from 'node:test';
import assert from 'node:assert/strict';
import { localizeNeural, neuralSince } from './localizeNeural.js';

const graph = () => ({
  v: '3-abc',
  genres: [[878, 'Ciencia ficción'], [18, 'Drama']],
  sagas: [[2344, 'Matrix']],
  lists: [['l1', 'Drama', 'own']],
  titles: [[603, 0, 'Matrix', '/p.jpg'], [1396, 1, 'Rompiendo mal', '/q.jpg']],
  missing: 0,
});
const resolverOf = (names) => async (keys, resolved) => {
  for (const key of keys) if (key in names) resolved.set(key, names[key]);
};
const ALL = {
  'movie:603': { en: 'The Matrix' },
  'tv:1396': { en: 'Breaking Bad' },
  'collection:2344': { en: 'The Matrix Collection' },
};

test('red en inglés sobre una copia, con firma propia si está completa', async () => {
  const source = graph();
  const result = await localizeNeural(source, resolverOf(ALL));
  assert.deepEqual(result.titles.map((row) => row[2]), ['The Matrix', 'Breaking Bad']);
  assert.deepEqual(result.genres, [[878, 'Science Fiction'], [18, 'Drama']]);
  assert.deepEqual(result.sagas, [[2344, 'The Matrix']]);
  assert.deepEqual(result.lists, source.lists);
  assert.equal(result.v, '3-abc-en');
  assert.equal(result.missing, 0);
  assert.deepEqual(source, graph());
});

test('sin todos los nombres no lleva la firma inglesa y pide volver', async () => {
  const result = await localizeNeural(graph(), resolverOf({ 'movie:603': ALL['movie:603'], 'collection:2344': null }));
  assert.equal(result.v, '3-abc');
  assert.equal(result.missing, 1);
  assert.equal(result.titles[1][2], 'Rompiendo mal');
  assert.equal(result.sagas[0][1], 'Matrix');
});

test('sin cambios conserva la firma inglesa', async () => {
  assert.deepEqual(await localizeNeural({ v: '3-abc', unchanged: true }, resolverOf({})), { v: '3-abc-en', unchanged: true });
});

test('en inglés solo vale una firma inglesa', () => {
  assert.equal(neuralSince('3-abc-en', true), '3-abc');
  assert.equal(neuralSince('3-abc', true), null);
  assert.equal(neuralSince('3-abc', false), '3-abc');
  assert.equal(neuralSince(undefined, false), null);
});
