import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const componentPath = path.resolve(
  currentDirectory,
  "../../components/details/DetailActionsRow.jsx",
);
const liquidButtonPath = path.resolve(
  currentDirectory,
  "../../components/ui/LiquidButton.jsx",
);
const starRatingPath = path.resolve(
  currentDirectory,
  "../../components/ui/StarRating.jsx",
);
const watchedControlPath = path.resolve(
  currentDirectory,
  "../../components/trakt/TraktWatchedControl.jsx",
);

test("series and movie mobile action rows share the same button sizing contract", async () => {
  const source = await readFile(componentPath, "utf8");
  // Las dos filas (la combinada de series y la estándar) eligen su contrato de
  // tamaño con la MISMA expresión: la mitad móvil cuando la fila se fuerza a
  // móvil —la ficha de teléfono del drawer, donde los `sm:` mirarían el
  // viewport de escritorio— y el contrato completo en cualquier otro caso.
  const sharedClassUses =
    source.match(
      /\$\{forceMobile \? MOBILE_ACTION_BUTTON_BASE : MOBILE_ACTION_BUTTON_CLASS\}/g,
    ) || [];

  assert.equal(sharedClassUses.length, 2);
  assert.match(
    source,
    /export const MOBILE_ACTION_BUTTON_CLASS = `\$\{MOBILE_ACTION_BUTTON_BASE\} \$\{DESKTOP_ACTION_BUTTON_OVERRIDES\}`;/,
  );
  assert.match(
    source,
    /\[&_\[data-liquid-button\]:not\(\.labeled\)\]:!w-full/,
  );
  assert.match(
    source,
    /\[&_\[data-liquid-button\]:not\(\.labeled\)\]:aspect-square/,
  );
  assert.match(
    source,
    /\[&_\[data-liquid-button\]:not\(\.labeled\)\]:\[container-type:inline-size\]/,
  );
});

test("all detail action variants use the shared liquid glass surface", async () => {
  const [actions, liquidButton, starRating, watchedControl] =
    await Promise.all([
      readFile(componentPath, "utf8"),
      readFile(liquidButtonPath, "utf8"),
      readFile(starRatingPath, "utf8"),
      readFile(watchedControlPath, "utf8"),
    ]);

  assert.match(
    actions,
    /function LiquidButton\(props\)[\s\S]*?<BaseLiquidButton \{\.\.\.props\} liquidGlass \/>/,
  );
  assert.match(actions, /<TraktWatchedControl[\s\S]*?liquidGlass/);
  assert.match(actions, /<StarRating[\s\S]*?liquidGlass/);
  assert.match(liquidButton, /liquidGlass = false/);
  // El cristal sale de la receta COMPARTIDA (`LIQUID_GLASS_SURFACE_CARD` =
  // envoltura + cristal sin sombra), no de clases repetidas aquí, y la
  // elevación es la misma de la familia (`LIQUID_GLASS_ELEVATION`): halo blanco
  // incluido, que es lo que hace que el botón se lea del mismo material que el
  // navbar y el menú de secciones.
  assert.match(
    liquidButton,
    /const surfaceClass = liquidGlass\s*\? LIQUID_GLASS_SURFACE_CARD/,
  );
  assert.match(
    liquidButton,
    /const elevationClass = liquidGlass\s*\? LIQUID_GLASS_ELEVATION/,
  );
  assert.match(
    liquidButton,
    /liquidGlass && <LiquidGlassOpticalLayers \/>/,
  );
  assert.match(starRating, /<LiquidButton[\s\S]*?liquidGlass=\{liquidGlass\}/);
  assert.match(
    watchedControl,
    /<LiquidButton[\s\S]*?liquidGlass=\{liquidGlass\}/,
  );
});

test("dashboard hover preview cards use size='md': 46px buttons with 22px icons at every width and whole-pixel centering", async () => {
  const [actions, continueWatching, backdropRow, mainDashboard] = await Promise.all([
    readFile(componentPath, "utf8"),
    readFile(path.resolve(currentDirectory, "../../components/dashboard/ContinueWatchingSection.jsx"), "utf8"),
    readFile(path.resolve(currentDirectory, "../../components/dashboard/DashboardBackdropRow.jsx"), "utf8"),
    readFile(path.resolve(currentDirectory, "../../components/dashboard/MainDashboardClient.jsx"), "utf8"),
  ]);

  // DetailActionsRow defaults to size="md" (46px, smaller than the detail page)
  assert.match(actions, /size\s*=\s*"md"/);

  // DetailActionsRow scales numbers and icons proportionally in intermediate size="md"
  assert.match(actions, /sm:\[&.labeled-row_\[data-liquid-button\]:not\(\.labeled\)_\.text-xl\]:!text-\[20\.5px\]/);
  assert.match(actions, /sm:\[&.labeled-row_\[data-liquid-button\]:not\(\.labeled\)_\.text-2xl\]:!text-\[22\.5px\]/);
  assert.match(actions, /sm:\[&.labeled-row_\[data-liquid-button\]:not\(\.labeled\)_svg\]:!w-\[22px\]/);
  assert.match(actions, /sm:\[&.labeled-row\]:!gap-2/);
  assert.match(actions, /\[&.labeled-row>\*:not\(\.separator\):not\(\.labeled\)\]:!w-\[46px\]/);
  assert.match(actions, /\[&.labeled-row>\*:not\(\.separator\):not\(\.labeled\)\]:!h-\[46px\]/);

  // Same size on large screens: no xl step up to the detail page's 52px
  assert.doesNotMatch(actions, /xl:/);

  // Nothing above or beside the buttons may push them to a fractional pixel
  assert.match(actions, /Math\.ceil\(width\)/);
  assert.equal(actions.match(/data-pill-text=""/g)?.length, 2);
  for (const source of [continueWatching, backdropRow, mainDashboard]) {
    assert.match(source, /relative (?:w-full )?\$\{PREVIEW_MEDIA_HEIGHT_CLASS\}/);
  }

  // ContinueWatchingSection uses size="md"
  assert.match(continueWatching, /<DetailActionsRow[\s\S]*?compactLabelWhenTight[\s\S]*?size="md"/);

  // DashboardBackdropRow uses size="md"
  assert.match(backdropRow, /<DetailActionsRow[\s\S]*?compactLabelWhenTight[\s\S]*?size="md"/);

  // MainDashboardClient preview cards use size="md". Since the Top 10 row
  // switched to the backdrop-row preview (DashboardBackdropRow, checked above),
  // only one own preview card is left here.
  const matches = mainDashboard.match(/<DetailActionsRow[\s\S]*?compactLabelWhenTight[\s\S]*?size="md"/g) || [];
  assert.ok(matches.length >= 1, "MainDashboardClient preview cards must use size='md'");
});

