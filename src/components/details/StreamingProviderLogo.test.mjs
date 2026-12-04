import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const logoUrl = new URL("./StreamingProviderLogo.jsx", import.meta.url);
const detailsUrl = new URL("../DetailsClient.jsx", import.meta.url);
const modalUrl = new URL("../dashboard/DetailModal.jsx", import.meta.url);

test("las plataformas de la ficha y del modal usan una celda visual única", async () => {
  const [logo, details, modal] = await Promise.all([
    readFile(logoUrl, "utf8"),
    readFile(detailsUrl, "utf8"),
    readFile(modalUrl, "utf8"),
  ]);

  assert.match(logo, /h-11 w-11 shrink-0 overflow-visible rounded-xl/);
  assert.match(logo, /h-full w-full rounded-xl object-cover/);
  // El indicador de Plex es ahora PlexAvailabilityDot: punto de 10 px centrado
  // sobre la curva de la esquina (sin anillo), dentro de la misma celda.
  assert.match(logo, /absolute z-10 h-2\.5 w-2\.5 rounded-full/);
  assert.match(logo, /className = "-right-\[1\.5px\] -top-\[1\.5px\]"/);
  assert.match(logo, /provider\.isPlexProvider && \(\s*<PlexAvailabilityDot \/>/);
  assert.match(details, /StreamingProviderLogo\s+provider=\{provider\}/);
  // DetailModal ya no pinta logos en línea: abre el mismo modal de plataformas
  // que la ficha completa (ExternalLinksModal mode="platforms").
  assert.match(modal, /<ExternalLinksModal[\s\S]*?links=\{platformModalItems\}\s+mode="platforms"/);
  assert.match(details, /<ExternalLinksModal[\s\S]*?links=\{platformModalItems\}\s+mode="platforms"/);
});
