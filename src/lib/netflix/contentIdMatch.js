import { tvYearContradicts } from "./streamingResolve.js";

// contentIdMatch.js — Cuándo se usa el título que el backend conoce para el id de
// contenido de la plataforma (Netflix /watch/<id>…) en vez de buscar por texto.
// Ver backend/src/lib/contentIdMap.js.
//
// La corrección del propio usuario para ese id manda siempre. Lo demás (su
// resolución automática anterior o el consenso de otros usuarios) solo vale si
// el reproductor no lo contradice: otro número de episodio o de temporada, una
// película donde el mapa dice serie (o al revés), un título que el usuario ya
// vetó para este texto o una regla suya que apunta a otro título. En ese caso se
// busca por texto como siempre, y la resolución nueva rehace la fila automática.
//
// Tampoco vale una PELÍCULA cuyo año de estreno desmiente el que da la ficha
// (`year` frente a `contentYear`, el de TMDb): el mapa pudo quedarse con una
// resolución equivocada de antes («The Holiday», 2006, guardada como
// «Vacaciones», 2015) y, como el mapa se usa sin buscar, ningún arreglo de la
// búsqueda llegaba a corregirla. Al buscar de nuevo, la fila se rehace.
//
// Lo mismo con una SERIE cuyos años de emisión desmienten el de la ficha
// (`contentYear` es entonces {first, last, ongoing}): «Orgullo y prejuicio» de
// 2026 no es la miniserie de 1995 aunque el mapa la tenga guardada.
//
// Con `trustedId` el id lo dio el propio reproductor (Netflix con metadatos) y
// sus números van en la numeración de la plataforma, que no tiene por qué ser
// la de TMDb (temporadas partidas, episodios absolutos): no se comparan.

/**
 * @param {object|null} content respuesta `content` de /detections/lookup
 * @param {{ override?: {tmdbId:number, mediaType:string}|null, rejected?: Set<string>,
 *   clientSaysMovie?: boolean, seriesEvidence?: boolean, season?: number|null,
 *   episode?: number|null, trustedId?: boolean, year?: number|null,
 *   contentYear?: number|null }} evidence lo que dice el reproductor
 * @returns {object|null} el `content` aceptado, o null
 */
// ¿El año de la plataforma desmiente esta película? Solo películas (en series
// la plataforma suele dar el año de la última temporada) y con margen de un año
// (estreno en festivales, zonas horarias), igual que en streamingResolve.js.
export function movieYearContradicts(mediaType, year, targetYear) {
  const valid = (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1880 && n <= 2100 ? n : null;
  };
  const a = valid(year);
  const b = valid(targetYear);
  return mediaType === "movie" && a != null && b != null && Math.abs(a - b) > 1;
}

// ¿El año de la plataforma desmiente este título? Película: `target` es su año
// de estreno. Serie: `target` es {first, last, ongoing} (ver tvYearContradicts).
export function yearContradicts(mediaType, year, target) {
  if (mediaType === "tv") {
    return target != null && typeof target === "object" && tvYearContradicts(year, target);
  }
  return movieYearContradicts(mediaType, year, target);
}

// ¿El título empezó DESPUÉS del año de la plataforma (+1)? Película: `target` es
// su año de estreno; serie: {first, …}. Es lo único que desmiente el año «blando»
// de Prime Video, que puede ser posterior al estreno pero nunca anterior.
export function startedAfterYear(mediaType, year, target) {
  const y = Number(year);
  if (!Number.isInteger(y) || target == null) return false;
  const first = Number(mediaType === "tv" ? target?.first : target);
  return Number.isInteger(first) && first > 0 && first > y + 1;
}

// ¿La duración del vídeo desmiente este episodio? Un vídeo de largometraje (70 min
// o más) no es un episodio que en TMDb dura menos de la mitad: es una película con
// el «T1:E1» de lo siguiente encima («Mujercitas», 135 min, frente al episodio 1 de
// la serie homónima «Tales of Little Women», 25 min). El margen es amplio a propósito: los finales
// largos y los episodios dobles siguen valiendo. Sin alguno de los datos, no opina.
export function episodeRuntimeContradicts(durationSec, runtimeMinutes) {
  const minutes = Number(durationSec) / 60;
  const runtime = Number(runtimeMinutes);
  if (!(minutes >= 70) || !(runtime > 0)) return false;
  return minutes > runtime * 2.1 && minutes - runtime >= 30;
}

export function pickContentMatch(content, evidence = {}) {
  if (!content || !Number.isInteger(content.tmdbId) || !content.mediaType) return null;
  if (content.mediaType === "tv" && !(content.season > 0 && content.episode > 0)) return null;
  if (content.scope === "user" && content.source === "correction") return content;

  const { override, rejected, clientSaysMovie, seriesEvidence, season, episode, trustedId, year, contentYear } = evidence;
  if (content.mediaType === "tv") {
    if (clientSaysMovie) return null;
    if (!trustedId && episode != null && episode !== content.episode) return null;
    if (!trustedId && season != null && season !== content.season) return null;
  } else if (seriesEvidence || episode != null || season != null) {
    return null;
  }
  if (yearContradicts(content.mediaType, year, contentYear)) return null;
  if (rejected?.has(`${content.mediaType}:${content.tmdbId}`)) return null;
  if (override && (override.tmdbId !== content.tmdbId || override.mediaType !== content.mediaType)) {
    return null;
  }
  return content;
}
