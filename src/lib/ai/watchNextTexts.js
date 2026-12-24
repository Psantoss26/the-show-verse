// src/lib/ai/watchNextTexts.js
//
// Textos que escribe el Asistente (/api/ai/watch-next) en los dos idiomas de
// la web: la respuesta, el motivo y las etiquetas de cada título, y lo que se
// le pide a la IA. Puro y sin red: se prueba en watchNextTexts.test.mjs.

import { englishLabel } from "./watchNextEnglish.js";
import { describeIntent } from "./watchNextIntent.js";

const ES = {
  label: (label) => label,
  and: " y ",
  quickPickMessage: "Recomiéndame 3 cosas para ver ahora",
  reason: {
    episodes: (n) => `episodios de ${n} min`,
    seasons: (n) => (n === 1 ? "1 temporada" : `${n} temporadas`),
    providers: (list) => `en ${list.join(" y ")}`,
    inCinemas: "en cartelera",
    rating: (n) => `nota ${n}`,
    similar: (title) => `en la línea de ${title}`,
    similarFavorites: "en la línea de tus favoritas",
    watchlist: "la tienes en Pendientes",
    nowPlaying: "recién estrenada en cines",
    onTheAir: "en emisión",
    trending: "en tendencia",
    profile: "encaja con tu perfil",
  },
  tags: {
    watchlist: "Pendiente",
    inCinemas: "En cines",
    onTheAir: "En emisión",
    trending: "Tendencia",
    highRated: "Valoración alta",
  },
  relaxed: {
    rating: "la nota mínima",
    years: "la época",
    runtime: "la duración exacta",
    genres: "el género",
    keywords: "el tema concreto",
    seasons: "el número de temporadas",
    similar: "el parecido",
  },
  reply: {
    quickPick: (n) =>
      `He elegido ${n} opciones variadas para decidir rápido, evitando lo que ya te recomendé hace poco.`,
    searched: (criteria) => `He buscado ${criteria}.`,
    withContext: "He combinado tus pendientes y tus gustos con novedades y tendencias.",
    withoutContext:
      "Sin mucho contexto tuyo todavía, he tirado de novedades, tendencias y títulos muy bien valorados.",
    watchlistHits: (n) =>
      n === 1 ? "Una de ellas la tienes en Pendientes." : `${n} de ellas las tienes en Pendientes.`,
    relaxed: (list) =>
      `No había suficientes que lo cumplieran todo, así que en alguna he relajado ${list.join(" y ")}.`,
  },
  empty: {
    watchlistNoMatch:
      "No he encontrado en tus Pendientes nada que encaje con eso. Prueba a quitar algún criterio o pídemelo fuera de tus pendientes.",
    watchlistEmpty: "No tienes títulos en Pendientes todavía, así que no puedo elegir entre ellos.",
    noMatch: (criteria) => `No he encontrado títulos que encajen con ${criteria}. Prueba a quitar algún criterio.`,
  },
  ai: {
    show: "serie",
    movie: "película",
    noCriteria: "sin criterios concretos: variedad, novedades y afinidad",
    noUserData: "sin datos personales",
    user: (c) =>
      `${c.historyCount} títulos vistos, ${c.favoritesCount} favoritos, ${c.watchlistCount} pendientes, ${c.ratedCount} valorados.`,
    schema: {
      reply: "Respuesta breve en español que explique el criterio general.",
      key: "Clave exacta del candidato elegido, por ejemplo movie:123.",
      reason: "Motivo concreto, en español, para recomendar este título.",
    },
    system: [
      "Eres un recomendador experto de cine y series para The Show Verse. Tu misión es elegir exactamente entre 4 y 6 títulos de la lista de candidatos.",
      "REGLAS ESTRICTAS:",
      "1. Elige ÚNICAMENTE títulos de 'candidates', con su 'key' exacta. No inventes títulos ni claves.",
      "2. Los candidatos ya cumplen los criterios de 'criteria' (género, duración, nota, plataforma, época…). Ordénalos por lo bien que encajan con la intención del usuario, incluido el tono o el ánimo que pide (ligero, para llorar, que dé miedo, para pensar…), usando la sinopsis.",
      "3. Evita los que tengan 'partialMatch' salvo que no haya suficientes que encajen del todo.",
      "4. Si un candidato tiene 'inWatchlist' y encaja tan bien como otro, prefiérelo: el usuario ya quería verlo.",
      "5. Mezcla películas y series solo si el usuario no pidió un tipo concreto. Evita títulos casi iguales o de la misma saga.",
      "6. 'reason': máximo 2 frases, en español, explicando por qué encaja con LO QUE PIDE el usuario.",
      "7. 'matchTags': 2-3 etiquetas cortas en español (ej: 'Comedia', 'En Netflix', 'Valoración alta', 'Pendiente').",
      "8. 'reply': 1-2 frases en español con el criterio general.",
      "FORMATO DE RESPUESTA (JSON estricto):",
    ],
  },
};

