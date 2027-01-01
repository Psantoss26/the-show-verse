import assert from "node:assert/strict";
import test from "node:test";

import {
  cleanSearchTitle,
  stripEditionSuffix,
  beforeColon,
  isEpisodeMarkerOnly,
  buildQueryVariants,
  showNameFromTab,
  isBarePlatformName,
  buildRankedQueryVariants,
} from "./queryVariants.js";

test("isBarePlatformName detecta nombres de plataforma sueltos", () => {
  assert.equal(isBarePlatformName("Netflix"), true);
  assert.equal(isBarePlatformName("netflix"), true);
  assert.equal(isBarePlatformName("Disney+"), true);
  assert.equal(isBarePlatformName("Prime Video"), true);
  assert.equal(isBarePlatformName("Stranger Things"), false);
  assert.equal(isBarePlatformName("Interstellar"), false);
});

test("buildQueryVariants descarta 'Netflix' (no genera consulta basura)", () => {
  // Caso real: la extensión cayó al título de pestaña 'Netflix'.
  assert.deepEqual(buildQueryVariants({ mainTitle: "Netflix", tabTitle: "Netflix" }), []);
});

test("buildQueryVariants descarta el nombre de plataforma pero conserva el título real", () => {
  const v = buildQueryVariants({ showName: "Stranger Things", mainTitle: "Netflix" });
  assert.deepEqual(v, ["Stranger Things"]);
});

test("showNameFromTab extrae el nombre de la serie del título de la pestaña", () => {
  assert.equal(showNameFromTab("Stranger Things - Netflix"), "Stranger Things");
  assert.equal(showNameFromTab("Watch The Bear | Max"), "The Bear");
  assert.equal(showNameFromTab("The Mandalorian | Disney+"), "The Mandalorian");
  assert.equal(showNameFromTab("Ver La Casa de Papel · Netflix"), "La Casa de Papel");
  assert.equal(showNameFromTab("The Boys - Prime Video"), "The Boys");
  assert.equal(showNameFromTab(""), "");
});

test("buildQueryVariants usa el tabTitle como nombre de serie cuando mainTitle es el episodio", () => {
  // Caso real (S2): plataforma sin artist/album -> mainTitle es el EPISODIO,
  // la serie solo aparece en el título de la pestaña.
  const v = buildQueryVariants({
    showName: "",
    mainTitle: "The Vanishing of Will Byers",
    tabTitle: "Stranger Things - Netflix",
    isSeries: true,
  });
  assert.equal(v[0], "Stranger Things"); // la serie se prueba PRIMERO
  assert.ok(v.includes("The Vanishing of Will Byers")); // el episodio sigue como respaldo
});

test("buildQueryVariants usa queueTitle/albumArtist como nombre de serie (caso Android Netflix)", () => {
  // Netflix Android: title = EPISODIO, la serie está en queueTitle. Debe incluir
  // 'Stranger Things' como candidato de consulta.
  const v = buildQueryVariants({
    mainTitle: "Capítulo cuatro: Querido Billy",
    queueTitle: "Stranger Things",
    isSeries: false, // Android no manda season/episode aquí (no hay dígitos)
  });
  assert.ok(
    v.includes("Stranger Things"),
    `esperaba 'Stranger Things' en ${JSON.stringify(v)}`,
  );
  // El nombre de serie se prueba ANTES que el troceo del episodio ('Capítulo cuatro').
  assert.ok(
    v.indexOf("Stranger Things") < v.indexOf("Capítulo cuatro"),
    `'Stranger Things' debe ir antes que 'Capítulo cuatro' en ${JSON.stringify(v)}`,
  );
});

test("buildQueryVariants usa albumArtist cuando falta queueTitle", () => {
  const v = buildQueryVariants({
    mainTitle: "Dear Billy",
    albumArtist: "Stranger Things",
    isSeries: true,
  });
  assert.equal(v[0], "Stranger Things");
});

test("buildQueryVariants NO regresiona películas (mainTitle primero)", () => {
  const v = buildQueryVariants({
    mainTitle: "Interstellar",
    tabTitle: "Interstellar - Netflix",
    isSeries: false,
  });
  assert.equal(v[0], "Interstellar");
});

