import assert from "node:assert/strict";
import test from "node:test";

import {
  resolveStreamingEntity,
  startsAfterYear,
  searchTmdbCandidatesWithFallback,
  matchEpisodeByName,
  scoreConfidence,
  isPlausibleMatch,
  reconcileEpisodeNumbers,
  anchorEpisodeByName,
  episodeElsewhereByName,
  pickTmdbResult,
  isExactTitle,
  matchesOriginalTitle,
  tvYearContradicts,
  dropTvYearMismatches,
  subtitleConflicts,
  withOtherNames,
  withReliableAliases,
  matchedOtherName,
} from "./streamingResolve.js";

const peakyShow = {
  id: 60574,
  name: "Peaky Blinders",
  original_name: "Peaky Blinders",
};

test("falls back to direct TMDb when the backend search is unavailable", async () => {
  const results = await searchTmdbCandidatesWithFallback({
    mediaType: "tv",
    backendSearch: async () => {
      throw new Error("backend unavailable");
    },
    directSearch: async () => [peakyShow],
  });

  assert.deepEqual(results, [peakyShow]);
});

test("prefers the exact TV title over a related movie when episode numbers are missing", async () => {
  const result = await resolveStreamingEntity({
    query: "Peaky Blinders",
    preferTv: true,
    search: async (mediaType) =>
      mediaType === "tv"
        ? [peakyShow]
        : [
            {
              id: 875828,
              title: "Peaky Blinders: El hombre inmortal",
              original_title: "Peaky Blinders: The Immortal Man",
            },
          ],
  });

  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 60574);
});

test("resolves a detected episode against TV results", async () => {
  const result = await resolveStreamingEntity({
    query: "Peaky Blinders",
    expectedMediaType: "tv",
    search: async () => [peakyShow],
  });

  assert.equal(result?.kind, "resolved");
  assert.equal(result?.mediaType, "tv");
  assert.equal(result?.entity?.id, 60574);
});

test("does not replace an exact movie with a fuzzy TV result", async () => {
  const result = await resolveStreamingEntity({
    query: "Roma",
    preferTv: true,
    search: async (mediaType) =>
      mediaType === "movie"
        ? [{ id: 426426, title: "Roma", original_title: "Roma" }]
        : [{ id: 999, name: "Roma: The Series" }],
  });

  assert.equal(result?.kind, "resolved");
  assert.equal(result?.mediaType, "movie");
  assert.equal(result?.entity?.id, 426426);
});

test("con doble coincidencia exacta (serie y película) elige la más popular: serie", async () => {
  const result = await resolveStreamingEntity({
    query: "Stranger Things",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 66732, name: "Stranger Things", popularity: 300 }]
        : [{ id: 182026, title: "Stranger Things", popularity: 2 }],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 66732);
});

test("con doble coincidencia exacta elige la más popular: película", async () => {
  const result = await resolveStreamingEntity({
    query: "Titanic",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 1, name: "Titanic", popularity: 3 }]
        : [{ id: 597, title: "Titanic", popularity: 80 }],
  });
  assert.equal(result?.kind, "resolved");
  assert.equal(result?.mediaType, "movie");
  assert.equal(result?.entity?.id, 597);
});

test("matchEpisodeByName finds S/E by normalized episode title", () => {
  const eps = [
    { season_number: 1, episode_number: 1, name: "Piloto" },
    { season_number: 2, episode_number: 3, name: "El Regreso" },
  ];
  assert.deepEqual(
    matchEpisodeByName({ episodeName: "el regreso", seasonEpisodes: eps }),
    { season: 2, episode: 3 },
  );
  assert.equal(
    matchEpisodeByName({ episodeName: "no existe", seasonEpisodes: eps }),
    null,
  );
  assert.equal(matchEpisodeByName({ episodeName: "", seasonEpisodes: eps }), null);
});

test("scoreConfidence maps title exactness + episode source", () => {
  assert.equal(scoreConfidence({ exactTitle: true, episodeSource: "number" }), "high");
  assert.equal(scoreConfidence({ exactTitle: true, episodeSource: "name" }), "high");
  assert.equal(scoreConfidence({ exactTitle: false, episodeSource: "name" }), "medium");
  assert.equal(scoreConfidence({ exactTitle: false, episodeSource: "heuristic" }), "medium");
  assert.equal(scoreConfidence({ exactTitle: true, episodeSource: "none" }), "low");
});

test("resolveStreamingEntity returns show_level/low when episode unknown", async () => {
  const result = await resolveStreamingEntity({
    query: "Peaky Blinders",
    preferTv: true,
    search: async (mt) => (mt === "tv" ? [peakyShow] : []),
  });
  assert.equal(result.kind, "show_level");
  assert.equal(result.confidence, "low");
  assert.equal(result.entity.id, 60574);
});

test("resolveStreamingEntity attaches high confidence to exact resolved tv", async () => {
  const result = await resolveStreamingEntity({
    query: "Peaky Blinders",
    expectedMediaType: "tv",
    search: async () => [peakyShow],
  });
  assert.equal(result.kind, "resolved");
  assert.equal(result.confidence, "high");
});

test("normaliza × como x: 'Hunter x Hunter' casa la serie 'Hunter × Hunter'", async () => {
  const result = await resolveStreamingEntity({
    query: "Hunter x Hunter",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 11827, name: "Hunter × Hunter", popularity: 200 }]
        : [{ id: 981011, title: "Hunter X", popularity: 5 }],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 11827);
});

test("sin exacta, elige por popularidad (serie popular sobre película irrelevante)", async () => {
  const result = await resolveStreamingEntity({
    query: "Algo Ambiguo",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 100, name: "Algo Ambiguo XYZ", popularity: 150 }]
        : [{ id: 200, title: "Algo Ambiguo (peli)", popularity: 3 }],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 100);
});

