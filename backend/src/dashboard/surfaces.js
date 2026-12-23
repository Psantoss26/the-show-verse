// backend/src/dashboard/surfaces.js

/**
 * Surface row definitions for the dashboard.
 *
 * rowDef = {
 *   key: string,
 *   title: string,
 *   mediaType: 'movie' | 'tv' | 'mixed',
 *   source:
 *     | { kind: 'pool', poolKey: string }
 *     | { kind: 'genreRotating', count: number }
 *     | { kind: 'decadeRotating', count: number }
 * }
 */

export const SURFACES = {
  home: {
    mediaTypes: ['movie', 'tv'],
    // Filas principales: van justo tras «Recomendaciones de hoy para ti», antes
    // de cualquier «Porque te gustó…» (ver orderSurfaceRows).
    leadRowKeys: ['trending', 'popular', 'top_rated', 'anticipated', 'acclaimed'],
    genericRows: [
      {
        key: 'trending',
        title: 'Tendencias ahora mismo',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'trending' },
      },
      {
        key: 'popular',
        title: 'Populares para descubrir',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'popular' },
      },
      {
        key: 'top_rated',
        title: 'Mejor valoradas',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'top_rated' },
      },
      {
        // Próximas películas y series ordenadas por listas públicas de Trakt;
        // popularidad TMDb como respaldo. Sin cuota fija entre los formatos.
        key: 'anticipated',
        title: 'Más esperadas',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'anticipated' },
      },
      {
        key: 'acclaimed',
        title: 'Aclamadas que merecen la pena',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'acclaimed' },
      },
      {
        key: 'action_adventure',
        title: 'Acción y aventura con ritmo',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'curated:action_adventure' },
      },
      {
        key: 'nostalgia_millennial',
        title: 'Favoritos de 1995 a 2012',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'curated:nostalgia_millennial' },
      },
      {
        key: 'hidden_gems',
        title: 'Joyas para descubrir',
        mediaType: 'mixed',
        source: { kind: 'pool', poolKey: 'hidden_gems' },
      },
      {
        key: 'genre_rotating',
        title: 'Imprescindibles por género',
        mediaType: 'mixed',
        source: { kind: 'genreRotating', count: 3 },
      },
      {
        key: 'decade_rotating',
        title: 'Imprescindibles de cada década',
        mediaType: 'mixed',
        source: { kind: 'decadeRotating', count: 5 },
      },
    ],
  },

  movies: {
    mediaTypes: ['movie'],
    leadRowKeys: ['trending', 'new_releases', 'region_top', 'popular', 'top_rated', 'acclaimed'],
    genericRows: [
      {
        key: 'trending',
        title: 'Tendencias ahora mismo',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'trending' },
      },
      {
        key: 'region_top',
        title: 'Populares en streaming en España',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'region_top' },
      },
      {
        key: 'popular',
        title: 'Películas populares',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'popular' },
      },
      {
        key: 'acclaimed',
        title: 'Películas con grandes valoraciones',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'acclaimed' },
      },
      {
        key: 'drama',
        title: 'Dramas que enganchan',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'curated:drama' },
      },
      {
        key: 'action_adventure',
        title: 'Acción y aventura sin pausa',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'curated:action_adventure' },
      },
      {
        key: 'top_rated',
        title: 'Las más valoradas',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'top_rated' },
      },
      {
        key: 'blockbusters',
        title: 'Grandes éxitos de siempre',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'blockbusters' },
      },
      {
        key: 'new_releases',
        title: 'Estrenos y próximos lanzamientos',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'new_releases' },
      },
      {
        key: 'hidden_gems',
        title: 'Películas que quizá se te escaparon',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'hidden_gems' },
      },
      {
        key: 'nostalgia_millennial',
        title: 'Una dosis de nostalgia',
        mediaType: 'movie',
        source: { kind: 'pool', poolKey: 'curated:nostalgia_millennial' },
      },
      {
        key: 'genre_rotating',
        title: 'Por género',
        mediaType: 'movie',
        source: { kind: 'genreRotating', count: 4 },
      },
      {
        key: 'decade_rotating',
        title: 'Por décadas',
        mediaType: 'movie',
        source: { kind: 'decadeRotating', count: 5 },
      },
    ],
  },

  series: {
    mediaTypes: ['tv'],
    leadRowKeys: ['trending', 'new_releases', 'region_top', 'popular', 'top_rated', 'acclaimed'],
    genericRows: [
      {
        key: 'trending',
        title: 'Tendencias ahora mismo',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'trending' },
      },
      {
        key: 'region_top',
        title: 'Populares en streaming en España',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'region_top' },
      },
      {
        key: 'popular',
        title: 'Series populares',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'popular' },
      },
      {
        key: 'acclaimed',
        title: 'Series aclamadas para descubrir',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'acclaimed' },
      },
      {
        key: 'action_adventure',
        title: 'Series de acción y aventura',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'curated:action_adventure' },
      },
      {
        key: 'drama',
        title: 'Dramas seriados que enganchan',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'curated:drama' },
      },
      {
        key: 'top_rated',
        title: 'Las más valoradas',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'top_rated' },
      },
      {
        key: 'blockbusters',
        title: 'Fenómenos que todo el mundo comenta',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'blockbusters' },
      },
      {
        key: 'new_releases',
        title: 'Estrenos y próximos lanzamientos',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'new_releases' },
      },
      {
        key: 'hidden_gems',
        title: 'Series que quizá se te escaparon',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'hidden_gems' },
      },
      {
        key: 'nostalgia_millennial',
        title: 'Series para una dosis de nostalgia',
        mediaType: 'tv',
        source: { kind: 'pool', poolKey: 'curated:nostalgia_millennial' },
      },
      {
        key: 'genre_rotating',
        title: 'Por género',
        mediaType: 'tv',
        source: { kind: 'genreRotating', count: 4 },
      },
      {
        key: 'decade_rotating',
        title: 'Por décadas',
        mediaType: 'tv',
        source: { kind: 'decadeRotating', count: 5 },
      },
    ],
  },
};

