import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const clientPath = new URL("./ContinueWatchingClient.jsx", import.meta.url);

// Igual que En progreso (inProgressEntry.test.mjs): framer anima `y`, `scale`,
// `width` y `strokeDashoffset` en JS con un tope de 40 ms por fotograma y, con
// el hilo principal cargado (primera visita, app de Android), la entrada de
// Continuar viendo iba a cámara lenta y a tirones.
test("la entrada de Continuar viendo no anima transform ni ancho con framer", async () => {
  // El modal de añadir sigue en framer.
  const src = (await readFile(clientPath, "utf8")).replace(
    "initial={{ opacity: 0, scale: 0.95 }}",
    "",
  );
  assert.doesNotMatch(src, /initial=\{[^}]*\{[^}]*\b(y|scale):/);
  assert.doesNotMatch(src, /initial=\{\{\s*(width|strokeDashoffset):/);
  assert.doesNotMatch(src, /<motion\.circle/);
  assert.doesNotMatch(src, /<motion\.header/);
});

test("tarjetas, cabecera, filtros y barras usan las entradas CSS", async () => {
  const src = await readFile(clientPath, "utf8");
  for (const cls of [
    "sv-progress-rise",
    "sv-progress-card-in",
    "sv-progress-bar-fill",
    "sv-progress-ring-fill",
    "sv-progress-pop",
    "sv-section-header-in",
    "sv-section-stats-in",
    "sv-toolbar-rise",
  ]) {
    assert.ok(src.includes(cls), `falta ${cls}`);
  }
  // Se decide al montar: un refresco en segundo plano no repite la entrada.
  assert.match(src, /const \[entryAnimated\] = useState\(\(\) => !isBackNav && index < ENTRY_ANIMATED_CARDS\)/);
});

// Mientras se comprobaba la sesión la página devolvía un <div> negro: en la app
// era lo primero que se veía al entrar directamente.
test("la cabecera se pinta sin esperar a la sesión", async () => {
  const src = await readFile(clientPath, "utf8");
  assert.doesNotMatch(src, /if \(!hydrated\) return </);
});

// Leída en un efecto normal, la lista guardada llegaba DESPUÉS del primer
// pintado: un fotograma vacío y la entrada empezada a medias.
test("la lista y la vista guardadas llegan antes del primer pintado", async () => {
  const src = await readFile(clientPath, "utf8");
  assert.match(src, /useState\(\(\) => \(hydrationReady \? readSavedPage\(\) : null\)\)/);
  assert.match(src, /useLayoutEffect\(\(\) => \{\s*if \(savedAtMount\) return;/);
});

// `layout` en la rejilla: framer mide y deforma todas las tarjetas a la vez.
test("la rejilla de tarjetas no usa layout de framer", async () => {
  const src = await readFile(clientPath, "utf8");
  assert.doesNotMatch(src, /<motion\.div key="cards" layout/);
});