test("con doble coincidencia exacta y duración de película, elige la película aunque la serie sea más popular (bug X-Men)", async () => {
  const result = await resolveStreamingEntity({
    query: "X-Men",
    durationSec: 6240, // ~104 min: la película de 2000
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 4658, name: "X-Men", popularity: 120 }] // serie animada de 1992
        : [{ id: 36657, title: "X-Men", popularity: 40 }],
  });
  assert.equal(result?.kind, "resolved");
  assert.equal(result?.mediaType, "movie");
  assert.equal(result?.entity?.id, 36657);
});

test("con doble coincidencia exacta y duración de episodio, elige la serie aunque la película sea más popular", async () => {
  const result = await resolveStreamingEntity({
    query: "X-Men",
    durationSec: 1320, // ~22 min: episodio de la serie animada
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 4658, name: "X-Men", popularity: 10 }]
        : [{ id: 36657, title: "X-Men", popularity: 90 }],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 4658);
});

test("sin duración conocida (resolveOnly), mantiene el desempate por popularidad de siempre", async () => {
  const result = await resolveStreamingEntity({
    query: "X-Men",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 4658, name: "X-Men", popularity: 120 }]
        : [{ id: 36657, title: "X-Men", popularity: 40 }],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 4658);
});

test("isPlausibleMatch: título exacto siempre es plausible aunque no tenga reconocimiento", () => {
  assert.equal(
    isPlausibleMatch({ title: "Roma", popularity: 0, vote_count: 0 }, "Roma", "movie"),
    true,
  );
});

test("isPlausibleMatch rechaza un resultado sin relación textual ni reconocimiento", () => {
  assert.equal(
    isPlausibleMatch(
      { title: "Alguna Película Rara", popularity: 0.6, vote_count: 3 },
      "Cargando contenido",
      "movie",
    ),
    false,
  );
});

test("isPlausibleMatch acepta relación textual por inclusión con reconocimiento suficiente", () => {
  assert.equal(
    isPlausibleMatch(
      { name: "Peaky Blinders", popularity: 55, vote_count: 400 },
      "Peaky Blinders temporada",
      "tv",
    ),
    true,
  );
});

test("resolveStreamingEntity descarta (null) un candidato sin relación real con el texto detectado", async () => {
  const result = await resolveStreamingEntity({
    query: "Cargando contenido",
    search: async (mt) =>
      mt === "movie"
        ? [{ id: 999, title: "Alguna Película Rara", popularity: 0.6, vote_count: 3 }]
        : [],
  });
  assert.equal(result, null);
});

test("resolveStreamingEntity acepta un no-exacto con relación textual y reconocimiento suficiente", async () => {
  const result = await resolveStreamingEntity({
    query: "Peaky Blinders temporada",
    search: async (mt) =>
      mt === "tv"
        ? [{ id: 60574, name: "Peaky Blinders", popularity: 55, vote_count: 400 }]
        : [],
  });
  assert.equal(result?.kind, "show_level");
  assert.equal(result?.entity?.id, 60574);
});

test("matchEpisodeByName casa por substring (título parcial o con prefijo)", () => {
  const eps = [
    { season_number: 4, episode_number: 5, name: "Capítulo cinco: El proyecto Nina" },
  ];
  assert.deepEqual(
    matchEpisodeByName({ episodeName: "El proyecto Nina", seasonEpisodes: eps }),
    { season: 4, episode: 5 },
  );
  assert.deepEqual(
    matchEpisodeByName({ episodeName: "Capítulo cinco: El proyecto Nina", seasonEpisodes: eps }),
    { season: 4, episode: 5 },
  );
});


test("episode numbers never authorize an unrelated TV search result", async () => {
  const result = await resolveStreamingEntity({
    query: "Texto ilegible del reproductor", expectedMediaType: "tv",
    search: async () => [peakyShow],
  });
  assert.equal(result, null);
});

test("an ambiguous episode name is left unresolved", () => {
  assert.equal(matchEpisodeByName({ episodeName: "Piloto", seasonEpisodes: [
    { season_number: 1, episode_number: 1, name: "Piloto" },
    { season_number: 2, episode_number: 1, name: "Piloto" },
  ] }), null);
});

test("isPlausibleMatch no acepta un título corto metido dentro de una frase", () => {
  // Un episodio de Netflix ("Capítulo cinco: La Nina") no es la serie "La Niña".
  assert.equal(
    isPlausibleMatch({ name: "La Niña", popularity: 40, vote_count: 300 }, "Capítulo cinco: La Nina", "tv"),
    false,
  );
  // Ni el nombre de un episodio de anime es la serie que comparte una palabra.
  assert.equal(
    isPlausibleMatch({ name: "Promesa", popularity: 40, vote_count: 300 }, "E12 - La promesa de los mil años", "tv"),
    false,
  );
  // Un sufijo corto sigue casando.
  assert.equal(
    isPlausibleMatch({ name: "The Office", popularity: 90, vote_count: 3000 }, "The Office (US)", "tv"),
    true,
  );
});

// Resultado sin la lista de alternativas (se prueba aparte).
const reconcile = (numbers, seasons) => {
  const out = reconcileEpisodeNumbers(numbers, seasons);
  if (!out) return out;
  const { candidates: _candidates, ...rest } = out;
  return rest;
};

// Temporadas de «Ataque a los Titanes» en TMDb (sin Especiales).
const AOT_SEASONS = [
  { season_number: 1, episode_count: 25 },
  { season_number: 2, episode_count: 12 },
  { season_number: 3, episode_count: 22 },
  { season_number: 4, episode_count: 28 },
];

