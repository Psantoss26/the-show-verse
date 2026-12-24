import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import levelRoutes from './level.js';

test('el catálogo del nivel sale en el idioma de quien mira y el inglés no se comparte', async () => {
  const app = Fastify();
  await app.register(levelRoutes);
  const get = (headers = {}) => app.inject({ url: '/level/catalog', headers });
  const spanish = await get();
  const english = await get({ 'x-showverse-language': 'en' });
  assert.equal(spanish.json().sources[0].label, 'Películas vistas');
  assert.equal(english.json().sources[0].label, 'Movies watched');
  assert.match(spanish.headers['cache-control'], /public/);
  assert.match(english.headers['cache-control'], /private/);
  await app.close();
});
