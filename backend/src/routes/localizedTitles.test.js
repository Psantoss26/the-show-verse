import assert from 'node:assert/strict';
import test from 'node:test';

// Rutas que devuelven títulos guardados (en español): todas deben pasar sus
// respuestas por localizeTitlesHook para quien tiene la web en inglés.
const ROUTES = [
  'progress', 'favorites', 'watchlist', 'ratings', 'history', 'lists',
  'community', 'streamingDetections', 'stats', 'users', 'publicUsers',
  'widgets',
];

// Fastify de mentira: solo apunta los ganchos que registra cada ruta.
async function hooksOf(name) {
  const hooks = [];
  const fastify = new Proxy({}, {
    get: (_target, key) => {
      if (key === 'then') return undefined;
      if (key === 'addHook') return (event, fn) => { hooks.push([event, fn]); };
      return () => {};
    },
  });
  const { default: register } = await import(`./${name}.js`);
  await register(fastify, {});
  return hooks;
}

for (const name of ROUTES) {
  test(`${name}: los títulos guardados se traducen al responder`, async () => {
    const hooks = await hooksOf(name);
    const names = hooks.filter(([event]) => event === 'preSerialization').map(([, fn]) => fn.name);
    assert.ok(names.includes('localizeTitlesOnSend'), 'falta localizeTitlesHook()');
  });
}
