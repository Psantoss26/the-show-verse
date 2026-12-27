// src/routes/lists.js
// Listas personalizadas de usuario

import { z } from 'zod';
import { db } from '../db/client.js';
import { userListCollaborators, userLists, userListItems, users } from '../db/schema.js';
import { eq, and, asc, desc, isNotNull, or, sql } from 'drizzle-orm';
import { getMediaMetadataMap, metadataFor } from '../utils/mediaMetadata.js';
import { getEntitlements } from '../lib/billing/plans.js';
import { buildRatingSummary, hydrateListRatings, isMissingVoteAverageColumn } from '../utils/listRatings.js';
import {
  getUserListCommunityId,
  publishUserList,
  syncPublishedUserList,
  unpublishUserList,
} from '../community/userLists.js';
import {
  acceptInvitation,
  canAddItems,
  canRemoveItem,
  getCollaboratorCandidates,
  getListAccess,
  getListCollaborators,
  getPublicUsers,
  inviteCollaborator,
  isUuid,
  MAX_LIST_COLLABORATORS,
  publicUserFields,
  removeCollaborator,
} from '../lib/listCollaboration.js';
import { localizeTitlesHook } from '../lib/localizeTitles.js';

const userListItemFields = {
  id: userListItems.id,
  listId: userListItems.listId,
  tmdbId: userListItems.tmdbId,
  mediaType: userListItems.mediaType,
  title: userListItems.title,
  posterPath: userListItems.posterPath,
  position: userListItems.position,
  addedAt: userListItems.addedAt,
  addedBy: userListItems.addedBy,
};

const listCardFields = {
  id: userLists.id,
  name: userLists.name,
  description: userLists.description,
  isPublic: userLists.isPublic,
  isCollaborative: userLists.isCollaborative,
  sortBy: userLists.sortBy,
  createdAt: userLists.createdAt,
  updatedAt: userLists.updatedAt,
  itemCount: sql`(select count(*)::int from user_list_items i where i.list_id = "user_lists"."id")`,
};

const inviteErrors = {
  not_found: [404, 'List not found'],
  not_collaborative: [409, 'The list is not collaborative'],
  not_follower: [403, 'You can only invite your followers'],
  collaborators_limit: [409, `A list can have up to ${MAX_LIST_COLLABORATORS} collaborators`],
};

async function readUserListItems(listId) {
  const read = (includeStoredRating) => db
    .select(includeStoredRating
      ? { ...userListItemFields, voteAverage: userListItems.voteAverage }
      : userListItemFields)
    .from(userListItems)
    .where(eq(userListItems.listId, listId))
    .orderBy(asc(userListItems.position), desc(userListItems.addedAt));

  try {
    return await read(true);
  } catch (error) {
    if (!isMissingVoteAverageColumn(error)) throw error;
    return read(false);
  }
}

const listSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  // Las listas creadas en The Show Verse son contenido de comunidad por
  // defecto. La propiedad sigue existiendo para que el creador pueda decidir
  // ocultarla más adelante, pero crear una lista ya no la deja fuera de su
  // perfil por accidente.
  isPublic: z.boolean().optional().default(true),
  sortBy: z.enum(['added_at', 'title', 'position']).optional().default('added_at'),
  // Sin valor por defecto: al editar, omitirlo no debe desactivar la colaboración.
  isCollaborative: z.boolean().optional(),
});

const listItemSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().optional(),
  posterPath: z.string().optional(),
  voteAverage: z.number().min(0).max(10).optional(),
  position: z.number().int().min(0).optional(),
});

const membershipQuerySchema = z.object({
  tmdbId: z.coerce.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
});

