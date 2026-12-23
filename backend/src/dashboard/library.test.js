// backend/src/dashboard/library.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryBasisHash } from './library.js';

test('libraryBasisHash changes when library changes', () => {
  const base = { favorites: [{ tmdbId: 1, mediaType: 'movie' }], ratings: [], history: [], watchlist: [] };
  const h1 = libraryBasisHash(base);
  const h2 = libraryBasisHash({ ...base, favorites: [...base.favorites, { tmdbId: 2, mediaType: 'tv' }] });
  assert.notEqual(h1, h2);
  assert.equal(libraryBasisHash(base), h1);
});

test('libraryBasisHash depende de la nota exacta y no del orden', () => {
  const lib = { favorites: Array.from({ length: 50 }, (_, i) => ({ tmdbId: i + 1, mediaType: 'movie' })),
    ratings: [{ tmdbId: 100, mediaType: 'tv', rating: 8 }], history: [], watchlist: [] };
  assert.notEqual(libraryBasisHash(lib), libraryBasisHash({ ...lib, ratings: [{ ...lib.ratings[0], rating: 9 }] }));
  assert.equal(libraryBasisHash(lib), libraryBasisHash({ ...lib, favorites: [...lib.favorites].reverse() }));
});

test('libraryBasisHash cambia al descartar un título', () => {
  const lib = { favorites: [{ tmdbId: 1, mediaType: 'movie' }], ratings: [], history: [], watchlist: [] };
  assert.notEqual(libraryBasisHash(lib), libraryBasisHash({ ...lib, dismissals: [{ tmdbId: 2, mediaType: 'movie' }] }));
});