test("buildQueryVariants prioriza showName sobre tab y mainTitle en series", () => {
  const v = buildQueryVariants({
    showName: "The Boys",
    mainTitle: "The Boys",
    tabTitle: "The Boys - Prime Video",
    episodeName: "Episode 1",
    isSeries: true,
  });
  assert.equal(v[0], "The Boys");
});

test("cleanSearchTitle quita prefijos de plataforma (incl. los nuevos)", () => {
  assert.equal(cleanSearchTitle("Netflix - Stranger Things"), "Stranger Things");
  assert.equal(cleanSearchTitle("Crunchyroll: One Piece"), "One Piece");
  assert.equal(cleanSearchTitle("Movistar+ | La Unidad"), "La Unidad");
  assert.equal(cleanSearchTitle("SkyShowtime · Yellowstone"), "Yellowstone");
  assert.equal(cleanSearchTitle("Apple TV+ - Ted Lasso"), "Ted Lasso");
});

test("cleanSearchTitle quita descriptores de temporada/episodio y año final", () => {
  assert.equal(cleanSearchTitle("The Bear - Temporada 2"), "The Bear");
  assert.equal(cleanSearchTitle("Dark: S1 E3"), "Dark");
  assert.equal(cleanSearchTitle("Dune (2021)"), "Dune");
  // No confundir un número que forma parte del título con un año.
  assert.equal(cleanSearchTitle("Blade Runner 2049"), "Blade Runner 2049");
});

test("cleanSearchTitle limpia la basura de Crunchyroll (caso real del 404)", () => {
  // Caso reportado: episodio de anime en Crunchyroll.
  assert.equal(
    cleanSearchTitle("Temporada 1 Libre y sin ataduras - Ver en Crunchyroll en castellano"),
    "Libre y sin ataduras",
  );
  assert.equal(
    cleanSearchTitle("One Piece - Ver en Crunchyroll en castellano"),
    "One Piece",
  );
  assert.equal(cleanSearchTitle("Attack on Titan en castellano"), "Attack on Titan");
  assert.equal(cleanSearchTitle("Naruto (Sub)"), "Naruto");
  assert.equal(cleanSearchTitle("Watch One Piece on Crunchyroll"), "Watch One Piece");
});

test("cleanSearchTitle quita prefijos de temporada/episodio al principio", () => {
  assert.equal(cleanSearchTitle("Temporada 1 The Bear"), "The Bear");
  assert.equal(cleanSearchTitle("Episodio 5: Fishes"), "Fishes");
  assert.equal(cleanSearchTitle("Temporada 2 Episodio 5 - The Bear"), "The Bear");
  // No debe tocar una serie cuyo nombre EMPIEZA por una palabra parecida sin número.
  assert.equal(cleanSearchTitle("Temporada de caza"), "Temporada de caza");
});

test("cleanSearchTitle NO regresiona los casos previos", () => {
  assert.equal(cleanSearchTitle("The Bear - Temporada 2"), "The Bear");
  assert.equal(cleanSearchTitle("Dune (2021)"), "Dune");
  assert.equal(cleanSearchTitle("Blade Runner 2049"), "Blade Runner 2049");
  assert.equal(cleanSearchTitle("Crunchyroll: One Piece"), "One Piece");
});

test("stripEditionSuffix elimina ediciones/formatos/paréntesis finales", () => {
  assert.equal(stripEditionSuffix("Avatar (2009)"), "Avatar");
  assert.equal(stripEditionSuffix("Blade Runner [4K]"), "Blade Runner");
  assert.equal(stripEditionSuffix("El Señor de los Anillos - Edición extendida"), "El Señor de los Anillos");
  assert.equal(stripEditionSuffix("Interstellar: IMAX"), "Interstellar");
});

test("beforeColon devuelve la parte previa a los dos puntos", () => {
  assert.equal(beforeColon("Peaky Blinders: El hombre inmortal"), "Peaky Blinders");
  assert.equal(beforeColon("Sin dos puntos"), "");
});

