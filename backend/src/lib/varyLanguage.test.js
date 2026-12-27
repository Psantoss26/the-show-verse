import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import levelRoutes from '../routes/level.js';
import { LANGUAGE_HEADER, varyByLanguage } from './localizeTitles.js';

const varyOf = (response) => String(response.headers.vary).toLowerCase().split(/,\s*/).sort();

test('variar por idioma conserva el Vary: Origin que pone CORS', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(fastifyCors, { origin: (_origin, cb) => cb(null, true), credentials: true });
  await app.register(levelRoutes);

  const response = await app.inject({ url: '/level/catalog', headers: { origin: 'https://ejemplo.test' } });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(varyOf(response), ['origin', LANGUAGE_HEADER].sort());
});

test('variar por idioma no repite la cabecera ni necesita CORS', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  app.get('/', async (_req, reply) => {
    varyByLanguage(reply);
    varyByLanguage(reply);
    return {};
  });

  assert.deepEqual(varyOf(await app.inject('/')), [LANGUAGE_HEADER]);
});