test("reconcileEpisodeNumbers: el par que existe en TMDb se queda", () => {
  assert.deepEqual(reconcile({ season: 4, episode: 23 }, AOT_SEASONS), { season: 4, episode: 23, via: "as_is" });
  assert.deepEqual(reconcile({ season: 1, episode: 25 }, AOT_SEASONS), { season: 1, episode: 25, via: "as_is" });
});

test("reconcileEpisodeNumbers: la numeración absoluta de Netflix se reparte por temporadas", () => {
  // «Temporada 4 Parte 2» es la temporada 6 de Netflix; el 82 es el S4E23 («Atardecer»).
  assert.deepEqual(reconcile({ season: 6, episode: 82 }, AOT_SEASONS), { season: 4, episode: 23, via: "absolute" });
  // El 76 («El juicio») es el S4E17.
  assert.deepEqual(reconcile({ season: 6, episode: 76 }, AOT_SEASONS), { season: 4, episode: 17, via: "absolute" });
  // Temporada que SÍ existe pero con un número que no le cabe y que, repartido,
  // cae en OTRA temporada (la «Temporada 3 Parte 2» es la 4 de Netflix): absoluto.
  assert.deepEqual(reconcile({ season: 4, episode: 50 }, AOT_SEASONS), { season: 3, episode: 13, via: "absolute" });
  // Si cae en la MISMA temporada, la cuenta de antes puede no cuadrar: dudoso.
  assert.deepEqual(reconcile({ season: 2, episode: 26 }, AOT_SEASONS), { season: 2, episode: 1, via: "absolute_same_season" });
});

test("reconcileEpisodeNumbers: lo ambiguo o imposible no se adivina", () => {
  // Temporada inexistente con un número que cabría en cualquier temporada de una
  // serie con varias: ¿relativo a qué parte?
  assert.equal(reconcile({ season: 6, episode: 7 }, AOT_SEASONS), null);
  // Más episodios que toda la serie.
  assert.equal(reconcile({ season: 6, episode: 120 }, AOT_SEASONS), null);
  assert.equal(reconcile({ season: 1, episode: 3 }, []), null);
  assert.equal(reconcile({ season: null, episode: 3 }, AOT_SEASONS), null);
});

// «Jujutsu Kaisen» en TMDb: una sola temporada de 59 episodios. Netflix la parte en
// dos y su T2:E32 es el S1E32 («El incidente de Shibuya»).
const JJK_SEASONS = [{ season_number: 1, episode_count: 59 }];

test("reconcileEpisodeNumbers: con la posición absoluta del cliente, sin dudas", () => {
  assert.deepEqual(reconcile({ season: 2, episode: 32, absoluteEpisode: 32 }, JJK_SEASONS), { season: 1, episode: 32, via: "absolute" });
  // Netflix empezando la segunda parte en 1: su T2:E8 es la posición 32.
  assert.deepEqual(reconcile({ season: 2, episode: 8, absoluteEpisode: 32 }, JJK_SEASONS), { season: 1, episode: 32, via: "absolute" });
  // En una serie con varias temporadas, igual.
  assert.deepEqual(reconcile({ season: 6, episode: 7, absoluteEpisode: 82 }, AOT_SEASONS), { season: 4, episode: 23, via: "absolute" });
  // Si el par existe en TMDb, manda el par.
  assert.deepEqual(reconcile({ season: 1, episode: 32, absoluteEpisode: 32 }, JJK_SEASONS), { season: 1, episode: 32, via: "as_is" });
  assert.equal(reconcile({ season: 2, episode: 8, absoluteEpisode: 80 }, JJK_SEASONS), null);
});

test("reconcileEpisodeNumbers: sin posición, una serie de una sola temporada se supone absoluta", () => {
  assert.deepEqual(reconcile({ season: 2, episode: 32 }, JJK_SEASONS), { season: 1, episode: 32, via: "absolute_guess" });
  assert.equal(reconcile({ season: 2, episode: 70 }, JJK_SEASONS), null);
});

// «My Hero Academia» en TMDb: 13 + 25 + 25 + 25 antes de la T5. Netflix numera el
// T5·E1 como 93: cuenta 4 episodios más (especiales) en las temporadas anteriores.
const MHA_SEASONS = [
  { season_number: 1, episode_count: 13 },
  { season_number: 2, episode_count: 25 },
  { season_number: 3, episode_count: 25 },
  { season_number: 4, episode_count: 25 },
  { season_number: 5, episode_count: 25 },
  { season_number: 6, episode_count: 25 },
  { season_number: 7, episode_count: 21 },
  { season_number: 8, episode_count: 11 },
];

test("reconcileEpisodeNumbers: misma temporada en las dos, cuenta distinta → posición en la temporada", () => {
  // Con la posición dentro de la temporada (extensión 3.3): T5·E1, no T5·E5.
  assert.deepEqual(
    reconcile({ season: 5, episode: 93, absoluteEpisode: 93, seasonEpisodeIndex: 1 }, MHA_SEASONS),
    { season: 5, episode: 1, via: "aligned" },
  );
  assert.deepEqual(
    reconcile({ season: 5, episode: 97, seasonEpisodeIndex: 5 }, MHA_SEASONS),
    { season: 5, episode: 5, via: "season_index" },
  );
  // Sin ella, el reparto absoluto queda como dudoso (el llamador prueba el nombre).
  assert.deepEqual(reconcile({ season: 5, episode: 93 }, MHA_SEASONS), { season: 5, episode: 5, via: "absolute_same_season" });
  // Una posición que no cabe en la temporada no se usa.
  assert.deepEqual(
    reconcile({ season: 5, episode: 93, seasonEpisodeIndex: 40 }, MHA_SEASONS),
    { season: 5, episode: 5, via: "absolute_same_season" },
  );
});

