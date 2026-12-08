import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const detailsClient = readFileSync(
  new URL("../../components/details/DetailsClient.jsx", import.meta.url),
  "utf8",
);
// Logo progresivo y mejora diferida a la original: details/hero.
const heroDir = new URL("../../components/details/hero/", import.meta.url);
const deferredUpgrade = readFileSync(new URL("useDeferredOriginalUpgrade.js", heroDir), "utf8");
const progressiveLogo = readFileSync(new URL("ProgressiveHeroLogo.jsx", heroDir), "utf8");

test("el póster LOW permanece opaco mientras HIGH entra por encima", () => {
  const lowLayer = detailsClient.slice(
    detailsClient.indexOf("{/* LOW */}"),
    detailsClient.indexOf("{/* HIGH:"),
  );

  assert.match(
    lowLayer,
    /currentLowLoaded \? "opacity-100" : "opacity-0"/,
  );
  assert.doesNotMatch(lowLayer, /currentHighLoaded \? "opacity-0"/);
});

test("la versión HIGH conserva su fundido de entrada sobre LOW", () => {
  const highLayer = detailsClient.slice(
    detailsClient.indexOf("{/* HIGH:"),
    detailsClient.indexOf("{showNoPoster"),
  );

  assert.match(
    highLayer,
    /currentHighLoaded \? "opacity-100" : "opacity-0"/,
  );
  assert.match(highLayer, /duration-700/);
});

test("la versión final del póster apunta a la calidad original", () => {
  const posterUrlsStart = detailsClient.indexOf("const posterLowUrl");
  const posterUrls = detailsClient.slice(
    posterUrlsStart,
    detailsClient.indexOf("const posterLoadToken", posterUrlsStart),
  );

  assert.match(
    posterUrls,
    /const posterHighPath = mobilePosterPath \|\| displayPosterPath/,
  );
  assert.match(posterUrls, /buildOriginalImageUrl\(posterHighPath\)/);
  assert.doesNotMatch(posterUrls, /w780\$\{mobilePosterPath\}/);
  assert.doesNotMatch(posterUrls, /w780\$\{displayPosterPath\}/);
});

test("la versión original móvil no compite con la carga crítica", () => {
  assert.match(deferredUpgrade, /function useDeferredOriginalUpgrade/);
  assert.match(deferredUpgrade, /window\.addEventListener\("load"/);
  assert.match(deferredUpgrade, /window\.requestIdleCallback\(approve\)/);
  assert.match(deferredUpgrade, /connection\.saveData/);
  assert.match(
    detailsClient,
    /posterHighUrl && shouldRenderPosterHigh/,
  );
  assert.match(
    detailsClient,
    /fetchPriority=\{deferPosterOriginal \? "low" : "high"\}/,
  );
  assert.match(
    detailsClient,
    /const isMobileRequest =[\s\S]*?matchMedia\?\.\("\(max-width: 640px\)"\)[\s\S]*?const isHighPreloaded = isMobileRequest[\s\S]*?\? false[\s\S]*?: checkIfLoaded\(posterHighUrl\)/,
  );
});

test("el hero móvil reutiliza la original solo después de quedar en caché", () => {
  assert.match(
    detailsClient,
    /mobilePosterOriginalRequestReady && posterHighLoaded/,
  );
  // En móvil, w500 hasta que la original ya está en caché; en escritorio el
  // tamaño lo decide useDesktopBackgroundSize.
  assert.match(
    detailsClient,
    /heroBackgroundSize = isMobileViewport\s*\?\s*\(mobilePosterOriginalRequestReady && posterHighLoaded \? "original" : "w500"\)\s*:\s*desktopBackgroundSize/,
  );
});

test("el logo carga y decodifica la original con prioridad baja", () => {
  const logoComponent = progressiveLogo;

  assert.match(logoComponent, /useDeferredOriginalUpgrade/);
  assert.match(logoComponent, /image\.fetchPriority = "low"/);
  assert.match(logoComponent, /await image\.decode\?\.\(\)/);
  assert.match(logoComponent, /useOriginal \? "original" : "w500"/);
});
