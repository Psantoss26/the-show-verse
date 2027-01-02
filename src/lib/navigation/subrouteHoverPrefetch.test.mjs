import assert from "node:assert/strict";
import test from "node:test";
import {
  connectionAllowsPrefetch,
  installSubrouteHoverPrefetch,
  subroutePrefetchPath,
} from "./subrouteHoverPrefetch.js";

const ORIGIN = "https://example.test";

test("solo personas, temporadas y episodios de la propia web", () => {
  const path = (href) => subroutePrefetchPath(href, ORIGIN);
  assert.equal(path("/details/person/1245"), "/details/person/1245");
  assert.equal(path("/details/tv/1/season/2"), "/details/tv/1/season/2");
  assert.equal(path("/details/tv/1/season/2/episode/3?a=b"), "/details/tv/1/season/2/episode/3?a=b");
  assert.equal(path("/details/movie/1"), null);
  assert.equal(path("/details/tv/1"), null);
  assert.equal(path("https://otra.test/details/person/1"), null);
  assert.equal(path("http://["), null);
});

test("no se precarga con ahorro de datos ni con la conexión lenta", () => {
  assert.equal(connectionAllowsPrefetch(undefined), true);
  assert.equal(connectionAllowsPrefetch({ effectiveType: "4g", rtt: 50 }), true);
  assert.equal(connectionAllowsPrefetch({ saveData: true }), false);
  assert.equal(connectionAllowsPrefetch({ effectiveType: "3g" }), false);
  assert.equal(connectionAllowsPrefetch({ effectiveType: "4g", rtt: 600 }), false);
});

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const doc = new EventTarget();
  doc.documentElement = new EventTarget();
  const calls = [];
  const win = { location: { origin: ORIGIN }, navigator: {} };
  const uninstall = installSubrouteHoverPrefetch((path) => calls.push(path), doc, win);
  const fire = (type, link, pointerType = "mouse") => {
    const event = new Event(type);
    Object.defineProperty(event, "target", { value: { closest: () => link } });
    event.pointerType = pointerType;
    doc.dispatchEvent(event);
  };
  return { calls, fire, uninstall };
}
const person = { href: `${ORIGIN}/details/person/1` };

test("pide la página tras una pausa, una vez por entrada en el enlace", (t) => {
  const { calls, fire } = setup(t);
  fire("pointerover", person);
  t.mock.timers.tick(50);
  fire("pointerover", person);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(40);
  fire("pointerover", person);
  t.mock.timers.tick(500);
  assert.deepEqual(calls, ["/details/person/1"]);
});

test("no pide nada al cruzar, al tocar, al pulsar antes ni tras desinstalar", (t) => {
  const { calls, fire, uninstall } = setup(t);
  fire("pointerover", person);
  fire("pointerover", null);
  t.mock.timers.tick(500);
  fire("pointerover", person, "touch");
  t.mock.timers.tick(500);
  fire("pointerover", person);
  fire("pointerdown", person);
  t.mock.timers.tick(500);
  fire("pointerover", person);
  uninstall();
  t.mock.timers.tick(500);
  assert.deepEqual(calls, []);
});
