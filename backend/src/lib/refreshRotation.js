// src/lib/refreshRotation.js
// Rotación de refresh tokens TOLERANTE A CONCURRENCIA.
//
// Problema (logout sin motivo al volver):
//   El access token vive 15 min. Al volver a la app desde un dispositivo con
//   sesión iniciada, ese access token ya caducó y la carga del dashboard dispara
//   muchas peticiones a la vez; TODAS intentan refrescar el MISMO refresh token.
//   Si la rotación borra el token usado de inmediato, la primera petición gana y
//   el resto recibe 401 («token no encontrado»). /api/auth/me pierde esa carrera,
//   responde «no autenticado» y la sesión se cierra aunque el refresh token
//   siguiera siendo válido 30 días.
//
// Solución:
//   En vez de BORRAR el refresh token al rotarlo, lo «retiramos» acortando su
//   expiración a una breve ventana de gracia. Durante esa ventana, los refrescos
//   concurrentes con el mismo token siguen siendo válidos y devuelven un par
//   nuevo, en lugar de fallar. Pasada la ventana, el token caduca de forma
//   natural y deja de aceptarse (la rotación sigue siendo efectiva).
//
// Problema 2 (logout en el móvil al perder la respuesta del refresco):
//   Si el token usado se retiraba nada más rotarlo, bastaba con que la respuesta
//   con el par nuevo no llegara al dispositivo (Android congela la app al pasar
//   a segundo plano, cambio de wifi a datos…) para que este se quedara con un
//   token que caducaba a los 60 s: todas sus peticiones daban 401 y la sesión se
//   cerraba, mientras otros dispositivos seguían bien.
//
// Solución: rotación CON CONFIRMACIÓN.
//   El token nuevo se emite como «hijo» (parent_id) del usado, y el usado NO se
//   toca. Sólo cuando el dispositivo presenta el hijo —prueba de que recibió la
//   respuesta— se retiran con la ventana de gracia el padre y los hermanos que
//   nunca se usaron (rotaciones cuya respuesta se perdió o refrescos
//   concurrentes). Si la respuesta se pierde, el token que conserva el
//   dispositivo sigue valiendo y el siguiente refresco simplemente emite otro
//   hijo.
//
// Este módulo expone la constante de gracia y un MODELO EN MEMORIA de la
// rotación que usan los tests. Las rutas POST /v1/auth/refresh y /logout
// implementan la MISMA lógica sobre la base de datos.

export const REFRESH_ROTATION_GRACE_MS = 60 * 1000; // 60 s
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

export function graceExpiry(now = Date.now(), graceMs = REFRESH_ROTATION_GRACE_MS) {
  return new Date(now + graceMs);
}

/**
 * Modelo en memoria de la tabla `refresh_tokens` para tests.
 * `store` es un array de objetos { hash, expiresAt: Date, parentHash?: string|null }.
 *
 * Refleja lo que hace la ruta real sobre la BD:
 *   1. Busca el token presentado que coincide y NO ha caducado (WHERE de la BD).
 *   2. Si no existe → { ok: false }.
 *   3. Si tiene padre, presentarlo CONFIRMA la rotación anterior: retira con la
 *      gracia al padre y a los hermanos (sólo acorta, nunca extiende) y deja de
 *      apuntar al padre.
 *   4. Emite un hijo del token presentado, sin retirar éste, y limpia los ya
 *      caducados.
 *
 * @returns {{ ok: boolean, newHash: string|null }}
 */
export function rotateRefreshTokenInStore(
  store,
  presentedHash,
  issueNewHash,
  { now = Date.now(), graceMs = REFRESH_ROTATION_GRACE_MS, refreshTtlMs = REFRESH_TOKEN_TTL_MS } = {},
) {
  const nowDate = new Date(now);

  // (1) Igual que el SELECT ... WHERE token_hash = ? AND expires_at > now()
  const token = store.find(
    (t) => t.hash === presentedHash && t.expiresAt > nowDate,
  );
  if (!token) return { ok: false, newHash: null };

  // (2) Confirmación: retirar padre y hermanos con gracia.
  if (token.parentHash) {
    const retireAt = graceExpiry(now, graceMs);
    for (const t of store) {
      const isParent = t.hash === token.parentHash;
      const isSibling = t !== token && t.parentHash === token.parentHash;
      if ((isParent || isSibling) && t.expiresAt > retireAt) t.expiresAt = retireAt;
    }
    token.parentHash = null;
  }

  // (3) Emitir el hijo (vida larga); el presentado sigue válido hasta que se use.
  const newHash = issueNewHash();
  store.push({ hash: newHash, expiresAt: new Date(now + refreshTtlMs), parentHash: token.hash });

  // (4) Mantenimiento: eliminar los tokens ya caducados.
  for (let i = store.length - 1; i >= 0; i -= 1) {
    if (store[i].expiresAt <= nowDate) store.splice(i, 1);
  }

  return { ok: true, newHash };
}

/**
 * Logout de un dispositivo: revoca el token presentado, sus hijos sin
 * confirmar y, si él mismo está sin confirmar, su padre y sus hermanos.
 */
export function revokeRefreshChainInStore(store, presentedHash) {
  const token = store.find((t) => t.hash === presentedHash);
  if (!token) return;
  const parentHash = token.parentHash || null;
  for (let i = store.length - 1; i >= 0; i -= 1) {
    const t = store[i];
    if (
      t.hash === presentedHash
      || t.parentHash === presentedHash
      || (parentHash && (t.hash === parentHash || t.parentHash === parentHash))
    ) {
      store.splice(i, 1);
    }
  }
}
