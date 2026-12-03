import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("./letterboxd-push.js", import.meta.url), "utf8");
const ORIGIN = "https://tsv.test";

const filmPage = ({ loggedIn = true, lid = "1skk", uid = "film:34722", csrf = "tok123" } = {}) => `
  <meta name="production:identifier" content="{&quot;lid&quot;:&quot;${lid}&quot;,&quot;uid&quot;:&quot;${uid}&quot;,&quot;type&quot;:&quot;film&quot;}">
  <script>supermodelCSRF = '${csrf}'; person = { username: "", loggedIn: false };</script>
  ${loggedIn ? '<script>person.username = "pablo"; person.loggedIn = true;</script>' : ""}`;

function load({ outbox, routes = {}, sent = [] }) {
  const calls = [];
  const store = { letterboxdPushSent: sent };
  const storage = {
    get: async (key) => ({ [key]: store[key] }),
    set: async (values) => Object.assign(store, values),
  };
  const context = vm.createContext({
    URL, URLSearchParams, AbortSignal, Error, Number, String, Boolean, Math, JSON, Set, Map, Array,
    fetch: async (url, init = {}) => {
      const key = `${init.method || "GET"} ${url}`;
      calls.push({ key, init, body: init.body ? (String(init.body).startsWith("{") ? JSON.parse(init.body) : String(init.body)) : null });
      if (key === `GET ${ORIGIN}/api/letterboxd/outbox`) return Response.json(outbox);
      if (key === `POST ${ORIGIN}/api/letterboxd/outbox/ack`) return Response.json({ ok: true });
      const route = routes[key];
      if (typeof route === "function") return route(init);
      if (!route) return new Response("not found", { status: 404 });
      return new Response(route.body ?? "", { status: route.status || 200 });
    },
  });
  vm.runInContext(`${source}\nthis.push = pushLetterboxdOutbox; this.parse = parseLetterboxdFilmPage;`, context);
  return {
    run: () => context.push({ origin: ORIGIN, syncToken: "sync", storage }),
    parse: context.parse,
    calls,
    store,
    ack: () => calls.find((call) => call.key === `POST ${ORIGIN}/api/letterboxd/outbox/ack`)?.body?.results,
    ackBody: () => calls.find((call) => call.key === `POST ${ORIGIN}/api/letterboxd/outbox/ack`)?.body,
  };
}

const FILM = { "GET https://letterboxd.com/tmdb/27205/": { body: filmPage() } };

test("lee identificador, CSRF y sesión de la ficha", () => {
  const { parse } = load({ outbox: { enabled: false, items: [] } });
  assert.deepEqual({ ...parse(filmPage()) }, { lid: "1skk", uid: "film:34722", csrf: "tok123", loggedIn: true });
  assert.equal(parse(filmPage({ loggedIn: false })).loggedIn, false);
});

test("opción apagada: no toca Letterboxd", async () => {
  const { run, calls } = load({ outbox: { enabled: false, items: [] } });
  assert.equal((await run()).enabled, false);
  assert.equal(calls.length, 1);
});

test("visionado: entrada de diario con nota en estrellas, me gusta y CSRF", async () => {
  const { run, calls, ack, store } = load({
    outbox: { enabled: true, items: [{ id: "a", action: "watch", tmdbId: 27205, date: "2026-11-28", rewatch: true, rating: 7, liked: true }] },
    routes: { ...FILM, "POST https://letterboxd.com/api/v0/production-log-entries": { body: "{}" } },
  });
  const result = await run();
  assert.equal(result.sent, 1);
  const entry = calls.find((call) => call.key.endsWith("/production-log-entries"));
  assert.equal(entry.init.headers["X-CSRF-TOKEN"], "tok123");
  assert.equal(entry.init.credentials, "include");
  assert.deepEqual(entry.body, {
    productionId: "1skk", diaryDetails: { diaryDate: "2026-11-28", rewatch: true }, tags: [], like: true, rating: 3.5,
  });
  assert.deepEqual(ack(), [{ id: "a", ok: true }]);
  assert.deepEqual(store.letterboxdPushSent, []);
});

test("nota, watchlist y me gusta van a sus rutas", async () => {
  const { run, calls } = load({
    outbox: {
      enabled: true,
      items: [
        { id: "r", action: "rate", tmdbId: 27205, rating: null },
        { id: "w", action: "watchlist", tmdbId: 27205, inWatchlist: true },
        { id: "l", action: "like", tmdbId: 27205, liked: false },
      ],
    },
    routes: {
      ...FILM,
      "PATCH https://letterboxd.com/api/v0/me/rate/1skk": { body: "{}" },
      "PATCH https://letterboxd.com/api/v0/me/watchlist/1skk": { body: "{}" },
      "POST https://letterboxd.com/s/film:34722/like/": { body: '{"result":true}' },
    },
  });
  assert.equal((await run()).sent, 3);
  assert.deepEqual(calls.find((call) => call.key.includes("/me/rate/")).body, { rating: null });
  assert.deepEqual(calls.find((call) => call.key.includes("/me/watchlist/")).body, { inWatchlist: true });
  assert.equal(calls.find((call) => call.key.includes("/like/")).body, "liked=false&__csrf=tok123");
  // Una sola resolución para la misma película.
  assert.equal(calls.filter((call) => call.key.includes("/tmdb/")).length, 1);
});

