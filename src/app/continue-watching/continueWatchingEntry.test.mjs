import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const clientPath = new URL("./ContinueWatchingClient.jsx", import.meta.url);

// Igual que En progreso (inProgressEntry.test.mjs): framer anima `y`, `scale`,
// `width` y `strokeDashoffset` en JS con un tope de 40 ms por fotograma y, con
// el hilo principal cargado (primera visita, app de Android), la entrada de
// Continuar viendo iba a cámara lenta y a tirones.
test("la entrada de Continuar viendo no anima transform ni ancho con framer", async () => {
  // El menú desplegable de los filtros y el modal de añadir siguen en framer.
  const src = (await readFile(clientPath, "utf8"))
    .replace("initial={{ opacity: 0, y: 8, scale: 0.98 }}", "")
    .replace("initial={{ opacity: 0, scale: 0.95 }}", "");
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