export default async function listsRoutes(fastify) {
  fastify.addHook('preSerialization', localizeTitlesHook());
  fastify.addHook('preHandler', fastify.requireAuth);

  // GET /lists — Listas del usuario (con item_count para las tarjetas). Aparte,
  // las ajenas en las que colabora (`shared`) y sus invitaciones pendientes.
  fastify.get('/', async (req, reply) => {
    const [results, joined] = await Promise.all([
      db
        .select(listCardFields)
        .from(userLists)
        .where(eq(userLists.userId, req.user.id))
        .orderBy(desc(userLists.updatedAt)),
      db
        .select({ ...listCardFields, status: userListCollaborators.status, owner: publicUserFields })
        .from(userListCollaborators)
        .innerJoin(userLists, eq(userLists.id, userListCollaborators.listId))
        .innerJoin(users, eq(users.id, userLists.userId))
        .where(eq(userListCollaborators.userId, req.user.id))
        .orderBy(desc(userLists.updatedAt)),
    ]);
    const withStatus = (wanted) => joined
      .filter(({ status }) => status === wanted)
      .map(({ status, ...list }) => list);

    return reply.send({
      results,
      shared: withStatus('accepted'),
      invitations: withStatus('pending'),
    });
  });

  // GET /lists/membership — Devuelve las listas propias, y las ajenas en las
  // que colabora, que contienen un título (`locked`: lo añadió otra persona y no
  // puede quitarlo). Evita descargar el detalle completo de cada lista solo para
  // pintar el estado de un botón en una ficha.
  fastify.get('/membership', async (req, reply) => {
    const parsed = membershipQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    const { tmdbId, mediaType } = parsed.data;
    const matches = await db
      .select({
        listId: userListItems.listId,
        ownerId: userLists.userId,
        addedBy: userListItems.addedBy,
      })
      .from(userListItems)
      .innerJoin(userLists, eq(userListItems.listId, userLists.id))
      .leftJoin(userListCollaborators, and(
        eq(userListCollaborators.listId, userLists.id),
        eq(userListCollaborators.userId, req.user.id),
        eq(userListCollaborators.status, 'accepted'),
      ))
      .where(
        and(
          or(eq(userLists.userId, req.user.id), isNotNull(userListCollaborators.id)),
          eq(userListItems.tmdbId, tmdbId),
          eq(userListItems.mediaType, mediaType),
        ),
      );

    return reply.send({
      membership: Object.fromEntries(matches.map(({ listId }) => [String(listId), true])),
      locked: Object.fromEntries(matches
        .filter(({ ownerId, addedBy }) => ownerId !== req.user.id && addedBy !== req.user.id)
        .map(({ listId }) => [String(listId), true])),
    });
  });

  // POST /lists — Crear lista
  fastify.post('/', async (req, reply) => {
    const parsed = listSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    // Límite de listas propias del plan (Pro no tiene).
    const maxLists = getEntitlements(req.user).limits.lists;
    if (maxLists != null) {
      const [{ count }] = await db
        .select({ count: sql`count(*)::int` })
        .from(userLists)
        .where(eq(userLists.userId, req.user.id));
      if (count >= maxLists) {
        return reply.status(402).send({
          error: `Your plan allows up to ${maxLists} lists`,
          code: 'plan_limit',
          limit: maxLists,
          feature: 'unlimitedLists',
        });
      }
    }

    const [list] = await db
      .insert(userLists)
      .values({ userId: req.user.id, ...parsed.data })
      .returning();

    return reply.status(201).send({ list });
  });

  // GET /lists/:id — Detalle de una lista con items. La abren su dueño, sus
  // colaboradores e invitados y, si es pública, cualquier usuario autenticado.
  fastify.get('/:id', async (req, reply) => {
    const access = await getListAccess(req.params.id, req.user.id);
    if (!access) return reply.status(404).send({ error: 'List not found' });

    const { list, role } = access;
    const canEdit = role === 'owner';
    // Quién participa y quién añadió qué solo se enseña a quien forma parte.
    const isMember = role !== 'viewer';

    const items = await readUserListItems(list.id);
    const [ratedItems, collaborators, people, communityListId] = await Promise.all([
      hydrateListRatings(items),
      isMember ? getListCollaborators(list.id, { includePending: canEdit }) : [],
      getPublicUsers([list.userId, ...(isMember ? items.map((item) => item.addedBy) : [])]),
      // Si está publicada en «Listas de la comunidad» (solo lo ve su dueño).
      canEdit ? getUserListCommunityId(list.id) : null,
    ]);

    return reply.send({
      list,
      items: ratedItems.map(({ addedBy, ...item }) => ({
        ...item,
        canRemove: canRemoveItem(role, { addedBy }, req.user.id),
        ...(isMember ? { addedByUser: people.get(addedBy) || null } : {}),
      })),
      ratingSummary: buildRatingSummary(ratedItems),
      role,
      owner: people.get(list.userId) || null,
      collaborators,
      canEdit,
      canAddItems: canAddItems(role),
      inCommunity: Boolean(communityListId),
      communityListId,
    });
  });

  // PATCH /lists/:id — Editar lista
  fastify.patch('/:id', async (req, reply) => {
    const parsed = listSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    const list = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(userLists)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(userLists.id, req.params.id), eq(userLists.userId, req.user.id)))
        .returning();
      // Desactivar la colaboración retira a todos y cancela las invitaciones.
      if (updated && parsed.data.isCollaborative === false) {
        await tx.delete(userListCollaborators).where(eq(userListCollaborators.listId, updated.id));
      }
      return updated;
    });

    if (!list) return reply.status(404).send({ error: 'List not found' });

    // «Listas de la comunidad»: `inCommunity` (opcional) publica o retira la
    // lista; sin él, si ya estaba publicada se resincroniza con lo editado (y se
    // retira si ha pasado a privada). Solo las listas públicas se publican.
    const inCommunity = req.body?.inCommunity;
    let communityListId = null;
    if (inCommunity === true) {
      communityListId = await publishUserList(list.id);
    } else if (inCommunity === false) {
      await unpublishUserList(list.id);
    } else {
      await syncPublishedUserList(list.id, req.log);
      communityListId = await getUserListCommunityId(list.id);
    }

    return reply.send({ list, inCommunity: Boolean(communityListId), communityListId });
  });

  // DELETE /lists/:id — Eliminar lista
  fastify.delete('/:id', async (req, reply) => {
    await db
      .delete(userLists)
      .where(and(eq(userLists.id, req.params.id), eq(userLists.userId, req.user.id)));
    return reply.send({ ok: true });
  });

  // GET /lists/:id/collaborators/candidates — Seguidores a los que invitar
  fastify.get('/:id/collaborators/candidates', async (req, reply) => {
    const access = await getListAccess(req.params.id, req.user.id);
    if (access?.role !== 'owner') return reply.status(404).send({ error: 'List not found' });

    const query = typeof req.query?.q === 'string' ? req.query.q.slice(0, 50) : '';
    return reply.send({
      users: await getCollaboratorCandidates({ listId: access.list.id, ownerId: req.user.id, query }),
    });
  });

  // POST /lists/:id/collaborators — Invitar a un seguidor
  fastify.post('/:id/collaborators', async (req, reply) => {
    const userId = req.body?.userId;
    if (!isUuid(userId)) return reply.status(400).send({ error: 'userId required' });
    if (!isUuid(req.params.id)) return reply.status(404).send({ error: 'List not found' });

    const listId = req.params.id;
    const { created, error } = await inviteCollaborator({ listId, ownerId: req.user.id, userId });
    if (error) {
      const [status, message] = inviteErrors[error];
      return reply.status(status).send({ error: message, code: error });
    }

    if (created) req.pushUserId = userId;
    const collaborators = await getListCollaborators(listId, { includePending: true });
    return reply.status(created ? 201 : 200).send({
      collaborator: collaborators.find((person) => person.id === userId) || null,
    });
  });

  // POST /lists/:id/collaborators/accept — Aceptar la invitación propia
  fastify.post('/:id/collaborators/accept', async (req, reply) => {
    const access = await getListAccess(req.params.id, req.user.id);
    if (access?.role === 'collaborator') return reply.send({ ok: true });
    if (
      access?.role !== 'invited'
      || !(await acceptInvitation({ listId: access.list.id, userId: req.user.id }))
    ) {
      return reply.status(404).send({ error: 'Invitation not found' });
    }
    req.pushUserId = access.list.userId;
    return reply.send({ ok: true });
  });

  // DELETE /lists/:id/collaborators/:userId — El dueño retira a alguien, o esa
  // persona rechaza la invitación o sale de la lista
  fastify.delete('/:id/collaborators/:userId', async (req, reply) => {
    const { id, userId } = req.params;
    const access = await getListAccess(id, req.user.id);
    const allowed = access && (access.role === 'owner' || userId === req.user.id);
    if (!allowed || !isUuid(userId) || !(await removeCollaborator({ listId: id, userId }))) {
      return reply.status(404).send({ error: 'Collaborator not found' });
    }
    return reply.send({ ok: true });
  });

  // POST /lists/:id/items — Añadir item a lista
  fastify.post('/:id/items', async (req, reply) => {
    const access = await getListAccess(req.params.id, req.user.id);
    if (!canAddItems(access?.role)) return reply.status(404).send({ error: 'List not found' });
    const { list, role } = access;

    const parsed = listItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    }

    let { tmdbId, mediaType, title, posterPath, voteAverage, position = 0 } = parsed.data;

    // Enriquecer título/poster desde TMDb (cacheado) si el cliente no los aportó,
    // para que la tarjeta muestre portada aunque solo se pase el tmdbId.
    if (!title || !posterPath) {
      const meta = await getMediaMetadataMap([{ tmdbId, mediaType }]).catch(() => new Map());
      const m = metadataFor(meta, mediaType, tmdbId);
      if (m) {
        title = title
          || (mediaType === 'movie' ? m.title || m.original_title : m.name || m.original_name)
          || null;
        posterPath = posterPath || m.poster_path || null;
      }
    }

    // El orden lo decide el dueño, y volver a añadir un título no cambia su autor.
    const isOwner = role === 'owner';
    if (!isOwner) position = 0;
    const target = [userListItems.listId, userListItems.tmdbId, userListItems.mediaType];
    const insert = db.insert(userListItems).values({
      listId: list.id, tmdbId, mediaType, title, posterPath, voteAverage, position, addedBy: req.user.id,
    });
    let [item] = await (isOwner
      ? insert.onConflictDoUpdate({ target, set: { position, voteAverage, addedAt: new Date() } })
      : insert.onConflictDoNothing({ target })
    ).returning();
    if (!item) {
      [item] = await db.select().from(userListItems).where(and(
        eq(userListItems.listId, list.id),
        eq(userListItems.tmdbId, tmdbId),
        eq(userListItems.mediaType, mediaType),
      ));
      return reply.status(201).send({ item });
    }

    // Actualizar updatedAt de la lista
    await db.update(userLists).set({ updatedAt: new Date() }).where(eq(userLists.id, list.id));
    await syncPublishedUserList(list.id, req.log);

    return reply.status(201).send({ item });
  });

  // DELETE /lists/:id/items — Vaciar la lista (quitar todos los items)
  fastify.delete('/:id/items', async (req, reply) => {
    const [list] = await db
      .select({ id: userLists.id })
      .from(userLists)
      .where(and(eq(userLists.id, req.params.id), eq(userLists.userId, req.user.id)))
      .limit(1);

    if (!list) return reply.status(404).send({ error: 'List not found' });

    await db.delete(userListItems).where(eq(userListItems.listId, list.id));
    await db.update(userLists).set({ updatedAt: new Date() }).where(eq(userLists.id, list.id));
    await syncPublishedUserList(list.id, req.log);
    return reply.send({ ok: true });
  });

  // DELETE /lists/:id/items/:tmdbId/:mediaType — Quitar item de lista
  fastify.delete('/:id/items/:tmdbId/:mediaType', async (req, reply) => {
    const tmdbId = Number(req.params.tmdbId);
    const { mediaType, id } = req.params;

    const access = await getListAccess(id, req.user.id);
    if (!canAddItems(access?.role)) return reply.status(404).send({ error: 'List not found' });
    const { list, role } = access;

    const isItem = and(
      eq(userListItems.listId, list.id),
      eq(userListItems.tmdbId, tmdbId),
      eq(userListItems.mediaType, mediaType),
    );
    if (role !== 'owner') {
      const [item] = await db.select({ addedBy: userListItems.addedBy }).from(userListItems).where(isItem);
      if (item && !canRemoveItem(role, item, req.user.id)) {
        return reply.status(403).send({ error: 'Only who added it can remove it', code: 'not_item_author' });
      }
    }

    await db.delete(userListItems).where(isItem);

    await db.update(userLists).set({ updatedAt: new Date() }).where(eq(userLists.id, list.id));
    await syncPublishedUserList(list.id, req.log);
    return reply.send({ ok: true });
  });

  // PATCH /lists/:id/items/reorder — Reordenar items
  fastify.patch('/:id/items/reorder', async (req, reply) => {
    const { items } = req.body || {};
    if (!Array.isArray(items)) {
      return reply.status(400).send({ error: 'items array required' });
    }

    const [list] = await db
      .select({ id: userLists.id })
      .from(userLists)
      .where(and(eq(userLists.id, req.params.id), eq(userLists.userId, req.user.id)))
      .limit(1);

    if (!list) return reply.status(404).send({ error: 'List not found' });

    // Actualizar posición de cada item
    await Promise.all(
      items.map(({ id, position }) =>
        db
          .update(userListItems)
          .set({ position })
          .where(and(eq(userListItems.id, id), eq(userListItems.listId, list.id)))
      )
    );

    await syncPublishedUserList(list.id, req.log);
    return reply.send({ ok: true });
  });
}
