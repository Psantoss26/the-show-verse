// src/routes/letterboxdPush.js
// Cola de envíos a Letterboxd para la extensión (lib/letterboxdPush). Se
// autentica con el token de sincronización de la extensión, no con la sesión.
//
//   GET  /letterboxd/outbox       → { enabled, items }
//   POST /letterboxd/outbox/ack   { results: [{ id, ok, error?, retry? }] }

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../db/client.js';
import { connectedAccounts } from '../db/schema.js';
import { hashToken } from '../lib/jwt.js';
import { ackLetterboxdPush, pendingLetterboxdPush } from '../lib/letterboxdPush.js';

async function userIdForSyncToken(req) {
  const auth = req.headers.authorization || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const [account] = await db
    .select({ userId: connectedAccounts.userId })
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.provider, 'netflix'), eq(connectedAccounts.accessToken, hashToken(token))))
    .limit(1);
  return account?.userId || null;
}

const ackSchema = z.object({
  results: z.array(z.object({
    id: z.string().uuid(),
    ok: z.boolean(),
    error: z.string().max(2000).optional(),
    retry: z.boolean().optional(),
  })).max(100),
});

export default async function letterboxdPushRoutes(fastify) {
  fastify.get('/outbox', async (req, reply) => {
    const userId = await userIdForSyncToken(req);
    if (!userId) return reply.status(401).send({ error: 'Invalid sync token' });
    reply.header('Cache-Control', 'no-store');
    return reply.send(await pendingLetterboxdPush(userId));
  });

  fastify.post('/outbox/ack', async (req, reply) => {
    const userId = await userIdForSyncToken(req);
    if (!userId) return reply.status(401).send({ error: 'Invalid sync token' });
    const parsed = ackSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    return reply.send({ ok: true, ...(await ackLetterboxdPush(userId, parsed.data.results)) });
  });
}
