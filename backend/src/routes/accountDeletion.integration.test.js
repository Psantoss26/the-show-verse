import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Borrar datos y eliminar la cuenta desde Ajustes (lib/accountDeletion.js).
// Necesita una Postgres desechable con las migraciones aplicadas:
// ACCOUNT_TEST_DATABASE_URL (se salta sin ella).
test('borrar datos por categoría y eliminar la cuenta', { skip: !process.env.ACCOUNT_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.ACCOUNT_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.ACCOUNT_TEST_DATABASE_URL;
  process.env.STRIPE_SECRET_KEY = '';
  process.env.REDIS_URL = '';
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const schema = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { default: authRoutes } = await import('./auth.js');
  const {
    users, watchHistory, watchProgress, favorites, watchlist, userRatings, userLists, userListItems,
    titleComments, commentLikes, communityLists, listLikes, follows, userAchievements, subscriptions,
    letterboxdOutbox, connectedAccounts, refreshTokens,
  } = schema;

  const me = { id: randomUUID() };
  const other = { id: randomUUID() };
  me.username = `acct_${me.id.slice(0, 8)}`;
  other.username = `acct_${other.id.slice(0, 8)}`;
  for (const u of [me, other]) {
    await db.insert(users).values({ id: u.id, username: u.username, email: `${u.id}@example.test` });
  }

  const app = Fastify();
  app.decorate('requireAuth', async (req, reply) => {
    const id = req.headers['x-test-user'];
    if (!id) return reply.code(401).send({ error: 'unauthorized' });
    const [row] = await db.select().from(users).where(eq(users.id, id));
    if (!row) return reply.code(401).send({ error: 'unauthorized' });
    req.user = row;
  });
  await app.register(authRoutes, { prefix: '/v1/auth' });

  t.after(async () => {
    await db.delete(subscriptions).where(eq(subscriptions.userId, me.id));
    for (const u of [me, other]) await db.delete(users).where(eq(users.id, u.id));
    await app.close();
    await closeDb();
  });

  const post = (user, url, payload) =>
    app.inject({ method: 'POST', url: `/v1/auth${url}`, headers: { 'x-test-user': user.id }, payload });
  const count = async (table, column, id) => (await db.select().from(table).where(eq(column, id))).length;

  // Los dos usuarios tienen de todo; el otro publica una lista y un comentario
  // a los que yo doy me gusta.
  const seed = async (u) => {
    await db.insert(watchHistory).values({ userId: u.id, tmdbId: 550, mediaType: 'movie' });
    await db.insert(watchProgress).values({ userId: u.id, tmdbId: 1399, mediaType: 'tv' });
    await db.insert(favorites).values({ userId: u.id, tmdbId: 550, mediaType: 'movie' });
    await db.insert(watchlist).values({ userId: u.id, tmdbId: 603, mediaType: 'movie' });
    await db.insert(userRatings).values({ userId: u.id, tmdbId: 550, mediaType: 'movie', rating: 9 });
    const [list] = await db.insert(userLists).values({ userId: u.id, name: 'Mi lista' }).returning();
    await db.insert(userListItems).values({ listId: list.id, tmdbId: 550, mediaType: 'movie' });
    await db.insert(userAchievements).values({ userId: u.id, achievementId: 'first_watch' });
    await db.insert(letterboxdOutbox).values({ userId: u.id, action: 'watch', tmdbId: 550 });
    await db.insert(letterboxdOutbox).values({ userId: u.id, action: 'rate', tmdbId: 550 });
    return list;
  };
  await seed(me);
  const otherList = await seed(other);
  const [published] = await db.insert(communityLists)
    .values({ source: 'user', userListId: otherList.id, name: 'Lista pública', likes: 1 }).returning();
  const [comment] = await db.insert(titleComments)
    .values({ tmdbId: 550, mediaType: 'movie', source: 'native', userId: other.id, body: 'Buena', likes: 1 }).returning();
  await db.insert(listLikes).values({ userId: me.id, listId: published.id });
  await db.insert(commentLikes).values({ userId: me.id, commentId: comment.id });
  await db.insert(titleComments).values({ tmdbId: 550, mediaType: 'movie', source: 'native', userId: me.id, body: 'Mía' });
  await db.insert(follows).values({ followerId: me.id, followingId: other.id });
  await db.insert(follows).values({ followerId: other.id, followingId: me.id });

  await t.test('sin el nombre de usuario correcto no se borra nada', async () => {
    const res = await post(me, '/account/data/clear', { categories: ['history'], confirm: 'otro' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().code, 'CONFIRMATION_MISMATCH');
    assert.equal(await count(watchHistory, watchHistory.userId, me.id), 1);
    const del = await post(me, '/account/delete', {});
    assert.equal(del.statusCode, 400);
    assert.equal(await count(users, users.id, me.id), 1);
  });

  await t.test('sin categorías válidas se rechaza', async () => {
    const res = await post(me, '/account/data/clear', { categories: ['users'], confirm: me.username });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().code, 'NO_CATEGORIES');
  });

  await t.test('borrar historial y puntuaciones deja lo demás y la cola de lo que queda', async () => {
    const res = await post(me, '/account/data/clear', { categories: ['history', 'ratings'], confirm: `@${me.username.toUpperCase()}` });
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(res.json().cleared, ['history', 'ratings']);
    assert.equal(await count(watchHistory, watchHistory.userId, me.id), 0);
    assert.equal(await count(watchProgress, watchProgress.userId, me.id), 0);
    assert.equal(await count(userRatings, userRatings.userId, me.id), 0);
    assert.equal(await count(letterboxdOutbox, letterboxdOutbox.userId, me.id), 0);
    assert.equal(await count(favorites, favorites.userId, me.id), 1);
    assert.equal(await count(watchlist, watchlist.userId, me.id), 1);
    assert.equal(await count(userLists, userLists.userId, me.id), 1);
    // Lo del otro usuario, intacto.
    assert.equal(await count(watchHistory, watchHistory.userId, other.id), 1);
    assert.equal(await count(userRatings, userRatings.userId, other.id), 1);
    assert.equal(await count(letterboxdOutbox, letterboxdOutbox.userId, other.id), 2);
  });

  await t.test('borrar la actividad social descuenta los me gusta que di', async () => {
    const res = await post(me, '/account/data/clear', { categories: ['social'], confirm: me.username });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(await count(commentLikes, commentLikes.userId, me.id), 0);
    assert.equal(await count(listLikes, listLikes.userId, me.id), 0);
    assert.equal(await count(titleComments, titleComments.userId, me.id), 0);
    assert.equal(await count(follows, follows.followerId, me.id), 0);
    assert.equal(await count(follows, follows.followingId, me.id), 0);
    const [c] = await db.select().from(titleComments).where(eq(titleComments.id, comment.id));
    const [l] = await db.select().from(communityLists).where(eq(communityLists.id, published.id));
    assert.equal(c.likes, 0);
    assert.equal(l.likes, 0);
    assert.equal(await count(titleComments, titleComments.userId, other.id), 1);
  });

  await t.test('eliminar la cuenta borra todo lo suyo, cierra sesiones y deja al otro igual', async () => {
    await db.insert(listLikes).values({ userId: me.id, listId: published.id });
    await db.update(communityLists).set({ likes: 1 }).where(eq(communityLists.id, published.id));
    await db.insert(refreshTokens).values({ userId: me.id, tokenHash: `h_${me.id}`, expiresAt: new Date(Date.now() + 86400000) });
    await db.insert(connectedAccounts).values({ userId: me.id, provider: 'trakt', providerUid: me.id, accessToken: 'x' });
    await db.insert(subscriptions).values({ userId: me.id, plan: 'pro', status: 'canceled', stripeSubscriptionId: `sub_${me.id}` });

    const res = await post(me, '/account/delete', { confirm: me.username });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().deleted, true);
    assert.equal(await count(users, users.id, me.id), 0);
    for (const [table, column] of [
      [favorites, favorites.userId], [watchlist, watchlist.userId], [userLists, userLists.userId],
      [userAchievements, userAchievements.userId], [refreshTokens, refreshTokens.userId],
      [connectedAccounts, connectedAccounts.userId], [subscriptions, subscriptions.userId],
      [listLikes, listLikes.userId],
    ]) {
      assert.equal(await count(table, column, me.id), 0);
    }
    const [l] = await db.select().from(communityLists).where(eq(communityLists.id, published.id));
    assert.equal(l.likes, 0);
    assert.equal(await count(users, users.id, other.id), 1);
    assert.equal(await count(favorites, favorites.userId, other.id), 1);
    assert.equal(await count(userLists, userLists.userId, other.id), 1);

    // La sesión vieja ya no vale: el usuario no existe.
    const again = await post(me, '/account/data/clear', { categories: ['history'], confirm: me.username });
    assert.equal(again.statusCode, 401);
  });

  await t.test('el webhook de la cancelación que llega después se ignora', async () => {
    const { syncSubscription } = await import('../lib/billing/stripe.js');
    const result = await syncSubscription({
      id: `sub_${me.id}`, customer: `cus_${me.id}`, status: 'canceled', metadata: { userId: me.id, plan: 'pro' },
      items: { data: [] },
    });
    assert.equal(result, null);
    assert.equal(await count(subscriptions, subscriptions.userId, me.id), 0);
  });

  await t.test('con una suscripción activa y sin Stripe, no se elimina la cuenta', async () => {
    await db.insert(subscriptions).values({ userId: other.id, plan: 'pro', status: 'active', stripeSubscriptionId: `sub_${other.id}` });
    const res = await post(other, '/account/delete', { confirm: other.username });
    assert.equal(res.statusCode, 502);
    assert.equal(res.json().code, 'SUBSCRIPTION_CANCEL_FAILED');
    assert.equal(await count(users, users.id, other.id), 1);
    await db.delete(subscriptions).where(eq(subscriptions.userId, other.id));
  });
});
