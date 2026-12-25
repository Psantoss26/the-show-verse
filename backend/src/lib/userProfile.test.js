import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mapSectionHighlights,
  titleKey,
  canFollow,
  buildRatingHistogram,
  dedupeRecentWatched,
  collapseGroupedWatchActivity,
  normalizeProfileFavorites,
  countCompletedShows,
  getUserReviews,
  getUserWatched,
  pageParams,
  packPage,
  applyEnglishPostersToProfileOverview,
  applySpanishTitles,
  applyResolvedEnglishPosterPaths,
  profileEnglishPosterCacheKey,
  pickLadderPosterPath,
  applyListPreviewItems,
  activityListRef,
  PROFILE_FAVORITES_MAX,
  getGenresByCacheKey,
  resolveEnglishPosterPaths,
} from './userProfile.js';
import { tmdbCache } from '../db/schema.js';

test('English poster decisions use a versioned cache namespace', () => {
  assert.equal(
    profileEnglishPosterCacheKey('movie', 121),
    'profile:english-poster:v6:movie:121',
  );
});

function queryRows(rows) {
  const query = {
    from: () => query,
    where: () => query,
    orderBy: () => query,
    groupBy: () => query,
    limit: () => query,
    offset: () => rows,
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
  };
  return query;
}

function reviewQueryDb(reviewRows) {
  let selectCount = 0;
  return {
    select: () => {
      const rows = selectCount === 0 ? reviewRows : [];
      selectCount += 1;
      return queryRows(rows);
    },
  };
}

test('titleKey combines mediaType and numeric id', () => {
  assert.equal(titleKey('movie', 27205), 'movie:27205');
  assert.equal(titleKey('tv', '1399'), 'tv:1399');
});

test('getUserReviews hydrates title and poster for a review-only user', async () => {
  const page = await getUserReviews(
    reviewQueryDb([{
      id: 'review-1',
      tmdbId: 453,
      mediaType: 'movie',
      body: 'Una reseña sin elementos en otras listas.',
      spoiler: false,
      likes: 0,
      createdAt: new Date('2026-07-27T00:00:00.000Z'),
    }]),
    'reviewer-1',
    {
      hydrateMissing: async (_db, userId, items) => {
        assert.equal(userId, 'reviewer-1');
        assert.equal(items.length, 1);
        items[0].title = 'Ejemplo';
        items[0].posterPath = '/ejemplo.jpg';
      },
      loadTitleMetadata: async () => new Map(),
    },
  );

  assert.equal(page.items[0].title, 'Ejemplo');
  assert.equal(page.items[0].posterPath, '/ejemplo.jpg');
});

test('getUserReviews muestra el título en español, como Actividad', async () => {
  const page = await getUserReviews(
    reviewQueryDb([{
      id: 'review-2',
      tmdbId: 121,
      mediaType: 'movie',
      body: 'Épica.',
      spoiler: false,
      likes: 0,
      createdAt: new Date('2026-10-16T00:00:00.000Z'),
    }]),
    'reviewer-1',
    {
      hydrateMissing: async (_db, _userId, items) => {
        items[0].title = 'The Lord of the Rings: The Two Towers';
        items[0].posterPath = '/towers.jpg';
      },
      loadTitleMetadata: async () => new Map([['movie:121', { title: 'El señor de los anillos: Las dos torres' }]]),
    },
  );

  assert.equal(page.items[0].title, 'El señor de los anillos: Las dos torres');
});