test("sin sesión en Letterboxd: no gasta intentos y suelta la reserva", async () => {
  const { run, ackBody } = load({
    outbox: { enabled: true, items: [{ id: "a", action: "watch", tmdbId: 27205, date: "2026-12-03", mergedIds: ["r"] }] },
    routes: { "GET https://letterboxd.com/tmdb/27205/": { body: filmPage({ loggedIn: false }) } },
  });
  assert.equal((await run()).code, "not_logged_in");
  // Ningún resultado (ni fallo): solo se sueltan las filas para otro dispositivo.
  assert.deepEqual(ackBody(), { results: [], skipped: ["a", "r"] });
});

test("película que no existe en Letterboxd: fallo sin reintento", async () => {
  const { run, ack } = load({ outbox: { enabled: true, items: [{ id: "a", action: "rate", tmdbId: 1, rating: 8 }] } });
  await run();
  assert.equal(ack()[0].retry, false);
});

test("error pasajero: se reintenta y no queda apuntado", async () => {
  const { run, ack, store } = load({
    outbox: { enabled: true, items: [{ id: "a", action: "watch", tmdbId: 27205, date: "2026-11-28" }] },
    routes: { ...FILM, "POST https://letterboxd.com/api/v0/production-log-entries": { status: 503 } },
  });
  await run();
  assert.equal(ack()[0].ok, false);
  assert.equal(ack()[0].retry, true);
  assert.deepEqual(store.letterboxdPushSent, []);
});

test("entrada ya enviada cuya confirmación se perdió: no se repite", async () => {
  const { run, calls, ack } = load({
    sent: ["a"],
    outbox: { enabled: true, items: [{ id: "a", action: "watch", tmdbId: 27205, date: "2026-11-28" }] },
    routes: FILM,
  });
  await run();
  assert.equal(calls.some((call) => call.key.includes("letterboxd.com")), false);
  assert.deepEqual(ack(), [{ id: "a", ok: true }]);
});

test("reseña: texto y spoiler sin entrada de diario", async () => {
  const { run, calls } = load({
    outbox: { enabled: true, items: [{ id: "c", action: "review", tmdbId: 27205, body: " Buena ", spoiler: true }] },
    routes: { ...FILM, "POST https://letterboxd.com/api/v0/production-log-entries": { body: "{}" } },
  });
  await run();
  assert.deepEqual(calls.find((call) => call.key.endsWith("/production-log-entries")).body, {
    productionId: "1skk", review: { text: "Buena", containsSpoilers: true }, tags: [],
  });
});

test("visionado con reseña: una sola entrada del diario que confirma las dos filas", async () => {
  const { run, calls, ack } = load({
    outbox: { enabled: true, items: [{
      id: "a", action: "watch", tmdbId: 27205, date: "2026-11-30", rewatch: false, rating: 8, liked: true,
      review: { body: " Muy buena ", spoiler: false }, mergedIds: ["r"],
    }] },
    routes: { ...FILM, "POST https://letterboxd.com/api/v0/production-log-entries": { body: "{}" } },
  });
  const result = await run();
  const entries = calls.filter((call) => call.key.endsWith("/production-log-entries"));
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].body, {
    productionId: "1skk", diaryDetails: { diaryDate: "2026-11-30", rewatch: false }, tags: [], like: true, rating: 4,
    review: { text: "Muy buena", containsSpoilers: false },
  });
  assert.deepEqual(ack(), [{ id: "a", ok: true }, { id: "r", ok: true }]);
  assert.equal(result.skipped, 0);
});

test("visionado con reseña ya enviado cuya confirmación se perdió: confirma también la reseña", async () => {
  const { run, ack } = load({
    sent: ["a"],
    outbox: { enabled: true, items: [{ id: "a", action: "watch", tmdbId: 27205, date: "2026-11-30", review: { body: "x" }, mergedIds: ["r"] }] },
    routes: FILM,
  });
  await run();
  assert.deepEqual(ack(), [{ id: "a", ok: true }, { id: "r", ok: true }]);
});

test("reseña sola: lleva la nota y el me gusta actuales", async () => {
  const { run, calls } = load({
    outbox: { enabled: true, items: [{ id: "c", action: "review", tmdbId: 27205, body: "Buena", spoiler: false, rating: 6, liked: true }] },
    routes: { ...FILM, "POST https://letterboxd.com/api/v0/production-log-entries": { body: "{}" } },
  });
  await run();
  assert.deepEqual(calls.find((call) => call.key.endsWith("/production-log-entries")).body, {
    productionId: "1skk", review: { text: "Buena", containsSpoilers: false }, tags: [], rating: 3, like: true,
  });
});
