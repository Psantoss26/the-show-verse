import assert from 'node:assert/strict';
import test from 'node:test';

import { todayCacheKey } from './todayActivity.js';

// Comunidad se guarda compartida: sin el idioma en la clave, quien elige
// portadas en español las serviría a los demás.
test('la caché de Hoy separa el idioma de las portadas en los dos ámbitos', () => {
  for (const scope of ['community', 'following']) {
    const keys = [null, 'es', 'en'].map((language) => todayCacheKey(scope, 'u1', 'today', 'Europe/Madrid', language));
    assert.equal(new Set(keys).size, 3);
  }
});

test('sin idioma elegido, la clave de Hoy no cambia', () => {
  assert.equal(todayCacheKey('community', 'u1', 'today', 'Europe/Madrid'), 'today:v3:community:Europe/Madrid:today');
  assert.equal(todayCacheKey('following', 'u1', 'today'), 'today:v3:following:u1:today');
});