test('getUserWatched muestra en el Diario el título en español, no el guardado del import', async (t) => {
  // Sin clave de TMDb, la portada inglesa no sale a la red ni escribe caché.
  const apiKey = process.env.TMDB_API_KEY;
  delete process.env.TMDB_API_KEY;
  t.after(() => {
    if (apiKey !== undefined) process.env.TMDB_API_KEY = apiKey;
  });
  const page = await getUserWatched(
    reviewQueryDb([{
      id: 'watch-1',
      tmdbId: 424,
      mediaType: 'movie',
      season: null,
      episode: null,
      title: "Schindler's List",
      posterPath: '/schindler.jpg',
      activityGroup: null,
      watchedAt: new Date('2026-11-20T00:00:00.000Z'),
    }]),
    'watcher-1',
    {
      loadTitleMetadata: async () => new Map([['movie:424', { title: 'La lista de Schindler' }]]),
    },
  );

  assert.equal(page.items[0].title, 'La lista de Schindler');
});

test('getUserWatched marca como rewatch el visionado de algo ya visto antes', async (t) => {
  const apiKey = process.env.TMDB_API_KEY;
  delete process.env.TMDB_API_KEY;
  t.after(() => {
    if (apiKey !== undefined) process.env.TMDB_API_KEY = apiKey;
  });
  const base = { title: 'X', posterPath: '/x.jpg', activityGroup: null };
  const watchRows = [
    // Segunda vez que ve la película: rewatch.
    { ...base, id: 'w3', tmdbId: 1, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2026-11-20T20:00:00Z') },
    // Episodio visto por primera vez (otros episodios de la serie no cuentan).
    { ...base, id: 'w2', tmdbId: 2, mediaType: 'tv', season: 1, episode: 2, watchedAt: new Date('2026-11-10T20:00:00Z') },
    // Primer visionado de la película.
    { ...base, id: 'w1', tmdbId: 1, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2026-01-01T20:00:00Z') },
    // Duplicado de import con el mismo instante: no es rewatch.
    { ...base, id: 'w0', tmdbId: 3, mediaType: 'movie', season: null, episode: null, watchedAt: new Date('2025-05-05T00:00:00Z') },
  ];
  const firstRows = [
    { tmdbId: 1, mediaType: 'movie', season: null, episode: null, first: new Date('2026-01-01T20:00:00Z') },
    { tmdbId: 2, mediaType: 'tv', season: 1, episode: 2, first: new Date('2026-11-10T20:00:00Z') },
    { tmdbId: 2, mediaType: 'tv', season: 1, episode: 1, first: new Date('2026-11-01T20:00:00Z') },
    { tmdbId: 3, mediaType: 'movie', season: null, episode: null, first: new Date('2025-05-05T00:00:00Z') },
  ];
  const results = [watchRows, [], firstRows];
  let call = 0;
  const db = { select: () => queryRows(results[call++] || []) };
  const page = await getUserWatched(db, 'watcher-1', { loadTitleMetadata: async () => new Map() });
  assert.deepEqual(page.items.map((i) => [i.id, i.rewatch]), [['w3', true], ['w2', false], ['w1', false], ['w0', false]]);
});

test('pickLadderPosterPath: inglés, español, idioma original y sin idioma', () => {
  const posters = [
    { file_path: '/spanish.jpg', iso_639_1: 'es', vote_count: 100 },
    { file_path: '/neutral.jpg', iso_639_1: null, vote_count: 80 },
    { file_path: '/english-low.jpg', iso_639_1: 'en', vote_count: 2, width: 1200 },
    { file_path: '/english-best.jpg', iso_639_1: 'en', vote_count: 8, width: 900 },
  ];
  // El PRIMERO de TMDb en inglés, no el más votado.
  assert.equal(pickLadderPosterPath(posters), '/english-low.jpg');
  assert.equal(pickLadderPosterPath(posters.slice(0, 2)), '/spanish.jpg');
  // «Señor, dame paciencia»: solo pósters en español.
  assert.equal(pickLadderPosterPath([{ file_path: '/spanish.jpg', iso_639_1: 'es' }]), '/spanish.jpg');
  const korean = [{ file_path: '/neutral.jpg', iso_639_1: null }, { file_path: '/ko.jpg', iso_639_1: 'ko' }];
  assert.equal(pickLadderPosterPath(korean, 'ko'), '/ko.jpg');
  assert.equal(pickLadderPosterPath(korean), '/neutral.jpg');
  assert.equal(pickLadderPosterPath([{ file_path: '/fr.jpg', iso_639_1: 'fr' }], 'ko'), null);
});

test('Profile title lists replace persisted Spanish posters with the resolved English artwork', () => {
  const items = [{
    tmdbId: 453,
    mediaType: 'movie',
    title: 'Example',
    posterPath: '/spanish-persisted.jpg',
  }];
  const resolved = new Map([
    [titleKey('movie', 453), '/english.jpg'],
  ]);

  assert.equal(
    applyResolvedEnglishPosterPaths(items, resolved, { strict: true })[0].posterPath,
    '/english.jpg',
  );
});

test('Profile title lists never fall back to a persisted Spanish poster after a settled empty decision', () => {
  const items = [{
    tmdbId: 453,
    mediaType: 'movie',
    posterPath: '/spanish-persisted.jpg',
  }];
  const resolved = new Map([
    [titleKey('movie', 453), null],
  ]);

  assert.equal(
    applyResolvedEnglishPosterPaths(items, resolved, { strict: true })[0].posterPath,
    null,
  );
});

test('Profile overview emits final English posters for favorites and recent activity in its first payload', () => {
  const overview = {
    favoriteMovies: [{ tmdbId: 1, mediaType: 'movie', posterPath: '/pelicula-es.jpg' }],
    favoriteSeries: [{ tmdbId: 2, mediaType: 'tv', posterPath: '/serie-es.jpg' }],
    recentWatched: [{ tmdbId: 3, mediaType: 'movie', posterPath: '/reciente-es.jpg' }],
  };
  const resolved = new Map([
    [titleKey('movie', 1), '/movie-en.jpg'],
    [titleKey('tv', 2), '/show-en.jpg'],
    [titleKey('movie', 3), '/recent-en.jpg'],
  ]);

  const result = applyEnglishPostersToProfileOverview(overview, resolved);

  assert.deepEqual(
    [
      result.favoriteMovies[0].posterPath,
      result.favoriteSeries[0].posterPath,
      result.recentWatched[0].posterPath,
    ],
    ['/movie-en.jpg', '/show-en.jpg', '/recent-en.jpg'],
  );
});

test('canFollow rejects self-follow and missing ids', () => {
  assert.equal(canFollow('a', 'b'), true);
  assert.equal(canFollow('a', 'a'), false);
  assert.equal(canFollow(null, 'b'), false);
  assert.equal(canFollow('a', null), false);
});

test('buildRatingHistogram counts only real 1-10 ratings, ignoring the rest', () => {
  const h = buildRatingHistogram([1, 1.4, 8.5, 10, 9.6, 'x', null, 0, 11]);
  assert.equal(h.length, 10);
  // 1 y 1.4 → índice 0. null(→0), 0 y 11 quedan FUERA de rango → ignorados.
  assert.equal(h[0], 2);
  // 8.5 → 9 (índice 8).
  assert.equal(h[8], 1);
  // 10 y 9.6(→10) → índice 9.
  assert.equal(h[9], 2);
  // Total contado = 5 (los 4 inválidos se descartan).
  assert.equal(h.reduce((a, b) => a + b, 0), 5);
});

test('dedupeRecentWatched keeps the most recent occurrence per title', () => {
  const rows = [
    { tmdbId: 1, mediaType: 'movie', watchedAt: '2026-07-10' },
    { tmdbId: 1, mediaType: 'movie', watchedAt: '2026-07-01' }, // duplicado (más antiguo)
    { tmdbId: 1, mediaType: 'tv', watchedAt: '2026-07-09' }, // mismo id, otro tipo → distinto
    { tmdbId: 2, mediaType: 'movie', watchedAt: '2026-07-08' },
  ];
  const out = dedupeRecentWatched(rows, 5);
  assert.deepEqual(
    out.map((r) => titleKey(r.mediaType, r.tmdbId)),
    ['movie:1', 'tv:1', 'movie:2'],
  );
});

test('dedupeRecentWatched respects the limit', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ tmdbId: i, mediaType: 'movie' }));
  assert.equal(dedupeRecentWatched(rows, 3).length, 3);
});