test("buildQueryVariants ordena, deduplica y añade la parte antes de ':'", () => {
  // Serie con episodio pegado en el título principal (sin marcador de temporada).
  const v = buildQueryVariants({
    showName: "",
    mainTitle: "Peaky Blinders: El hombre inmortal",
  });
  assert.deepEqual(v, ["Peaky Blinders: El hombre inmortal", "Peaky Blinders"]);
});

test("buildQueryVariants prueba showName y mainTitle si difieren", () => {
  const v = buildQueryVariants({ showName: "The Office", mainTitle: "Diversity Day" });
  assert.ok(v.includes("The Office"));
  assert.ok(v.includes("Diversity Day"));
  assert.equal(v[0], "The Office");
});

test("buildQueryVariants ignora vacíos y limita a 4", () => {
  const v = buildQueryVariants({ showName: "Dune (2021)", mainTitle: "" });
  assert.ok(v.length >= 1 && v.length <= 4);
  assert.equal(v[0], "Dune");
});

test("buildRankedQueryVariants marca de qué texto sale cada consulta", () => {
  const variants = buildRankedQueryVariants({ mainTitle: "Animales fantásticos: Los secretos de Dumbledore" });
  const cut = variants.find((v) => v.query === "Animales fantásticos");
  assert.ok(cut);
  assert.equal(cut.source, "Animales fantásticos: Los secretos de Dumbledore");
});

// Fallo real: un episodio de Netflix lanzado desde «Seguir viendo» se detectó como
// el título «T4», recortado del marcador «T4:E1».
test("un marcador de temporada/episodio nunca se busca como serie", () => {
  const marker = /^(?:(?:T|S|E|Temp|Ep)\.?\s*\d+[\s:·.,x-]*)+$/i;
  for (const input of [
    { mainTitle: "El regreso", isSeries: true, weakCandidates: ["T4:E1 - El regreso"] },
    { mainTitle: "El regreso", isSeries: true, weakCandidates: ["T4 · E1", "T4:E1"] },
    { showName: "T4", mainTitle: "El regreso" },
    { mainTitle: "El regreso", isSeries: true, weakCandidates: ["Temp. 4: Ep. 1"] },
    { showName: "S4:", mainTitle: "El regreso", isSeries: true },
  ]) {
    const queries = buildRankedQueryVariants(input).map((v) => v.query);
    assert.deepEqual(queries.filter((q) => marker.test(q)), [], JSON.stringify(input));
    assert.ok(queries.includes("El regreso"), JSON.stringify(queries));
  }
});

test("isEpisodeMarkerOnly distingue marcadores de títulos", () => {
  for (const t of ["T4", "t4:", "S4 E1", "T4:E1", "T4 · E1", "E12", "Temporada 4", "Ep. 3", "4x05",
    "Temp. 4", "Cap. 1", "T4:Cap. 1", "T4 • E1", "T4/E1", "Épisode 1", "Episódio 1",
    "Stagione 4", "4.ª temporada"]) {
    assert.equal(isEpisodeMarkerOnly(t), true, t);
  }
  for (const t of ["T2 Trainspotting", "S1m0ne", "Se7en", "E.T.", "The 100", "1923", "", null]) {
    assert.equal(isEpisodeMarkerOnly(t), false, String(t));
  }
});

test("los dos puntos pegados son parte del nombre, no un separador", () => {
  assert.equal(beforeColon("Re:ZERO -Starting Life in Another World-"), "");
  assert.equal(beforeColon("Stranger Things: Capítulo uno"), "Stranger Things");
  const queries = buildQueryVariants({ mainTitle: "Re:ZERO -Starting Life in Another World- Cortos", isSeries: true });
  assert.ok(!queries.includes("Re"));
});

test("los cortos de una serie se buscan también como la serie", () => {
  assert.equal(
    stripEditionSuffix("Re:ZERO -Starting Life in Another World- Cortos"),
    "Re:ZERO -Starting Life in Another World",
  );
  assert.equal(stripEditionSuffix("Cortos"), "Cortos");
  assert.equal(stripEditionSuffix("Serie - Cortos de verano"), "Serie - Cortos de verano");
});
