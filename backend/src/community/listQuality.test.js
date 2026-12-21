import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hasAppropriateListName,
  isRelevantTraktList,
  MIN_TRAKT_LIST_ITEMS,
  MIN_TRAKT_LIST_LIKES,
  selectTraktListsToImport,
} from './listQuality.js';

test('descarta títulos con sexo, palabrotas o piratería', () => {
  for (const name of [
    'Sexflix', 'more Sex Comedies', 'porn plot', 'Erotic (mainstream) Movies', 'Cine erótico',
    "World's Top Movie Nudity", 'ADULT THEMED MOVIES', 'Adult', 'adult explicite', 'Mature Audiences',
    'Comedies18+ [NC17/R/NR] Totally Adult', 'Solo +18', 'What the fuck is going on', 'Best Mindfucks',
    'deanzel\'s Definitive Anime List - "F*ck Yo List!!"', 'Top 10 Pirated Movies of The Week', '', null,
  ]) assert.equal(hasAppropriateListName(name), false, String(name));
});

test('no confunde títulos normales', () => {
  for (const name of [
    'Top Adult Animations', 'Adult Swim And Related', 'Young Adult Movies', 'El sexto sentido y similares',
    'Middlesex', 'Animations +16', 'Best of 2018+', 'Pirates of the Caribbean', 'LGBT', 'Lesbian Collection (Part 1)',
    'Disturbing Films', '007', 'DC', '3D', 'Cannes: Palme d\'Or Winners', 'Hitchcock', 'Titanic', 'Essex & Sussex',
  ]) assert.equal(hasAppropriateListName(name), true, name);
});

test('exige popularidad, contenido y que sea pública', () => {
  const list = { name: 'A24', likes: MIN_TRAKT_LIST_LIKES, itemCount: MIN_TRAKT_LIST_ITEMS, privacy: 'public' };
  assert.equal(isRelevantTraktList(list), true);
  assert.equal(isRelevantTraktList({ ...list, likes: MIN_TRAKT_LIST_LIKES - 1 }), false);
  assert.equal(isRelevantTraktList({ ...list, itemCount: MIN_TRAKT_LIST_ITEMS - 1 }), false);
  assert.equal(isRelevantTraktList({ ...list, privacy: 'private' }), false);
  assert.equal(isRelevantTraktList(null), false);
});

test('importa solo las válidas, por me gusta y con tope', () => {
  const raw = (id, name, likes) => ({ name, likes, item_count: 20, privacy: 'public', ids: { trakt: id, slug: `l${id}` } });
  const lists = [raw(1, 'Horror', 60), raw(2, 'Sexflix', 632), raw(3, 'Movies', 0), raw(4, 'A24', 1317), raw(5, 'Pixar', 216)];
  assert.deepEqual(selectTraktListsToImport(lists, 2).map((l) => l.name), ['A24', 'Pixar']);
  assert.deepEqual(selectTraktListsToImport(null), []);
});