test('collapseGroupedWatchActivity shows a completed series as one event', () => {
  const out = collapseGroupedWatchActivity([
    { id: 'ep-1', tmdbId: 10, mediaType: 'tv', season: 1, episode: 1, activityGroup: 'show-complete:10:run' },
    { id: 'ep-2', tmdbId: 10, mediaType: 'tv', season: 1, episode: 2, activityGroup: 'show-complete:10:run' },
    { id: 'ep-3', tmdbId: 11, mediaType: 'tv', season: 1, episode: 1, activityGroup: null },
  ]);

  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'ep-3');
  assert.equal(out[1].tmdbId, 10);
  assert.equal(out[1].season, null);
  assert.equal(out[1].episode, null);
  assert.equal(out[1].completedShow, true);
});

test('normalizeProfileFavorites caps at 5, dedupes, and assigns positions', () => {
  const input = [
    { tmdbId: 1, mediaType: 'movie', title: 'A', posterPath: '/a.jpg' },
    { tmdbId: 1, mediaType: 'movie', title: 'A dup' }, // duplicado
    { tmdbId: 2, mediaType: 'tv', title: 'B', posterPath: 'http://evil' }, // poster inválido → null
    { tmdbId: -3, mediaType: 'movie' }, // id inválido → descartado
    { tmdbId: 4, mediaType: 'anime' }, // tipo inválido → descartado
    { tmdbId: 5, mediaType: 'movie' },
    { tmdbId: 6, mediaType: 'movie' },
    { tmdbId: 7, mediaType: 'movie' },
    { tmdbId: 8, mediaType: 'movie' }, // se recorta (>5)
  ];
  const out = normalizeProfileFavorites(input);
  assert.equal(out.length, PROFILE_FAVORITES_MAX);
  assert.deepEqual(
    out.map((f) => titleKey(f.mediaType, f.tmdbId)),
    ['movie:1', 'tv:2', 'movie:5', 'movie:6', 'movie:7'],
  );
  assert.deepEqual(out.map((f) => f.position), [0, 1, 2, 3, 4]);
  assert.equal(out[1].posterPath, null); // 'http://evil' rechazado
  assert.equal(out[0].posterPath, '/a.jpg');
});

