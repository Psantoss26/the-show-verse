import { tr } from "../language/activeLanguage.js";
import { artworkEntryForLanguage } from "../language/artworkLanguage.js";

// Portada elegida por el usuario para una TEMPORADA («Editar portada»).
//
// Mismo mecanismo que las colecciones (lib/lists/collectionCustomization) y
// las portadas de DetailsClient: `uiSettings.artworkOverrides["season:<id>"]`,
// guardado con `saveArtworkOverrides` y reflejado al instante con
// `cacheArtworkOverrides`. El id es el de la temporada en TMDb (`season.id`),
// único entre todas las series, así que no choca con el de ninguna serie.
// Solo se elige el póster (`poster`). Cada elección es además un voto: la más
// votada es la portada por defecto para todos (lib/details/communitySeasonPosters).
const TMDB_PATH = /^\/[\w.-]+$/;

export const SEASON_ARTWORK_TYPE = 'season';
export const seasonArtworkKey = (id) => `${SEASON_ARTWORK_TYPE}:${Number(id)}`;

/** El póster elegido para la temporada, o `null` si no hay (o no es válido). */
export function readSeasonCustomPoster(preferences, seasonId) {
  if (seasonId == null) return null;
  const entry = preferences?.uiSettings?.artworkOverrides?.[seasonArtworkKey(seasonId)];
  const { poster } = artworkEntryForLanguage(SEASON_ARTWORK_TYPE, entry);
  return typeof poster === 'string' && TMDB_PATH.test(poster) ? poster : null;
}

// Cambio respecto a la elección propia guardada (`null` = ninguna). Como en
// «Portadas y fondos» de la ficha, cada elección se guarda tal cual y cuenta
// como voto (también si es la automática); `null` (Restaurar) la borra y
// retira el voto.
export function buildSeasonCoverChanges(currentOwnPoster, nextOwnPoster) {
  const value = nextOwnPoster || null;
  if (value && !TMDB_PATH.test(value)) throw new Error(tr("Selecciona una imagen válida de TMDb."));
  if (value === (currentOwnPoster || null)) return [];
  return [{ kind: 'poster', filePath: value }];
}
