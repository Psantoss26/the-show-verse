import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Cuentas espejo de Letterboxd (lib/letterboxdMirrors). Necesita una Postgres
// con las migraciones aplicadas: LISTS_TEST_DATABASE_URL (se salta sin ella).
// El feed de Letterboxd se sustituye por uno falso: no sale a internet.
test('cuentas espejo de Letterboxd: alta, lista y baja', { skip: !process.env.LISTS_TEST_DATABASE_URL }, async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.LISTS_TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.LISTS_TEST_DATABASE_URL;
  const { db, closeDb } = await import('../db/client.js');
  const { connectedAccounts, users } = await import('../db/schema.js');
  const { eq } = await import('drizzle-orm');
  const { LetterboxdFeedError } = await import('./letterboxdRss.js');
  const {
    addLetterboxdMirror,
    listLetterboxdMirrors,
    mirrorEmail,
    removeLetterboxdMirror,
  } = await import('./letterboxdMirrors.js');

  // Nombres únicos por pasada para no chocar con datos de la base.
  const suffix = randomUUID().slice(0, 8);
  const lb = `mirrortest_${suffix}`;
  const realId = randomUUID();
  // Un usuario real que se llama como el de Letterboxd: el espejo no puede
  // quitarle el nombre ni tocarlo al darse de baja.
  await db.insert(users).values({ id: realId, username: lb, displayName: 'Real', email: `${realId}@example.test` });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, realId));
    await db.delete(users).where(eq(users.email, mirrorEmail(lb)));
    await closeDb();
  });

  const fetchFeed = async () => [];

  // Usuario de Letterboxd inválido o inexistente: no crea nada.
  await assert.rejects(() => addLetterboxdMirror('no válido!', { fetchFeed, sync: false }), /usuario de Letterboxd/);
  const missing = async () => { throw new LetterboxdFeedError('not_found', 'No existe'); };
  await assert.rejects(() => addLetterboxdMirror(`nadie_${suffix}`, { fetchFeed: missing, sync: false }), /No existe/);
  const [ghost] = await db.select().from(users).where(eq(users.email, mirrorEmail(`nadie_${suffix}`)));
  assert.equal(ghost, undefined);

  // Alta (también con la URL del perfil): usuario sin contraseña + vínculo.
  const first = await addLetterboxdMirror(`https://letterboxd.com/${lb}/`, { fetchFeed, sync: false });
  assert.equal(first.created, true);
  assert.equal(first.letterboxdUsername, lb);
  assert.notEqual(first.username, lb, 'el nombre ya lo usaba un usuario real');
  const [mirror] = await db.select().from(users).where(eq(users.email, mirrorEmail(lb)));
  assert.equal(mirror.passwordHash, null);
  assert.equal(mirror.bio, null);
  const links = await db.select().from(connectedAccounts).where(eq(connectedAccounts.userId, mirror.id));
  assert.equal(links.length, 1);
  assert.equal(links[0].provider, 'letterboxd');
  assert.equal(links[0].metadata.username, lb);
  // Los espejos existen para traer el diario: nacen con la opción encendida.
  assert.deepEqual(links[0].metadata.pull, { enabled: true });

  // Repetir el alta no duplica nada.
  const again = await addLetterboxdMirror(lb, { fetchFeed, sync: false });
  assert.equal(again.created, false);
  assert.equal(again.userId, mirror.id);
  const mirrors = await db.select().from(users).where(eq(users.email, mirrorEmail(lb)));
  assert.equal(mirrors.length, 1);
  assert.equal((await db.select().from(connectedAccounts).where(eq(connectedAccounts.userId, mirror.id))).length, 1);

  // La lista muestra el espejo y no al usuario real.
  const listed = await listLetterboxdMirrors();
  const mine = listed.filter((row) => row.letterboxdUsername === lb);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].username, first.username);
  assert.ok(!listed.some((row) => row.userId === realId));

  // Baja: borra el espejo y su vínculo; el usuario real sigue.
  const removed = await removeLetterboxdMirror(lb);
  assert.equal(removed, first.username);
  assert.equal((await db.select().from(users).where(eq(users.email, mirrorEmail(lb)))).length, 0);
  assert.equal((await db.select().from(connectedAccounts).where(eq(connectedAccounts.userId, mirror.id))).length, 0);
  assert.equal((await db.select().from(users).where(eq(users.id, realId))).length, 1);
  assert.equal(await removeLetterboxdMirror(lb), null);
});
