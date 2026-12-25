import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyArtworkChanges,
  artworkChangeSchema,
  getArtworkOverrides,
} from './users.js';

test('artwork preferences are isolated by title and preserve the other image kinds', () => {
  const settings = applyArtworkChanges({}, [
    { type: 'movie', id: 550, kind: 'poster', filePath: '/poster-a.jpg' },
    { type: 'movie', id: 550, kind: 'logo', filePath: '/logo-a.png' },
    { type: 'tv', id: 1399, kind: 'mobilePoster', filePath: '/poster-b.jpg' },
  ]);

  assert.deepEqual(getArtworkOverrides(settings, { type: 'movie', ids: [550] }), {
    '550': { poster: '/poster-a.jpg', logo: '/logo-a.png' },
  });
  assert.deepEqual(getArtworkOverrides(settings, { type: 'tv', ids: [1399] }), {
    '1399': { mobilePoster: '/poster-b.jpg' },
  });
});

test('artwork reset removes every override and restores the default image source', () => {
  const selected = applyArtworkChanges({}, [
    { type: 'movie', id: 550, kind: 'poster', filePath: '/poster-a.jpg' },
    { type: 'movie', id: 550, kind: 'mobilePoster', filePath: '/poster-mobile.jpg' },
    { type: 'movie', id: 550, kind: 'backdrop', filePath: '/backdrop-a.jpg' },
    { type: 'movie', id: 550, kind: 'background', filePath: '/background-a.jpg' },
    { type: 'movie', id: 550, kind: 'logo', filePath: '/logo-a.png' },
  ]);
  const reset = applyArtworkChanges(selected, [
    { type: 'movie', id: 550, kind: 'poster', filePath: null },
    { type: 'movie', id: 550, kind: 'mobilePoster', filePath: null },
    { type: 'movie', id: 550, kind: 'backdrop', filePath: null },
    { type: 'movie', id: 550, kind: 'background', filePath: null },
    { type: 'movie', id: 550, kind: 'logo', filePath: null },
  ]);

  assert.deepEqual(getArtworkOverrides(reset, { type: 'movie', ids: [550] }), {
    '550': {},
  });
});

test('collections keep their artwork apart from the movie with the same id', () => {
  const settings = applyArtworkChanges({}, [
    { type: 'movie', id: 10, kind: 'poster', filePath: '/movie.jpg' },
    { type: 'collection', id: 10, kind: 'poster', filePath: '/collection.jpg' },
    { type: 'collection', id: 10, kind: 'backdrop', filePath: '/collection-bg.jpg' },
  ]);

  assert.deepEqual(getArtworkOverrides(settings, { type: 'collection', ids: [10] }), {
    '10': { poster: '/collection.jpg', backdrop: '/collection-bg.jpg' },
  });
  assert.deepEqual(getArtworkOverrides(settings, { type: 'movie', ids: [10] }), {
    '10': { poster: '/movie.jpg' },
  });
});

test('seasons accept a cover by their TMDb season id, apart from the show', () => {
  const change = artworkChangeSchema.parse({ type: 'season', id: '3572', kind: 'poster', filePath: '/season.jpg' });
  assert.equal(change.id, 3572);
  assert.equal(artworkChangeSchema.safeParse({ type: 'episode', id: 1, kind: 'poster', filePath: '/x.jpg' }).success, false);

  const settings = applyArtworkChanges({}, [
    { type: 'tv', id: 3572, kind: 'poster', filePath: '/show.jpg' },
    change,
  ]);
  assert.deepEqual(getArtworkOverrides(settings, { type: 'season', ids: [3572] }), {
    '3572': { poster: '/season.jpg' },
  });
  assert.deepEqual(getArtworkOverrides(settings, { type: 'tv', ids: [3572] }), {
    '3572': { poster: '/show.jpg' },
  });
});


test('cardBackdrop (backdrop con idioma de portada y tarjetas) es un tipo de imagen válido', () => {
  const change = { type: 'movie', id: 550, kind: 'cardBackdrop', filePath: '/card-backdrop.jpg' };
  assert.equal(artworkChangeSchema.safeParse(change).success, true);
  const settings = applyArtworkChanges({}, [change]);
  assert.deepEqual(getArtworkOverrides(settings, { type: 'movie', ids: [550] }), {
    '550': { cardBackdrop: '/card-backdrop.jpg' },
  });
});

test('la portada elegida en inglés no toca la elegida en español', () => {
  const settings = applyArtworkChanges({}, [
    { type: 'movie', id: 550, kind: 'poster', filePath: '/es.jpg' },
    { type: 'movie', id: 550, kind: 'poster', filePath: '/en.jpg', language: 'en' },
  ]);
  assert.deepEqual(settings.artworkOverrides, {
    'movie:550': { poster: '/es.jpg', langs: { en: { poster: '/en.jpg' } } },
  });
});

test('restaurar en un idioma conserva la elección del otro y no deja huecos vacíos', () => {
  const both = applyArtworkChanges({}, [
    { type: 'season', id: 7, kind: 'poster', filePath: '/es.jpg', language: 'es' },
    { type: 'season', id: 7, kind: 'poster', filePath: '/en.jpg', language: 'en' },
  ]);
  const onlySpanish = applyArtworkChanges(both, [{ type: 'season', id: 7, kind: 'poster', filePath: null, language: 'en' }]);
  assert.deepEqual(onlySpanish.artworkOverrides, { 'season:7': { poster: '/es.jpg' } });
  const none = applyArtworkChanges(onlySpanish, [{ type: 'season', id: 7, kind: 'poster', filePath: null }]);
  assert.deepEqual(none.artworkOverrides, {});
});

test('el fondo de la ficha y la portada móvil son comunes a todos los idiomas', () => {
  const settings = applyArtworkChanges({}, [
    { type: 'movie', id: 550, kind: 'background', filePath: '/fondo.jpg', language: 'en' },
    { type: 'movie', id: 550, kind: 'mobilePoster', filePath: '/movil.jpg', language: 'en' },
    { type: 'collection', id: 9, kind: 'background', filePath: '/portada-en.jpg', language: 'en' },
  ]);
  assert.deepEqual(settings.artworkOverrides, {
    'movie:550': { background: '/fondo.jpg', mobilePoster: '/movil.jpg' },
    'collection:9': { langs: { en: { background: '/portada-en.jpg' } } },
  });
});

test('solo se aceptan los idiomas de portadas que existen', () => {
  const change = { type: 'movie', id: 1, kind: 'poster', filePath: '/x.jpg' };
  assert.equal(artworkChangeSchema.safeParse({ ...change, language: 'en' }).success, true);
  assert.equal(artworkChangeSchema.safeParse({ ...change, language: 'fr' }).success, false);
});
