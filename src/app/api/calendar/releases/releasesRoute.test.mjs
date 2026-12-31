import assert from "node:assert/strict";
import test from "node:test";
import { createReleasesHandler } from "./handler.js";

const ask = async (query, { credentials = false, loader } = {}) => {
  const calls = [];
  const handler = createReleasesHandler({
    getReleases: async (options) => {
      calls.push(options);
      return loader ? loader(options) : [{ id: 1 }];
    },
    hasCredentials: () => credentials,
    fetchBackend: async () => ({ ok: true, json: { results: [] }, refreshedTokens: { accessToken: "nuevo" } }),
    readLanguage: () => "es-ES",
  });
  return { calls, result: await handler({ nextUrl: new URL(`https://web.test/api?${query}`) }) };
};

test("rechaza fechas que no lo son y ventanas de más de dos años y pico", async () => {
  for (const query of ["", "start=hoy&end=2027-01-01", "start=2027-02-01&end=2027-01-01", "start=2026-01-01&end=2036-01-01"]) {
    const { calls, result } = await ask(query);
    assert.equal(result.status, 400, query);
    assert.equal(calls.length, 0);
  }
});

test("sin sesión no se piden las pendientes", async () => {
  const { calls, result } = await ask("start=2026-12-28&end=2027-12-31");
  assert.equal(calls[0].fetchBackend, undefined);
  assert.deepEqual(result, { status: 200, body: { items: [{ id: 1 }] }, backend: null });
});

test("un token renovado al leer las pendientes se devuelve para guardarlo", async () => {
  const { result } = await ask("start=2026-12-28&end=2027-12-31", {
    credentials: true,
    loader: async ({ fetchBackend }) => {
      await fetchBackend("/v1/watchlist");
      return [];
    },
  });
  assert.equal(result.backend.refreshedTokens.accessToken, "nuevo");
});

test("si los estrenos fallan lo dice, no los da por vacíos", async () => {
  const { result } = await ask("start=2026-12-28&end=2027-12-31", {
    loader: async () => {
      throw new Error("TMDb caído");
    },
  });
  assert.equal(result.status, 502);
});
