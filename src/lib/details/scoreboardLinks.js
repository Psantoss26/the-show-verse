// Enlaces de la ficha frente a su marcador de puntuaciones: cada fuente de
// puntuación (TMDb, Trakt, IMDb, Rotten Tomatoes, Metacritic, Letterboxd)
// enlaza a su web desde su insignia, así que el modal de Enlaces solo lleva
// las que el marcador NO enseña. En el móvil son las del ajuste «Puntuaciones
// en el móvil» (con el mismo relevo a TMDb que pinta el marcador); desde `sm`,
// las de la barra de escritorio de DetailsScoreboardPanel.

import { DEFAULT_PHONE_SCORES, phoneScoresWithFallback } from "../ui/phoneScoreboardScores.js";

// Orden en que se añaden al final del modal las que faltan.
const SCORE_SOURCES = [
  { key: "tmdb", label: "TMDb", icon: "/logo-TMDb.png" },
  { key: "trakt", label: "Trakt", icon: "/logo-Trakt.png" },
  { key: "imdb", label: "IMDb", icon: "/logo-IMDb.png" },
  { key: "rt", label: "Rotten Tomatoes", icon: "/logo-RottenTomatoes.png" },
  { key: "mc", label: "Metacritic", icon: "/logo-Metacritic.png" },
  { key: "lb", label: "Letterboxd", icon: "/logo-Letterboxd.png" },
];

/**
 * Fuentes que pinta el marcador. `available`: las insignias que recibe
 * DetailsScoreboardPanel ({ tmdb, trakt, imdb, rt, mc, lb }; una pendiente
 * cuenta, porque reserva su hueco). `phoneScores`: ya filtradas por tipo
 * (`phoneScoresFor`). `optional`: si la barra ancha enseña también RT,
 * Metacritic y Letterboxd (no con portada backdrop, `.fitAllScores`, ni por
 * debajo de `sm` sin marcador de teléfono).
 */
export function visibleScoreSources({ phone, phoneScores = null, available = {}, optional = true }) {
  const has = (key) => !!available?.[key];
  if (phone) {
    return new Set(phoneScoresWithFallback(phoneScores ?? DEFAULT_PHONE_SCORES.movie, has));
  }
  const visible = new Set(["tmdb", "trakt", "imdb"]);
  if (!optional) return visible;
  if (has("rt")) visible.add("rt");
  if (has("lb")) visible.add("lb");
  // Con Letterboxd, Metacritic le cede su hueco en la barra de escritorio.
  else if (has("mc")) visible.add("mc");
  return visible;
}

/**
 * Quita de `links` las fuentes que ya enseña el marcador y añade al final las
 * que no enseña y tienen URL (`scoreLinks`: { tmdb, trakt, … } → href).
 */
export function linksWithoutVisibleScores(links, { visible, scoreLinks = {} } = {}) {
  const shown = visible instanceof Set ? visible : new Set(visible || []);
  const result = (Array.isArray(links) ? links : []).filter(
    (link) => !shown.has(link?.id ?? link?.key),
  );
  const present = new Set(result.map((link) => link?.id ?? link?.key));
  for (const { key, label, icon } of SCORE_SOURCES) {
    const href = scoreLinks?.[key];
    if (shown.has(key) || present.has(key) || typeof href !== "string" || !href) continue;
    result.push({ id: key, key, label, title: label, icon, href });
  }
  return result;
}

