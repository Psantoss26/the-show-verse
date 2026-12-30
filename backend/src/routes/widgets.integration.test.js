import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Token de solo lectura de los widgets de Android y la ruta que los alimenta.
// Necesita una Postgres con las migraciones: LISTS_TEST_DATABASE_URL.
test('widgets: token propio, solo lectura y revocable', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  process.env.TMDB_API_KEY = 'test';
  t.mock.method(globalThis, 'fetch', async (url) => (/\/movie\/4\?.*append_to_response=images/.test(String(url))
    ? Response.json({
      overview: 'Una sinopsis.',
      genres: [{ name: 'Drama' }],
      images: { logos: [{ file_path: '/logo.png', iso_639_1: 'es', iso_3166_1: 'ES' }] },
    })
    : new Response('{}', { status: 404 })));

  const { db, closeDb } = await import('../db/client.js');
  const schema = await import('../db/schema.js');
  const { eq, like } = await import('drizzle-orm');
  const { default: Fastify } = await import('fastify');
  const { default: widgetsRoutes } = await import('./widgets.js');
  const app = Fastify();
  app.decorate('requireAuth', async (req, reply) => {
    if (!req.headers['x-test-user']) return reply.status(401).send({ error: 'Unauthorized' });
    req.user = { id: req.headers['x-test-user'] };
  });
  let failCalendar = false;
  await app.register(widgetsRoutes, {
    prefix: '/widgets',
    sources: {
      buildRangeItems: async () => {
        if (failCalendar) throw new Error('TMDb caído');
        const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
        return [[{
          show: { tmdbId: 7, title: 'The Bear', posterPath: '/p', backdropPath: '/b' },
          episode: { season: 4, number: 1, title: 'Uno', airDate: day },
        }]];
      },
    },
  });

  const created = [];
  const clearArt = () => db.delete(schema.tmdbCache).where(like(schema.tmdbCache.cacheKey, 'widget:art:%'));
  await clearArt();
  t.after(async () => {
    await app.close();
    for (const id of created) await db.delete(schema.users).where(eq(schema.users.id, id));
    await clearArt();
    await closeDb();
  });
  const newUser = async () => {
    const id = randomUUID();
    await db.insert(schema.users).values({ id, username: `wdg_${id.slice(0, 8)}`, email: `${id}@example.test`, timezone: 'Europe/Madrid' });
    created.push(id);
    return id;
  };
  const issue = (userId, deviceId) => app.inject({ method: 'POST', url: '/widgets/token', headers: { 'x-test-user': userId }, payload: { deviceId } });
  const read = (token) => app.inject({ method: 'GET', url: '/widgets?tz=Europe/Madrid', headers: { authorization: `Bearer ${token}` } });
  const accounts = (userId) => db.select().from(schema.connectedAccounts).where(eq(schema.connectedAccounts.userId, userId));

  await t.test('pedir el token exige sesión', async () => {
    const res = await app.inject({ method: 'POST', url: '/widgets/token', payload: { deviceId: randomUUID() } });
    assert.equal(res.statusCode, 401);
  });

  await t.test('se guarda solo su hash y nunca como cuenta de Netflix', async () => {
    const userId = await newUser();
    const { token } = (await issue(userId, randomUUID())).json();
    const [row] = await accounts(userId);
    assert.equal(row.provider, 'android-widgets');
    assert.notEqual(row.accessToken, token);
    assert.equal((await read(token)).statusCode, 200);
  });

  await t.test('renovarlo en el mismo móvil invalida el anterior sin acumular filas', async () => {
    const userId = await newUser();
    const deviceId = randomUUID();
    const first = (await issue(userId, deviceId)).json().token;
    const second = (await issue(userId, deviceId)).json().token;
    assert.equal((await read(first)).statusCode, 401);
    assert.equal((await read(second)).statusCode, 200);
    assert.equal((await accounts(userId)).length, 1);
  });

  await t.test('el móvil que cambia de cuenta deja de leer la anterior', async () => {
    const deviceId = randomUUID();
    const [ana, berta] = [await newUser(), await newUser()];
    const first = (await issue(ana, deviceId)).json().token;
    await issue(berta, deviceId);
    assert.equal((await read(first)).statusCode, 401);
    assert.equal((await accounts(ana)).length, 0);
  });

  await t.test('revocarlo lo deja sin acceso; un token ajeno no vale', async () => {
    const userId = await newUser();
    const { token } = (await issue(userId, randomUUID())).json();
    const res = await app.inject({ method: 'DELETE', url: '/widgets/token', headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.statusCode, 204);
    assert.equal((await read(token)).statusCode, 401);
    assert.equal((await read('tsv_netflix_x')).statusCode, 401);
  });

  await t.test('la respuesta reúne los datos de cada widget de la cuenta del token', async () => {
    const userId = await newUser();
    const other = await newUser();
    const lastYear = new Date();
    lastYear.setUTCHours(12, 0, 0, 0);
    lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1);
    await db.insert(schema.watchProgress).values({ userId, tmdbId: 1, mediaType: 'movie', title: 'Heat', percent: 0.5, positionSeconds: 3600, runtimeSeconds: 7200 });
    await db.insert(schema.watchHistory).values([
      { userId, tmdbId: 2, mediaType: 'movie', title: 'Dune', runtimeMins: 150 },
      { userId, tmdbId: 3, mediaType: 'movie', title: 'Alien', watchedAt: lastYear },
    ]);
    await db.insert(schema.watchlist).values([
      { userId, tmdbId: 4, mediaType: 'movie', title: 'Pendiente' },
      { userId, tmdbId: 2, mediaType: 'movie', title: 'Dune' },
      { userId: other, tmdbId: 5, mediaType: 'movie', title: 'De otra cuenta' },
    ]);
    const { token } = (await issue(userId, randomUUID())).json();
    const res = await read(token);
    assert.match(res.headers['cache-control'], /no-store/);
    const body = res.json();
    assert.deepEqual(body.failed, []);
    assert.equal(body.continueWatching[0].minutesLeft, 60);
    // Lo ya visto no se propone para esta noche.
    assert.deepEqual(body.tonight.map((i) => i.title), ['Pendiente']);
    assert.equal(body.tonight[0].logoPath, '/logo.png');
    assert.equal(body.tonight[0].overview, 'Una sinopsis.');
    assert.deepEqual(body.tonight[0].genres, ['Drama']);
    // Sin logotipo en TMDb, el widget escribe el título.
    assert.equal(body.countdown.logoPath, null);
    assert.equal(body.continueWatching[0].logoPath, null);
    assert.equal(body.upcoming[0].title, 'The Bear');
    assert.equal(body.countdown.episode, 1);
    assert.equal(body.rhythm.days.at(-1), 1);
    assert.ok(body.rhythm.monthMinutes >= 150);
    assert.equal(body.onThisDay.title, 'Alien');
    assert.equal(body.onThisDay.yearsAgo, 1);
    assert.ok(body.level.level >= 1);
  });

  await t.test('si falla una parte, se dice cuál y llegan las demás', async () => {
    const userId = await newUser();
    const { token } = (await issue(userId, randomUUID())).json();
    failCalendar = true;
    const body = (await read(token)).json();
    failCalendar = false;
    assert.deepEqual(body.failed, ['upcoming', 'countdown']);
    assert.ok(body.level);
  });
});
