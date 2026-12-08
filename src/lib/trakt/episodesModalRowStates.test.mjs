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

test("«continuar viendo» es verde y destaca la fila entera", () => {
  assert.doesNotMatch(modal, /sky-\d/);
  // Fila teñida con borde, que las vistas no llevan.
  assert.match(modal, /inProgress\s*\? "bg-emerald-500\/\[0\.08\][^"]*ring-1 ring-inset ring-emerald-400\/50/);
  // Texto y barra con el porcentaje: no depende solo del color.
  assert.match(modal, /Viendo · \{progressPct\} %/);
  assert.match(modal, /style=\{\{ width: `\$\{progressPct\}%` \}\}\s*data-episode-progress/);
});
