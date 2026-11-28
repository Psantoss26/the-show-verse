import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Cabecera de Social y Listas (título, cifras, botón y barra de filtros):
// framer anima `y` y `scale` en JS y limita el avance a 40 ms por fotograma,
// así que con el hilo ocupado montando la página la entrada iba a cámara
// lenta y a saltos, sobre todo en la app de Android. Va en CSS (`.sv-section-*`,
// `.sv-progress-pop`), como En progreso, el Calendario y el Perfil.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const pages = {
  social: read("../../app/social/SocialHub.jsx"),
  lists: read("../../app/lists/ListsClient.jsx"),
};

// Desde la apertura de <header> hasta el final de la barra de filtros (Listas)
// o de la cabecera (Social).
const headerZone = (src, end) => {
  const start = src.indexOf("<header");
  assert.ok(start > -1, "falta <header>");
  const stop = src.indexOf(end, start);
  assert.ok(stop > start, `falta ${end}`);
  return src.slice(start, stop);
};

test("la cabecera de Social y Listas no entra con framer", () => {
  assert.doesNotMatch(pages.social, /<motion\.header/);
  assert.doesNotMatch(pages.lists, /<motion\.header/);
  const zones = {
    social: headerZone(pages.social, "<SocialClient"),
    lists: headerZone(pages.lists, "<AnimatePresence>"),
  };
  for (const [name, zone] of Object.entries(zones)) {
    assert.doesNotMatch(zone, /<motion\./, `${name}: queda un motion.* en la cabecera`);
    assert.doesNotMatch(zone, /initial=\{/, `${name}: queda un initial de framer`);
  }
});

test("la cabecera usa las entradas CSS compartidas, solo al llegar", () => {
  for (const [name, src] of Object.entries(pages)) {
    for (const cls of ["sv-section-header-in", "sv-section-stats-in", "sv-section-stat-in"]) {
      assert.match(src, new RegExp(`statsEntry \\? " ${cls}"`), `${name}: ${cls}`);
    }
    assert.match(src, /"--sv-enter-delay": `\$\{500 \+ index \* 100\}ms`/, `${name}: retardo de cifras`);
  }
  assert.match(pages.lists, /statsEntry \? " sv-progress-pop"/);
  assert.match(pages.lists, /statsEntry \? " sv-section-toolbar-in"/);
});