test("reconcileEpisodeNumbers: temporadas partidas siguen yendo por el reparto absoluto", () => {
  // «Ataque a los Titanes»: Netflix T4 = «Temporada 3 Parte 2»; su 1.er episodio es el 50.
  assert.deepEqual(
    reconcile({ season: 4, episode: 50, absoluteEpisode: 50, seasonEpisodeIndex: 1 }, AOT_SEASONS),
    { season: 3, episode: 13, via: "absolute" },
  );
});

// «Incontrolable» en Movistar+ (2025): TMDb la titula «Incontrolable (I Swear)»
// y existe otra «Incontrôlable» de 2006 que casa exacta sin acentos.
const INCONTROLABLE = [
  { id: 13712, title: "Incontrôlable", original_title: "Incontrôlable", release_date: "2006-03-01", popularity: 2, vote_count: 300 },
  { id: 1317149, title: "Incontrolable (I Swear)", original_title: "I Swear", release_date: "2025-10-10", popularity: 9, vote_count: 80 },
];

test("pickTmdbResult: con año, el exacto de ese año aunque TMDb le añada un paréntesis", () => {
  assert.equal(pickTmdbResult(INCONTROLABLE, "Incontrolable", "movie", { exactOnly: true }).id, 13712);
  assert.equal(pickTmdbResult(INCONTROLABLE, "Incontrolable", "movie", { exactOnly: true, year: 2025 }).id, 1317149);
  // Con un año que no casa con ninguna, ninguna es exacta: elegir la de otro
  // año era el fallo de «Vacaciones» (2006) → «Vacaciones» (2015).
  assert.equal(pickTmdbResult(INCONTROLABLE, "Incontrolable", "movie", { exactOnly: true, year: 1990 }), null);
  // El paréntesis solo se ignora si el año casa.
  assert.equal(isExactTitle(INCONTROLABLE[1], "Incontrolable", "movie"), false);
  assert.equal(isExactTitle(INCONTROLABLE[1], "Incontrolable", "movie", { year: 2025 }), true);
});

// «The Punisher» en Disney+ (2017 – 2019): TMDb la titula «Marvel - The
// Punisher» y la serie exacta «The Punisher» es otra, sin año ni votos.
const PUNISHER = [
  { id: 67178, name: "Marvel - The Punisher", original_name: "Marvel's The Punisher", first_air_date: "2017-11-17", popularity: 39, vote_count: 3465 },
  { id: 278177, name: "The Punisher", original_name: "The Punisher", first_air_date: "", popularity: 0.2, vote_count: 0 },
];

test("pickTmdbResult: con año, un trozo del título compuesto cuenta como exacto", () => {
  assert.equal(pickTmdbResult(PUNISHER, "The Punisher", "tv", { exactOnly: true }).id, 278177);
  assert.equal(pickTmdbResult(PUNISHER, "The Punisher", "tv", { exactOnly: true, year: 2017 }).id, 67178);
  // Sin año que case, el trozo no vale: «Marvel» no es «Marvel - The Punisher».
  assert.equal(isExactTitle(PUNISHER[0], "The Punisher", "tv"), false);
  assert.equal(isExactTitle(PUNISHER[0], "The Punisher", "tv", { year: 2010 }), false);
  assert.equal(isExactTitle(PUNISHER[0], "The Punisher", "tv", { year: 2017 }), true);
});

// «The Holiday» (2006): TMDb en español la titula «The Holiday (Vacaciones)» y
// «Vacaciones» exacto es otra película (Vacation, 2015). Resultados reales de la
// búsqueda es-ES «Vacaciones», en su orden.
const VACACIONES = [
  { id: 296099, title: "Vacaciones", original_title: "Vacation", release_date: "2015-07-28", popularity: 8.1, vote_count: 4128 },
  { id: 1581, title: "The Holiday (Vacaciones)", original_title: "The Holiday", release_date: "2006-12-05", popularity: 15.4, vote_count: 5880 },
  { id: 804, title: "Vacaciones en Roma", original_title: "Roman Holiday", release_date: "1953-08-26", popularity: 8, vote_count: 2388 },
  { id: 913616, title: "Vacaciones", original_title: "Vacaciones", release_date: "1947-09-25", popularity: 0.3, vote_count: 2 },
];

test("isExactTitle: el título en español entre paréntesis de TMDb es un nombre exacto", () => {
  assert.equal(isExactTitle(VACACIONES[1], "Vacaciones", "movie"), true);
  assert.equal(isExactTitle(VACACIONES[1], "The Holiday", "movie"), true);
  assert.equal(isExactTitle(VACACIONES[1], "The Holiday (Vacaciones)", "movie"), true);
});

test("pickTmdbResult: «Vacaciones» de 2006 es «The Holiday», no la de 2015", () => {
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 2006 }).id, 1581);
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 2015 }).id, 296099);
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 1947 }).id, 913616);
});

test("pickTmdbResult: sin año, el resto de la página desempata los exactos homónimos", () => {
  const pick = (context) => pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, context }).id;
  assert.equal(pick(["Prime Video: The Holiday (Vacaciones)"]), 1581);
  assert.equal(pick(["Ver Vacation en Netflix"]), 296099);
  // El propio texto buscado no desempata nada, ni un trozo de palabra.
  assert.equal(pick(["Vacaciones"]), 296099);
  assert.equal(pick(["Theholiday"]), 296099);
  assert.equal(pick([]), 296099);
  // El año, si lo hay, manda sobre el contexto.
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 2015, context: ["The Holiday"] }).id, 296099);
});