test('normalizeProfileFavorites tolerates non-array input', () => {
  assert.deepEqual(normalizeProfileFavorites(null), []);
  assert.deepEqual(normalizeProfileFavorites(undefined), []);
  assert.deepEqual(normalizeProfileFavorites('nope'), []);
});

test('normalizeProfileFavorites keeps five entries for each requested media type', () => {
  const input = Array.from({ length: 6 }, (_, index) => ({
    tmdbId: index + 1,
    mediaType: 'movie',
  })).concat(Array.from({ length: 6 }, (_, index) => ({
    tmdbId: index + 101,
    mediaType: 'tv',
  })));

  const movies = normalizeProfileFavorites(input, PROFILE_FAVORITES_MAX, 'movie');
  const series = normalizeProfileFavorites(input, PROFILE_FAVORITES_MAX, 'tv');
  assert.equal(movies.length, PROFILE_FAVORITES_MAX);
  assert.equal(series.length, PROFILE_FAVORITES_MAX);
  assert.ok(movies.every((item) => item.mediaType === 'movie'));
  assert.ok(series.every((item) => item.mediaType === 'tv'));
});

test('countCompletedShows only counts series with every aired episode watched', () => {
  const metadata = new Map([
    ['tmdb:tv:1', { seasons: [{ season_number: 1, episode_count: 2 }] }],
    ['tmdb:tv:2', { seasons: [{ season_number: 1, episode_count: 2 }] }],
  ]);
  const rows = [
    { tmdbId: 1, season: 1, episode: 1 },
    { tmdbId: 1, season: 1, episode: 2 },
    { tmdbId: 1, season: 1, episode: 2 }, // rewatch, no duplica la serie
    { tmdbId: 2, season: 1, episode: 1 }, // falta el segundo episodio
  ];
  assert.equal(countCompletedShows(rows, metadata), 1);
});

