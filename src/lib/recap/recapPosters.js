// Pósters del resumen anual en el idioma de portadas del usuario. El backend los
// da en español (`poster_path` de una ficha pedida en es-ES) y los guarda en
// caché para el año; aquí se cambian por los de la escalera de idioma de la app.

import { normalizeArtworkKey } from "../tmdb/artworkPicks.js";

const MAX_WAIT_MS = 6000;

// Fondos: solo pintan `textlessPosterPath`, que no lleva idioma.
const TEXTLESS_FIELDS = new Set(["posterWall"]);

function collectPosterCards(node, cards = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectPosterCards(item, cards);
  } else if (node && typeof node === "object") {
    if ("posterPath" in node && /^(movie|tv):\d+$/.test(node.key || "")) cards.push(node);
    for (const [field, value] of Object.entries(node)) {
      if (!TEXTLESS_FIELDS.has(field)) collectPosterCards(value, cards);
    }
  }
  return cards;
}

/**
 * Cambia en `recap` cada `posterPath` por el que devuelve `resolvePicks(clave)`.
 * Sin elección (fallo de TMDb, título sin pósters o más de `maxWaitMs`) se queda
 * el que traía.
 */
export async function localizeRecapPosters(recap, resolvePicks, { maxWaitMs = MAX_WAIT_MS } = {}) {
  const cards = collectPosterCards(recap);
  if (!cards.length) return recap;

  const picks = new Map();
  const keys = [...new Set(cards.map((card) => normalizeArtworkKey(card.key)))].filter(Boolean);
  let timer;
  await Promise.race([
    Promise.all(
      keys.map(async (key) => picks.set(key, await Promise.resolve(resolvePicks(key)).catch(() => null))),
    ),
    new Promise((resolve) => {
      timer = setTimeout(resolve, maxWaitMs);
    }),
  ]);
  clearTimeout(timer);

  for (const card of cards) card.posterPath = picks.get(card.key)?.poster || card.posterPath;
  return recap;
}
