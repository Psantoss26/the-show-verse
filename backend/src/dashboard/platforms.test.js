import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlatformTitles, readPlatforms, viewerPlatforms } from './platforms.js';

test('mis plataformas: solo claves conocidas, sin repetir; cualquier otra cosa es «sin elección»', () => {
  assert.deepEqual(readPlatforms({ streamingPlatforms: ['netflix', 'raro', 'netflix', 7, 'plex'] }), ['netflix']);
  for (const value of [undefined, null, {}, { streamingPlatforms: [] }, { streamingPlatforms: 'netflix' }]) {
    assert.deepEqual(readPlatforms(value), []);
  }
});

test('mis plataformas: sin sesión no se consulta la base de datos', async () => {
  const dbWith = (row) => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }) }),
  });
  assert.deepEqual(await viewerPlatforms(dbWith({ uiSettings: { streamingPlatforms: ['disney'] } }), 'a1'), ['disney']);
  assert.deepEqual(await viewerPlatforms(dbWith(null), 'a1'), []);
  assert.deepEqual(await viewerPlatforms(null, null), []);
});

test('títulos de mis plataformas: une los de las elegidas, no pide claves desconocidas y tolera fallos', async () => {
  const asked = [];
  const pool = async (key, mediaType) => {
    asked.push(`${key}:${mediaType}`);
    if (key === 'platform:disney') throw new Error('caída');
    return [{ tmdbId: mediaType === 'movie' ? 1 : 2, mediaType }];
  };
  const titles = await loadPlatformTitles(['netflix', 'disney', 'otra'], ['movie', 'tv'], pool);
  assert.deepEqual([...titles].sort(), ['movie:1', 'tv:2']);
  assert.ok(!asked.some((key) => key.includes('otra')));
  assert.equal((await loadPlatformTitles([], ['movie'], pool)).size, 0);
});

test('títulos de mis plataformas: una fuente lenta no retiene el dashboard', async () => {
  const pool = (key, mediaType) => (key === 'platform:netflix'
    ? Promise.resolve([{ tmdbId: 1, mediaType }])
    : new Promise(() => {}));
  const titles = await loadPlatformTitles(['netflix', 'prime'], ['movie'], pool, { timeoutMs: 20 });
  assert.deepEqual([...titles], ['movie:1']);
});
