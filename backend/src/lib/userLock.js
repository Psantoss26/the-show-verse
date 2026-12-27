// src/lib/userLock.js
// Un escritor a la vez por usuario en lo que se añade «si no está ya»:
// visionados y reseñas no tienen índice único (volver a ver una película otro
// día es legítimo), así que dos pasadas simultáneas —la del RSS y la de la
// extensión, dos pestañas, un doble toque— leían «no está» a la vez y lo
// guardaban dos veces.

import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';

/**
 * Ejecuta `fn(tx)` en una transacción con el turno del usuario; quien llega
 * después espera y ya lee lo que escribió el anterior.
 *
 * Dentro de `fn` todo va por `tx`: pedir otra conexión del grupo con el turno
 * cogido puede dejarlo sin conexiones libres. Nada de red ahí dentro.
 */
export function withUserLock(userId, fn, conn = db) {
  return conn.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`user-data:${userId}`}, 0))`);
    return fn(tx);
  });
}
