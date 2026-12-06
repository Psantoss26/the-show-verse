// src/lib/refreshRotation.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rotateRefreshTokenInStore,
  revokeRefreshChainInStore,
  REFRESH_ROTATION_GRACE_MS,
  REFRESH_TOKEN_TTL_MS,
} from './refreshRotation.js';

const DAY = 24 * 60 * 60 * 1000;

function makeIssuer() {
  let n = 0;
  return () => `rt-${++n}`;
}

test('refresh concurrente con el mismo token: la petición que llega después NO falla (evita logout)', () => {
  const now = 1_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-0', expiresAt: new Date(now + 30 * DAY) }];

  // Petición «ganadora» que rota el token.
  const first = rotateRefreshTokenInStore(store, 'rt-0', issue, { now });
  assert.equal(first.ok, true);

  // Petición concurrente que llega un instante después con el MISMO token rt-0.
  // Con el borrado inmediato fallaba (401 → /api/auth/me «no autenticado» →
  // logout). Con la ventana de gracia debe seguir siendo válida.
  const concurrent = rotateRefreshTokenInStore(store, 'rt-0', issue, { now: now + 50 });
  assert.equal(
    concurrent.ok,
    true,
    'un refresh concurrente con el mismo token debe seguir siendo válido durante la ventana de gracia',
  );
});

test('varios refrescos concurrentes (ráfaga al cargar el dashboard) sobreviven todos', () => {
  const now = 5_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-0', expiresAt: new Date(now + 30 * DAY) }];

  // 6 peticiones concurrentes con el mismo refresh token, repartidas en ~120ms.
  const results = [0, 20, 40, 60, 90, 120].map((offset) =>
    rotateRefreshTokenInStore(store, 'rt-0', issue, { now: now + offset }),
  );

  assert.ok(
    results.every((r) => r.ok),
    'ninguna de las peticiones concurrentes debe recibir 401',
  );
});

test('al usar el token nuevo, el anterior queda retirado y pasada la gracia se rechaza', () => {
  const now = 2_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-A', expiresAt: new Date(now + 30 * DAY) }];

  const first = rotateRefreshTokenInStore(store, 'rt-A', issue, { now });
  assert.equal(first.ok, true);

  // El dispositivo recibe rt-1 y lo usa en su siguiente refresco: confirma.
  const confirm = rotateRefreshTokenInStore(store, first.newHash, issue, {
    now: now + 15 * 60 * 1000,
  });
  assert.equal(confirm.ok, true);

  const late = rotateRefreshTokenInStore(store, 'rt-A', issue, {
    now: now + 15 * 60 * 1000 + REFRESH_ROTATION_GRACE_MS + 1,
  });
  assert.equal(
    late.ok,
    false,
    'confirmado el nuevo y pasada la gracia, el token antiguo debe rechazarse',
  );
});

test('respuesta del refresco perdida (móvil): el token anterior sigue aceptado', () => {
  const now = 6_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-A', expiresAt: new Date(now + 30 * DAY) }];

  // El servidor rota, pero la respuesta con rt-1 nunca llega al teléfono.
  const lost = rotateRefreshTokenInStore(store, 'rt-A', issue, { now });
  assert.equal(lost.ok, true);

  // Minutos después el teléfono vuelve con el token que tenía: rt-A.
  const retry = rotateRefreshTokenInStore(store, 'rt-A', issue, {
    now: now + 10 * 60 * 1000,
  });
  assert.equal(
    retry.ok,
    true,
    'sin confirmar el nuevo, el token anterior no debe caducar (era el logout del móvil)',
  );

  // Y el token que sí recibió funciona en el siguiente refresco.
  const next = rotateRefreshTokenInStore(store, retry.newHash, issue, {
    now: now + 25 * 60 * 1000,
  });
  assert.equal(next.ok, true);
});

test('al confirmar un hijo, sus hermanos no usados también se retiran', () => {
  const now = 7_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-A', expiresAt: new Date(now + 30 * DAY) }];

  const lost = rotateRefreshTokenInStore(store, 'rt-A', issue, { now });
  const kept = rotateRefreshTokenInStore(store, 'rt-A', issue, { now: now + 1000 });
  rotateRefreshTokenInStore(store, kept.newHash, issue, { now: now + 2000 });

  const after = now + 2000 + REFRESH_ROTATION_GRACE_MS + 1;
  assert.equal(
    rotateRefreshTokenInStore(store, lost.newHash, issue, { now: after }).ok,
    false,
    'el hijo que nunca llegó al dispositivo no debe quedar vivo 30 días',
  );
  assert.equal(rotateRefreshTokenInStore(store, 'rt-A', issue, { now: after }).ok, false);
});

test('logout revoca toda la cadena del dispositivo (padre e hijos sin confirmar)', () => {
  const now = 8_000_000;
  const issue = makeIssuer();
  const store = [
    { hash: 'rt-A', expiresAt: new Date(now + 30 * DAY) },
    { hash: 'rt-other-device', expiresAt: new Date(now + 30 * DAY) },
  ];

  const child = rotateRefreshTokenInStore(store, 'rt-A', issue, { now });
  // La respuesta se perdió: el dispositivo cierra sesión con rt-A.
  revokeRefreshChainInStore(store, 'rt-A');
  assert.equal(rotateRefreshTokenInStore(store, child.newHash, issue, { now }).ok, false);
  assert.equal(rotateRefreshTokenInStore(store, 'rt-A', issue, { now }).ok, false);

  // Con el hijo como cookie, también cae el padre.
  const store2 = [{ hash: 'rt-B', expiresAt: new Date(now + 30 * DAY) }];
  const child2 = rotateRefreshTokenInStore(store2, 'rt-B', issue, { now });
  revokeRefreshChainInStore(store2, child2.newHash);
  assert.equal(rotateRefreshTokenInStore(store2, 'rt-B', issue, { now }).ok, false);

  assert.ok(
    store.some((t) => t.hash === 'rt-other-device'),
    'el logout no toca las sesiones de otros dispositivos',
  );
});

test('el token recién emitido conserva la vida larga (la sesión persiste tras días)', () => {
  const now = 3_000_000;
  const issue = makeIssuer();
  const store = [{ hash: 'rt-cur', expiresAt: new Date(now + 30 * DAY) }];

  const { newHash } = rotateRefreshTokenInStore(store, 'rt-cur', issue, { now });
  const fresh = store.find((t) => t.hash === newHash);
  assert.ok(
    fresh.expiresAt.getTime() >= now + REFRESH_TOKEN_TTL_MS - 1000,
    'el refresh token nuevo debe durar ~30 días',
  );
});

test('los tokens ya caducados se limpian en cada rotación (la tabla no crece sin límite)', () => {
  const now = 4_000_000;
  const issue = makeIssuer();
  const store = [
    { hash: 'rt-current', expiresAt: new Date(now + 30 * DAY) },
    { hash: 'rt-old-1', expiresAt: new Date(now - 1000) }, // ya caducado
    { hash: 'rt-old-2', expiresAt: new Date(now - 5 * DAY) }, // ya caducado
  ];

  rotateRefreshTokenInStore(store, 'rt-current', issue, { now });

  assert.ok(
    !store.some((t) => t.hash === 'rt-old-1' || t.hash === 'rt-old-2'),
    'los tokens caducados deben eliminarse',
  );
});
