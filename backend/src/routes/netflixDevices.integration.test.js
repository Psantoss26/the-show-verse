import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// La extensión del navegador y la app de Android se vinculan a la misma cuenta
// con filas `netflix` separadas. Vincular, volver a vincular o desconectar uno
// de los dos no puede dejar sin token al otro.
// Opt-in: solo escribe en una base desechable indicada a propósito.
test('browser extension and Android app stay linked side by side', {
  skip: !process.env.STREAMING_TEST_DATABASE_URL,
}, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.STREAMING_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.STREAMING_TEST_DATABASE_URL;
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const { users, connectedAccounts } = await import('../db/schema.js');
  const { eq, and } = await import('drizzle-orm');
  const { hashToken } = await import('../lib/jwt.js');
  const { default: authRoutes } = await import('./auth.js');
  const app = Fastify();
  app.decorate('requireAuth', async (req, reply) => {
    if (!req.headers['x-test-user']) return reply.code(401).send({ error: 'unauthorized' });
    req.user = { id: req.headers['x-test-user'] };
  });
  await app.register(authRoutes, { prefix: '/v1/auth' });
  const uid = randomUUID();
  await db.insert(users).values({ id: uid, username: `test-${uid}`, email: `${uid}@example.test` });
  t.after(async () => { await db.delete(users).where(eq(users.id, uid)); await app.close(); await closeDb(); });

  const headers = { 'x-test-user': uid };
  const browserDevice = randomUUID();
  const phoneDevice = randomUUID();
  const connectBrowser = async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/auth/netflix/connect', headers, payload: { email: `${uid}@example.test`, deviceId: browserDevice } });
    assert.equal(res.statusCode, 200, res.body);
    return res.json().syncToken;
  };
  const pairPhone = async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/auth/netflix/pair-mobile', headers, payload: { deviceId: phoneDevice } });
    assert.equal(res.statusCode, 200, res.body);
    return res.json().syncToken;
  };
  const disconnect = (payload) => app.inject({ method: 'POST', url: '/v1/auth/netflix/disconnect', headers, payload });
  // Un token vale mientras su hash siga guardado en una fila `netflix` del usuario:
  // es lo que buscan /netflix/sync, /netflix/progress y la cola de Letterboxd.
  const valid = async (token) => (await db.select({ id: connectedAccounts.id }).from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, uid), eq(connectedAccounts.provider, 'netflix'), eq(connectedAccounts.accessToken, hashToken(token))))).length === 1;

  await t.test('linking one client never revokes the other, in either order', async () => {
    const browser = await connectBrowser();
    const phone = await pairPhone();
    assert.ok(await valid(browser), 'vincular la app revocó la extensión');
    assert.ok(await valid(phone));
    const browserAgain = await connectBrowser();
    assert.ok(await valid(phone), 'volver a conectar la extensión revocó la app');
    assert.ok(await valid(browserAgain));
  });

  await t.test('disconnecting the browser extension keeps the Android app linked', async () => {
    const browser = await connectBrowser();
    const phone = await pairPhone();
    const res = await disconnect({ scope: 'browser' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(await valid(browser), false, 'la extensión sigue vinculada tras desconectarla');
    assert.ok(await valid(phone), 'desconectar la extensión revocó la app de Android');
    // Y volver a conectarla después tampoco la toca.
    await connectBrowser();
    assert.ok(await valid(phone));
  });

  await t.test('disconnecting everything still revokes every device', async () => {
    const browser = await connectBrowser();
    const phone = await pairPhone();
    const res = await disconnect({ scope: 'all' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(await valid(browser), false);
    assert.equal(await valid(phone), false);
  });
});
