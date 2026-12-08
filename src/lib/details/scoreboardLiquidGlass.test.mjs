import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const navbarPath = new URL("../../components/navigation/Navbar.jsx", import.meta.url);
const scoreboardPath = new URL(
  "../../components/details/DetailsScoreboardPanel.jsx",
  import.meta.url,
);
const opticalLayersPath = new URL(
  "../../components/ui/LiquidGlassOpticalLayers.jsx",
  import.meta.url,
);
const detailAtomsPath = new URL(
  "../../components/details/DetailAtoms.jsx",
  import.meta.url,
);
const infoTabsPath = new URL(
  "../../components/details/DetailsInfoTabs.jsx",
  import.meta.url,
);
const awardsPanelPath = new URL(
  "../../components/details/AwardsPanel.jsx",
  import.meta.url,
);
const detailsClientPath = new URL(
  "../../components/details/DetailsClient.jsx",
  import.meta.url,
);
const detailModalPath = new URL(
  "../../components/dashboard/DetailModal.jsx",
  import.meta.url,
);
const detailPanelMotionPath = new URL(
  "../../components/dashboard/detailPanelMotion.js",
  import.meta.url,
);
const sectionMenuPath = new URL(
  "../../components/details/DetailsSectionMenu.jsx",
  import.meta.url,
);

// Las capas de las FICHAS y las del NAVBAR ya no comparten valores, y es
// deliberado: la barra de móvil flota sobre el contenido y aguanta un canto
// fuerte, mientras que las piezas de la ficha van en grupo y ahí ese mismo
// canto se leía como un contorno dibujado alrededor de cada una. Lo que se
// comprueba es que cada una conserve SU acabado.
const detailOpticalLayers = [
  // Canto: mismo brillo que el cristal (1.06). Subirlo vuelve a marcar el borde
  // y se quema sobre fondos claros.
  "backdrop-blur-[2px] backdrop-brightness-[1.06] backdrop-saturate-[160%]",
  // El aro arranca lejos del centro: franja estrecha, no media pieza.
  "radial-gradient(112% 128% at 50% 50%, transparent 62%, #000 100%)",
  "radial-gradient(115% 135% at 50% 50%, transparent 66%, #000 100%)",
  // Reflejos presentes (sin ellos la pieza se ve plana) pero contenidos.
  "bg-[linear-gradient(125deg,rgba(255,255,255,0.06)_0%,rgba(255,255,255,0.02)_16%,transparent_40%,transparent_60%,rgba(255,255,255,0.02)_86%,rgba(255,255,255,0.04)_100%)]",
  "bg-[radial-gradient(130%_100%_at_50%_0%,rgba(255,255,255,0.05)_0%,transparent_68%)]",
];

const navbarOpticalLayers = [
  "backdrop-blur-[2px] backdrop-brightness-[1.16] backdrop-saturate-[240%]",
];

test("DetailsScoreboardPanel reutiliza el liquid glass completo del navbar", async () => {
  const [navbar, scoreboard, opticalLayers] = await Promise.all([
    readFile(navbarPath, "utf8"),
    readFile(scoreboardPath, "utf8"),
    readFile(opticalLayersPath, "utf8"),
  ]);

  // El acabado ya no se escribe pieza por pieza: `LIQUID_GLASS_SURFACE` es la
  // receta compartida (envoltura + LIQUID_GLASS_BAR) extraída de
  // DetailsSectionMenu, que es la pieza de referencia. Lo que se comprueba es
  // que el scoreboard la CONSUMA, no que repita sus clases.
  assert.match(
    scoreboard,
    /import \{ (?:LIQUID_GLASS_BAR, )?LIQUID_GLASS_SURFACE \} from "@\/lib\/ui\/liquidGlass"/,
  );
  assert.match(scoreboard, /rounded-2xl \$\{LIQUID_GLASS_SURFACE\}/);
  assert.match(scoreboard, /<LiquidGlassOpticalLayers \/>/);
  assert.doesNotMatch(scoreboard, /rounded-2xl bg-black\/\[0\.08\]/);

  for (const layer of detailOpticalLayers) {
    assert.ok(
      opticalLayers.includes(layer),
      `Las capas de la ficha deben incluir: ${layer}`,
    );
  }
  for (const layer of navbarOpticalLayers) {
    assert.ok(navbar.includes(layer), `El navbar debe conservar: ${layer}`);
  }
  // Las tres capas siguen ahí: canto, especular y luz superior.
  assert.equal((opticalLayers.match(/aria-hidden="true"/g) || []).length, 3);
});