test('pageParams clamps limit and offset to safe bounds', () => {
  assert.deepEqual(pageParams({}), { limit: 30, offset: 0 });
  assert.deepEqual(pageParams({ limit: 10, offset: 20 }), { limit: 10, offset: 20 });
  assert.deepEqual(pageParams({ limit: 999 }), { limit: 60, offset: 0 }); // tope 60
  assert.deepEqual(pageParams({ limit: -5, offset: -3 }), { limit: 1, offset: 0 }); // se acota al mínimo
  assert.deepEqual(pageParams({ limit: 0 }), { limit: 30, offset: 0 }); // 0 → por defecto
  assert.deepEqual(pageParams({ limit: '15', offset: '5' }), { limit: 15, offset: 5 });
});

test('packPage detects hasMore via the limit+1 sentinel and trims it', () => {
  // Se pidió limit+1 (4) y llegaron 4 → hay más; se recorta a 3.
  const withMore = packPage([1, 2, 3, 4], 3, 0);
  assert.deepEqual(withMore.items, [1, 2, 3]);
  assert.equal(withMore.hasMore, true);
  assert.equal(withMore.offset, 3);

  // Llegaron 2 (< limit) → no hay más.
  const noMore = packPage([1, 2], 3, 10);
  assert.deepEqual(noMore.items, [1, 2]);
  assert.equal(noMore.hasMore, false);
  assert.equal(noMore.offset, 12);
});

// ─────────────────────────────────────────────
// Títulos en español (localización de la actividad)
// ─────────────────────────────────────────────
// Los imports de Trakt/Netflix guardaron títulos en INGLÉS en algunas tablas del
// usuario, y resolveTitleMetadata se queda con el de la primera tabla que lo
// tenga: por eso una serie podía salir como "House of the Dragon" en la actividad
// aunque el caché de TMDb tuviera "La casa del dragón". El título que se MUESTRA
// se normaliza con el de TMDb en es-ES, que es la fuente autorizada.
const META_ES = new Map([
  ['tv:94997', { name: 'La casa del dragón', original_name: 'House of the Dragon' }],
  ['tv:1399', { name: 'Juego de tronos', original_name: 'Game of Thrones' }],
  ['movie:121', { title: 'El señor de los anillos: Las dos torres', original_title: 'The Lord of the Rings: The Two Towers' }],
]);

test('el título en inglés guardado se sustituye por el español de TMDb', () => {
  const items = [{ tmdbId: 94997, mediaType: 'tv', title: 'House of the Dragon' }];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].title, 'La casa del dragón');
});

test('una película usa `title` y una serie `name` del metadato', () => {
  const items = [
    { tmdbId: 121, mediaType: 'movie', title: 'The Lord of the Rings: The Two Towers' },
    { tmdbId: 1399, mediaType: 'tv', title: 'Game of Thrones' },
  ];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].title, 'El señor de los anillos: Las dos torres');
  assert.equal(items[1].title, 'Juego de tronos');
});

test('un título que ya estaba en español no cambia', () => {
  const items = [{ tmdbId: 94997, mediaType: 'tv', title: 'La casa del dragón' }];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].title, 'La casa del dragón');
});

test('sin metadato se conserva el título guardado en vez de vaciarlo', () => {
  const items = [{ tmdbId: 555, mediaType: 'movie', title: 'Algo Importado' }];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].title, 'Algo Importado');
});

