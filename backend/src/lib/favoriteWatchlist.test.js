import assert from 'node:assert/strict';
import test from 'node:test';
import { dropFavoritedRows } from './favoriteWatchlist.js';

test('dropFavoritedRows: quita de pendientes solo lo que el MISMO usuario tiene en favoritos', () => {
  const values = [
    { userId: 'a', tmdbId: 550, mediaType: 'movie' },
    { userId: 'a', tmdbId: 550, mediaType: 'tv' },
    { userId: 'b', tmdbId: 550, mediaType: 'movie' },
    { userId: 'a', tmdbId: 603, mediaType: 'movie' },
  ];
  const favoriteRows = [{ userId: 'a', tmdbId: 550, mediaType: 'movie' }];
  assert.deepEqual(dropFavoritedRows(values, favoriteRows), values.slice(1));
});

test('dropFavoritedRows: sin favoritos devuelve el lote tal cual', () => {
  const values = [{ userId: 'a', tmdbId: 1, mediaType: 'movie' }];
  assert.equal(dropFavoritedRows(values, []), values);
});