test("resolveStreamingEntity: el contexto de la página llega al desempate, con o sin tipo", async () => {
  for (const expectedMediaType of ["movie", null]) {
    const resolution = await resolveStreamingEntity({
      query: "Vacaciones",
      expectedMediaType,
      context: ["The Holiday (Vacaciones) | Prime Video"],
      search: async (type) => (type === "movie" ? VACACIONES : []),
    });
    assert.deepEqual([resolution.entity.id, resolution.exact], [1581, true], `tipo ${expectedMediaType}`);
  }
});

test("películas homónimas: con un año que no casa con ninguna no se elige ninguna", async () => {
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 1990 }), null);
  assert.equal(isExactTitle(VACACIONES[0], "Vacaciones", "movie", { year: 2006 }), false);
  assert.equal(isPlausibleMatch(VACACIONES[0], "Vacaciones", "movie", { year: 2006 }), false);
  for (const expectedMediaType of ["movie", null]) {
    const resolution = await resolveStreamingEntity({
      query: "Vacaciones",
      expectedMediaType,
      year: 1990,
      search: async (type) => (type === "movie" ? VACACIONES : []),
    });
    assert.equal(resolution, null, `tipo ${expectedMediaType}`);
  }
});

test("resolveStreamingEntity: ficha «Vacaciones» de 2006 → The Holiday, con o sin tipo", async () => {
  for (const expectedMediaType of ["movie", null]) {
    const resolution = await resolveStreamingEntity({
      query: "Vacaciones",
      expectedMediaType,
      year: 2006,
      search: async (type) => (type === "movie" ? VACACIONES : []),
    });
    assert.deepEqual([resolution.entity.id, resolution.exact], [1581, true], `tipo ${expectedMediaType}`);
  }
});

test("series: el año de la plataforma no descarta un título exacto (puede ser el de la última temporada)", () => {
  const show = { id: 66732, name: "Stranger Things", first_air_date: "2016-07-15", popularity: 200, vote_count: 18000 };
  assert.equal(isExactTitle(show, "Stranger Things", "tv", { year: 2025 }), true);
});

test("resolveStreamingEntity: una película segura no se busca entre series", async () => {
  const searched = [];
  const resolution = await resolveStreamingEntity({
    query: "Incontrolable",
    expectedMediaType: "movie",
    year: 2025,
    search: async (type) => {
      searched.push(type);
      return type === "movie" ? INCONTROLABLE : [{ id: 1, name: "Incontrolable", first_air_date: "2025-01-01", popularity: 99 }];
    },
  });
  assert.deepEqual(searched, ["movie"]);
  assert.deepEqual([resolution.mediaType, resolution.entity.id, resolution.exact], ["movie", 1317149, true]);
});

// «Dragon Ball Z Kai»: TMDb 6 temporadas (26, 26, 25, 20, 35, 26); Netflix 2. El
// T2:E1 de Netflix es el S5E1 de TMDb (posición 98), y Netflix cuenta episodios
// de más antes: su posición puede ser 99 o 102 según la cuenta.
const DBZK_SEASONS = [26, 26, 25, 20, 35, 26].map((episode_count, i) => ({ season_number: i + 1, episode_count }));

test("reconcileEpisodeNumbers: temporadas reagrupadas se alinean por su inicio", () => {
  for (const position of [98, 99, 102]) {
    assert.deepEqual(
      reconcile({ season: 2, episode: position, absoluteEpisode: position, seasonEpisodeIndex: 1 }, DBZK_SEASONS),
      { season: 5, episode: 1, via: "aligned" },
      `posición ${position}`,
    );
  }
  // Netflix numera relativo (T2:E1): el par existe en TMDb pero es OTRO episodio.
  assert.deepEqual(
    reconcile({ season: 2, episode: 1, absoluteEpisode: 102, seasonEpisodeIndex: 1 }, DBZK_SEASONS),
    { season: 5, episode: 1, via: "aligned" },
  );
  // Dentro de la T1 de Netflix (que abarca las T1–T4 de TMDb), por posición.
  assert.deepEqual(
    reconcile({ season: 1, episode: 30, absoluteEpisode: 30, seasonEpisodeIndex: 30 }, DBZK_SEASONS),
    { season: 2, episode: 4, via: "aligned" },
  );
  // Un par que cuadra con su posición se queda tal cual.
  assert.deepEqual(
    reconcile({ season: 1, episode: 5, absoluteEpisode: 5, seasonEpisodeIndex: 5 }, DBZK_SEASONS),
    { season: 1, episode: 5, via: "as_is" },
  );
});

test("reconcileEpisodeNumbers: las alternativas quedan para comprobarlas por nombre", () => {
  const out = reconcileEpisodeNumbers({ season: 2, episode: 102, absoluteEpisode: 102, seasonEpisodeIndex: 1 }, DBZK_SEASONS);
  assert.deepEqual(out.candidates.map((c) => [c.season, c.episode]), [[5, 5]]);
});