test("cada tarjeta de DetailsInfoTabs comparte el acabado del Scoreboard", async () => {
  const [detailAtoms, infoTabs, awardsPanel] = await Promise.all([
    readFile(detailAtomsPath, "utf8"),
    readFile(infoTabsPath, "utf8"),
    readFile(awardsPanelPath, "utf8"),
  ]);

  // VisualMetaCard tiene UN SOLO acabado: se acabó la prop `liquidGlass`, que
  // repartía cristal bueno a DetailsInfoTabs y uno pobre a temporada, episodio
  // y el modal del dashboard. Ahora todas las tarjetas son la misma pieza.
  assert.match(detailAtoms, /rounded-2xl p-3\.5 pl-4 \$\{LIQUID_GLASS_SURFACE_CARD\}/);
  assert.doesNotMatch(detailAtoms, /liquidGlass\s*\? LIQUID_GLASS_CARD/);
  // (el fichero sigue nombrando el módulo `@/lib/ui/liquidGlass`; lo que no
  // puede quedar es el ENVOLTORIO que pasaba la prop)
  assert.doesNotMatch(infoTabs, /<BaseVisualMetaCard/);
  assert.doesNotMatch(infoTabs, /liquidGlass\s*\/>/);
  // Las capas ópticas ya no dependen de ninguna prop: van siempre.
  assert.match(detailAtoms, /<LiquidGlassOpticalLayers \/>/);

  // Las tarjetas van SIN sombra y los paneles CON ella, y no es un descuido:
  // apiladas en la columna móvil, las sombras rellenaban los huecos y el grupo
  // se leía como un bloque oscuro (medido: 106 -> 73 de luminancia en el hueco).
  // Desde 2026-11-01 la tarjeta de Sinopsis de DetailsInfoTabs también va sin
  // sombra exterior, como Detalles y Producción: la variante _CARD.
  assert.match(
    infoTabs,
    /rounded-2xl \$\{LIQUID_GLASS_SURFACE_CARD\}[\s\S]*?<LiquidGlassOpticalLayers/,
  );
  assert.match(awardsPanel, /rounded-2xl[\s\S]*?\$\{LIQUID_GLASS_SURFACE\}/);
  assert.match(awardsPanel, /<LiquidGlassOpticalLayers \/>/);
});

