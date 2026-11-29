// src/lib/letterboxdMirrors.js
// Cuentas espejo de Letterboxd: un usuario de The Show Verse sin contraseña
// (nadie puede entrar en él) vinculado al Letterboxd PÚBLICO de otra persona.
//
//   - La cuenta se reconoce por su correo: mirror+<usuario>@theshowverse.invalid
//     (mismo dominio que los usuarios automáticos de Social). Dar de baja solo
//     borra cuentas con ese correo: nunca un usuario real.
//   - El vínculo es una fila normal de connected_accounts (provider
//     'letterboxd'), así que la pasada periódica de letterboxdSync (server.js)
//     le copia el diario, las notas, los "me gusta" → Favoritas y las reseñas
//     igual que a una cuenta conectada por su dueño.
//   - Solo RSS: entra lo de las últimas ~50 entradas del feed al darlo de alta
//     y, desde ahí, todo lo nuevo. La watchlist no tiene feed y no llega.
//
// Se gestiona con scripts/letterboxd-mirrors.js.

import { and, eq, like } from 'drizzle-orm';

import { db } from '../db/client.js';
import { connectedAccounts, users } from '../db/schema.js';
import { fetchLetterboxdFeed, normalizeLetterboxdUsername } from './letterboxdRss.js';
import {
  LETTERBOXD_PROVIDER,
  getLetterboxdAccount,
  saveLetterboxdAccount,
  syncLetterboxdAccount,
} from './letterboxdSync.js';
import { BOT_EMAIL_DOMAIN } from './socialBotsCore.js';

export const mirrorEmail = (letterboxdUsername) => `mirror+${letterboxdUsername}@${BOT_EMAIL_DOMAIN}`;
const MIRROR_EMAIL_PATTERN = `mirror+%@${BOT_EMAIL_DOMAIN}`;

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,30}$/;

function parseLetterboxdUsername(input) {
  const username = normalizeLetterboxdUsername(input);
  if (!username) throw new Error(`"${input}" no es un usuario de Letterboxd válido (nombre o URL del perfil).`);
  return username;
}

async function usernameTaken(username) {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
  return Boolean(row);
}

/** Nombre libre: el pedido, o el de Letterboxd con sufijo si ya lo usa alguien. */
async function pickUsername(letterboxdUsername, handle) {
  if (handle) {
    if (!USERNAME_RE.test(handle)) throw new Error(`"${handle}" no vale como nombre de usuario (3-30 letras, números, _ o -).`);
    if (await usernameTaken(handle)) throw new Error(`El nombre de usuario "${handle}" ya está en uso.`);
    return handle;
  }
  const base = letterboxdUsername.length >= 3 ? letterboxdUsername.slice(0, 27) : `lb_${letterboxdUsername}`;
  for (const candidate of [base, `${base.slice(0, 27)}_lb`]) {
    if (!(await usernameTaken(candidate))) return candidate;
  }
  for (let i = 0; i < 20; i += 1) {
    const candidate = `${base.slice(0, 26)}${Math.floor(1000 + Math.random() * 9000)}`;
    if (!(await usernameTaken(candidate))) return candidate;
  }
  throw new Error('No se encontró un nombre de usuario libre; pasa uno con --handle.');
}

/**
 * Da de alta (o completa) el espejo de un usuario de Letterboxd. Comprueba
 * antes que su feed existe y es público. Repetirlo no duplica nada.
 *
 * @param options.handle     nombre de usuario en The Show Verse (opcional)
 * @param options.sync       false = no lanzar la primera sincronización ahora
 * @param options.fetchFeed  para tests
 * @param options.resolveTitle  para tests (comprobación en TMDb, lib/letterboxdTmdb)
 */
export async function addLetterboxdMirror(input, { handle, sync = true, fetchFeed = fetchLetterboxdFeed, resolveTitle } = {}) {
  const letterboxdUsername = parseLetterboxdUsername(input);
  // Lanza LetterboxdFeedError si no existe o es privado: antes de crear nada.
  await fetchFeed(letterboxdUsername);

  const email = mirrorEmail(letterboxdUsername);
  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  let created = false;
  if (!user) {
    const username = await pickUsername(letterboxdUsername, handle);
    [user] = await db
      .insert(users)
      .values({
        email,
        username,
        passwordHash: null,
        displayName: letterboxdUsername,
        bio: `Espejo automático de letterboxd.com/${letterboxdUsername}`,
        emailVerified: true,
      })
      .onConflictDoNothing()
      .returning();
    created = Boolean(user);
    // Otro proceso lo creó a la vez.
    if (!user) [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  }

  const account = (await getLetterboxdAccount(user.id)) || (await saveLetterboxdAccount(user.id, letterboxdUsername));
  const result = sync ? await syncLetterboxdAccount(account, { fetchFeed, ...(resolveTitle ? { resolveTitle } : {}) }) : null;

  return { created, userId: user.id, username: user.username, letterboxdUsername, sync: result };
}

/** Cuentas espejo con su vínculo y el resultado de la última pasada. */
export async function listLetterboxdMirrors() {
  const rows = await db
    .select({ userId: users.id, username: users.username, createdAt: users.createdAt, metadata: connectedAccounts.metadata })
    .from(users)
    .leftJoin(
      connectedAccounts,
      and(eq(connectedAccounts.userId, users.id), eq(connectedAccounts.provider, LETTERBOXD_PROVIDER)),
    )
    .where(like(users.email, MIRROR_EMAIL_PATTERN))
    .orderBy(users.username);
  return rows.map(({ metadata, ...row }) => ({
    ...row,
    letterboxdUsername: metadata?.username || null,
    lastSyncedAt: metadata?.lastSyncedAt || null,
    lastResult: metadata?.lastResult || null,
    lastError: metadata?.lastError || null,
  }));
}

/**
 * Borra el espejo y, en cascada, su vínculo y todo lo copiado. Solo toca la
 * cuenta con el correo de espejo de ese usuario. Devuelve su nombre o null.
 */
export async function removeLetterboxdMirror(input) {
  const letterboxdUsername = parseLetterboxdUsername(input);
  const [removed] = await db
    .delete(users)
    .where(eq(users.email, mirrorEmail(letterboxdUsername)))
    .returning({ username: users.username });
  return removed?.username || null;
}
