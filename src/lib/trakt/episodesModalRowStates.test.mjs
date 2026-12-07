import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const modal = readFileSync(
  new URL("../../components/trakt/TraktEpisodesWatchedModal.jsx", import.meta.url),
  "utf8",
);

test("el botón de cada episodio muestra el icono de su estado, no el de la acción", () => {
  assert.match(
    modal,
    /\) : watched \? \(\s*<Eye className="w-5 h-5" \/>\s*\) : \(\s*<EyeOff className="w-5 h-5" \/>/,
  );
});

test("puntuaciones y progreso no se vacían mientras el modal anima el cierre", () => {
  for (const setter of ["setEpisodeRatings", "setInProgressByKey"]) {
    assert.doesNotMatch(
      modal,
      new RegExp(`if \\(!open \\|\\|[^)]*\\) \\{\\s*${setter}\\(\\{\\}\\)`),
      setter,
    );
  }
});

test("«continuar viendo» usa azul cielo, distinto del verde de visto", () => {
  // Velo de la miniatura, botón de la fila, casilla del mapa y confirmación.
  assert.match(modal, /bg-sky-500\/20">\s*<Hourglass/);
  assert.match(modal, /inProgress\s*\? "text-sky-300 bg-sky-500\/10/);
  assert.match(modal, /progressPct != null\s*\? "bg-sky-500\/20 text-sky-200/);
  assert.match(modal, /kind === "progress"\s*\? "bg-sky-500\/15 text-sky-300"/);
});
