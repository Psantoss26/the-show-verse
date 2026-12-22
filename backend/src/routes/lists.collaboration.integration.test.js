import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Listas colaborativas: quién ve, añade, quita e invita. Necesita una Postgres
// migrada en LISTS_TEST_DATABASE_URL (se salta sin ella). Crea usuarios
// temporales y los borra al terminar.
test('listas colaborativas: invitaciones y permisos', {
  skip: !process.env.LISTS_TEST_DATABASE_URL,
}, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { default: Fastify } = await import('fastify');
  const { db, closeDb } = await import('../db/client.js');
  const { users, follows, userLists, userListItems, watchHistory } = await import('../db/schema.js');
  const { eq, inArray } = await import('drizzle-orm');
  const { default: listsRoutes } = await import('./lists.js');

  const app = Fastify();
  let pushed = [];
  app.decorate('requireAuth', async (req) => {
    req.user = { id: req.headers['x-test-user'], plan: 'free' };
  });
  app.addHook('onResponse', async (req) => { if (req.pushUserId) pushed.push(req.pushUserId); });
  await app.register(listsRoutes, { prefix: '/lists' });

  const created = [];
  const makeUser = async (name) => {
    const id = randomUUID();
    await db.insert(users).values({ id, username: `${name}-${id}`, displayName: name, email: `${id}@example.test` });
    created.push(id);
    return id;
  };
  const follow = (followerId, followingId) => db.insert(follows).values({ followerId, followingId });
  t.after(async () => {
    await db.delete(users).where(inArray(users.id, created));
    await app.close();
    await closeDb();
  });

  const call = async (user, method, url, payload) => {
    const res = await app.inject({ method, url, payload, headers: { 'x-test-user': user } });
    return { status: res.statusCode, body: res.json() };
  };
  const movie = (tmdbId) => ({ tmdbId, mediaType: 'movie', title: `Peli ${tmdbId}`, posterPath: `/p${tmdbId}.jpg`, voteAverage: 7 });

  const owner = await makeUser('Duena');
  const ana = await makeUser('Ana');
  const luis = await makeUser('Luis');
  const stranger = await makeUser('Extrano');
  await follow(ana, owner);
  await follow(luis, owner);
  await follow(owner, luis);
  // A quien sigue la dueña sin que la siga a ella no se le puede invitar.
  await follow(owner, stranger);

  const { body: { list } } = await call(owner, 'POST', '/lists', { name: 'Noches de cine', isPublic: false });
  const url = `/lists/${list.id}`;
  await call(owner, 'POST', `${url}/items`, movie(1));

  await t.test('sin activar la colaboración no se puede invitar', async () => {
    assert.equal(list.isCollaborative, false);
    const res = await call(owner, 'POST', `${url}/collaborators`, { userId: ana });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'not_collaborative');
  });

  await t.test('activarla permite invitar solo a seguidores', async () => {
    assert.equal((await call(owner, 'PATCH', url, { isCollaborative: true })).body.list.isCollaborative, true);

    const { body } = await call(owner, 'GET', `${url}/collaborators/candidates`);
    assert.deepEqual(body.users.map((u) => u.id), [luis, ana], 'primero quien se sigue mutuamente');
    assert.equal(body.users[0].isMutual, true);
    const filtered = await call(owner, 'GET', `${url}/collaborators/candidates?q=an`);
    assert.deepEqual(filtered.body.users.map((u) => u.id), [ana]);

    const bad = await call(owner, 'POST', `${url}/collaborators`, { userId: stranger });
    assert.equal(bad.status, 403);
    assert.equal(bad.body.code, 'not_follower');
    assert.equal((await call(owner, 'POST', `${url}/collaborators`, { userId: 'no-uuid' })).status, 400);

    pushed = [];
    const ok = await call(owner, 'POST', `${url}/collaborators`, { userId: ana });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.collaborator.status, 'pending');
    assert.deepEqual(pushed, [ana]);

    // Repetirla no duplica ni vuelve a avisar.
    assert.equal((await call(owner, 'POST', `${url}/collaborators`, { userId: ana })).status, 200);
    assert.deepEqual(pushed, [ana]);
    const after = await call(owner, 'GET', `${url}/collaborators/candidates`);
    assert.deepEqual(after.body.users.map((u) => u.id), [luis]);
  });

  await t.test('la invitación pendiente deja ver la lista privada, no tocarla', async () => {
    const detail = await call(ana, 'GET', url);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.role, 'invited');
    assert.equal(detail.body.canEdit, false);
    assert.equal(detail.body.canAddItems, false);
    assert.equal(detail.body.owner.id, owner);
    assert.equal((await call(ana, 'POST', `${url}/items`, movie(2))).status, 404);

    const mine = await call(ana, 'GET', '/lists');
    assert.deepEqual(mine.body.results, []);
    assert.deepEqual(mine.body.shared, []);
    assert.deepEqual(mine.body.invitations.map((l) => l.id), [list.id]);

    assert.equal((await call(stranger, 'GET', url)).status, 404);
    assert.equal((await call(stranger, 'POST', `${url}/collaborators/accept`)).status, 404);
  });

  await t.test('la invitación avisa a la persona y la aceptación al dueño', async () => {
    const { getUserNotifications } = await import('../lib/notifications.js');
    const listAlerts = async (userId) => (await getUserNotifications(db, userId)).events
      .filter((e) => e.type.startsWith('list_'))
      .map((e) => [e.type, e.list.name, e.actor.displayName]);
    assert.deepEqual(await listAlerts(ana), [['list_invite', 'Noches de cine', 'Duena']]);
    assert.deepEqual(await listAlerts(owner), []);
    pushed = [];
    assert.equal((await call(ana, 'POST', `${url}/collaborators/accept`)).status, 200);
    assert.deepEqual(pushed, [owner]);
    assert.deepEqual(await listAlerts(ana), []);
    assert.deepEqual(await listAlerts(owner), [['list_accepted', 'Noches de cine', 'Ana']]);
  });

  await t.test('al aceptar puede añadir, y quitar solo lo suyo', async () => {
    const mine = await call(ana, 'GET', '/lists');
    assert.deepEqual(mine.body.shared.map((l) => l.id), [list.id]);
    assert.equal(mine.body.shared[0].owner.id, owner);
    assert.deepEqual(mine.body.invitations, []);

    const added = await call(ana, 'POST', `${url}/items`, { ...movie(2), position: 99 });
    assert.equal(added.status, 201);
    assert.equal(added.body.item.addedBy, ana);
    assert.equal(added.body.item.position, 0, 'la posición la decide el dueño');

    // Añadir algo que ya estaba no cambia su autor ni su fecha.
    const [before] = await db.select().from(userListItems).where(eq(userListItems.tmdbId, 1));
    const again = await call(ana, 'POST', `${url}/items`, movie(1));
    assert.equal(again.body.item.addedBy, owner);
    assert.equal(again.body.item.addedAt, before.addedAt.toISOString());
    // Y el dueño tampoco se queda lo de otra persona.
    assert.equal((await call(owner, 'POST', `${url}/items`, movie(2))).body.item.addedBy, ana);

    const detail = await call(ana, 'GET', url);
    assert.equal(detail.body.role, 'collaborator');
    assert.equal(detail.body.canAddItems, true);
    const byId = new Map(detail.body.items.map((i) => [i.tmdbId, i]));
    assert.equal(byId.get(1).canRemove, false);
    assert.equal(byId.get(2).canRemove, true);
    assert.equal(byId.get(2).addedByUser.displayName, 'Ana');

    const membership = await call(ana, 'GET', '/lists/membership?tmdbId=1&mediaType=movie');
    assert.deepEqual(membership.body, { membership: { [list.id]: true }, locked: { [list.id]: true } });

    const denied = await call(ana, 'DELETE', `${url}/items/1/movie`);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_item_author');
    assert.equal((await call(ana, 'DELETE', `${url}/items/2/movie`)).status, 200);
    await call(ana, 'POST', `${url}/items`, movie(3));
  });

  await t.test('un colaborador no gestiona la lista', async () => {
    assert.equal((await call(ana, 'PATCH', url, { name: 'Mía' })).status, 404);
    assert.equal((await call(ana, 'DELETE', `${url}/items`)).status, 404);
    assert.equal((await call(ana, 'PATCH', `${url}/items/reorder`, { items: [] })).status, 404);
    assert.equal((await call(ana, 'POST', `${url}/collaborators`, { userId: luis })).status, 404);
    assert.equal((await call(ana, 'GET', `${url}/collaborators/candidates`)).status, 404);
    await call(owner, 'POST', `${url}/collaborators`, { userId: luis });
    assert.equal((await call(ana, 'DELETE', `${url}/collaborators/${luis}`)).status, 404);
    await call(ana, 'DELETE', url);
    assert.equal((await call(owner, 'GET', url)).status, 200, 'la lista sigue ahí');
  });

  await t.test('las invitaciones pendientes solo las ve el dueño', async () => {
    const asOwner = await call(owner, 'GET', url);
    assert.deepEqual(asOwner.body.collaborators.map((c) => [c.id, c.status]), [[ana, 'accepted'], [luis, 'pending']]);
    const asAna = await call(ana, 'GET', url);
    assert.deepEqual(asAna.body.collaborators.map((c) => c.id), [ana]);
  });

  await t.test('las listas ajenas no gastan el límite del plan', async (sub) => {
    const previous = process.env.BILLING_ENABLED;
    process.env.BILLING_ENABLED = '1';
    sub.after(() => { if (previous === undefined) delete process.env.BILLING_ENABLED; else process.env.BILLING_ENABLED = previous; });
    for (const name of ['A', 'B', 'C']) assert.equal((await call(ana, 'POST', '/lists', { name })).status, 201);
    assert.equal((await call(ana, 'POST', '/lists', { name: 'D' })).status, 402);
  });

  await t.test('rechazar borra la invitación y salir conserva los títulos', async () => {
    assert.equal((await call(luis, 'DELETE', `${url}/collaborators/${luis}`)).status, 200);
    assert.equal((await call(luis, 'GET', url)).status, 404);
    assert.equal((await call(ana, 'DELETE', `${url}/collaborators/${ana}`)).status, 200);
    assert.equal((await call(ana, 'GET', url)).status, 404);
    const { body } = await call(owner, 'GET', url);
    assert.deepEqual(body.items.map((i) => i.tmdbId).sort(), [1, 3]);
    assert.deepEqual(body.collaborators, []);
  });

  await t.test('como mucho 10 personas, también con invitaciones a la vez', async () => {
    const extra = [];
    for (let i = 0; i < 12; i += 1) {
      const id = await makeUser(`Extra${i}`);
      await follow(id, owner);
      extra.push(id);
    }
    const results = await Promise.all(extra.map((userId) => call(owner, 'POST', `${url}/collaborators`, { userId })));
    assert.equal(results.filter((r) => r.status === 201).length, 10);
    assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409 && r.body.code === 'collaborators_limit'));
  });

  await t.test('desactivarla retira a todos y conserva los títulos', async () => {
    const off = await call(owner, 'PATCH', url, { isCollaborative: false });
    assert.equal(off.body.list.isCollaborative, false);
    const { body } = await call(owner, 'GET', url);
    assert.deepEqual(body.collaborators, []);
    assert.equal(body.items.length, 2);
  });

  await t.test('borrar la cuenta de un colaborador conserva sus títulos sin autor', async () => {
    await db.delete(users).where(eq(users.id, ana));
    const { body } = await call(owner, 'GET', url);
    const item = body.items.find((i) => i.tmdbId === 3);
    assert.equal(item.addedByUser, null);
    assert.equal(item.canRemove, true);
    assert.equal((await db.select().from(userLists).where(eq(userLists.id, list.id))).length, 1);
  });

  await t.test('cada título cuenta para quien lo añadió, no para el dueño', async () => {
    const boss = await makeUser('Jefa');
    const helper = await makeUser('Colabora');
    const viewer = await makeUser('Mira');
    await follow(helper, boss);
    await follow(viewer, boss);
    await follow(viewer, helper);
    const { body: { list: shared } } = await call(boss, 'POST', '/lists', { name: 'Pública a medias', isPublic: true });
    const sharedUrl = `/lists/${shared.id}`;
    await call(boss, 'PATCH', sharedUrl, { isCollaborative: true });
    await call(boss, 'POST', `${sharedUrl}/collaborators`, { userId: helper });
    await call(helper, 'POST', `${sharedUrl}/collaborators/accept`);
    await call(boss, 'POST', `${sharedUrl}/items`, movie(901));
    await call(helper, 'POST', `${sharedUrl}/items`, movie(902));
    await call(helper, 'POST', `${sharedUrl}/items`, movie(903));

    const { getUserActivity, buildSectionHighlights, getSocialSummary } = await import('../lib/userProfile.js');
    const { getFollowingTitleActivity } = await import('../lib/followingTitleActivity.js');
    const { getYearInReview } = await import('../lib/yearInReview.js');

    const inFeed = async (userId) => (await getUserActivity(db, userId)).items
      .filter((event) => event.listId === shared.id && event.tmdbId).map((event) => event.tmdbId).sort();
    assert.deepEqual(await inFeed(boss), [901]);
    assert.deepEqual(await inFeed(helper), [902, 903]);

    // Jefa: lista + título + seguidores (2). Colabora: 2 títulos + seguir a Jefa + seguidora.
    assert.equal((await buildSectionHighlights(db, boss)).activityThisMonth, 4);
    assert.equal((await buildSectionHighlights(db, helper)).activityThisMonth, 4);

    const people = async (tmdbId) => (await getFollowingTitleActivity(db, viewer, { mediaType: 'movie', tmdbId }))
      .items.map((item) => item.lists.length && item.user.displayName);
    assert.deepEqual(await people(901), ['Jefa']);
    assert.deepEqual(await people(902), ['Colabora']);

    assert.equal((await getSocialSummary(db, helper)).sections.me.titles, 2);

    // El recap solo sale con algún visionado en el año.
    await db.insert(watchHistory).values([boss, helper].map((userId) => ({ userId, tmdbId: 901, mediaType: 'movie', runtimeMins: 90 })));
    const year = new Date().getUTCFullYear();
    const recap = async (userId) => JSON.stringify(await getYearInReview(db, userId, { year, refresh: true }))
      .match(/"listItemsAdded":(\d+)/)?.[1];
    assert.equal(await recap(boss), '1');
    assert.equal(await recap(helper), '2');
  });

  await t.test('borrar los datos de listas también saca de las ajenas', async () => {
    const boss = await makeUser('Jefa2');
    const helper = await makeUser('Colabora2');
    await follow(helper, boss);
    const { body: { list: shared } } = await call(boss, 'POST', '/lists', { name: 'Ajena' });
    await call(boss, 'PATCH', `/lists/${shared.id}`, { isCollaborative: true });
    await call(boss, 'POST', `/lists/${shared.id}/collaborators`, { userId: helper });
    await call(helper, 'POST', `/lists/${shared.id}/collaborators/accept`);
    await call(helper, 'POST', `/lists/${shared.id}/items`, movie(904));

    const { clearUserData } = await import('../lib/accountDeletion.js');
    await clearUserData(helper, ['lists'], { db });
    assert.deepEqual((await call(helper, 'GET', '/lists')).body.shared, []);
    const { body } = await call(boss, 'GET', `/lists/${shared.id}`);
    assert.deepEqual(body.collaborators, []);
    assert.deepEqual(body.items.map((item) => item.tmdbId), [904]);
  });
});