test("anchorEpisodeByName: el nombre corrige el desfase cerca del resultado, y solo si es único", () => {
  const episodes = [
    { season_number: 5, episode_number: 1, name: "¡Han transcurrido siete años! El primer día de Gohan en la escuela secundaria" },
    { season_number: 5, episode_number: 2, name: "¡Ha nacido un nuevo héroe! ¡El Gran Saiyaman!" },
    { season_number: 1, episode_number: 1, name: "¡Ha nacido un nuevo héroe! ¡El Gran Saiyaman!" },
  ];
  // Desde un S5E5 calculado, el nombre del S5E1 (a 4 episodios) lo corrige.
  assert.deepEqual(
    anchorEpisodeByName("¡Han transcurrido siete años! El primer día de Gohan en la escuela secundaria", episodes, DBZK_SEASONS, { season: 5, episode: 5 }),
    { season: 5, episode: 1 },
  );
  // Un episodio igual de nombre lejos del resultado no cuenta (fuera de la ventana).
  assert.deepEqual(
    anchorEpisodeByName("¡Ha nacido un nuevo héroe! ¡El Gran Saiyaman!", episodes, DBZK_SEASONS, { season: 5, episode: 5 }),
    { season: 5, episode: 2 },
  );
  assert.equal(anchorEpisodeByName("Otro nombre", episodes, DBZK_SEASONS, { season: 5, episode: 5 }), null);
  assert.equal(anchorEpisodeByName("Episodio 3", episodes, DBZK_SEASONS, { season: 5, episode: 5 }), null);
});

test("episodeElsewhereByName: solo un nombre exacto y único en OTRO episodio cambia el par", () => {
  const episodes = [
    { season_number: 2, episode_number: 1, name: "El regreso de Goku" },
    { season_number: 5, episode_number: 1, name: "¡Han transcurrido siete años!" },
    { season_number: 1, episode_number: 3, name: "Piloto" },
    { season_number: 3, episode_number: 3, name: "Repetido" },
    { season_number: 4, episode_number: 3, name: "Repetido" },
  ];
  assert.deepEqual(episodeElsewhereByName("¡Han transcurrido siete años!", episodes, { season: 2, episode: 1 }), { season: 5, episode: 1 });
  assert.equal(episodeElsewhereByName("El regreso de Goku", episodes, { season: 2, episode: 1 }), null);
  assert.equal(episodeElsewhereByName("Siete años después", episodes, { season: 2, episode: 1 }), null);
  assert.equal(episodeElsewhereByName("Repetido", episodes, { season: 2, episode: 1 }), null);
  assert.equal(episodeElsewhereByName("Piloto", episodes, { season: 2, episode: 1 }), null);
});

// ── Título original de la plataforma (metadatos de Netflix en inglés) ─────────
test("matchesOriginalTitle: original, localizado o sin el paréntesis final de TMDb", () => {
  assert.equal(matchesOriginalTitle(VACACIONES[1], "The Holiday", "movie"), true);
  assert.equal(matchesOriginalTitle(VACACIONES[0], "The Holiday", "movie"), false);
  assert.equal(matchesOriginalTitle(VACACIONES[0], "Vacation", "movie"), true);
  assert.equal(matchesOriginalTitle(VACACIONES[0], "", "movie"), false);
  assert.equal(matchesOriginalTitle({ id: 1, name: "La casa de papel", original_name: "La casa de papel" }, "Money Heist", "tv"), false);
});

test("pickTmdbResult: el título original confirma el homónimo aunque no haya año ni contexto", () => {
  const pick = (originalTitle) => pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, originalTitle }).id;
  assert.equal(pick("The Holiday"), 1581);
  assert.equal(pick("Vacation"), 296099);
  // Un original que no casa con nadie no descarta: sigue el criterio de siempre.
  assert.equal(pick("Something Else"), 296099);
  // Nunca rescata una película de otro año.
  assert.equal(pickTmdbResult(VACACIONES, "Vacaciones", "movie", { exactOnly: true, year: 2015, originalTitle: "The Holiday" }).id, 296099);
});

test("resolveStreamingEntity: el título original desempata película y serie homónimas", async () => {
  const movie = { id: 10, title: "Vacaciones", original_title: "The Holiday", release_date: "2006-12-05", popularity: 1, vote_count: 500 };
  const show = { id: 20, name: "Vacaciones", original_name: "Vacaciones", first_air_date: "2019-01-01", popularity: 50, vote_count: 500 };
  const resolution = await resolveStreamingEntity({
    query: "Vacaciones",
    originalTitle: "The Holiday",
    search: async (type) => (type === "movie" ? [movie] : [show]),
  });
  assert.deepEqual([resolution.mediaType, resolution.entity.id], ["movie", 10]);
  // Sin original gana la más popular, como siempre.
  const plain = await resolveStreamingEntity({ query: "Vacaciones", search: async (type) => (type === "movie" ? [movie] : [show]) });
  assert.equal(plain.entity.id, 20);
});

// «Orgullo y prejuicio» (2026) en Netflix: la miniserie de 1995 tiene el mismo
// título exacto pero se emitió 31 años antes. Nunca debe ganar.
const prideAndPrejudice1995 = {
  id: 164, name: "Orgullo y prejuicio", original_name: "Pride and Prejudice",
  first_air_date: "1995-09-24", popularity: 40, vote_count: 900,
};
const prideAndPrejudice2026 = {
  id: 999001, name: "Orgullo y prejuicio", original_name: "Pride and Prejudice",
  first_air_date: "2026-11-20", popularity: 30, vote_count: 12,
};
const prideSpans = {
  164: { first: 1995, last: 1995, ongoing: false },
  999001: { first: 2026, last: 2026, ongoing: false },
};

test("tvYearContradicts: vale cualquier año de emisión, no uno fuera de ella", () => {
  const span = { first: 2005, last: 2013, ongoing: false };
  assert.equal(tvYearContradicts(2005, span), false);
  assert.equal(tvYearContradicts(2013, span), false, "año de la última temporada");
  assert.equal(tvYearContradicts(2014, span), false, "margen de un año");
  assert.equal(tvYearContradicts(2026, prideSpans[164]), true);
  assert.equal(tvYearContradicts(1990, span), true, "antes del estreno");
  assert.equal(tvYearContradicts(2026, { first: 1989, last: 2025, ongoing: true }), false, "sigue en emisión");
  assert.equal(tvYearContradicts(null, span), false);
  assert.equal(tvYearContradicts(2026, null), false);
});

