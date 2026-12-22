import assert from 'node:assert/strict';
import test from 'node:test';

import { withoutMissingAuthors } from './restore-user-data.js';

test('un título añadido por una cuenta que ya no existe se restaura sin autor', () => {
  const rows = [
    { id: 'a', added_by: 'sigue' },
    { id: 'b', added_by: 'borrada' },
    { id: 'c', added_by: null },
    { id: 'd' },
  ];
  assert.deepEqual(withoutMissingAuthors(rows, new Set(['sigue'])), [
    { id: 'a', added_by: 'sigue' },
    { id: 'b', added_by: null },
    { id: 'c', added_by: null },
    { id: 'd' },
  ]);
});
