import { test } from 'node:test';
import assert from 'node:assert/strict';
import { letterboxdConnectionView, letterboxdPullEnabled } from './letterboxdSync.js';

test('traer de Letterboxd: encendido por defecto en cuentas sin la opción', () => {
  assert.equal(letterboxdPullEnabled({ metadata: { username: 'a' } }), true);
  assert.equal(letterboxdPullEnabled({ metadata: { pull: { enabled: true } } }), true);
  assert.equal(letterboxdPullEnabled({ metadata: { pull: { enabled: false } } }), false);
});

test('la vista de la conexión lleva el estado de traer', () => {
  assert.deepEqual(letterboxdConnectionView({ metadata: { username: 'a' } }).pull, { enabled: true });
  assert.deepEqual(letterboxdConnectionView({ metadata: { username: 'a', pull: { enabled: false } } }).pull, { enabled: false });
  assert.equal(letterboxdConnectionView(null).pull, undefined);
});