test('un metadato sin título localizado no borra el que había', () => {
  const items = [{ tmdbId: 7, mediaType: 'tv', title: 'Serie Importada' }];
  applySpanishTitles(items, new Map([['tv:7', { name: '', original_name: 'Imported Show' }]]));
  assert.equal(items[0].title, 'Serie Importada');
});

test('un item sin título lo recibe del metadato', () => {
  const items = [{ tmdbId: 1399, mediaType: 'tv' }];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].title, 'Juego de tronos');
});

test('los eventos sin título de catálogo (listas) se dejan intactos', () => {
  const items = [{ type: 'list', name: 'Mi maratón', title: undefined }];
  applySpanishTitles(items, META_ES);
  assert.equal(items[0].name, 'Mi maratón');
  assert.equal(items[0].title, undefined);
});

test('applySpanishTitles tolera entradas vacías o inválidas', () => {
  assert.doesNotThrow(() => applySpanishTitles(undefined, META_ES));
  assert.doesNotThrow(() => applySpanishTitles([], undefined));
  assert.doesNotThrow(() => applySpanishTitles([null, {}], META_ES));
});

test('applySpanishTitles devuelve los mismos items para poder encadenar', () => {
  const items = [{ tmdbId: 1399, mediaType: 'tv', title: 'Game of Thrones' }];
  assert.equal(applySpanishTitles(items, META_ES), items);
});

test('las acciones de lista llevan sus primeros títulos para la portada', () => {
  const items = [
    { id: 'list:u1', type: 'list' },
    { id: 'like-list:9', type: 'like_list', listId: 'c1' },
    { id: 'watched:1', type: 'watched', tmdbId: 1, mediaType: 'movie' },
  ];
  assert.deepEqual(activityListRef(items[0]), { source: 'user', id: 'u1' });
  assert.deepEqual(activityListRef(items[1]), { source: 'community', id: 'c1' });
  assert.equal(activityListRef(items[2]), null);
  applyListPreviewItems(items, {
    user: [
      { listId: 'u1', tmdbId: 10, mediaType: 'movie', posterPath: '/a.jpg' },
      { listId: 'u1', tmdbId: 11, mediaType: 'tv', posterPath: null },
      { listId: 'u1', tmdbId: 12, mediaType: 'movie', posterPath: '/c.jpg' },
    ],
    community: [{ listId: 'c1', tmdbId: 20, mediaType: 'movie', posterPath: '/d.jpg' }],
  }, 2);
  assert.deepEqual(items[0].previewItems, [
    { tmdbId: 10, mediaType: 'movie', posterPath: '/a.jpg' },
    { tmdbId: 11, mediaType: 'tv', posterPath: null },
  ]);
  assert.deepEqual(items[1].previewItems, [{ tmdbId: 20, mediaType: 'movie', posterPath: '/d.jpg' }]);
  assert.equal(items[2].previewItems, undefined);
});

test('datos de las tarjetas de sección: nota media a un decimal y ceros sin datos', () => {
  assert.deepEqual(
    mapSectionHighlights({ reviewLikes: 12, favoritesAverage: '8.4666', watchlistThisMonth: 3, activityThisMonth: 9, ratingsAverage: 7 }),
    { reviewLikes: 12, favoritesAverage: 8.5, watchlistThisMonth: 3, activityThisMonth: 9, ratingsAverage: 7 },
  );
  assert.deepEqual(
    mapSectionHighlights({ reviewLikes: null, favoritesAverage: null }),
    { reviewLikes: 0, favoritesAverage: null, watchlistThisMonth: 0, activityThisMonth: 0, ratingsAverage: null },
  );
});

