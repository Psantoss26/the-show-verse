import assert from 'node:assert/strict';
import test from 'node:test';
import { viewerArtLanguage } from './viewerLanguage.js';

test('idioma de portadas de quien mira', async () => {
  let queries = 0;
  const dbWith = (row) => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => { queries += 1; return row ? [row] : []; } }) }) }),
  });
  const read = (row, id = 'a1') => viewerArtLanguage(dbWith(row), id);
  assert.equal(await read({ language: 'es-ES', uiSettings: { artLanguage: 'en' } }), 'en');
  assert.equal(await read({ language: 'en-US', uiSettings: { artLanguage: 'auto' } }), 'en');
  assert.equal(await read({ language: 'en-US', uiSettings: null }), 'en');
  assert.equal(await read(null), 'es');
  queries = 0;
  assert.equal(await read({ language: 'en-US' }, null), null);
  assert.equal(queries, 0, 'sin sesión no se consulta nada');
});
