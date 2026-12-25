import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { setContentLocale } from "../language/activeLanguage.js";
import { fetchNextSearchBatch, searchTmdb } from "./tmdbSearch.js";

const movie = (id, title, votes = 5000) => ({
  id, title, vote_count: votes, popularity: 10, poster_path: "/p.jpg",
});

// Responde como TMDb: `pages["/search/movie|consulta|página"]`.
function mockTmdb(t, pages) {
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    const path = url.pathname.replace("/3", "");
    const { query, page, language } = Object.fromEntries(url.searchParams);
    const found = pages[`${path}|${query}|${page}`];
    const results = typeof found?.results === "function" ? found.results(language) : found?.results;
    return Response.json({ results: results || [], total_pages: found?.total_pages || 1 });
  });
}

test("junta los dos idiomas sin duplicar y se queda con el título en español", async (t) => {
  mockTmdb(t, {
    "/search/movie|inception|1": {
      results: (language) => [movie(1, language === "es-ES" ? "Origen" : "Inception")],
    },
  });
  const { items } = await searchTmdb({ query: " inception " });
  assert.deepEqual(items.map((item) => [item.id, item.title, item.title_en]), [[1, "Origen", "Inception"]]);
});

test("con la web en inglés, títulos, colecciones y páginas siguientes salen en inglés", async (t) => {
  setContentLocale("en-US");
  t.after(() => setContentLocale(null));
  const inLanguage = (es, en) => (language) => [movie(1, language === "es-ES" ? es : en)];
  mockTmdb(t, {
    "/search/movie|origen|1": { results: inLanguage("Origen", "Inception"), total_pages: 2 },
    "/search/movie|origen|2": { results: inLanguage("Origen 2", "Inception 2"), total_pages: 2 },
    "/search/collection|origen|1": {
      results: (language) => [{ id: 7, name: language === "es-ES" ? "Origen - Colección" : "Inception Collection" }],
    },
  });
  const { items, collections, remote } = await searchTmdb({ query: "origen" });
  assert.deepEqual(items.map((item) => [item.title, item.title_es]), [["Inception", "Origen"]]);
  assert.deepEqual(collections.map((item) => item.title), ["Inception Collection"]);
  assert.deepEqual((await fetchNextSearchBatch(remote)).map((item) => item.title), ["Inception 2"]);
});

test("con una errata reintenta por prefijo y no sigue paginando", async (t) => {
  mockTmdb(t, {
    "/search/movie|interstelar|1": { results: [movie(1, "Interstelar X", 0)] },
    "/search/movie|interstel|1": { results: [movie(2, "Interstellar", 30000), movie(3, "Otra cosa")], total_pages: 9 },
  });
  const { items, remote } = await searchTmdb({ query: "interstelar" });
  assert.deepEqual(items.map((item) => item.id), [2, 1]);
  assert.deepEqual(remote.endpoints, []);
});

test("la página siguiente avanza los endpoints hasta agotarlos", async (t) => {
  mockTmdb(t, {
    "/search/movie|love|1": { results: [movie(1, "Love")], total_pages: 2 },
    "/search/movie|love|2": { results: [movie(2, "Love 2")], total_pages: 2 },
  });
  const { remote } = await searchTmdb({ query: "love" });
  assert.equal(remote.endpoints.length, 1);
  const batch = await fetchNextSearchBatch(remote);
  assert.deepEqual(batch.map((item) => item.id), [2]);
  assert.deepEqual(remote.endpoints, []);
});

test("el Navbar y el modal de Continuar viendo comparten el motor", () => {
  for (const file of [
    "../../components/navigation/Navbar.jsx",
    "../../app/continue-watching/ContinueWatchingClient.jsx",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /searchTmdb\(\{/, file);
  }
});
