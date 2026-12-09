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

const ALL = { tmdb: {}, trakt: {}, imdb: {}, rt: {}, mc: {} };

const BASE = [
  { id: "web", label: "Web oficial", href: "https://example.com" },
  { id: "jw", label: "JustWatch", href: "https://www.justwatch.com/x" },
  // Letterboxd ya no tiene nota en el marcador: su enlace es uno más.
  { id: "lb", label: "Letterboxd", href: SCORE_LINKS.lb },
  { id: "fa", label: "FilmAffinity", href: "https://www.filmaffinity.com/x" },
];

const ids = (links) => links.map((link) => link.id);

test("película en el móvil con Metacritic, Trakt e IMDb: enlaces con TMDb y sin esas tres", () => {
  const visible = visibleScoreSources({
    phone: true,
    phoneScores: ["mc", "trakt", "imdb"],
    available: ALL,
  });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.ok(ids(links).includes("tmdb"));
  for (const key of ["mc", "trakt", "imdb"]) assert.ok(!ids(links).includes(key), key);
  // Rotten Tomatoes no se ve en el marcador: va a enlaces. Letterboxd es un enlace normal.
  assert.ok(ids(links).includes("rt"));
  assert.ok(ids(links).includes("lb"));
});

test("móvil por defecto (TMDb, Trakt, IMDb): el enlace de Letterboxd sigue en su sitio", () => {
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

test("escritorio: TMDb, Trakt, IMDb, Rotten Tomatoes y Metacritic en el marcador", () => {
  const visible = visibleScoreSources({ phone: false, available: ALL });
  assert.deepEqual([...visible].sort(), ["imdb", "mc", "rt", "tmdb", "trakt"]);
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa"]);
});

test("escritorio en una serie sin notas de RT ni Metacritic: esos enlaces sí salen", () => {
  const visible = visibleScoreSources({
    phone: false,
    available: { tmdb: {}, trakt: {}, imdb: {}, rt: null, mc: null },
  });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa", "rt", "mc"]);
});

test("sin URL no se añade el enlace de la fuente oculta", () => {
  const visible = visibleScoreSources({ phone: true, phoneScores: ["imdb"], available: ALL });
  const links = linksWithoutVisibleScores([], { visible, scoreLinks: { tmdb: null, trakt: SCORE_LINKS.trakt } });
  assert.deepEqual(ids(links), ["trakt"]);
  assert.equal(links[0].key, "trakt");
  assert.equal(links[0].icon, "/logo-Trakt.png");
});

test("barra ancha sin RT ni Metacritic (portada backdrop): esos dos van a enlaces", () => {
  const visible = visibleScoreSources({ phone: false, available: ALL, optional: false });
  assert.deepEqual([...visible].sort(), ["imdb", "tmdb", "trakt"]);
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa", "rt", "mc"]);
});

test("vista lateral en vista teléfono con Metacritic, Trakt e IMDb: TMDb y Rotten Tomatoes en enlaces", () => {
  // En la vista teléfono las no elegidas llegan sin insignia (null).
  const visible = visibleScoreSources({
    phone: true,
    phoneScores: ["mc", "trakt", "imdb"],
    available: { tmdb: {}, trakt: {}, imdb: {}, rt: null, mc: {} },
  });
  const links = linksWithoutVisibleScores(BASE, { visible, scoreLinks: SCORE_LINKS });
  assert.deepEqual(ids(links), ["web", "jw", "lb", "fa", "tmdb", "rt"]);
});
