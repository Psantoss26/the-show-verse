import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { canonicalDetailsHref, publishEmbeddedSheets, readEmbeddedSheets, sendEmbeddedDetailsAction, watchEmbeddedModal } from "./embeddedDetails.js";

test("compartir y login usan la ficha pública, conservando parámetros y fragmentos", () => {
  const origin = "https://showverse.example";
  assert.equal(
    canonicalDetailsHref("/embed/details/movie/550?tab=cast#reviews", origin).href,
    origin + "/details/movie/550?tab=cast#reviews",
  );
  assert.equal(
    canonicalDetailsHref("/login?next=%2Fembed%2Fdetails%2Ftv%2F1399", origin).searchParams.get("next"),
    "/details/tv/1399",
  );
  assert.equal(
    canonicalDetailsHref("https://external.example/test", origin).origin,
    "https://external.example",
  );
});

test("el router normal y el render de servidor no emiten mensajes al padre", () => {
  assert.equal(sendEmbeddedDetailsAction("close"), false);
});

test("el panel sabe cuándo la ficha embebida abre y cierra un modal", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let open = false;
  let change;
  let disconnected = false;
  class Observer {
    constructor(callback) { change = callback; }
    observe() {}
    disconnect() { disconnected = true; }
  }
  const sent = [];
  const stop = watchEmbeddedModal({
    root: { hasAttribute: () => open },
    notify: (value) => sent.push(value),
    closeDelay: 200,
    Observer,
  });
  const set = (value) => { open = value; change(); };
  assert.deepEqual(sent, []);
  set(true);
  assert.deepEqual(sent, [true]);
  // De un modal a otro: los controles no asoman entre medias.
  set(false);
  t.mock.timers.tick(100);
  set(true);
  t.mock.timers.tick(500);
  assert.deepEqual(sent, [true]);
  set(false);
  t.mock.timers.tick(200);
  assert.deepEqual(sent, [true, false]);
  stop();
  assert.equal(disconnected, true);
});

test("todos los controles del panel se esconden con un modal de la ficha abierto", () => {
  const panel = readFileSync(new URL("../../components/dashboard/SubrouteDetailsPanel.jsx", import.meta.url), "utf8");
  const buttons = panel.match(/<button\n[\s\S]*?<\/button>/g);
  assert.equal(buttons.length, 5);
  for (const button of buttons) assert.match(button, /\$\{hiddenControl\}/);
});

test("la ficha embebida cede sus vistas laterales al panel y las retira al desmontarse", (t) => {
  const sent = [];
  const frame = { location: { pathname: "/embed/details/person/287", origin: "https://x.test" } };
  frame.parent = { postMessage: (message) => sent.push(message.action) };
  globalThis.window = frame;
  t.after(() => { delete globalThis.window; });
  const first = { store: {}, data: { popular: [] } };
  const second = { store: first.store, data: { popular: [1] } };
  const removeFirst = publishEmbeddedSheets(first);
  // Por referencia: `postMessage` clonaría y no pasa las funciones del almacén.
  assert.equal(readEmbeddedSheets(frame), first);
  const removeSecond = publishEmbeddedSheets(second);
  // Una limpieza atrasada no retira lo publicado después.
  removeFirst();
  assert.equal(readEmbeddedSheets(frame), second);
  removeSecond();
  assert.equal(readEmbeddedSheets(frame), null);
  assert.deepEqual(new Set(sent), new Set(["sheets-changed"]));
  assert.equal(readEmbeddedSheets(null), null);
});

test("fuera del panel la ficha monta sus propias vistas laterales", (t) => {
  assert.equal(publishEmbeddedSheets({}), null);
  const view = { location: { pathname: "/details/person/287" } };
  view.parent = view;
  globalThis.window = view;
  t.after(() => { delete globalThis.window; });
  assert.equal(publishEmbeddedSheets({}), null);
  assert.equal(readEmbeddedSheets(view), null);
});
