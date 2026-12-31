import test from "node:test";
import assert from "node:assert/strict";
import { loadGeneralReleases, addOwnReleases } from "./releasesLoader.js";

const RANGE = { start: "2026-12-28", end: "2027-12-31", language: "es-ES" };
const spain = (...dates) => ({
  results: [
    {
      iso_3166_1: "ES",
      release_dates: dates.map(([date, type]) => ({ release_date: `${date}T00:00:00.000Z`, type })),
    },
  ],
});
const movie = (id, popularity, extra = {}) => ({
  id,
  title: `Película ${id}`,
  poster_path: `/${id}.jpg`,
  backdrop_path: null,
  release_date: "2027-01-15",
  popularity,
  overview: "No viaja al cliente",
  ...extra,
});

// TMDb simulado: páginas de `discover`, fechas por película y fichas.
function tmdb({ pages = [[]], dates = {}, details = {} }) {
  const calls = [];
  const fetchJson = async (path) => {
    calls.push(path);
    const url = new URL(path, "http://tmdb.test");
    if (url.pathname === "/discover/movie") {
      const results = pages[Number(url.searchParams.get("page")) - 1];
      return results ? { results, total_pages: pages.length } : null;
    }
    const [, , id, sub] = url.pathname.split("/");
    return (sub ? dates[id] : details[id]) ?? null;
  };
  return { calls, fetchJson };
}

test("la lista general lleva la fecha española y solo lo que pinta la tarjeta", async () => {
  const { fetchJson } = tmdb({
    pages: [[movie(1, 90)]],
    dates: { 1: spain(["2027-01-22", 3]) },
  });
  const releases = await loadGeneralReleases({ ...RANGE, fetchJson, fetchAnticipated: async () => [] });
  assert.deepEqual(releases, [
    {
      id: 1,
      media_type: "movie",
      title: "Película 1",
      release_date: "2027-01-22",
      poster_path: "/1.jpg",
      backdrop_path: null,
      popularity: 90,
      international: false,
    },
  ]);
});

test("deja de pedir páginas al bajar de la popularidad mínima", async () => {
  const pages = Array.from({ length: 9 }, (_, index) => [movie(index + 1, index < 4 ? 50 : 1)]);
  const { calls, fetchJson } = tmdb({ pages });
  await loadGeneralReleases({ ...RANGE, fetchJson, fetchAnticipated: async () => [] });
  const asked = calls.filter((path) => path.startsWith("/discover")).length;
  assert.ok(asked >= 5 && asked < 9, `${asked} páginas`);
});

test("sin sus fechas, una película se queda con la que trae si cae en la ventana", async () => {
  const { fetchJson } = tmdb({
    pages: [[movie(1, 90), movie(2, 80, { release_date: "2026-02-01" })]],
  });
  const releases = await loadGeneralReleases({ ...RANGE, fetchJson, fetchAnticipated: async () => [] });
  assert.deepEqual(releases.map(({ id }) => id), [1]);
});

test("las esperadas sin fecha española entran con la internacional", async () => {
  const { fetchJson } = tmdb({
    pages: [[movie(1, 90)]],
    dates: { 1: spain(["2027-01-22", 3]) },
    details: {
      7: movie(7, 40, { release_date: "2027-07-01", release_dates: { results: [] } }),
      8: movie(8, 40, { release_date: "2029-07-01", release_dates: { results: [] } }),
    },
  });
  const releases = await loadGeneralReleases({ ...RANGE, fetchJson, fetchAnticipated: async () => [1, 7, 8] });
  assert.deepEqual(
    releases.map(({ id, release_date, international }) => [id, release_date, international]),
    [[1, "2027-01-22", false], [7, "2027-07-01", true]],
  );
});

test("si Trakt no responde, quedan los estrenos de TMDb", async () => {
  const { fetchJson } = tmdb({ pages: [[movie(1, 90)]] });
  const fetchAnticipated = async () => {
    throw new Error("Trakt caído");
  };
  const releases = await loadGeneralReleases({ ...RANGE, fetchJson, fetchAnticipated });
  assert.equal(releases.length, 1);
});

test("si TMDb no responde, falla: una lista vacía se quedaría en la caché", async () => {
  await assert.rejects(
    loadGeneralReleases({ ...RANGE, fetchJson: async () => null, fetchAnticipated: async () => [] }),
  );
});

test("las tuyas entran aunque no las busque nadie, sin volver a pedir las que ya están", async () => {
  const { calls, fetchJson } = tmdb({
    details: { 5: movie(5, 0.3, { poster_path: null, release_dates: spain(["2027-03-05", 3]) }) },
  });
  const own = await addOwnReleases({
    ...RANGE,
    fetchJson,
    releases: [{ id: 1, release_date: "2027-01-22", title: "Película 1" }],
    items: [
      { id: 1, media_type: "movie", release_date: "2027-01-15" },
      { id: 5, media_type: "movie", release_date: "2027-03-01" },
      { id: 5, media_type: "movie", release_date: "2027-03-01" },
      { id: 6, media_type: "movie", release_date: "1999-03-01" },
      { id: 9, media_type: "tv" },
    ],
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(
    own.map(({ id, release_date, mine }) => [id, release_date, mine]),
    [[1, "2027-01-22", true], [5, "2027-03-05", true]],
  );
});