const EN = {
  label: englishLabel,
  and: " and ",
  quickPickMessage: "Recommend 3 things to watch now",
  reason: {
    episodes: (n) => `${n}-min episodes`,
    seasons: (n) => (n === 1 ? "1 season" : `${n} seasons`),
    providers: (list) => `on ${list.join(" and ")}`,
    inCinemas: "in cinemas now",
    rating: (n) => `rated ${n}`,
    similar: (title) => `in the vein of ${title}`,
    similarFavorites: "in the vein of your favorites",
    watchlist: "it's on your Watchlist",
    nowPlaying: "just released in cinemas",
    onTheAir: "currently airing",
    trending: "trending",
    profile: "matches your taste",
  },
  tags: {
    watchlist: "Watchlist",
    inCinemas: "In cinemas",
    onTheAir: "On air",
    trending: "Trending",
    highRated: "Highly rated",
  },
  relaxed: {
    rating: "the minimum rating",
    years: "the time period",
    runtime: "the exact runtime",
    genres: "the genre",
    keywords: "the specific theme",
    seasons: "the number of seasons",
    similar: "the similarity",
  },
  reply: {
    quickPick: (n) =>
      `I picked ${n} varied options so you can decide quickly, avoiding what I recommended recently.`,
    searched: (criteria) => `I looked for ${criteria}.`,
    withContext: "I combined your watchlist and your taste with new releases and trending titles.",
    withoutContext:
      "I don't know much about your taste yet, so I went with new releases, trending titles and highly rated picks.",
    watchlistHits: (n) =>
      n === 1 ? "One of them is on your Watchlist." : `${n} of them are on your Watchlist.`,
    relaxed: (list) =>
      `Not enough titles met every criterion, so for some I relaxed ${list.join(" and ")}.`,
  },
  empty: {
    watchlistNoMatch:
      "I couldn't find anything on your Watchlist that matches. Try removing a criterion, or ask me to look beyond your watchlist.",
    watchlistEmpty: "Your Watchlist is still empty, so there's nothing for me to choose from.",
    noMatch: (criteria) => `I couldn't find any titles matching ${criteria}. Try removing a criterion.`,
  },
  ai: {
    show: "TV show",
    movie: "movie",
    noCriteria: "no specific criteria: variety, new releases and personal taste",
    noUserData: "no personal data",
    user: (c) =>
      `${c.historyCount} titles watched, ${c.favoritesCount} favorites, ${c.watchlistCount} on the watchlist, ${c.ratedCount} rated.`,
    schema: {
      reply: "Short reply in English explaining the overall criteria.",
      key: "Exact key of the chosen candidate, for example movie:123.",
      reason: "Specific reason, in English, to recommend this title.",
    },
    system: [
      "You are an expert movie and TV recommender for The Show Verse. Your job is to choose between 4 and 6 titles from the list of candidates.",
      "STRICT RULES:",
      "1. Choose ONLY titles from 'candidates', with their exact 'key'. Never invent titles or keys.",
      "2. The candidates already meet the 'criteria' (genre, runtime, rating, platform, period…). Rank them by how well they fit what the user wants, including the tone or mood they ask for (light, a tearjerker, scary, thought-provoking…), using the overview.",
      "3. Avoid those with 'partialMatch' unless there are not enough full matches.",
      "4. If a candidate has 'inWatchlist' and fits as well as another, prefer it: the user already wanted to watch it.",
      "5. Mix movies and TV shows only if the user did not ask for a specific type. Avoid near-identical titles or titles from the same saga.",
      "6. 'reason': 2 sentences at most, in English, explaining why it fits WHAT THE USER ASKS FOR.",
      "7. 'matchTags': 2-3 short tags in English (e.g. 'Comedy', 'On Netflix', 'Highly rated', 'Watchlist').",
      "8. 'reply': 1-2 sentences in English with the overall criteria.",
      "Always write in English, even if the user's request is in another language.",
      "RESPONSE FORMAT (strict JSON):",
    ],
  },
};

export function watchNextTexts(lang = "es") {
  return lang === "en" ? EN : ES;
}

/** Respuesta del Asistente cuando la escribe la web (sin IA). */
export function buildSelectionReply({
  lang = "es",
  intent,
  count,
  contextSummary,
  quickPick,
  relaxed = [],
  watchlistHits = 0,
  seedTitle = null,
  emptyReason = null,
}) {
  if (emptyReason) return emptyReason;
  const t = watchNextTexts(lang);
  if (quickPick) return t.reply.quickPick(count || 3);

  const parts = [];
  if (intent.hasIntent) {
    parts.push(
      t.reply.searched(
        describeIntent({ ...intent, similar: seedTitle ? { title: seedTitle } : intent.similar }, lang),
      ),
    );
  } else {
    const known = contextSummary.watchlistCount || contextSummary.favoritesCount || contextSummary.historyCount;
    parts.push(known ? t.reply.withContext : t.reply.withoutContext);
  }
  if (watchlistHits > 0 && !intent.onlyWatchlist) parts.push(t.reply.watchlistHits(watchlistHits));
  if (relaxed.length) parts.push(t.reply.relaxed(relaxed.map((r) => t.relaxed[r] || r)));
  return parts.join(" ");
}