test("Orgullo y prejuicio de 2026: la miniserie de 1995 no gana aunque sea exacta y más popular", async () => {
  const search = async (type) => (type === "tv" ? [prideAndPrejudice1995, prideAndPrejudice2026] : []);
  const tvSpan = async (id) => prideSpans[id] || null;
  const result = await resolveStreamingEntity({ query: "Orgullo y prejuicio", preferTv: true, year: 2026, tvSpan, search });
  assert.equal(result?.entity?.id, 999001);
  // Sin la de 2026 en TMDb (aún no catalogada) no se apunta la de 1995.
  const onlyOld = await resolveStreamingEntity({
    query: "Orgullo y prejuicio", preferTv: true, year: 2026, tvSpan,
    search: async (type) => (type === "tv" ? [prideAndPrejudice1995] : []),
  });
  assert.equal(onlyOld, null);
  // Con tipo serie seguro, igual.
  const asTv = await resolveStreamingEntity({ query: "Orgullo y prejuicio", expectedMediaType: "tv", year: 2026, tvSpan, search });
  assert.equal(asTv?.entity?.id, 999001);
});

test("dropTvYearMismatches: sin detalles quita solo las series que empezaron después", async () => {
  const later = { id: 1, name: "X", first_air_date: "2030-01-01" };
  const older = { id: 2, name: "X", first_air_date: "1995-01-01" };
  const undated = { id: 3, name: "X" };
  assert.deepEqual((await dropTvYearMismatches([later, older, undated], 2026)).map((r) => r.id), [2, 3]);
  assert.deepEqual((await dropTvYearMismatches([later, older], null)).map((r) => r.id), [1, 2]);
  // Una serie larga que sigue en emisión se queda.
  const kept = await dropTvYearMismatches([older], 2026, async () => ({ first: 1995, last: 2026, ongoing: true }));
  assert.deepEqual(kept.map((r) => r.id), [2]);
  // Si los detalles fallan, no se descarta nada por ello.
  const failing = await dropTvYearMismatches([older], 2026, async () => { throw new Error("x"); });
  assert.deepEqual(failing.map((r) => r.id), [2]);
});

test("año blando (Prime): desempata homónimos pero no descarta el título si el año no casa", async () => {
  const diary = { id: 634, title: "El diario de Bridget Jones", release_date: "2001-04-13", popularity: 20 };
  const search = async (type) => (type === "movie" ? [diary] : []);
  // El año de Prime (2016) desmiente la película de 2001; con año duro no hay resolución.
  const hard = await resolveStreamingEntity({ query: "El diario de Bridget Jones", year: 2016, search });
  assert.equal(hard?.exact ?? false, false);
  const soft = await resolveStreamingEntity({ query: "El diario de Bridget Jones", year: 2016, yearSoft: true, search });
  assert.equal(soft.entity.id, 634);
  assert.equal(soft.exact, true);
});

test("año blando (Prime): si el año casa con uno de los homónimos, gana ese", async () => {
  const old = { id: 1, title: "Orgullo y prejuicio", release_date: "2005-09-16", popularity: 50 };
  const recent = { id: 2, title: "Orgullo y prejuicio", release_date: "2026-01-01", popularity: 5 };
  const search = async (type) => (type === "movie" ? [old, recent] : []);
  const soft = await resolveStreamingEntity({ query: "Orgullo y prejuicio", year: 2026, yearSoft: true, search });
  assert.equal(soft.entity.id, 2);
});

test("año blando (Prime): sin año nunca acepta un título que empezó después del de la ficha", async () => {
  // Ficha de 2006 enviada como serie: la única serie homónima es de 2026.
  const series2026 = { id: 288672, name: "Orgullo y prejuicio", first_air_date: "2026-03-01", popularity: 80 };
  const search = async (type) => (type === "tv" ? [series2026] : []);
  const soft = await resolveStreamingEntity({ query: "Orgullo y prejuicio", year: 2006, yearSoft: true, expectedMediaType: "tv", search });
  assert.equal(soft?.exact ?? false, false);
  assert.notEqual(soft?.entity?.id, 288672);
});

test("año blando (Prime): lo resuelto sin año lleva yearRelaxed; lo que casa con el año, no", async () => {
  const diary = { id: 634, title: "El diario de Bridget Jones", release_date: "2001-04-13", popularity: 20 };
  const search = async (type) => (type === "movie" ? [diary] : []);
  const relaxed = await resolveStreamingEntity({ query: "El diario de Bridget Jones", year: 2016, yearSoft: true, search });
  assert.equal(relaxed.yearRelaxed, true);
  const matched = await resolveStreamingEntity({ query: "El diario de Bridget Jones", year: 2001, yearSoft: true, search });
  assert.equal(matched.yearRelaxed, undefined);
});

test("startsAfterYear: solo cuenta lo que empezó más de un año después", () => {
  assert.equal(startsAfterYear({ first_air_date: "2026-03-01" }, 2006), true);
  assert.equal(startsAfterYear({ release_date: "2007-01-01" }, 2006), false);
  assert.equal(startsAfterYear({ release_date: "2001-04-13" }, 2016), false);
  assert.equal(startsAfterYear({ release_date: "" }, 2006), false);
  assert.equal(startsAfterYear({ release_date: "2026-01-01" }, null), false);
});

