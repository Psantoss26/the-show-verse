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
  // Fila teñida, que las vistas no llevan, y sin contorno marcado.
  const fila = modal.match(/inProgress\s*\? "(bg-emerald-500\/\[0\.08\][^"]*)"/)?.[1];
  assert.ok(fila);
  assert.doesNotMatch(fila, /ring-|border/);
  // La barra va separada de los bordes de la miniatura y redondeada.
  assert.match(modal, /absolute inset-x-2 bottom-1 h-1 overflow-hidden rounded-full/);
  // En móvil el reloj es menor y se centra en el hueco que deja la barra.
  assert.match(modal, /pb-2 sm:pb-0">\s*<Hourglass className="h-6 w-6 [^"]*sm:h-7 sm:w-7"/);
  // Sin fila de texto bajo la fecha: el porcentaje lo da la barra.
  assert.doesNotMatch(modal, /Viendo · /);
  assert.match(modal, /style=\{\{ width: `\$\{progressPct\}%` \}\}\s*data-episode-progress/);
});
