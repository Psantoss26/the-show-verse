import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// La ficha de TELÉFONO del DetailModal es una COPIA de las secciones de la
// vista móvil de DetailsClient: se decidió así a sabiendas de que duplica el
// JSX. Lo que no puede pasar desapercibido es que una de las dos gane o pierda
// una sección — ahí la copia deja de ser una copia y nadie se entera hasta
// abrirlas una al lado de la otra. Estos tests son esa alarma.
const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

// Orden de arriba abajo, el mismo en las dos superficies.
const SECTIONS = [
  "seasons",
  "cast",
  "recs",
  "collection",
  "awards",
  "media",
  "sentiment",
  "comments",
  "lists",
];

function orderOf(source, prefix) {
  return SECTIONS.filter((id) => source.includes(`${prefix}${id}"`))
    .sort((a, b) => source.indexOf(`${prefix}${a}"`) - source.indexOf(`${prefix}${b}"`));
}

test("el panel de teléfono tiene las MISMAS secciones que la ficha móvil", async () => {
  const [phone, details] = await Promise.all([
    read("../../components/dashboard/PhoneDetailsSections.jsx"),
    read("../../components/details/DetailsClient.jsx"),
  ]);

  // En la ficha completa los ids son `section-<id>`; en el panel llevan el
  // prefijo `phone-` para no chocar si alguna vez conviven en el mismo DOM.
  assert.deepEqual(
    orderOf(phone, 'id="phone-section-'),
    orderOf(details, 'id="section-'),
  );
  assert.deepEqual(orderOf(phone, 'id="phone-section-'), SECTIONS);
});

