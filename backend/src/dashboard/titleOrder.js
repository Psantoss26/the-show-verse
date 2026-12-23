// backend/src/dashboard/titleOrder.js
// Orden personal de una lista de títulos ya elegida (las recomendaciones de una
// ficha). No añade ni quita títulos: la lista pública es la misma para todos.

import { db } from '../db/client.js';
import { loadLibrary, libraryBasisHash } from './library.js';
import { rejectedIds, tasteBasis } from './personalCandidates.js';
import { buildSignals, buildTasteProfile, tasteMatch, titleKey } from './taste.js';
import { resolveTitleTraits } from './titleTraits.js';

// Frente a la posición original, que va de 1 a 0. Medido con pares de títulos
// puntuados: por debajo de 1 el gusto apenas cambia el orden.
const TASTE_WEIGHT = 2;
const MIN_TITLES = 10; // con menos títulos con datos, el perfil no es fiable
const MIN_COVERAGE = 0.8; // parte del perfil que ya debe estar en caché

/** Mezcla la posición original con el encaje; lo rechazado, al final. */
export function orderRelatedTitles(keys, { profile, traits, rejected = new Set() }) {
  const taste = keys.map((key) => (traits.has(key) ? tasteMatch(profile, traits.get(key)).score : null));
  const known = taste.filter((score) => score != null);
  // De un título sin datos no se sabe nada: ni sube ni baja.
  const neutral = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
  return keys
    .map((key, i) => ({
      key, i, rejected: rejected.has(key),
      score: 1 - i / keys.length + TASTE_WEIGHT * (taste[i] ?? neutral),
    }))
    .sort((a, b) => a.rejected - b.rejected || b.score - a.score || a.i - b.i)
    .map(({ key }) => key);
}

/** Las fuentes se inyectan para poder probarlo sin base de datos ni red. */
export function createTitleOrderer(sources) {
  const warming = new Set();

  // Un perfil sin calentar son cientos de peticiones a TMDb: se preparan detrás
  // y la ficha se queda con el orden público hasta la próxima visita.
  function warm(id, keys) {
    if (warming.has(id)) return;
    warming.add(id);
    sources.resolveTraits(keys)
      .catch((err) => console.error('[titleOrder] warm error:', err))
      .finally(() => warming.delete(id));
  }

  /** Claves ordenadas para el usuario, o null si aún no hay orden personal. */
  return async function orderTitles(userId, mediaType, keys) {
    const lib = await sources.loadLibrary(userId);
    const basis = tasteBasis(buildSignals(lib), mediaType);
    if (basis.length < MIN_TITLES) return null;
    const basisKeys = basis.map(titleKey);
    const basisTraits = await sources.resolveTraits(basisKeys, { cachedOnly: true });
    if (basisTraits.size < basis.length * MIN_COVERAGE) {
      warm(`${userId}:${mediaType}:${libraryBasisHash(lib)}`, basisKeys);
      return null;
    }
    return orderRelatedTitles(keys, {
      profile: buildTasteProfile(basis, basisTraits),
      traits: await sources.resolveTraits(keys),
      rejected: rejectedIds(lib),
    });
  };
}

export const orderTitles = createTitleOrderer({
  loadLibrary,
  resolveTraits: (keys, options) => resolveTitleTraits(keys, { db, ...options }),
});
