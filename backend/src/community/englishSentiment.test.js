import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnglishSentiment } from './englishSentiment.js';

const target = { mediaType: 'movie', tmdbId: 1 };

test('las visitas simultáneas comparten una sola petición', async () => {
  let calls = 0;
  const ensure = createEnglishSentiment({ needsEnglish: async () => true, refresh: async () => { calls += 1; return true; } });
  await Promise.all([ensure(target, 1000), ensure(target, 1000), ensure({ ...target, tmdbId: 2 }, 1000)]);
  assert.equal(calls, 2);
});

test('si ya está en inglés no pide nada', async () => {
  const ensure = createEnglishSentiment({ needsEnglish: async () => false, refresh: async () => assert.fail('no debe pedir') });
  await ensure(target, 1000);
});

test('tras un fallo espera antes de reintentar y nunca lanza', async () => {
  let calls = 0;
  let clock = 0;
  const ensure = createEnglishSentiment({
    needsEnglish: async () => true,
    refresh: async () => { calls += 1; throw new Error('trakt caído'); },
    now: () => clock,
    retryAfterMs: 100,
  });
  await ensure(target, 1000);
  await ensure(target, 1000);
  assert.equal(calls, 1);
  clock = 101;
  await ensure(target, 1000);
  assert.equal(calls, 2);
});

test('no retiene la respuesta más del límite', async () => {
  let finish;
  const ensure = createEnglishSentiment({ needsEnglish: async () => true, refresh: () => new Promise((resolve) => { finish = resolve; }) });
  await ensure(target, 10);
  finish(true);
});