// Proporción máxima de títulos ya vistos en filas personalizadas.
const FOR_YOU_SEEN_LIMIT = 0.2;   // Recomendaciones generales: algunos vistos, sin dominar
const BECAUSE_SEEN_LIMIT = 0.1;  // "Porque te gustó…": vistos solo como excepción

// Tamaño de pool de cada fila personalizada. Es mayor que `perRow` (32) para que
// la rotación con semilla por superficie produzca subconjuntos distintos entre
// Inicio/Películas/Series (variedad) sin salir de las mejores recomendaciones.
const FOR_YOU_POOL = 160;
const BECAUSE_POOL = 96;

// Intercala dos listas conservando el orden de cada una (para mezclar pelis y
// series en Inicio sin que un tipo domine por puntuación).
function interleaveByScore(a, b) {
  const out = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

/**
 * Build personalized row defs from recommendation items.
 *
 * @param {{ movie: recItem[], tv: recItem[] }} recsByType
 * @param {{ mediaTypes: ('movie'|'tv')[], genericRows: any[] }} surface
 * @returns {Array<{ key, title, reason?, mediaType, items, rotate, seenRatioLimit }>}
 *
 * recItem = { ...card, score, reasons: Array<{ type:'because'|'by_person'|'based_on_genres', seedTmdbId?, seedTitle?, personId?, name?, role? }> }
 */
export function personalizedRowDefs(recsByType, surface) {
  // 1. Merge all recItems across the surface's mediaTypes, sorted by score desc
  const all = surface.mediaTypes
    .flatMap((mt) => recsByType[mt] ?? [])
    .sort((a, b) => b.score - a.score);

  if (all.length === 0) return [];

  const isHome = surface.mediaTypes.length > 1;
  const primaryMediaType = isHome ? 'mixed' : surface.mediaTypes[0];

  const rows = [];

  // 2. Recomendaciones diarias — en Inicio mezcla pelis y series; pool amplio
  //    + rotación por superficie para no repetir el mismo set entre dashboards.
  let forYouPool;
  if (isHome) {
    const mv = all.filter((i) => i.mediaType === 'movie');
    const tv = all.filter((i) => i.mediaType === 'tv');
    forYouPool = interleaveByScore(mv, tv);
  } else {
    forYouPool = all;
  }
  rows.push({
    key: 'for_you',
    title: 'Recomendaciones de hoy para ti',
    reason: undefined,
    mediaType: primaryMediaType,
    items: forYouPool.slice(0, FOR_YOU_POOL),
    rotate: true,
    seenRatioLimit: FOR_YOU_SEEN_LIMIT,
  });

  // 3. Títulos de directores, creadores o actores que el perfil da por buenos.
  //    Van juntos: casi nadie tiene doce títulos conocidos sin ver.
  const personItems = [];
  const people = new Map(); // personId → { name, strength }
  for (const item of all) {
    const reason = item.reasons?.find((r) => r.type === 'by_person' && r.name);
    if (!reason) continue;
    personItems.push(item);
    const person = people.get(reason.personId) ?? { name: reason.name, strength: 0 };
    person.strength += item.score;
    people.set(reason.personId, person);
  }
  if (personItems.length >= 12) {
    const ranked = [...people.values()].sort((a, b) => b.strength - a.strength);
    const names = ranked.slice(0, 2).map((person) => person.name).join(', ');
    rows.push({
      key: 'by_person',
      title: `Nombres que te gustan: ${names}${ranked.length > 2 ? ' y más' : ''}`,
      reason: undefined,
      mediaType: primaryMediaType,
      items: personItems.slice(0, BECAUSE_POOL),
      rotate: true,
      seenRatioLimit: BECAUSE_SEEN_LIMIT,
    });
  }

  // 4. "Porque te gustó {seedTitle}" (máx 3). Las razones 'because' solo provienen
  //    de semillas que el usuario disfrutó (rating ≥ 8 o favorito; ver score.js),
  //    así que estas filas reflejan gustos reales, no visionados casuales.
  const becauseGroups = new Map();
  for (const item of all) {
    for (const reason of item.reasons || []) {
      if (reason.type !== 'because' || !reason.seedTitle) continue;
      const type = reason.seedMediaType || item.mediaType;
      const key = `${type}_${reason.seedTmdbId}`;
      if (!becauseGroups.has(key)) becauseGroups.set(key, { seedTitle: reason.seedTitle, items: [], strength: 0 });
      const group = becauseGroups.get(key);
      group.items.push({ ...item, score: reason.strength ?? item.score });
      group.strength += reason.strength ?? item.score;
    }
  }
  const topBecauseGroups = [...becauseGroups.entries()]
    .filter(([, group]) => group.items.length >= 12)
    .sort(([, a], [, b]) => b.strength - a.strength)
    .slice(0, 3);
  for (const [seedKey, { seedTitle, items }] of topBecauseGroups) {
    rows.push({
      key: `because_${seedKey}`,
      title: `Porque te gustó ${seedTitle}`,
      reason: 'Porque te gustó',
      mediaType: primaryMediaType,
      items: items.sort((a, b) => b.score - a.score).slice(0, BECAUSE_POOL),
      rotate: true,
      seenRatioLimit: BECAUSE_SEEN_LIMIT,
    });
  }

  // 5. Afinidad de género — relleno personalizado para ampliar variedad
  const genreFillItems = all.filter((item) =>
    item.reasons?.some((r) => r.type === 'based_on_genres'),
  );

  if (genreFillItems.length >= 15) {
    rows.push({
      key: 'genre_fill',
      title: 'Más de tus géneros favoritos',
      reason: undefined,
      mediaType: primaryMediaType,
      items: genreFillItems.slice(0, FOR_YOU_POOL),
      rotate: true,
      seenRatioLimit: FOR_YOU_SEEN_LIMIT,
    });
  }

  return rows;
}

// Filas normales entre dos filas personalizadas secundarias.
const SECONDARY_ROW_SPACING = 2;

/**
 * Orden final de las filas de una superficie: «Recomendaciones de hoy para ti»,
 * después las filas principales (`leadRowKeys`, en ese orden) y el resto de
 * genéricas con las personalizadas secundarias intercaladas, una cada
 * SECONDARY_ROW_SPACING filas como mucho («Más de tus géneros favoritos» primero y luego
 * los «Porque te gustó…»), para que no vayan todas seguidas ni por delante de
 * las filas importantes. Las que sobren cierran la lista.
 */
export function orderSurfaceRows(personalSpecs, genericSpecs, surface) {
  const leadKeys = surface.leadRowKeys ?? [];
  const forYou = personalSpecs.filter((row) => row.key === 'for_you');
  const secondary = [
    ...personalSpecs.filter((row) => row.key === 'genre_fill'),
    ...personalSpecs.filter((row) => row.key !== 'for_you' && row.key !== 'genre_fill'),
  ];
  const lead = genericSpecs
    .filter((row) => leadKeys.includes(row.key))
    .sort((a, b) => leadKeys.indexOf(a.key) - leadKeys.indexOf(b.key));
  const rest = genericSpecs.filter((row) => !leadKeys.includes(row.key));

  // Con pocas filas normales el hueco se reduce (hasta alternar 1 a 1) para
  // que las secundarias no acaben amontonadas al final.
  const spacing = Math.max(1, Math.min(
    SECONDARY_ROW_SPACING,
    Math.floor(rest.length / Math.max(1, secondary.length)),
  ));
  const out = [...forYou, ...lead];
  let nextSecondary = 0;
  rest.forEach((row, index) => {
    out.push(row);
    if ((index + 1) % spacing === 0 && nextSecondary < secondary.length) {
      out.push(secondary[nextSecondary++]);
    }
  });
  out.push(...secondary.slice(nextSecondary));
  return out;
}