test("el liquid glass no hereda opacidad de las animaciones de carga", async () => {
  const [detailsClient, detailModal, detailAtoms, scoreboardEntrada, sectionMenuEntrada] =
    await Promise.all([
      readFile(detailsClientPath, "utf8"),
      readFile(detailModalPath, "utf8"),
      readFile(detailAtomsPath, "utf8"),
      readFile(scoreboardPath, "utf8"),
      readFile(sectionMenuPath, "utf8"),
    ]);

  const detailsHero = detailsClient.slice(
    detailsClient.indexOf("{/* --- CONTENIDO PRINCIPAL --- */}"),
    detailsClient.indexOf("MENÚ DE NAVEGACIÓN STICKY"),
  );
  const mobileInfoTabs = detailsClient.slice(
    detailsClient.indexOf("MÓVIL: los metadatos viven en pestañas"),
    detailsClient.indexOf("PANEL DE PUNTUACIONES Y ESTADÍSTICAS"),
  );
  const desktopInfoTabs = detailsClient.slice(
    detailsClient.indexOf("Solo visible cuando NO estamos en modo backdrop"),
    detailsClient.indexOf("Tabs y contenido debajo de la tarjeta"),
  );
  const backdropInfoTabs = detailsClient.slice(
    detailsClient.indexOf("Tabs y contenido debajo de la tarjeta"),
    detailsClient.indexOf("MENÚ DE NAVEGACIÓN STICKY"),
  );
  const modalScoreboardIndex = detailModal.indexOf(
    "<DetailsScoreboardPanel",
    detailModal.indexOf("Panel de puntuaciones + plataformas"),
  );
  const modalInfoTabsIndex = detailModal.indexOf(
    "<DetailsInfoTabs",
    detailModal.indexOf("EPISODIO: pestañas Detalles/Sinopsis"),
  );
  const modalScoreboardParent = detailModal.slice(
    modalScoreboardIndex - 220,
    modalScoreboardIndex,
  );
  const modalInfoTabsParent = detailModal.slice(
    modalInfoTabsIndex - 180,
    modalInfoTabsIndex,
  );

  assert.match(detailsHero, /<motion\.div\s+initial=\{false\}/);
  assert.doesNotMatch(mobileInfoTabs, /<FadeIn/);
  assert.doesNotMatch(desktopInfoTabs, /<FadeIn/);
  assert.doesNotMatch(backdropInfoTabs, /<FadeIn/);
  assert.doesNotMatch(
    modalScoreboardParent,
    /initial=\{\{ opacity: 0/,
  );
  assert.doesNotMatch(
    modalInfoTabsParent,
    /initial=\{\{ opacity: 0/,
  );
  // Las variantes del panel viven en su módulo compartido (también las usa el
  // panel de temporada/episodio).
  const panelMotion = await readFile(detailPanelMotionPath, "utf8");
  // Desde 2026-10-30 entra deslizando el transform completo (WAAPI) en vez del
  // muelle y/scale; lo que importa aquí sigue igual: al abrir, opacidad 1. Solo
  // el cambio dentro de la pila de previews (`switching`) funde.
  assert.match(
    panelMotion,
    /createPanelVariants = \(reduceMotion\) => \(\{\s*hidden: \(switching\) => \(\{\s*opacity: switching && !reduceMotion \? 0 : 1,/,
  );
  // NI el cristal NI su contenido entran con opacidad.
  //
  // Antes se animaba solo el contenido para que el cristal no heredara el
  // fundido. Eso dejaba el problema contrario: la cáscara ya visible y vacía
  // durante ~0,25s mientras el contenido aparecía, que al cargar la ficha se
  // veía como cajas de cristal en blanco. Cada pieza se pinta entera de una vez.
  assert.match(detailAtoms, /initial=\{false\}/);
  assert.doesNotMatch(detailAtoms, /initial=\{[^}]*opacity: 0/);
  assert.doesNotMatch(scoreboardEntrada, /initial=\{\{ opacity: 0/);
  // Los BOTONES de sección no entran con opacidad (el badge que aparece dentro
  // de una sección ya visible sí puede: no deja ninguna cáscara vacía). Son
  // `<button>` normales —sin animación de entrada propia, la hace el
  // contenedor— o, si vuelven a ser de framer, con `initial={false}`.
  const sectionButton = sectionMenuEntrada.slice(
    sectionMenuEntrada.search(/<(?:motion\.)?button\b/),
    sectionMenuEntrada.search(/<\/(?:motion\.)?button>/),
  );
  assert.ok(sectionButton.length > 0, "botón de sección no encontrado");
  if (/<motion\.button\b/.test(sectionButton)) {
    assert.match(sectionButton, /initial=\{false\}/);
  }
  assert.doesNotMatch(sectionButton.split(/\{item\.badge &&/)[0], /opacity:\s*0/);
});

test("DetailsSectionMenu comparte el liquid glass estable de las barras", async () => {
  const sectionMenu = await readFile(sectionMenuPath, "utf8");

  // El menú de secciones lleva el MISMO acabado que el Scoreboard y los paneles
  // de la ficha: base LIQUID_GLASS_BAR más las capas ópticas. Con la variante
  // plana y sin capas se veía transparente y sin cuerpo sobre el backdrop.
  assert.match(
    sectionMenu,
    /import \{ (?:LIQUID_GLASS_BAR, )?LIQUID_GLASS_SURFACE \} from "@\/lib\/ui\/liquidGlass"/,
  );
  assert.match(sectionMenu, /"rounded-2xl", LIQUID_GLASS_SURFACE/);
  assert.match(sectionMenu, /<LiquidGlassOpticalLayers \/>/);
  assert.doesNotMatch(
    sectionMenu,
    /initial=\{shouldReduceMotion \? false : \{ opacity: 0/,
  );
  assert.doesNotMatch(sectionMenu, /backdrop-blur-\[50px\]/);
});

test("la barra cede por partes al estrecharse, en un orden definido", async () => {
  const [panel, css] = await Promise.all([
    readFile(scoreboardPath, "utf8"),
    readFile(new URL("../../components/details/DetailsScoreboardPanel.module.css", import.meta.url), "utf8"),
  ]);

  // Container query y no media query: lo que manda es el ancho del PANEL, que
  // el usuario cambia arrastrando, no el de la ventana. Por eso el mismo umbral
  // sirve para escritorio y para tablet sin duplicar reglas.
  assert.match(css, /container: detail-scoreboard \/ inline-size;/);

  // 1º los botones pierden su etiqueta...
  assert.match(css, /@container detail-score-actions \(width < 22rem\)/);
  // ...y 2º se retiran RT y Metacritic o Letterboxd (la que ocupe su hueco).
  assert.match(
    css,
    /@container detail-scoreboard \(width < 40rem\)[\s\S]*?\.optionalScore \{\s*\n\s*display: none;/,
  );
  // Aplicado a Rotten Tomatoes, Metacritic y Letterboxd, y solo a ellas: la
  // clase vive en `optionalWrapClass`, que solo usan esas tres.
  assert.equal((panel.match(/styles\.optionalScore\b/g) || []).length, 1);
  assert.match(panel, /const optionalWrapClass = [\s\S]*?styles\.optionalScore/);
  assert.deepEqual(
    [...panel.matchAll(/optionalWrapClass\("(\w+)"/g)].map((m) => m[1]),
    ["rt", "mc", "lb"],
  );
  // Letterboxd sustituye a Metacritic: nunca salen las dos (salvo en el
  // marcador del teléfono, si el usuario eligió Metacritic en Ajustes).
  assert.match(panel, /scoreSlot\(\s*"mc",\s*lb && !onPhone\("mc"\) \? null : mc,/);
});
