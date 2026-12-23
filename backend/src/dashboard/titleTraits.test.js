import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traitsFromTmdb } from './titleTraits.js';

test('una película da géneros, temas, dirección, guion, reparto, idioma y década', () => {
  const traits = traitsFromTmdb('movie', {
    genres: [{ id: 878, name: 'x' }], original_language: 'en', release_date: '2014-11-05',
    keywords: { keywords: [{ id: 83 }, { id: 9882 }] },
    credits: {
      cast: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, name: `A${id}`, order: id })),
      crew: [{ id: 525, name: 'Nolan', job: 'Director' }, { id: 525, name: 'Nolan', job: 'Writer' },
        { id: 527, name: 'Jonathan', job: 'Screenplay' }, { id: 9, name: 'Zimmer', job: 'Original Music Composer' }],
    },
  });
  assert.deepEqual(traits.genres, [878]);
  assert.deepEqual(traits.keywords, [83, 9882]);
  assert.equal(traits.language, 'en');
  assert.equal(traits.decade, 2010);
  assert.deepEqual(traits.people.map((p) => [p.id, p.role]), [
    [525, 'director'], [527, 'writer'], [1, 'cast'], [2, 'cast'], [3, 'cast'], [4, 'cast'], [5, 'cast'],
  ]);
});

test('una serie toma creadores y keywords.results', () => {
  const traits = traitsFromTmdb('tv', {
    genres: [], first_air_date: '2008-01-20', created_by: [{ id: 66633, name: 'Gilligan' }],
    keywords: { results: [{ id: 41525 }] }, credits: { cast: [], crew: [] },
  });
  assert.deepEqual(traits.people, [{ id: 66633, name: 'Gilligan', role: 'creator' }]);
  assert.deepEqual(traits.keywords, [41525]);
  assert.equal(traits.decade, 2000);
});

test('una ficha incompleta no rompe', () => {
  assert.deepEqual(traitsFromTmdb('movie', {}), { genres: [], keywords: [], people: [], language: null, decade: null });
});
