import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import {
  SOUNDTRACK_ALGORITHM_VERSION,
  SOUNDTRACK_REFETCH_ACTIONS,
  nextSoundtrackFeedback,
  soundtrackRequestKey,
  soundtrackRequestParams,
  soundtrackResult,
  soundtrackSearchQuery,
  spotifySearchUrl,
} from "./soundtrack.js";

test("la versión del algoritmo coincide con la caché de /api/soundtrack", async () => {
  const route = await readFile(new URL("../../app/api/soundtrack/route.js", import.meta.url), "utf8");
  const match = route.match(/const CACHE_VERSION = "([^"]+)"/);
  assert.ok(match, "CACHE_VERSION no encontrado en la ruta");
  assert.equal(SOUNDTRACK_ALGORITHM_VERSION, match[1]);
});

test("consulta: título, año y tipo; vacía si está oculto o sin título", () => {
  assert.equal(
    soundtrackSearchQuery({ title: "Dune", yearIso: "2021", endpointType: "movie" }),
    "Dune 2021 movie soundtrack",
  );
  assert.equal(
    soundtrackSearchQuery({ title: "Dark", yearIso: "", endpointType: "tv" }),
    "Dark series soundtrack",
  );
  assert.equal(soundtrackSearchQuery({ title: "Dune", endpointType: "movie", hidden: true }), "");
  assert.equal(soundtrackSearchQuery({ title: "", endpointType: "movie" }), "");
});

test("búsqueda de Spotify codificada; vacía sin consulta", () => {
  assert.equal(spotifySearchUrl("Dune 2021"), "https://open.spotify.com/search/Dune%202021");
  assert.equal(spotifySearchUrl(""), "");
});

test("clave de petición: cambia con los descartes y omite lo vacío", () => {
  const base = { endpointType: "movie", id: 1, title: "Dune", originalTitle: "", yearIso: "2021" };
  assert.equal(
    soundtrackRequestKey(base),
    `${SOUNDTRACK_ALGORITHM_VERSION}|movie|1|Dune|2021`,
  );
  assert.equal(
    soundtrackRequestKey({ ...base, excludeKey: "a,b" }),
    `${SOUNDTRACK_ALGORITHM_VERSION}|movie|1|Dune|2021|x:a,b`,
  );
});

test("parámetros: título original solo si difiere, año, id y descartes", () => {
  const params = new URLSearchParams(
    soundtrackRequestParams({
      title: "La duna",
      endpointType: "movie",
      originalTitle: "Dune",
      yearIso: "2021",
      id: 438631,
      excludeKey: "spotify:album:X",
    }),
  );
  assert.equal(params.get("title"), "La duna");
  assert.equal(params.get("type"), "movie");
  assert.equal(params.get("country"), "ES");
  assert.equal(params.get("algorithm"), SOUNDTRACK_ALGORITHM_VERSION);
  assert.equal(params.get("originalTitle"), "Dune");
  assert.equal(params.get("year"), "2021");
  assert.equal(params.get("tmdbId"), "438631");
  assert.equal(params.get("exclude"), "spotify:album:X");

  const bare = new URLSearchParams(
    soundtrackRequestParams({ title: "Dune", endpointType: "movie", originalTitle: "Dune" }),
  );
  assert.equal(bare.has("originalTitle"), false);
  assert.equal(bare.has("year"), false);
  assert.equal(bare.has("tmdbId"), false);
  assert.equal(bare.has("exclude"), false);
});

test("resultado: con pistas no hay error", () => {
  const tracks = [{ id: "t1" }];
  assert.deepEqual(soundtrackResult({ tracks }), { tracks, error: "" });
});

test("resultado sin pistas: el mensaje explica por qué", () => {
  const msg = (payload, opts) => soundtrackResult(payload, opts).error;
  assert.match(msg({ spotifyConfigured: true }, { excludeKey: "a" }), /No quedan más alternativas/);
  assert.match(msg({}), /no está configurado/);
  assert.match(msg({ spotifyConfigured: true, spotifyRateLimited: true, spotifyRetryAfter: 7200 }), /aprox\. 2h/);
  assert.match(msg({ spotifyConfigured: true, spotifyRateLimited: true, spotifyRetryAfter: 120 }), /aprox\. 2 min/);
  assert.match(msg({ spotifyConfigured: true, spotifyRateLimited: true, spotifyRetryAfter: 10 }), /Reinténtalo en breve/);
  assert.match(msg({ spotifyConfigured: true }), /No se encontraron canciones/);
  assert.match(msg({ spotifyConfigured: true, spotifyActive: false }), /no se pudo autenticar/);
  assert.deepEqual(soundtrackResult(null).tracks, []);
});

const EMPTY = { rejections: [], excluded: [], status: null };
const albumTrack = (id) => ({ collectionUrl: `https://open.spotify.com/album/${id}` });

test("confirmar alterna entre confirmado y sin valorar", () => {
  assert.equal(nextSoundtrackFeedback(EMPTY, "confirm", []).status, "confirmed");
  assert.equal(nextSoundtrackFeedback({ ...EMPTY, status: "confirmed" }, "confirm", []).status, null);
});

test("descartar apila las colecciones nuevas; sin nuevas no cambia", () => {
  const next = nextSoundtrackFeedback(EMPTY, "dislike", [albumTrack("A"), albumTrack("A"), albumTrack("B")]);
  assert.equal(next.rejections.length, 1);
  assert.equal(next.rejections[0].length, 2);
  assert.equal(next.status, null);

  const current = { rejections: [next.rejections[0]], excluded: next.rejections[0], status: null };
  assert.equal(nextSoundtrackFeedback(current, "dislike", [albumTrack("A")]), null);
  assert.equal(nextSoundtrackFeedback(EMPTY, "dislike", []), null);
});

test("revertir quita el último rechazo; sin rechazos no cambia", () => {
  const current = { rejections: [["a"], ["b"]], excluded: ["a", "b"], status: null };
  assert.deepEqual(nextSoundtrackFeedback(current, "undo", []), { rejections: [["a"]], status: null });
  assert.equal(nextSoundtrackFeedback(EMPTY, "undo", []), null);
});

test("volver a empezar, ocultar y acción desconocida", () => {
  const current = { rejections: [["a"]], excluded: ["a"], status: "confirmed" };
  assert.deepEqual(nextSoundtrackFeedback(current, "reset", []), { rejections: [], status: null });
  assert.equal(nextSoundtrackFeedback(current, "hide", []).status, "hidden");
  assert.equal(nextSoundtrackFeedback(current, "otra", []), null);
});

test("solo descartar, revertir y volver a empezar piden otro soundtrack", () => {
  assert.deepEqual([...SOUNDTRACK_REFETCH_ACTIONS].sort(), ["dislike", "reset", "undo"]);
});
