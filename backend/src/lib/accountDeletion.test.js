import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cancelBillableSubscriptions,
  confirmationMatches,
  DATA_CATEGORIES,
  normalizeCategories,
} from './accountDeletion.js';

test('la confirmación exige el nombre de usuario exacto (sin mayúsculas ni @)', () => {
  assert.equal(confirmationMatches('pablo_s', 'pablo_s'), true);
  assert.equal(confirmationMatches('pablo_s', '  @Pablo_S '), true);
  assert.equal(confirmationMatches('pablo_s', 'pablo'), false);
  assert.equal(confirmationMatches('pablo_s', ''), false);
  assert.equal(confirmationMatches('pablo_s', undefined), false);
  assert.equal(confirmationMatches('', ''), false);
});

test('solo se aceptan categorías conocidas, sin repetir y en orden fijo', () => {
  assert.deepEqual(normalizeCategories(['lists', 'history', 'lists', 'users', 42]), ['history', 'lists']);
  assert.deepEqual(normalizeCategories('history'), []);
  assert.deepEqual(normalizeCategories(DATA_CATEGORIES), [...DATA_CATEGORIES]);
});

function fakeDb(rows) {
  return { select: () => ({ from: () => ({ where: async () => rows }) }) };
}

test('sin suscripción que cobre no se llama a Stripe', async () => {
  const db = fakeDb([{ id: 'sub_1', status: 'canceled' }, { id: null, status: 'active' }]);
  assert.deepEqual(await cancelBillableSubscriptions('u', { db, stripe: null }), { cancelled: 0 });
});

test('una suscripción activa se cancela; si Stripe falla, se lanza', async () => {
  const cancelled = [];
  const stripe = { subscriptions: { cancel: async (id) => { cancelled.push(id); } } };
  const db = fakeDb([{ id: 'sub_1', status: 'active' }, { id: 'sub_2', status: 'trialing' }]);
  assert.deepEqual(await cancelBillableSubscriptions('u', { db, stripe }), { cancelled: 2 });
  assert.deepEqual(cancelled, ['sub_1', 'sub_2']);

  await assert.rejects(cancelBillableSubscriptions('u', { db, stripe: null }), { code: 'STRIPE_UNAVAILABLE' });
  const failing = { subscriptions: { cancel: async () => { throw new Error('boom'); } } };
  await assert.rejects(cancelBillableSubscriptions('u', { db, stripe: failing }), { code: 'STRIPE_CANCEL_FAILED' });

  const missing = { subscriptions: { cancel: async () => { const e = new Error('gone'); e.code = 'resource_missing'; throw e; } } };
  assert.deepEqual(await cancelBillableSubscriptions('u', { db, stripe: missing }), { cancelled: 2 });
});
