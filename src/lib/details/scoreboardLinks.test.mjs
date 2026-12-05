import assert from "node:assert/strict";
import test from "node:test";

import { linksWithoutVisibleScores, visibleScoreSources } from "./scoreboardLinks.js";

const SCORE_LINKS = {
  tmdb: "https://www.themoviedb.org/movie/1",
  trakt: "https://trakt.tv/movies/x",
  imdb: "https://www.imdb.com/title/tt0000001/",
  rt: "https://www.rottentomatoes.com/m/x",
  mc: "https://www.metacritic.com/movie/x",
  lb: "https://letterboxd.com/film/x/",
};

const ALL = { tmdb: {}, trakt: {}, imdb: {}, rt: {}, mc: {}, lb: {} };

const BASE = [
  { id: "web", label: "Web oficial", href: "https://example.com" },
  { id: "jw", label: "JustWatch", href: "https://www.justwatch.com/x" },
  { id: "lb", label: "Letterboxd", href: SCORE_LINKS.lb },
  { id: "fa", label: "FilmAffinity", href: "https://www.filmaffinity.com/x" },
];

const ids = (links) => links.map((link) => link.id);

test("película en el móvil con Letterboxd, Trakt e IMDb: enlaces con TMDb y sin esas tres", () => {
  const visible = visibleScoreSources({
    phone: true,
    phoneScores: ["lb", "trakt", "imdb"],
    available: ALL,
  });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.ok(ids(links).includes("tmdb"));
  for (const key of ["lb", "trakt", "imdb"]) assert.ok(!ids(links).includes(key), key);
  // Rotten Tomatoes y Metacritic tampoco se ven en el marcador: van a enlaces.
  assert.ok(ids(links).includes("rt"));
  assert.ok(ids(links).includes("mc"));
});

test("móvil por defecto (TMDb, Trakt, IMDb): Letterboxd sigue en su sitio", () => {
  const visible = visibleScoreSources({ phone: true, phoneScores: null, available: ALL });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa", "rt", "mc"]);
});

test("móvil: la elegida sin nota cede su puesto a TMDb, como en el marcador", () => {
  const visible = visibleScoreSources({
    phone: true,
    phoneScores: ["rt", "trakt", "imdb"],
    available: { ...ALL, rt: null },
  });
  assert.deepEqual([...visible].sort(), ["imdb", "tmdb", "trakt"]);
});

test("escritorio: TMDb, Trakt e IMDb siempre; Letterboxd quita a Metacritic", () => {
  const visible = visibleScoreSources({ phone: false, phoneScores: ["lb"], available: ALL });
  assert.deepEqual([...visible].sort(), ["imdb", "lb", "rt", "tmdb", "trakt"]);
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "fa", "mc"]);
});

test("escritorio en una serie sin notas de RT ni Metacritic: esos enlaces sí salen", () => {
  const visible = visibleScoreSources({
    phone: false,
    available: { tmdb: {}, trakt: {}, imdb: {}, rt: null, mc: null, lb: null },
  });
  const links = linksWithoutVisibleScores(BASE.filter((l) => l.id !== "lb"), {
    visible,
    scoreLinks: { ...SCORE_LINKS, lb: null },
  });
  assert.deepEqual(ids(links), ["web", "jw", "fa", "rt", "mc"]);
});

test("sin URL no se añade el enlace de la fuente oculta", () => {
  const visible = visibleScoreSources({ phone: true, phoneScores: ["imdb"], available: ALL });
  const links = linksWithoutVisibleScores([], { visible, scoreLinks: { tmdb: null, trakt: SCORE_LINKS.trakt } });
  assert.deepEqual(ids(links), ["trakt"]);
  assert.equal(links[0].key, "trakt");
  assert.equal(links[0].icon, "/logo-Trakt.png");
});

test("barra ancha sin RT, Metacritic ni Letterboxd (portada backdrop): esos tres van a enlaces", () => {
  const visible = visibleScoreSources({ phone: false, available: ALL, optional: false });
  assert.deepEqual([...visible].sort(), ["imdb", "tmdb", "trakt"]);
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa", "rt", "mc"]);
});

test("vista lateral en vista teléfono con Letterboxd, Trakt e IMDb: TMDb y Metacritic en enlaces", () => {
  // En la vista teléfono las no elegidas llegan sin insignia (null).
  const visible = visibleScoreSources({
    phone: true,
    phoneScores: ["lb", "trakt", "imdb"],
    available: { tmdb: {}, trakt: {}, imdb: {}, rt: null, mc: null, lb: {} },
  });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "fa", "tmdb", "rt", "mc"]);
});
