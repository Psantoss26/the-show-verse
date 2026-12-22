// Listas colaborativas: quién puede qué en cada lista. Es el único sitio que lo
// decide; las rutas de listas preguntan aquí.
//
//   owner         todo
//   collaborator  ve la lista (aunque sea privada), añade, y quita lo que añadió
//   invited       ve la lista mientras decide si acepta
//   viewer        solo lectura de una lista pública

import { and, asc, desc, eq, exists, ilike, inArray, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '../db/client.js';
import { follows, userListCollaborators, userLists, users } from '../db/schema.js';

export const MAX_LIST_COLLABORATORS = 10;
const CANDIDATES_LIMIT = 50;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const isUuid = (value) => UUID.test(String(value || ''));

export const publicUserFields = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
};

/** `{ list, role }`, o null si no existe o esa persona no puede verla. */
export async function getListAccess(listId, userId) {
  if (!isUuid(listId)) return null;
  const [row] = await db
    .select({ list: userLists, status: userListCollaborators.status })
    .from(userLists)
    .leftJoin(userListCollaborators, and(
      eq(userListCollaborators.listId, userLists.id),
      eq(userListCollaborators.userId, userId),
    ))
    .where(eq(userLists.id, listId))
    .limit(1);
  if (!row) return null;

  const { list, status } = row;
  if (list.userId === userId) return { list, role: 'owner' };
  if (status === 'accepted') return { list, role: 'collaborator' };
  if (status === 'pending') return { list, role: 'invited' };
  return list.isPublic ? { list, role: 'viewer' } : null;
}

export const canAddItems = (role) => role === 'owner' || role === 'collaborator';

export const canRemoveItem = (role, item, userId) =>
  role === 'owner' || (role === 'collaborator' && item.addedBy === userId);

/** Participantes por orden de invitación. Las pendientes solo le importan al dueño. */
export function getListCollaborators(listId, { includePending = false } = {}) {
  return db
    .select({
      ...publicUserFields,
      status: userListCollaborators.status,
      invitedAt: userListCollaborators.invitedAt,
      acceptedAt: userListCollaborators.acceptedAt,
    })
    .from(userListCollaborators)
    .innerJoin(users, eq(users.id, userListCollaborators.userId))
    .where(and(
      eq(userListCollaborators.listId, listId),
      includePending ? undefined : eq(userListCollaborators.status, 'accepted'),
    ))
    .orderBy(asc(userListCollaborators.invitedAt), asc(users.id));
}

/** Datos públicos de varias personas, por id. */
export async function getPublicUsers(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await db.select(publicUserFields).from(users).where(inArray(users.id, unique));
  return new Map(rows.map((user) => [user.id, user]));
}

/** Seguidores del dueño que aún no están en la lista; primero los mutuos. */
export function getCollaboratorCandidates({ listId, ownerId, query = '' }) {
  const back = alias(follows, 'follows_back');
  const isMutual = exists(
    db.select({ one: sql`1` }).from(back)
      .where(and(eq(back.followerId, ownerId), eq(back.followingId, users.id))),
  );
  const text = query.trim().replace(/[\\%_]/g, '\\$&');
  return db
    .select({ ...publicUserFields, isMutual: sql`${isMutual}`.mapWith(Boolean) })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(and(
      eq(follows.followingId, ownerId),
      text ? or(ilike(users.username, `%${text}%`), ilike(users.displayName, `%${text}%`)) : undefined,
      notExists(
        db.select({ one: sql`1` }).from(userListCollaborators).where(and(
          eq(userListCollaborators.listId, listId),
          eq(userListCollaborators.userId, users.id),
        )),
      ),
    ))
    .orderBy(desc(sql`${isMutual}`), asc(sql`lower(coalesce(${users.displayName}, ${users.username}))`))
    .limit(CANDIDATES_LIMIT);
}

/**
 * Invita a un seguidor. Bloquea la lista para que dos invitaciones a la vez no
 * pasen del máximo ni se cuelen mientras se desactiva la colaboración.
 * Devuelve `{ created }` o `{ error }` con el código del fallo.
 */
export function inviteCollaborator({ listId, ownerId, userId }) {
  return db.transaction(async (tx) => {
    const [list] = await tx
      .select({ isCollaborative: userLists.isCollaborative })
      .from(userLists)
      .where(and(eq(userLists.id, listId), eq(userLists.userId, ownerId)))
      .for('update');
    if (!list) return { error: 'not_found' };
    if (!list.isCollaborative) return { error: 'not_collaborative' };

    const current = await tx
      .select({ userId: userListCollaborators.userId })
      .from(userListCollaborators)
      .where(eq(userListCollaborators.listId, listId));
    if (current.some((row) => row.userId === userId)) return { created: false };

    const [follower] = await tx
      .select({ id: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followerId, userId), eq(follows.followingId, ownerId)))
      .limit(1);
    if (!follower) return { error: 'not_follower' };
    if (current.length >= MAX_LIST_COLLABORATORS) return { error: 'collaborators_limit' };

    await tx.insert(userListCollaborators).values({ listId, userId });
    return { created: true };
  });
}

/** Acepta la invitación pendiente. False si no había ninguna. */
export async function acceptInvitation({ listId, userId }) {
  const rows = await db
    .update(userListCollaborators)
    .set({ status: 'accepted', acceptedAt: new Date() })
    .where(and(
      eq(userListCollaborators.listId, listId),
      eq(userListCollaborators.userId, userId),
      eq(userListCollaborators.status, 'pending'),
    ))
    .returning({ id: userListCollaborators.id });
  return rows.length > 0;
}

/** Rechazar, salir o retirar a alguien: es la misma fila. Sus títulos se quedan. */
export async function removeCollaborator({ listId, userId }) {
  const rows = await db
    .delete(userListCollaborators)
    .where(and(eq(userListCollaborators.listId, listId), eq(userListCollaborators.userId, userId)))
    .returning({ id: userListCollaborators.id });
  return rows.length > 0;
}