// `tmdb_cache` guarda la ficha entera (créditos, vídeos…): para el historial del
// Perfil eran 48 MB leídos y parseados solo para contar géneros.
test('los géneros del Perfil se leen sin traer la ficha entera de la caché', async () => {
  let fields;
  const genres = [{ id: 18, name: 'Drama' }];
  const db = {
    select: (selected) => {
      fields = selected;
      return queryRows([{ cacheKey: 'tmdb:tv:1', genres }, { cacheKey: 'tmdb:movie:2', genres: null }]);
    },
  };
  const map = await getGenresByCacheKey(db, ['tmdb:tv:1', 'tmdb:movie:2']);
  assert.ok(!Object.values(fields).includes(tmdbCache.data));
  assert.deepEqual(map.get('tmdb:tv:1'), { genres });
  // La fila existe aunque no tenga géneros: no se busca en otra clave.
  assert.deepEqual(map.get('tmdb:movie:2'), { genres: null });
  assert.equal((await getGenresByCacheKey(null, [])).size, 0);
});

// Portadas del Perfil: caché en `rows`; TMDb responde cuando se abre `release`.
function posterScenario(t, {
  tmdbId, data, expiresAt, ok = true, posters = [{ iso_639_1: 'en', file_path: '/nueva.jpg' }],
}) {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.TMDB_API_KEY;
  process.env.TMDB_API_KEY = 'test';
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const calls = [];
  const writes = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    await gate;
    return {
      ok,
      json: async () => (String(url).includes('/images')
        ? { posters }
        : { original_language: 'en' }),
    };
  };
  t.after(() => {
    release();
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.TMDB_API_KEY;
    else process.env.TMDB_API_KEY = originalKey;
  });
  const db = {
    select: () => queryRows([{
      cacheKey: profileEnglishPosterCacheKey('movie', tmdbId), data, expiresAt,
    }]),
    insert: () => ({
      values: (row) => ({ onConflictDoUpdate: async () => { writes.push(row); } }),
    }),
  };
  return { db, calls, writes, release, items: [{ mediaType: 'movie', tmdbId }] };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const pending = Symbol('pendiente');
const orPending = (promise) => Promise.race([promise, settle().then(() => pending)]);
const YESTERDAY = new Date(Date.now() - 24 * 60 * 60 * 1000);

test('una portada caducada se sirve sin esperar a TMDb y se renueva en segundo plano', async (t) => {
  const s = posterScenario(t, { tmdbId: 910001, data: { posterPath: '/vieja.jpg' }, expiresAt: YESTERDAY });
  const first = await orPending(resolveEnglishPosterPaths(s.db, s.items));
  assert.notEqual(first, pending, 'no debe esperar a TMDb');
  assert.equal(first.get('movie:910001'), '/vieja.jpg');

  // Otra carga mientras se renueva no repite la petición.
  await resolveEnglishPosterPaths(s.db, s.items);
  assert.equal(s.calls.length, 2);

  s.release();
  await settle();
  assert.equal(s.writes[0]?.data.posterPath, '/nueva.jpg');
  // La respuesta ya entregada no cambia; la siguiente trae la nueva.
  assert.equal(first.get('movie:910001'), '/vieja.jpg');
  assert.equal((await resolveEnglishPosterPaths(s.db, s.items)).get('movie:910001'), '/nueva.jpg');
});

test('una portada caducada que era nula sí espera a TMDb', async (t) => {
  const s = posterScenario(t, { tmdbId: 910002, data: { posterPath: null }, expiresAt: YESTERDAY });
  const request = resolveEnglishPosterPaths(s.db, s.items);
  assert.equal(await orPending(request), pending);
  s.release();
  assert.equal((await request).get('movie:910002'), '/nueva.jpg');
});

test('si TMDb falla al renovar, la portada caducada se sigue sirviendo', async (t) => {
  const s = posterScenario(t, { tmdbId: 910003, data: { posterPath: '/vieja.jpg' }, expiresAt: YESTERDAY, ok: false });
  s.release();
  await resolveEnglishPosterPaths(s.db, s.items);
  await settle();
  assert.equal(s.writes.length, 0);
  assert.equal((await resolveEnglishPosterPaths(s.db, s.items)).get('movie:910003'), '/vieja.jpg');
});

