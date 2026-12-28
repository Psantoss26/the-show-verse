import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Conectar Letterboxd no trae nada hasta que se activa «Traer de Letterboxd».
// Necesita una Postgres con las migraciones aplicadas: LISTS_TEST_DATABASE_URL
// (se salta sin ella). Letterboxd y TMDb son falsos: no sale a internet.
const FEED = `<?xml version="1.0"?><rss version="2.0"><channel><item>
<guid isPermaLink="false">letterboxd-watch-1</guid>
<pubDate>Mon, 1 Jan 2024 10:00:00 +0000</pubDate>
<letterboxd:watchedDate>2024-01-01</letterboxd:watchedDate>
<letterboxd:filmTitle>Heat</letterboxd:filmTitle>
<letterboxd:filmYear>1995</letterboxd:filmYear>
<tmdb:movieId>949</tmdb:movieId>
</item></channel></rss>`;

test('conectar Letterboxd deja apagado «Traer de Letterboxd»', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  process.env.TMDB_API_KEY = 'test';
  t.mock.method(globalThis, 'fetch', async (url) =>
    new URL(url).hostname === 'letterboxd.com'
      ? new Response(FEED)
      : Response.json({ id: 949, title: 'Heat', poster_path: null }));

  const { db, closeDb } = await import('../db/client.js');
  const { connectedAccounts, users, watchHistory } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { default: Fastify } = await import('fastify');
  const { default: importRoutes } = await import('../routes/import.js');
  const app = Fastify();
  app.decorate('requireAuth', async (req) => { req.user = { id: req.headers['x-test-user'] }; });
  await app.register(importRoutes, { prefix: '/import' });

  const created = [];
  t.after(async () => {
    await app.close();
    for (const id of created) await db.delete(users).where(eq(users.id, id));
    await closeDb();
  });

  const newUser = async () => {
    const id = randomUUID();
    await db.insert(users).values({ id, username: `lbco_${id.slice(0, 8)}`, email: `${id}@example.test`, timezone: 'Europe/Madrid' });
    created.push(id);
    return id;
  };
  const call = async (userId, method, path, payload) => {
    const res = await app.inject({ method, url: `/import/letterboxd/connection${path}`, headers: { 'x-test-user': userId }, payload });
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const connect = (userId, username) => call(userId, 'POST', '', { username });
  const setPull = (userId, enabled) => call(userId, 'PUT', '/pull', { enabled });
  const watched = (userId) => db.select().from(watchHistory).where(eq(watchHistory.userId, userId));

  await t.test('al conectar no se importa nada', async () => {
    const userId = await newUser();
    const view = await connect(userId, 'ana');
    assert.equal(view.connected, true);
    assert.deepEqual(view.pull, { enabled: false });
    assert.equal(view.sync, undefined);
    assert.equal((await watched(userId)).length, 0);
  });

  await t.test('activarlo por primera vez trae el diario; las siguientes, no', async () => {
    const userId = await newUser();
    await connect(userId, 'ana');
    const first = await setPull(userId, true);
    assert.deepEqual(first.pull, { enabled: true });
    assert.equal(first.sync?.ok, true);
    assert.ok(first.lastSyncedAt);
    assert.equal((await watched(userId)).length, 1);
    assert.equal((await setPull(userId, false)).sync, undefined);
    assert.equal((await setPull(userId, true)).sync, undefined);
  });

  await t.test('volver a guardar la misma cuenta conserva la opción; otra la apaga', async () => {
    const userId = await newUser();
    await connect(userId, 'ana');
    await setPull(userId, true);
    const same = await connect(userId, 'ana');
    assert.deepEqual(same.pull, { enabled: true });
    assert.equal(same.sync?.ok, true);
    const other = await connect(userId, 'berta');
    assert.deepEqual(other.pull, { enabled: false });
    assert.equal(other.sync, undefined);
  });

  await t.test('las cuentas de antes de la opción siguen encendidas', async () => {
    const userId = await newUser();
    await db.insert(connectedAccounts).values({ userId, provider: 'letterboxd', providerUid: `user:${userId}`, metadata: { username: 'ana' } });
    assert.deepEqual((await connect(userId, 'ana')).pull, { enabled: true });
  });
});