test("el menú de secciones ofrece exactamente esas secciones", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // Una entrada de menú sin sección a la que saltar deja un botón muerto; una
  // sección sin entrada es contenido al que no se llega desde el menú.
  const menuIds = [...phone.matchAll(/items\.push\(\{\s*\n?\s*id: "([a-z]+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual([...menuIds].sort(), [...SECTIONS].sort());
});

test("las piezas compartidas no se reimplementan en el panel", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // Encabezado, tarjeta de premio y menú salen del MISMO sitio que la ficha
  // completa. Si alguien los copiara aquí, el diseño empezaría a divergir por
  // el sitio menos visible.
  assert.match(phone, /from "@\/components\/details\/SectionTitle"/);
  assert.match(phone, /from "@\/components\/details\/AwardCard"/);
  assert.match(phone, /from "@\/components\/details\/DetailsSectionMenu"/);
  assert.doesNotMatch(phone, /function SectionTitle\(/);
  assert.doesNotMatch(phone, /function AwardCard\(/);
});

test("la galería escribe la selección donde la lee la ficha completa", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // Misma clave local, misma instantánea de AuthContext y misma cola de
  // guardado: una portada elegida en el panel tiene que verse en la ficha, y al
  // revés. Sin esto cada superficie recordaría su propia selección.
  assert.match(phone, /localArtworkKey\(overrideType, id, "mobilePoster"\)/);
  assert.match(phone, /localArtworkKey\(overrideType, id, "logo"\)/);
  assert.match(phone, /cacheArtworkOverrides\?\.\(/);
  assert.match(phone, /saveArtworkOverride\(/);
});

test("el menú y el resaltado miran el scroll DEL PANEL, no la ventana", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // El recorrido ocurre dentro del contenedor con scroll del drawer; contra
  // `window` el menú nunca se enteraría de nada.
  assert.match(phone, /scrollContainerRef\?\.current/);
  assert.doesNotMatch(phone, /window\.addEventListener\("scroll"/);
  assert.doesNotMatch(phone, /window\.scrollY/);
});

test("la sección de soundtrack no pide las pistas en cada render", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // `onEnsureLoaded` llega dentro de un objeto literal y es una función
  // declarada en el cuerpo de DetailModal: cambia de identidad en CADA render.
  // Con ella en las dependencias, el efecto se disparaba siempre, la petición
  // ponía `loading` a true, eso re-renderizaba y vuelta a empezar --
  // `/api/soundtrack` en bucle. Se lee por ref y se pide una vez por consulta.
  const effect = phone.slice(
    phone.indexOf("requestedSoundtrackRef.current === soundtrackQuery"),
  );
  const deps = effect.slice(0, effect.indexOf("]")).match(/\}, \[([^\]]*)/);
  assert.ok(deps, "no se encontró la lista de dependencias del efecto");
  assert.equal(deps[1].trim(), "soundtrackQuery");
  assert.doesNotMatch(deps[1], /ensureSoundtrack|onEnsureLoaded/);
});

test("una misma petición de soundtrack no se lanza dos veces", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // El botón de la fila, el reproductor y la sección llaman todos a
  // `loadSoundtrack`. Comparten la PROMESA en vuelo en vez de encadenar
  // consultas, y un fallo limpia la referencia para poder reintentar.
  assert.match(modal, /soundtrackRequestRef/);
  assert.match(
    modal,
    /if \(!force && pending\.key === requestKey && pending\.promise\) \{\s*\n\s*return pending\.promise;/,
  );
  assert.match(
    modal,
    /soundtrackRequestRef\.current = \{ key: null, promise: null \};/,
  );
});

test("nada se recorta contra los bordes del panel", async () => {
  const [phone, modal] = await Promise.all([
    read("../../components/dashboard/PhoneDetailsSections.jsx"),
    read("../../components/dashboard/DetailModal.jsx"),
  ]);

  // MENÚ: diez secciones rotuladas no caben en el ancho de un teléfono. Cada
  // botón lleva `overflow-hidden`, así que al encogerse cortaba su propio texto
  // a media palabra.
  assert.match(phone, /iconsOnly/);

  // CARRUSELES: sin desbordamiento visible, o las tarjetas que no caben se
  // pintan fuera y las corta el borde redondeado del panel. Se busca en los
  // `className`, no en el archivo entero: el comentario que explica esto lo
  // nombra y haría fallar al test por citarse a sí mismo.
  //
  // Solo los CARRUSELES: la baraja de portadas de una lista sí necesita
  // desbordar, pero lo hace dentro de su tarjeta, que está en el margen del
  // contenido y nunca llega al canto del panel.
  const carousels = [...phone.matchAll(/<DetailsArrowCarousel([\s\S]*?)>/g)].map(
    (match) => match[1],
  );
  assert.ok(carousels.length > 0, "no se encontró ningún carrusel");
  assert.ok(
    carousels.every((props) => !props.includes("overflow-visible")),
    "algún carrusel deja desbordar sus tarjetas fuera del panel",
  );

  // TARJETAS DE INFORMACIÓN: `mobileLayout` las apila. La fila horizontal es
  // `lg:flex-row`, y ese `lg:` mira el VIEWPORT: en el drawer casa siempre.
  assert.match(modal, /mobileLayout=\{mobileDetails\}/);

  // MARCADOR: el de teléfono de la ficha (`mobileScoresOnly`), sin botones en
  // la barra (Plataformas, Actividad, Enlaces y Compartir van debajo, en una
  // fila de iconos) y con las
  // puntuaciones escaladas al ancho del panel para que nunca se salgan. Con
  // `phoneLayout` se aplica aunque la ventana sea de escritorio. La variable
  // `phoneLayout` vale para la ficha de teléfono y para la vista previa de
  // pulsación larga.
  assert.match(modal, /const phoneLayout = mobileDetails \|\| peek;/);
  assert.match(modal, /mobileScoresOnly=\{phoneLayout\}/);
  assert.match(modal, /phoneLayout=\{phoneLayout\}/);
});

test("el marcador del teléfono deja fuera Rotten Tomatoes y Metacritic", async () => {
  const [panel, scores] = await Promise.all([
    read("../../components/details/DetailsScoreboardPanel.jsx"),
    read("../ui/phoneScoreboardScores.js"),
  ]);

  // Cinco insignias no caben en ese ancho; se conservan las tres que llevan
  // votos (TMDb, Trakt, IMDb). Desde que el marcador del teléfono se elige en
  // Ajustes, eso es el valor POR DEFECTO, y el panel retira en el teléfono las
  // insignias opcionales (RT, Metacritic) que no estén elegidas.
  assert.match(scores, /const DEFAULT_LIST = \["tmdb", "trakt", "imdb"\];/);
  assert.match(panel, /phoneScores \?\? DEFAULT_PHONE_SCORES\.movie/);
  assert.match(panel, /phone && !onPhone\(name\) \? "hidden" : "hidden sm:block"/);
});

test("las filas de portadas muestran TRES tarjetas completas", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");

  // Tres enteras, como la ficha móvil. Un valor fraccionario ("insinuar" una
  // cuarta a medias) estrecha las tres primeras y la fila se lee recortada.
  const poster = phone.slice(
    phone.indexOf("const PHONE_POSTER_CAROUSEL"),
    phone.indexOf("const PHONE_WIDE_CAROUSEL"),
  );
  const values = [...poster.matchAll(/slidesPerView: ([\d.]+)/g)].map((m) => m[1]);
  assert.ok(values.length > 0, "no se encontró la configuración del carrusel");
  assert.ok(
    values.every((value) => value === "3"),
    `se esperaban 3 tarjetas enteras, hay: ${values.join(", ")}`,
  );
});

test("las tarjetas de Duración y Premios reciben su valor", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // `formatValue` significa cosas distintas en cada disposición de
  // <DetailsInfoTabs>: en la ancha es la duración (solo series) y en la de
  // teléfono es la duración en películas y el FORMATO en series. El modal monta
  // UNA instancia y conmuta, así que el valor tiene que conmutar con ella.
  assert.match(modal, /formatValue=\{\s*\n\s*mobileDetails/);
  // Duración del episodio y premios llegan por sus propias props; sin ellas las
  // tarjetas se quedaban en "—".
  assert.match(modal, /durationValue=\{/);
  assert.match(modal, /awardsValue=\{/);
});

test("la galería del panel de teléfono no tiene efectos de hover", async () => {
  // La galería «Portadas y fondos» de la ficha vive en DetailsArtworkSection.
  const [phone, ...detailsParts] = await Promise.all([
    read("../../components/dashboard/PhoneDetailsSections.jsx"),
    read("../../components/details/DetailsClient.jsx"),
    read("../../components/details/sections/DetailsArtworkSection.jsx"),
  ]);
  const details = detailsParts.join("\n");

  // La vista de TELÉFONO se comporta como un teléfono: sin puntero no hay
  // hover, y en una tablet esos efectos se quedaban pegados tras tocar una
  // tarjeta. La resolución y el botón de copiar URL solo existían al pasar por
  // encima, así que se van con ellos. En la ficha con ratón siguen igual.
  const soloConPuntero = [
    "opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-1 group-hover:translate-y-0",
    "scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100",
    "bg-zinc-400 shadow-[0_0_6px_rgba(255,255,255,0.4)]",
    "group-hover/link:delay-[2000ms]",
    "group-hover:scale-[1.08]",
    // El zoom de la ficha pasó a `.sv-crisp-zoom` (maquetada ampliada, en
    // reposo 1/zoom): es el mismo efecto de hover con otro nombre.
    "sv-crisp-zoom [--sv-zoom:1.08] group-hover:scale-100",
    "hover:-translate-y-1",
  ];

  // El botón de copiar URL que aparecía al pasar por encima se retiró también
  // de la ficha (2026-10: el hover solo enseña la resolución); para el panel de
  // teléfono sigue sin poder volver.
  const retiradoTambienDeLaFicha = new Set([
    "scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100",
    // El aviso con retardo de ese mismo botón (group/link).
    "group-hover/link:delay-[2000ms]",
    // Sustituido en la ficha por su versión `.sv-crisp-zoom` (arriba).
    "group-hover:scale-[1.08]",
  ]);

  for (const fragment of soloConPuntero) {
    assert.ok(!phone.includes(fragment), `el panel de teléfono conserva: ${fragment}`);
    if (retiradoTambienDeLaFicha.has(fragment)) continue;
    assert.ok(details.includes(fragment), `la ficha perdió: ${fragment}`);
  }
});


test("las secciones no se montan durante la animación de entrada", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // Diez secciones con sus carruseles y nueve consultas de red montándose
  // encima de los 320ms de la entrada se llevan por delante los fotogramas.
  assert.match(modal, /mobileDetails && phoneSectionsReady && \(/);
  // Y con red de seguridad: si la animación se interrumpe y
  // `onAnimationComplete` no llega, no pueden quedarse sin montar nunca.
  assert.match(modal, /setTimeout\(\(\) => setPhoneSectionsReady\(true\)/);
});

test("el arrastre no repite trabajo que no ha cambiado", async () => {
  const [provider, phone, css] = await Promise.all([
    read("../../components/dashboard/DetailModalProvider.jsx"),
    read("../../components/dashboard/PhoneDetailsSections.jsx"),
    read("../../app/globals.css"),
  ]);

  // El tirador devuelve fracciones de píxel en cada fotograma. Sin filtro, se
  // reescribía una propiedad personalizada de <html> sesenta veces por segundo
  // para dejar el mismo píxel la mitad de las veces.
  assert.match(provider, /if \(next === publishedDrawerInset\) return;/);

  // El alto del menú no cambia al arrastrar: redondeado, deja de provocar un
  // render (y el remontaje del efecto de sección activa) por fotograma.
  assert.match(phone, /current === next \? current : next/);

  // TODO el panel deja de difuminar mientras cambia de tamaño, su propia capa
  // de cristal incluida: es la que difumina la franja de página que hay detrás
  // de un rectángulo de hasta 1000x900 px, y se recalcula entera en cada
  // fotograma porque el rectángulo cambia. Dejarla fuera era lo que mantenía
  // el gesto a trompicones.
  assert.match(
    css,
    /:root\[data-sv-drawer-resizing\] \.sv-drawer-panel,\s*\n:root\[data-sv-drawer-resizing\] \.sv-drawer-panel \*[\s\S]*?backdrop-filter: none !important;/,
  );
  // Y lo que está fuera de la ventana no se maqueta siquiera, que durante un
  // arrastre son casi todas las secciones.
  assert.match(
    css,
    /\.sv-phone-section,\s*\n\.sv-drawer-section \{\s*\n\s*content-visibility: auto;/,
  );
});

test("acoplado, la página se reorganiza en directo durante el arrastre", async () => {
  const [provider, modal, css] = await Promise.all([
    read("../../components/dashboard/DetailModalProvider.jsx"),
    read("../../components/dashboard/DetailModal.jsx"),
    read("../../app/globals.css"),
  ]);

  // El margen de la página acoplada sigue al tirador en cada fotograma: no se
  // congela durante el gesto para saltar de golpe al soltar.
  assert.doesNotMatch(
    provider,
    /hasAttribute\("data-sv-drawer-resizing"\)\) return;/,
  );
  assert.match(
    provider,
    // Sin acoplar solo se publica el hueco del navbar y se sale.
    /if \(!docked \|\| !contentRef\.current\) \{\s*publishDrawerInset\(width\);\s*return;\s*\}[\s\S]*?applyContentMargin\(\s*contentRef\.current,\s*`\$\{width\}px`/,
  );

  // Mientras dura el gesto, el contenido no anima sus cambios: con las
  // transiciones activas las tarjetas irían por detrás del tirador.
  assert.match(provider, /data-detail-page-content=""/);
  assert.match(
    css,
    /:root\[data-sv-drawer-resizing\] \[data-detail-page-content\] \* \{\s*\n\s*transition: none !important;/,
  );

  // Y al soltar se cuadra con el ancho exacto del puntero.
  assert.match(
    modal,
    /cleanup\(\);[\s\S]*?applyWidth\(\);\s*\n\s*writeWidth\(panelWidthRef\.current\);/,
  );
});

test("el teléfono lleva los enlaces a su botón de la fila y los quita de la barra", async () => {
  const [modal, details, panel] = await Promise.all([
    read("../../components/dashboard/DetailModal.jsx"),
    read("../../components/details/DetailsClient.jsx"),
    read("../../components/details/DetailsScoreboardPanel.jsx"),
  ]);

  // Plataformas · Actividad · Enlaces · Compartir, solo iconos, en el modal y
  // en la ficha móvil. Los enlaces ya no son pestaña y la franja de amigos
  // deja paso al botón Actividad.
  for (const source of [modal, details]) {
    // La fila ya no es <ScoreboardPillRow>: va en <TilesLayoutFlip>, que anima
    // el paso de 3 a 4 botones cuando aparece Actividad.
    assert.match(source, /<TilesLayoutFlip(?:(?!<\/TilesLayoutFlip>)[\s\S])*?label=(?:"Plataformas"|\{t\("Plataformas"\)\})(?:(?!<\/TilesLayoutFlip>)[\s\S])*?label=(?:"Actividad"|\{t\("Actividad"\)\})(?:(?!<\/TilesLayoutFlip>)[\s\S])*?label=(?:"Enlaces"|\{t\("Enlaces"\)\})(?:(?!<\/TilesLayoutFlip>)[\s\S])*?<ActionShareButton\s+variant="pill"\s+iconOnly/);
    assert.doesNotMatch(source, /FollowingActivityStrip/);
    assert.match(source, /<FollowingActivityModal/);
  }
  assert.doesNotMatch(modal, /showExternalLinksTab/);

  // Y el botón "..." no vuelve a la barra, que se queda sin acciones. En un
  // teléfono ya iba oculto por `hidden sm:flex`, pero ese `sm:` mira el
  // VIEWPORT y en el drawer casa siempre.
  assert.match(panel, /\{onMoreLinks && !compactToolbar && \(/);
});

test("las tres puntuaciones nunca se recortan en la barra estrecha", async () => {
  const panel = await read("../../components/details/DetailsScoreboardPanel.jsx");

  // Un carril que se desplaza recorta por definición: a partir de cierto ancho
  // la tercera puntuación quedaba fuera. Envolviendo, cuando no caben en una
  // línea pasan a la siguiente y se ven las tres siempre.
  // Solo el cuerpo de esa función: las filas de estadísticas de más abajo
  // (seguidores, reproducciones...) sí se recorren en horizontal, y eso está
  // bien -- ahí no hay nada que no se pueda alcanzar deslizando.
  const start = panel.indexOf("export function DetailsRatingsBadges");
  const badges = panel.slice(
    start,
    panel.indexOf("export function DetailsStatsRow", start),
  );
  assert.ok(badges.length > 0, "no se encontró el bloque de puntuaciones");
  assert.match(badges, /flex-wrap gap-y-2 \[&>\*\]:shrink-0/);
  // Y cada insignia mantiene su ancho, o comprimirlas truncaría su recuento de
  // votos -- que es el otro modo de recortarse.
  assert.doesNotMatch(badges, /overflow-x-auto/);
});

test("la ficha de teléfono va pegada al borde derecho", async () => {
  const [modal, css] = await Promise.all([
    read("../../components/dashboard/DetailModal.jsx"),
    read("../../app/globals.css"),
  ]);

  // Flotando separada del canto quedaba un hueco muerto que, sumado al margen
  // que la página deja a su derecha, la dejaba descentrada. Repartir ese hueco
  // moviéndola solo cambiaba el problema de sitio: o seguía descuadrada, o se
  // metía encima de los botones del navbar.
  assert.match(modal, /\? "h-full rounded-l-2xl pointer-events-auto"\s*: "h-full rounded-l-2xl/);
  assert.doesNotMatch(modal, /self-center rounded-2xl/);
  assert.doesNotMatch(modal, /paddingRight: panelRightGap/);
  assert.doesNotMatch(modal, /panelRightGap \* 2/);
  assert.doesNotMatch(css, /sv-drawer-phone-centered/);
});

test("la ficha de teléfono ocupa el alto entero y no se redimensiona", async () => {
  const [modal, subroute] = await Promise.all([
    read("../../components/dashboard/DetailModal.jsx"),
    read("../../components/dashboard/SubrouteDetailsPanel.jsx"),
  ]);

  // Solo el drawer ancho lleva tirador; la vista teléfono va pegada arriba y
  // abajo, con el ancho que da su proporción sobre el alto de la ventana.
  assert.match(modal, /isRightPlacement && !mobileDetails && \(\s*<div\s*onPointerDown=\{beginResize\}/);
  assert.match(subroute, /right && !phone && \(\s*<div\s*onPointerDown=\{beginResize\}/);
  for (const source of [modal, subroute]) {
    assert.doesNotMatch(source, /mobileDetailsWidth/);
    assert.doesNotMatch(source, /aspectRatio: MOBILE_DETAILS_ASPECT_RATIO/);
    assert.doesNotMatch(source, /max-h-full min-h-0 self-center/);
  }
});

test("en tablet la barra táctil también se aparta del drawer", async () => {
  const [navbar, css] = await Promise.all([
    read("../../components/navigation/Navbar.jsx"),
    read("../../app/globals.css"),
  ]);

  assert.match(navbar, /className=\{`sv-navbar-touch-shift desktop:hidden/);

  const rule = css.slice(css.indexOf(".sv-navbar-touch-shift {"));
  const body = rule.slice(0, rule.indexOf("}"));
  // `margin-right` y no `transform`: los tres grupos de la barra ya llevan la
  // suya (la escala con la que se compacta al hacer scroll) y se pisarían.
  assert.match(body, /margin-right: min\(/);
  assert.doesNotMatch(body, /transform:/);
  // Sin transición: animar el margen maqueta la barra en cada fotograma. Los
  // grupos viajan con `translate` (shiftWithPanel).
  assert.doesNotMatch(body, /transition:/);
  // Y un suelo de anchura para la barra, o sus controles se apretarían.
  assert.match(body, /max\(0px, calc\(100vw - 16rem\)\)/);
});

test("las capas que se animan al hacer scroll tienen capa propia", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // La capa del póster se mueve Y se escala dentro de un contenedor
  // ENMASCARADO, y en la variante ancha la imagen lleva además su propia
  // máscara de canto. Sin promocionarla, cada paso del scroll repinta el mapa
  // de bits y vuelve a aplicar las máscaras encima: eso es lo que se veía como
  // una imagen deformándose y un desplazamiento a tirones.
  assert.match(
    modal,
    /heroScrollStyle\(\{ y: yParallax, scale \}\),[\s\S]*?willChange: "transform"/,
  );
  // El logo cambia de opacidad y de posición a la vez, y su imagen lleva un
  // `drop-shadow`: un filtro dentro de una capa sin promocionar se recalcula
  // en cada fotograma.
  assert.match(
    modal,
    /heroScrollStyle\(\{ opacity: logoOpacity, y: logoY \}\),\s*\n\s*willChange: "opacity, transform"/,
  );
});

test("con reducir movimiento el hero no se anima al hacer scroll", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // Además de ser lo correcto, ahorra el trabajo por fotograma a quien menos lo
  // tolera. Los valores se siguen creando siempre —son hooks— y solo cambia su
  // rango.
  assert.match(modal, /const heroRange = \(value\) =>\s*\n?\s*\(?prefersReducedMotion \? \[0, 0\] : \[0, value\]\)?/);
  // El zoom del hero usa `pinnedHero` (reducir movimiento O tablet, donde la
  // imagen tampoco se mueve con el scroll).
  assert.match(modal, /const pinnedHero = prefersReducedMotion \|\| tabletViewport;/);
  assert.match(modal, /pinnedHero \? \[1, 1\] : \[1, 1\.08\]/);
  assert.match(modal, /prefersReducedMotion \? \[1, 1\] : \[1, 0\]/);
});

test("el tirador va 1:1 con el puntero", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // Hubo aquí un suavizado que acercaba el ancho al objetivo una fracción por
  // fotograma para absorber los frames perdidos. Los absorbía, pero dejaba el
  // canto del panel ~100ms por detrás del tirador y el gesto se percibía lento
  // y pesado — peor que el salto que arreglaba. El coste se quita de donde
  // está, no se disimula retrasando el movimiento.
  assert.doesNotMatch(modal, /SMOOTHING/);
  assert.doesNotMatch(modal, /renderedWidth/);
  assert.match(modal, /if \(next === appliedWidth\) return;/);
});

test("lo que no se ve no se maqueta al redimensionar", async () => {
  const css = await read("../../app/globals.css");

  const rule = css.slice(css.indexOf(".sv-phone-section,\n.sv-drawer-section {"));
  const body = rule.slice(0, rule.indexOf("}"));
  assert.match(body, /content-visibility: auto;/);
  // Obligatorio con `auto`: sin tamaño intrínseco reservado, saltarse una
  // sección cambiaría la altura del documento y movería el scroll bajo los
  // pies. Con `auto` el navegador recuerda además el alto real de cada una.
  assert.match(body, /contain-intrinsic-size: auto none auto \d+px;/);

  // Y el menú sigue saltando al sitio exacto: se revelan todas mientras se
  // mide, una vez por pulsación en vez de por fotograma.
  assert.match(
    css,
    /\.sv-phone-sections--measuring \.sv-phone-section \{\s*\n\s*content-visibility: visible;/,
  );
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");
  assert.match(
    phone,
    /classList\.add\("sv-phone-sections--measuring"\)[\s\S]*?getBoundingClientRect\(\)[\s\S]*?classList\.remove\("sv-phone-sections--measuring"\)/,
  );
});

test("en el teléfono el logo aguanta hasta salir por arriba", async () => {
  const modal = await read("../../components/dashboard/DetailModal.jsx");

  // El recorrido iba fijo en 300px para las dos vistas. En el modal ancho eso
  // es buena parte de su hero; en el teléfono, cuyo hero mide el panel entero,
  // la portada apenas había empezado a irse y el logo ya no estaba.
  // Y mide el alto REAL del panel, que va pegado arriba y abajo: el de la
  // ventana.
  assert.match(
    modal,
    /phonePanelHeight =\s*\n\s*typeof window !== "undefined"\s*\n\s*\? window\.innerHeight/,
  );
  assert.match(modal, /logoFadeFrom = mobileDetails \? .*0\.4.*: 0/);
  assert.match(modal, /logoFadeTo = mobileDetails \? .*0\.75.*: 300/);

  // Opacidad y desplazamiento comparten recorrido: si se separaran, el logo
  // terminaría de subir antes o después de desaparecer.
  assert.match(
    modal,
    /logoOpacity = useTransform\(\s*\n\s*scrollY,\s*\n\s*\[logoFadeFrom, logoFadeTo\]/,
  );
  assert.match(
    modal,
    /logoY = useTransform\(\s*\n\s*scrollY,\s*\n\s*\[logoFadeFrom, logoFadeTo\]/,
  );
});

test("las tarjetas de Detalles y Producción no se esconden a la derecha", async () => {
  const [tabs, modal] = await Promise.all([
    read("../../components/details/DetailsInfoTabs.jsx"),
    read("../../components/dashboard/DetailModal.jsx"),
  ]);

  // La variante ancha por defecto es una fila que NO envuelve y se desplaza en
  // horizontal. Funciona en la ficha completa, que tiene toda la página; en el
  // drawer, que ahora se estrecha bastante, las últimas tarjetas quedaban FUERA
  // y solo se alcanzaban desplazando algo que no parece desplazable.
  // El reparto en sí vive en `.sv-info-cards` (globals.css), donde un container
  // query puede mirar el ancho REAL de la fila y decidir entre una sola línea o
  // parejas. Aquí solo se comprueba que el drawer lo pide.
  assert.match(tabs, /if \(wrapCards\) \{\s*\n\s*return `sv-info-cards\$\{/);
  assert.match(tabs, /return `min-w-0\$\{wide \? " sv-info-card--wide" : ""\}/);
  assert.match(modal, /wrapCards\n/);

  // Las tres filas de tarjetas (las dos escritas a mano y la de tarjetas
  // personalizadas) salen del MISMO ayudante: si alguna se quedara con la
  // cadena literal, envolvería en unos sitios y en otros no.
  assert.equal(
    (tabs.match(/lg:flex-row lg:flex-nowrap/g) || []).length,
    1,
    "la fila que no envuelve solo puede escribirse dentro del ayudante",
  );
});


test("los encabezados del teléfono abren las once vistas laterales compartidas", async () => {
  const phone = await read("../../components/dashboard/PhoneDetailsSections.jsx");
  const openers = [...phone.matchAll(/sectionSheetOpener\("([a-z]+)"\)/g)].map((match) => match[1]);
  assert.deepEqual(openers.sort(), ["seasons", "cast", "recs", "collection", "awards", "images", "videos", "soundtrack", "sentiment", "comments", "lists"].sort());
  assert.match(phone, /<DetailsSectionSheets store=\{sectionSheetStore\} data=\{sectionSheetData\}/);
  assert.match(phone, /<SeasonsSection items=\{seasonCardItems\} phoneLayout/);
  assert.match(phone, /buildArtworkSheetTabs\(\{\s+mobile: true/);
});

test("los títulos relacionados conservan la navegación dentro del drawer", async () => {
  const sheets = await read("../../components/details/sectionSheet/DetailsSectionSheets.jsx");
  const rows = await read("../../components/details/sectionSheet/SectionSheetRows.jsx");
  assert.equal((sheets.match(/onOpenTitle=\{data.onOpenTitle\}/g) || []).length, 2);
  assert.match(rows, /event.preventDefault\(\)/);
  assert.match(rows, /onOpenTitle\(\{ \.\.\.item, media_type: type \}\)/);
  assert.match(rows, /!event\.metaKey &&\s*!event\.ctrlKey/);
});

test("en vista móvil las vistas laterales no pasan del ancho de la ficha", async () => {
  const sheet = await read("../../components/details/sectionSheet/SectionSheet.jsx");
  const modal = await read("../../components/dashboard/DetailModal.jsx");
  const subroute = await read("../../components/dashboard/SubrouteDetailsPanel.jsx");
  assert.match(sheet, /SectionSheetMaxWidth = createContext\(null\)/);
  assert.match(sheet, /style=\{maxWidth \? \{ \.\.\.panelProps\?\.style, maxWidth \}/);
  assert.match(modal, /<SectionSheetMaxWidth\.Provider value=\{panelWidth\}>\s*<PhoneDetailsSections/);
  assert.match(subroute, /<SectionSheetMaxWidth\.Provider value=\{phone \? panelWidth : null\}>[\s\S]*?<ActorSectionSheets/);
});

test("las secciones de la vista teléfono escalan con el ancho del panel", async () => {
  const source = await read("../../components/dashboard/PhoneDetailsSections.jsx");
  const start = source.indexOf('<div className="mt-10 space-y-10" style={{ zoom: "var(--sv-phone-fit, 1)" }}>');
  assert.ok(start > 0, "el contenedor de las secciones lleva la escala del panel");
  assert.ok(start < source.indexOf('id="phone-section-seasons"'));
  // Los paneles que se abren encima no se escalan.
  assert.ok(source.indexOf("<DetailsSectionSheets") > source.indexOf('id="phone-section-lists"'));
});

test("el tope de los botones de acción se reduce con el panel de teléfono", async () => {
  const source = await read("../../components/details/DetailActionsRow.jsx");
  assert.doesNotMatch(source, /max-w-\[56px\]/);
  assert.match(source, /--detail-action-mobile-size,calc\(56px\*var\(--sv-phone-fit,1\)\)/);
  assert.equal(source.match(/max-w-\[calc\(56px\*var\(--sv-phone-fit,1\)\)\]/g)?.length, 3);
});

test("la flecha desactivada de temporada y episodio escala su icono como la activa", async () => {
  const source = await read("../../components/details/SubrouteDetailsActionRow.jsx");
  assert.match(source, /aria-disabled="true"[\s\S]{0,300}?data-liquid-button="true"\s+className=/);
});
