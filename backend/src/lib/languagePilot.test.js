import assert from 'node:assert/strict';
import test from 'node:test';
import { canChooseLanguage } from './languagePilot.js';

test('solo las cuentas de LANGUAGE_PILOT_USER_IDS eligen idioma', () => {
  const env = { LANGUAGE_PILOT_USER_IDS: 'A1, b2' };
  assert.equal(canChooseLanguage('a1', env), true);
  assert.equal(canChooseLanguage('B2', env), true);
  assert.equal(canChooseLanguage('c3', env), false);
  assert.equal(canChooseLanguage('a1', {}), false);
  assert.equal(canChooseLanguage(null, env), false);
});
