// src/routes/letterboxdPush.js
// Cola de envíos a Letterboxd para la extensión (lib/letterboxdPush). Se
// autentica con el token de sincronización de la extensión o de la app
// Android, no con la sesión.
//
//   GET  /letterboxd/outbox       → { enabled, items }
//   POST /letterboxd/outbox/ack   { results: [{ id, ok, error?, retry? }], skipped?: [id] }
//
// Lo que se entrega queda reservado unos minutos para ese dispositivo
// (LETTERBOXD_LEASE_MS); `skipped` suelta lo que no llegó a intentar.

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../db/client.js';
import { connectedAccounts } from '../db/schema.js';
import { hashToken } from '../lib/jwt.js';
import { ackLetterboxdPush, pendingLetterboxdPush } from '../lib/letterboxdPush.js';

async function senderForSyncToken(req) {
  const auth = req.headers.authorization || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const [account] = await db
    .select({ id: connectedAccounts.id, userId: connectedAccounts.userId })
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.provider, 'netflix'), eq(connectedAccounts.accessToken, hashToken(token))))
    .limit(1);
  return account || null;
}

const ackSchema = z.object({
  results: z.array(z.object({
    id: z.string().uuid(),
    ok: z.boolean(),
    error: z.string().max(2000).optional(),
    retry: z.boolean().optional(),
  })).max(100),
  skipped: z.array(z.string().uuid()).max(200).optional(),
});

export default async function letterboxdPushRoutes(fastify) {
  fastify.get('/outbox', async (req, reply) => {
    const sender = await senderForSyncToken(req);
    if (!sender) return reply.status(401).send({ error: 'Invalid sync token' });
    reply.header('Cache-Control', 'no-store');
    // Cada dispositivo (extensión o app Android) reserva lo que recibe.
    return reply.send(await pendingLetterboxdPush(sender.userId, { senderId: sender.id }));
  });

  fastify.post('/outbox/ack', async (req, reply) => {
    const sender = await senderForSyncToken(req);
    if (!sender) return reply.status(401).send({ error: 'Invalid sync token' });
    const userId = sender.userId;
    const parsed = ackSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation error', issues: parsed.error.issues });
    return reply.send({ ok: true, ...(await ackLetterboxdPush(userId, parsed.data.results, { skipped: parsed.data.skipped })) });
  });
}
