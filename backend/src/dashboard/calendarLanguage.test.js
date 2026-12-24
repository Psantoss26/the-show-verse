import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TMDB_API_KEY ||= 'test-key';
const { getCalendarShowDetails, getShowEpisodeSource } = await import('./pools.js');

test('la serie del calendario se pide y se guarda por idioma', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const language = new URL(url).searchParams.get('language');
    return Response.json({ name: `Serie ${language}`, next_episode_to_air: null });
  });
  assert.equal((await getCalendarShowDetails(99)).title, 'Serie es-ES');
  assert.equal((await getCalendarShowDetails(99, { language: 'en-US' })).title, 'Serie en-US');
  assert.equal((await getCalendarShowDetails(99)).title, 'Serie es-ES');
  assert.equal((await getShowEpisodeSource(99, { language: 'en-US' })).show.title, 'Serie en-US');
});
