import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { artworkChanges, artworkKindFromGallery } from "../details/artworkSelection.js";

const detailsClientPath = new URL(
  "../../components/details/DetailsClient.jsx",
  import.meta.url,
);
const detailModalDataPath = new URL(
  "../../components/dashboard/useDetailModalData.js",
  import.meta.url,
);
const dashboardCardPaths = [
  new URL("../../components/dashboard/MainDashboardClient.jsx", import.meta.url),
  new URL(
    "../../components/dashboard/DashboardBackdropRow.jsx",
    import.meta.url,
  ),
  new URL("../../components/dashboard/ContinueWatchingSection.jsx", import.meta.url),
  new URL("../../components/dashboard/FeaturedHero.jsx", import.meta.url),
  new URL("../../app/movies/MoviesPageClient.jsx", import.meta.url),
  new URL("../../app/series/SeriesPageClient.jsx", import.meta.url),
];

test("la vista previa de backdrop se conserva para DetailModal", async () => {
  const [detailsClient, detailModalData] = await Promise.all([
    readFile(detailsClientPath, "utf8"),
    readFile(detailModalDataPath, "utf8"),
  ]);

  // La ficha guarda la vista previa como `backdrop` (la pestaña «preview» de
  // la galería) con el resto de elecciones (useArtworkSelection).
  assert.match(detailsClient, /useArtworkSelection\(/);
  assert.equal(artworkKindFromGallery("preview"), "backdrop");
  assert.deepEqual(
    artworkChanges({ backdrop: "/b.jpg" }).find((change) => change.kind === "backdrop"),
    { kind: "backdrop", filePath: "/b.jpg" },
  );
  assert.match(detailModalData, /backdropOverride = artworkPreference\.backdrop/);
});

test("las tarjetas no leen el backdrop seleccionado para la vista previa", async () => {
  const sources = await Promise.all(
    dashboardCardPaths.map((path) => readFile(path, "utf8")),
  );

  sources.forEach((source) => {
    assert.doesNotMatch(source, /\{\s*backdrop:\s*userBackdrop\s*\}/);
    assert.doesNotMatch(source, /userPreferredBackdrop/);
  });
});

test("el dashboard no sincroniza overrides remotos de tipo backdrop", async () => {
  const dashboard = await readFile(dashboardCardPaths[0], "utf8");

  assert.doesNotMatch(dashboard, /kind:\s*"backdrop"/);
  assert.match(dashboard, /const backdropOverrides = EMPTY_OBJECT/);
});

test("la portada de DetailsClient no usa el backdrop de la vista previa", async () => {
  const detailsClient = await readFile(detailsClientPath, "utf8");

  assert.match(
    detailsClient,
    /const previewBackdropPath = asTmdbPath\(posterBackdropFallback\) \|\| null;/,
  );
  assert.doesNotMatch(
    detailsClient,
    /asTmdbPath\(selectedPreviewBackdropPath\)/,
  );
});
