import assert from "node:assert/strict";
import test from "node:test";

import { personWatchedFailure } from "./personWatchedFailure.js";

const credits = { cast: [], crew: [] };

test("sin créditos de TMDb no se sabe qué ha visto: es un fallo, no «nada visto»", () => {
  assert.equal(personWatchedFailure({ credits: null, source: "backend" }), "credits");
});

test("el historial propio caído y sin Trakt es un fallo; sin sesión, no", () => {
  assert.equal(personWatchedFailure({ credits, source: "none", backendStatus: 503 }), "history");
  assert.equal(personWatchedFailure({ credits, source: "none", backendStatus: 401 }), null);
});

test("con Trakt hacen falta películas y series", () => {
  assert.equal(personWatchedFailure({ credits, source: "trakt", moviesOk: true, showsOk: false }), "trakt");
  assert.equal(personWatchedFailure({ credits, source: "trakt", moviesOk: true, showsOk: true }), null);
});
