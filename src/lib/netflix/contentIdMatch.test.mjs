import assert from "node:assert/strict";
import test from "node:test";

import { episodeRuntimeContradicts, movieYearContradicts, pickContentMatch } from "./contentIdMatch.js";

const episode = { scope: "user", source: "auto", tmdbId: 66732, mediaType: "tv", season: 4, episode: 5 };
const movie = { scope: "global", source: null, tmdbId: 324552, mediaType: "movie", season: null, episode: null };

test("sin contradicciones, el título del id se usa tal cual", () => {
  assert.equal(pickContentMatch(episode, { season: 4, episode: 5, seriesEvidence: true }), episode);
  assert.equal(pickContentMatch(episode, {}), episode);
  assert.equal(pickContentMatch(movie, { clientSaysMovie: true }), movie);
  assert.equal(pickContentMatch(null, {}), null);
});

test("el reproductor manda sobre lo automático y el consenso", () => {
  // Otro episodio u otra temporada en pantalla: el id ya no es lo que se aprendió.
  assert.equal(pickContentMatch(episode, { season: 4, episode: 6 }), null);
  assert.equal(pickContentMatch(episode, { season: 3, episode: 5 }), null);
  // Película según el cliente frente a serie en el mapa, y al revés.
  assert.equal(pickContentMatch(episode, { clientSaysMovie: true }), null);
  assert.equal(pickContentMatch(movie, { seriesEvidence: true }), null);
  assert.equal(pickContentMatch(movie, { episode: 2 }), null);
});

test("los vetos y las reglas del usuario ganan a lo aprendido", () => {
  assert.equal(pickContentMatch(episode, { rejected: new Set(["tv:66732"]) }), null);
  assert.equal(pickContentMatch(episode, { override: { tmdbId: 1, mediaType: "tv" } }), null);
  assert.equal(pickContentMatch(episode, { override: { tmdbId: 66732, mediaType: "tv" } }), episode);
});

test("la corrección del propio usuario para ese id manda siempre", () => {
  const corrected = { ...episode, source: "correction" };
  assert.equal(
    pickContentMatch(corrected, {
      season: 1, episode: 1, clientSaysMovie: true,
      rejected: new Set(["tv:66732"]), override: { tmdbId: 1, mediaType: "tv" },
    }),
    corrected,
  );
  // La corrección de OTRO usuario no: solo cuenta dentro del consenso.
  assert.equal(pickContentMatch({ ...corrected, scope: "global" }, { episode: 1 }), null);
});

test("una serie sin episodio concreto no se acepta nunca", () => {
  assert.equal(pickContentMatch({ ...episode, episode: null, source: "correction" }, {}), null);
});

test("un id que da el propio reproductor no se descarta por la numeración de la plataforma", () => {
  const tmdb = { ...episode, season: 4, episode: 23 };
  // Netflix dice T6:E82 para el S4E23 de TMDb.
  assert.equal(pickContentMatch(tmdb, { season: 6, episode: 82 }), null);
  assert.equal(pickContentMatch(tmdb, { season: 6, episode: 82, trustedId: true }), tmdb);
  // El tipo sí cuenta.
  assert.equal(pickContentMatch(tmdb, { clientSaysMovie: true, trustedId: true }), null);
});

test("una película del mapa con otro año que la ficha no vale; la corrección del usuario sí", () => {
  const vacation = { scope: "user", source: "auto", tmdbId: 296099, mediaType: "movie", season: null, episode: null };
  // La ficha dice 2006 y el mapa guardó «Vacaciones» (2015): se busca de nuevo.
  assert.equal(pickContentMatch(vacation, { clientSaysMovie: true, year: 2006, contentYear: 2015 }), null);
  // Mismo año (o uno de margen), o sin uno de los dos años: se usa.
  assert.equal(pickContentMatch(vacation, { year: 2015, contentYear: 2015 }), vacation);
  assert.equal(pickContentMatch(vacation, { year: 2016, contentYear: 2015 }), vacation);
  assert.equal(pickContentMatch(vacation, { year: null, contentYear: 2015 }), vacation);
  assert.equal(pickContentMatch(vacation, { year: 2006, contentYear: null }), vacation);
  // Lo que corrigió el propio usuario para ese id manda siempre.
  const corrected = { ...vacation, source: "correction" };
  assert.equal(pickContentMatch(corrected, { year: 2006, contentYear: 2015 }), corrected);
  // En series el año de la plataforma no se compara.
  assert.equal(pickContentMatch(episode, { year: 2006, contentYear: 2016 }), episode);
});

test("movieYearContradicts: solo películas, con un año de margen", () => {
  assert.equal(movieYearContradicts("movie", 2006, 2015), true);
  assert.equal(movieYearContradicts("movie", 2014, 2015), false);
  assert.equal(movieYearContradicts("tv", 2006, 2015), false);
  assert.equal(movieYearContradicts("movie", undefined, 2015), false);
  assert.equal(movieYearContradicts("movie", "2006", "2015"), true);
});

test("pickContentMatch: una serie que no se emitía el año de la ficha no vale", () => {
  const miniseries1995 = { tmdbId: 164, mediaType: "tv", season: 1, episode: 1, scope: "user", source: "auto" };
  const span1995 = { first: 1995, last: 1995, ongoing: false };
  assert.equal(pickContentMatch(miniseries1995, { year: 2026, contentYear: span1995, trustedId: true }), null);
  assert.equal(pickContentMatch(miniseries1995, { year: 1995, contentYear: span1995, trustedId: true }), miniseries1995);
  // Serie larga en emisión: el año de la última temporada vale.
  const long = { first: 2005, last: 2026, ongoing: true };
  assert.equal(pickContentMatch(miniseries1995, { year: 2026, contentYear: long, trustedId: true }), miniseries1995);
  // Corregida a mano: manda igual.
  const corrected = { ...miniseries1995, source: "correction" };
  assert.equal(pickContentMatch(corrected, { year: 2026, contentYear: span1995 }), corrected);
});

test("un vídeo de película desmiente un episodio de menos de la mitad", () => {
  assert.equal(episodeRuntimeContradicts(8100, 25), true);
  // Final largo, episodio doble y episodio corriente: no.
  assert.equal(episodeRuntimeContradicts(9000, 142), false);
  assert.equal(episodeRuntimeContradicts(5400, 45), false);
  assert.equal(episodeRuntimeContradicts(3600, 25), false);
  // Sin duración o sin dato en TMDb no se opina.
  assert.equal(episodeRuntimeContradicts(null, 25), false);
  assert.equal(episodeRuntimeContradicts(8100, null), false);
  assert.equal(episodeRuntimeContradicts(8100, 0), false);
});
