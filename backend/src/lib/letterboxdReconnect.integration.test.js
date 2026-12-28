import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Qué pasa con lo pendiente de enviar al desconectar Letterboxd y volver a
// conectarlo. Necesita una Postgres con las migraciones aplicadas:
// LISTS_TEST_DATABASE_URL (se salta sin ella).
test('la cola de Letterboxd sobrevive a desconectar y volver a conectar', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { letterboxdOutbox, users } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const push = await import('./letterboxdPush.js');
  const { getLetterboxdAccount, saveLetterboxdAccount } = await import('./letterboxdSync.js');

  // Se desconecta por la ruta real, que es la que usa Ajustes.
  const { default: Fastify } = await import('fastify');
  const { default: importRoutes } = await import('../routes/import.js');
  const app = Fastify();
  app.decorate('requireAuth', async (req) => { req.user = { id: req.headers['x-test-user'] }; });
  await app.register(importRoutes, { prefix: '/import' });
  const disconnect = async (userId) => {
    const res = await app.inject({ method: 'DELETE', url: '/import/letterboxd/connection', headers: { 'x-test-user': userId } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { connected: false });
  };

  const created = [];
  t.after(async () => {
    await app.close();
    for (const id of created) await db.delete(users).where(eq(users.id, id));
    await closeDb();
  });

  const rate = (userId, tmdbId, rating) =>
    push.enqueueLetterboxdPush(userId, { action: 'rate', tmdbId, mediaType: 'movie', payload: { rating } });
  const connect = async (userId, username) => {
    await saveLetterboxdAccount(userId, username);
    await push.setLetterboxdPush(await getLetterboxdAccount(userId), true);
  };
  const queue = async (userId) => (await push.pendingLetterboxdPush(userId, { settleMs: 0 })).items;
  const rows = (userId) => db.select().from(letterboxdOutbox).where(eq(letterboxdOutbox.userId, userId));
  // Usuario conectado como «ana», con el envío activo y una nota en cola.
  const setup = async () => {
    const userId = randomUUID();
    await db.insert(users).values({ id: userId, username: `lbre_${userId.slice(0, 8)}`, email: `${userId}@example.test`, timezone: 'Europe/Madrid' });
    created.push(userId);
    await connect(userId, 'ana');
    await rate(userId, 550, 7);
    return userId;
  };

  await t.test('misma cuenta: lo pendiente sale al activar el envío', async () => {
    const userId = await setup();
    await disconnect(userId);
    assert.deepEqual(await queue(userId), []);
    await saveLetterboxdAccount(userId, 'ana');
    assert.deepEqual(await queue(userId), []);
    await push.setLetterboxdPush(await getLetterboxdAccount(userId), true);
    const items = await queue(userId);
    assert.deepEqual(items.map((item) => [item.action, item.tmdbId, item.rating]), [['rate', 550, 7]]);
    assert.equal('heldFor' in items[0], false);
  });

  await t.test('lo fallido también se conserva', async () => {
    const userId = await setup();
    const [row] = await rows(userId);
    await push.ackLetterboxdPush(userId, [{ id: row.id, ok: false, error: 'x', retry: false }]);
    await disconnect(userId);
    await connect(userId, 'ana');
    assert.equal((await push.letterboxdPushView(await getLetterboxdAccount(userId))).failed, 1);
  });

  await t.test('otra cuenta: no recibe lo de la anterior', async () => {
    const userId = await setup();
    await disconnect(userId);
    await connect(userId, 'berta');
    assert.deepEqual(await rows(userId), []);
  });

  await t.test('cambio directo de cuenta: se vacía lo pendiente y queda lo enviado', async () => {
    const userId = await setup();
    const [sent] = await rows(userId);
    await push.ackLetterboxdPush(userId, [{ id: sent.id, ok: true }]);
    await rate(userId, 603, 9);
    await connect(userId, 'berta');
    assert.deepEqual((await rows(userId)).map((row) => row.id), [sent.id]);
  });

  await t.test('guardar la misma cuenta no toca la cola', async () => {
    const userId = await setup();
    await saveLetterboxdAccount(userId, 'ana');
    assert.equal((await queue(userId)).length, 1);
  });

  await t.test('una nota cambiada sin conexión descarta la pendiente, y solo esa', async () => {
    const userId = await setup();
    await rate(userId, 603, 9);
    await disconnect(userId);
    assert.equal(await rate(userId, 550, 3), false);
    await connect(userId, 'ana');
    assert.deepEqual((await queue(userId)).map((item) => item.tmdbId), [603]);
  });

  await t.test('un envío en curso al desconectar se puede confirmar', async () => {
    const userId = await setup();
    const [item] = await queue(userId);
    await disconnect(userId);
    assert.deepEqual(await push.ackLetterboxdPush(userId, [{ id: item.id, ok: true }]), { sent: 1, failed: 0 });
    await connect(userId, 'ana');
    assert.deepEqual(await queue(userId), []);
  });

  await t.test('apagar el envío sigue vaciando lo pendiente', async () => {
    const userId = await setup();
    await push.setLetterboxdPush(await getLetterboxdAccount(userId), false);
    assert.deepEqual(await rows(userId), []);
  });
});
