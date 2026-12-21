import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_STORY_SESSIONS,
  addSession,
  closeSession,
  hideOnPath,
  onOpenStories,
  openStories,
  resumeSession,
  setLeaving,
} from "./storySessions.js";

const groups = [{ key: "a" }, { key: "b" }];
const open = (sessions, path = "/social") => addSession(sessions, { groups, index: 1, path });

test("ir al perfil oculta la historia y volver a su entrada la descubre igual", () => {
  const start = open([]);
  const [{ id }] = start;
  const away = hideOnPath(setLeaving(start, id, true), "/u/ana");
  assert.deepEqual(away, [{ ...start[0], away: true }]);
  assert.deepEqual(resumeSession(away, id), start);
});

test("al descubrirla no se vuelve a ocultar cuando llega su página", () => {
  const [{ id }] = open([]);
  const list = [{ ...open([])[0], id, away: false }];
  assert.equal(hideOnPath(list, "/social"), list);
});

test("una historia cerrada no reaparece ni se oculta", () => {
  const start = open([]);
  const closed = closeSession(start, start[0].id);
  assert.equal(hideOnPath(closed, "/u/ana"), closed);
  assert.equal(resumeSession(closed, start[0].id), closed);
});

test("una marca desconocida (otra carga de la página) no hace nada", () => {
  const away = hideOnPath(open([]), "/u/ana");
  assert.equal(resumeSession(away, "otra"), away);
  assert.equal(resumeSession(away, undefined), away);
});

test("abrir otra conserva la que espera, quita las cerradas y respeta el tope", () => {
  const away = hideOnPath(open([]), "/u/ana");
  const two = open(away, "/u/ana");
  assert.equal(two.length, 2);
  assert.notEqual(two[0].id, two[1].id);
  assert.equal(open(closeSession(two, two[1].id)).length, 2);
  let many = two;
  for (let i = 0; i < 5; i += 1) many = open(many);
  assert.equal(many.length, MAX_STORY_SESSIONS);
});

test("openStories avisa al anfitrión y no abre sin historias", () => {
  const calls = [];
  const off = onOpenStories((...args) => calls.push(args));
  openStories([], 0);
  openStories(groups, -1);
  off();
  openStories(groups, 1); // sin anfitrión: espera al siguiente
  assert.deepEqual(calls, [[groups, 0]]);
  onOpenStories((...args) => calls.push(args))();
  assert.deepEqual(calls, [[groups, 0], [groups, 1]]);
});