// «Animales fantásticos: Los secretos de Dumbledore» en Prime Video. TMDb en
// español mete el número de la saga («… III. Los secretos de Dumbledore») y,
// sin contarlo como exacto, ganaba el documental «Animales fantásticos: Una
// historia natural» (2022) por la consulta recortada «Animales fantásticos».
const FANTASTIC_BEASTS = [
  { id: 338953, title: "Animales fantásticos III. Los secretos de Dumbledore", original_title: "Fantastic Beasts: The Secrets of Dumbledore", release_date: "2022-04-06", popularity: 20, vote_count: 6000 },
  { id: 338952, title: "Animales fantásticos II. Los crímenes de Grindelwald", original_title: "Fantastic Beasts: The Crimes of Grindelwald", release_date: "2018-11-14", popularity: 18, vote_count: 12000 },
  { id: 662244, title: "Animales fantásticos: Una historia natural", original_title: "Fantastic Beasts: A Natural History", release_date: "2022-03-03", popularity: 2, vote_count: 80 },
];

test("el número de saga que añade TMDb cuenta como exacto si el año casa", () => {
  assert.equal(isExactTitle(FANTASTIC_BEASTS[0], "Animales fantásticos: Los secretos de Dumbledore", "movie", { year: 2022 }), true);
  assert.equal(isExactTitle(FANTASTIC_BEASTS[1], "Animales fantásticos: Los crímenes de Grindelwald", "movie", { year: 2018 }), true);
  // Sin año no: el número podría ser de otra entrega.
  assert.equal(isExactTitle(FANTASTIC_BEASTS[0], "Animales fantásticos: Los secretos de Dumbledore", "movie"), false);
  // Otra entrega no: «Rocky II» no es «Rocky III», aunque cuadre el año.
  assert.equal(isExactTitle({ id: 1, title: "Rocky II", release_date: "1979-06-15" }, "Rocky III", "movie", { year: 1979 }), false);
  assert.equal(
    pickTmdbResult(FANTASTIC_BEASTS, "Animales fantásticos: Los secretos de Dumbledore", "movie", { exactOnly: true, year: 2022 }).id,
    338953,
  );
});

test("subtitleConflicts: un subtítulo distinto al de la ficha descarta el candidato", () => {
  const source = "Animales fantásticos: Los secretos de Dumbledore";
  assert.equal(subtitleConflicts(FANTASTIC_BEASTS[2], "movie", source), true);
  assert.equal(subtitleConflicts(FANTASTIC_BEASTS[0], "movie", source), false);
  // Sin subtítulo en alguno de los dos, no hay conflicto.
  assert.equal(subtitleConflicts({ id: 2, title: "Animales fantásticos y dónde encontrarlos" }, "movie", source), false);
  assert.equal(subtitleConflicts(FANTASTIC_BEASTS[2], "movie", "Animales fantásticos"), false);
  // «Suits: la clave del éxito» buscada como «Suits» sigue valiendo.
  assert.equal(subtitleConflicts({ id: 3, name: "Suits: la clave del éxito" }, "tv", "Suits: la clave del éxito"), false);
});

test("other TMDb names make a result exact only when the whole name matches", async () => {
  const haikyuu = { id: 60863, name: "Haikyuu!! Los ases del vóley", original_name: "ハイキュー!!", popularity: 40 };
  assert.equal(isExactTitle(haikyuu, "HAIKYU!!"), false);
  const [named] = await withOtherNames([haikyuu], async () => ["Haikyu!!", "Haikyuu!!: Second Season"]);
  assert.equal(isExactTitle(named, "HAIKYU!!"), true);
  assert.equal(matchedOtherName(named, "HAIKYU!!"), "Haikyu!!");
  assert.equal(isExactTitle(named, "Second Season"), false);
  assert.equal(matchedOtherName(named, "Otra cosa"), null);
});

test("other names are only looked up for the first recognized results, and failures are harmless", async () => {
  const asked = [];
  const known = (id) => ({ id, name: `Serie ${id}`, popularity: 10 });
  const results = [known(1), { id: 2, name: "Desconocida", popularity: 0.1, vote_count: 1 }, known(3), known(4)];
  const out = await withOtherNames(results, async (id) => {
    asked.push(id);
    if (id === 3) throw new Error("TMDb");
    return ["Alias"];
  }, 3);
  assert.deepEqual(asked, [1, 3]);
  assert.deepEqual(out.map((r) => r.otherNames), [["Alias"], undefined, undefined, undefined]);
});

test("withReliableAliases: en una consulta recortada un alias solo vale si no es por azar", () => {
  const exact = (item, query, type) => isExactTitle(withReliableAliases([item], query, type)[0], query, type);
  // El título de TMDb empieza por el trozo.
  const mushoku = { id: 94664, name: "Mushoku Tensei Jobless Reincarnation", otherNames: ["Mushoku Tensei"] };
  assert.equal(exact(mushoku, "Mushoku Tensei", "tv"), true);
  // El alias es largo: no coincide por casualidad.
  const reZero = { id: 65942, name: "Re:Zero - Empezar de cero en un mundo diferente", otherNames: ["Re:ZERO -Starting Life in Another World-"] };
  assert.equal(exact(reZero, "Re:ZERO -Starting Life in Another World", "tv"), true);
  assert.equal(exact({ id: 1, name: "Otra serie", otherNames: ["Marco"] }, "Marco", "tv"), false);
  // En las películas el trozo es la saga, no el título.
  const film = { id: 2, title: "Animales fantásticos y dónde encontrarlos", otherNames: ["Animales fantásticos"] };
  assert.equal(exact(film, "Animales fantásticos", "movie"), false);
});