const TOMORROW = new Date(Date.now() + 24 * 60 * 60 * 1000);
const BOTH_LANGUAGES = [
  { iso_639_1: 'en', file_path: '/en.jpg' },
  { iso_639_1: 'es', file_path: '/es.jpg' },
];

test('cambiar el idioma de las portadas no repite peticiones a TMDb', async (t) => {
  const s = posterScenario(t, {
    tmdbId: 910010, data: { posterPath: null }, expiresAt: YESTERDAY, posters: BOTH_LANGUAGES,
  });
  s.release();
  const posterIn = async (artLanguage) =>
    (await resolveEnglishPosterPaths(s.db, s.items, { artLanguage })).get('movie:910010');
  assert.equal(await posterIn('es'), '/es.jpg');
  assert.equal(await posterIn('en'), '/en.jpg');
  assert.equal(await posterIn('es'), '/es.jpg');
  assert.equal(await posterIn(null), '/en.jpg');
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.writes[0].data, { posterPath: '/en.jpg', byLanguage: { es: '/es.jpg', en: '/en.jpg' } });
});

test('una portada guardada antes de elegir idioma se renueva solo si se pide un idioma', async (t) => {
  const s = posterScenario(t, {
    tmdbId: 910011, data: { posterPath: '/vieja.jpg' }, expiresAt: TOMORROW, posters: BOTH_LANGUAGES,
  });
  s.release();
  assert.equal((await resolveEnglishPosterPaths(s.db, s.items)).get('movie:910011'), '/vieja.jpg');
  assert.equal(s.calls.length, 0);
  assert.equal((await resolveEnglishPosterPaths(s.db, s.items, { artLanguage: 'es' })).get('movie:910011'), '/es.jpg');
});

test('si TMDb tarda, la portada guardada se sirve aunque sea de otro idioma', async (t) => {
  const s = posterScenario(t, {
    tmdbId: 910012, data: { posterPath: '/vieja.jpg' }, expiresAt: TOMORROW, posters: BOTH_LANGUAGES,
  });
  const resolved = await resolveEnglishPosterPaths(s.db, s.items, { artLanguage: 'es', maxWaitMs: 10 });
  assert.equal(resolved.get('movie:910012'), '/vieja.jpg');
});

test('varias lecturas a la vez comparten el tope de peticiones y no repiten títulos', async (t) => {
  const s = posterScenario(t, { tmdbId: 910020, data: { posterPath: null }, expiresAt: YESTERDAY });
  const items = Array.from({ length: 30 }, (_, i) => ({ mediaType: 'movie', tmdbId: 910020 + i }));
  const reads = [1, 2, 3].map(() => resolveEnglishPosterPaths(s.db, items));
  await settle();
  assert.equal(s.calls.length, 16, '8 títulos a la vez, 2 peticiones por título');
  s.release();
  await Promise.all(reads);
  assert.equal(s.calls.length, 60);
});

test('las reseñas llevan la portada del idioma elegido; sin idioma, la de siempre', async (t) => {
  const s = posterScenario(t, { tmdbId: 910060, posters: BOTH_LANGUAGES });
  s.release();
  const posterIn = async (artLanguage) => {
    const db = {
      ...reviewQueryDb([{
        id: 'review-3', tmdbId: 910060, mediaType: 'movie', body: 'Bien.', spoiler: false, likes: 0,
        createdAt: new Date('2026-10-16T00:00:00.000Z'),
      }]),
      insert: s.db.insert,
    };
    const page = await getUserReviews(db, 'reviewer-1', {
      artLanguage,
      hydrateMissing: async (_db, _userId, items) => { items[0].posterPath = '/guardada.jpg'; },
      loadTitleMetadata: async () => new Map(),
    });
    return page.items[0].posterPath;
  };
  assert.equal(await posterIn(null), '/guardada.jpg');
  assert.equal(s.calls.length, 0);
  assert.equal(await posterIn('es'), '/es.jpg');
});
