---
tags: [area/arquitectura, area/frontend, type/referencia]
aliases: [Piezas de cliente, Client runtime, Runtime del cliente]
---
# Piezas de cliente

> Piezas transversales de la web que afectan a todas las pantallas y que conviene
> conocer antes de tocar navegación, animaciones o la app de Android. Aquí está qué
> hace cada una y dónde vive; los detalles finos están en los comentarios del código.

## Service worker y modo sin conexión

- **Qué hace:** guarda el «cascarón» de la app y sus recursos por versión de build, y
  copias de las páginas y lecturas de `/api` que el usuario ha visitado. Con red va
  siempre a la red primero; sin red (o con el NAS caído) sirve la última copia buena.
  Las escrituras no se guardan para después: se bloquean y se avisa de que se está
  sin conexión.
- **Dónde:** `public/sw.js` (el worker), `src/components/pwa/PwaManager.jsx` (registro y
  actualización), `src/lib/offline/` (puente con el worker, comprobación de conexión,
  preparación de la cuenta para usarla sin red, router y título sin conexión). Más
  detalle en [[lib-offline]] y en [[estrategia-cache]].
- **Cómo se activa:** solo en producción. `PwaManager` registra `/sw.js?v=<build>` (la
  versión la inyecta `next.config.mjs` como `NEXT_PUBLIC_SW_BUILD`); en desarrollo
  desregistra cualquier worker que quede.
- **A tener en cuenta:**
  - Nunca guardar como copia una respuesta de error: envenenaría la caché del cliente.
  - Un cambio en `public/sw.js` necesita un build nuevo para llegar a los usuarios.
  - `src/lib/offline/syncQueue.js` queda como API vacía: la cola de escrituras sin
    conexión se retiró.

## Datos móviles

- **Qué hace:** con datos móviles o ahorro de datos, lo que no se ve deja paso a las
  imágenes en pantalla. Con wifi, en escritorio y en iOS no cambia nada.
- **Dónde:** `src/lib/network/mobileData.js` (`isMobileData`, `isSlowNetwork`,
  `afterVisibleImages`) y `src/lib/network/usePosterRowSizes.js`.
- **Qué espera a las imágenes visibles** (20 s como mucho): la precarga de secciones de la
  barra (`Navbar.jsx`), la de las pestañas del Perfil (`ProfileClient.jsx`) y las copias sin
  conexión de la ruta y de la ficha (`OfflineManager.jsx`, `useOfflineTitle.js`).
- **Qué espera al wifi:** la copia automática de la cuenta. Si está en marcha al pasar a
  datos, se corta; la que se pide desde Ajustes sigue.
- **Con red lenta** (3G o menos, ahorro de datos, o datos móviles por debajo de 5 Mbps): no
  se bajan los originales de TMDb en la cabecera y las filas de portadas piden un tamaño
  menor.
- **A tener en cuenta:** solo Android informa del tipo de red (`navigator.connection.type`).
  `downlink` es una estimación y solo se mira con datos móviles.
- **Medida** (diciembre de 2026, Chromium a 1,6 Mbps, tres pasadas alternadas): la última
  imagen visible de la ficha pasa de 27,5-28 s a 8-13 s. El Perfil no mejora de forma clara
  (12,8-14 s antes; 5,3-14,6 s ahora). La medida no incluye la copia de la cuenta.

## Capa al tocar (tap shell)

- **Qué hace:** al tocar una tarjeta en móvil o en la app de Android, pinta al instante
  la portada y el fondo de la ficha encima de la página, sin esperar a que llegue la
  respuesta del servidor. Cuando la ficha real está lista, la capa se retira.
- **Dónde:** `src/lib/navigation/detailsTapShell.js` (detecta el toque, decide si
  aplica y lleva el estado), `src/components/navigation/DetailsTapShellCoverHost.jsx`
  (lo que se pinta). La instala y monta `OverlayRouteHost`.
- **A tener en cuenta:** la capa tiene que coincidir con la portada real (mismo
  recorte y posición) o se nota el relevo; y debe retirarse aunque la ficha tarde o
  falle.

## Páginas de detalle que no son película ni serie

Personas, temporadas, episodios, listas y colecciones.

- **Lo secundario no retiene la página:** el servidor espera los datos principales y, desde
  ahí, 150 ms por lo demás (vistos, plataformas, póster más votado, imágenes de más). Lo que
  no llega lo pide el cliente, salvo las imágenes de más del episodio, que se queda con la
  oficial. Utilidades: `src/lib/details/withinBudget.js`.
- **Precarga al apuntar** (`src/lib/navigation/subrouteHoverPrefetch.js`, instalada por
  `OverlayRouteHost`): tras 80 ms con el ratón sobre el enlace de una persona, temporada o
  episodio se pide la página entera. No se hace con ahorro de datos, sin 4G o con más de
  200 ms de latencia.
- **Por qué no al tocar:** con una precarga completa en curso, Next espera a que termine en
  vez de enseñar la carga. Con 1,5 s de retardo en la respuesta, la pantalla no cambiaba
  hasta los 2,9 s, frente a 1,55 s sin precarga.
- **Listas y colecciones** (`lists/ListDetailsPrefetch`, en el layout raíz): sus datos se
  piden al tocar el enlace, o con el ratón encima 120 ms, desde cualquier página; la página
  usa esa misma descarga. Las colecciones piden además la versión `lite` y pintan sus
  películas sin esperar a la recaudación ni al reparto.

Medido en local con el build de producción, del clic al título con el ratón 250 ms encima:
persona 362-623 ms → 101-146; episodio 335-348 → 44-86. Al tocar, temporadas y episodios
siguen igual (~365-395 ms). Parece que React retiene unos 300 ms el contenido una vez
mostrada la carga (causa probable, sin comprobar).

En la app de Android (OnePlus, mismo build por depuración inalámbrica, 2027-01-02) al tocar
apenas cambia: con el servidor al lado y los datos calientes no hay espera que ahorrar.
Medianas de 3-4 toques, antes → después: persona 638 → 611 ms, episodio 580 → 559, temporada
224 → 222, título de una lista de la comunidad 576 → 557. En colecciones, la pantalla completa
pasa de 1.454 a 480 ms, con mucha dispersión (de 354 a 1.494 antes). Sin medir: las listas
propias (piden sesión) y la red real contra producción.

## Pantallas vivas al volver (overlay keep-alive)

- **Qué hace:** la ficha se abre como capa sobre la página de origen (ruta paralela
  `@overlay`). Las pantallas anteriores no se desmontan: quedan ocultas dentro de
  `<Activity>` y, al volver, reaparecen con su scroll y su estado intactos.
- **Dónde:** `src/components/navigation/OverlayRouteHost.jsx` y el slot
  `src/app/@overlay/(.)details/`.
- **A tener en cuenta:** `<Activity>` oculta el DOM pero no para el audio ni el vídeo;
  por eso `OverlayRouteHost` pausa los medios de las pantallas ocultas.

## Cristal compartido (app de Android)

- **Qué hace:** en la app de Android, las piezas de cristal de una columna de la ficha
  y las del destacado del inicio comparten un único desenfoque en lugar de uno cada una. La WebView va mucho más
  fluida con un `backdrop-filter` que con decenas.
- **Dónde:** `src/lib/ui/sharedGlassBlur.js` (radio, filtro y atributo),
  `src/lib/hooks/useSharedGlassBlur.js` (qué piezas entran en la capa y su recorte),
  la clase `.sv-shared-glass-layer` de `src/app/globals.css` (solo se pinta con
  `html[data-android-app]`). Lo usan `src/components/details/DetailsClient.jsx` y
  `src/components/dashboard/FeaturedHero.jsx`. El radio se corrige con `currentCSSZoom`
  para que el desenfoque mida lo mismo en páginas con `zoom`.
- **A tener en cuenta:** una pieza solo entra en la capa si está quieta, visible y no
  dentro de algo `sticky` o `fixed`; las que se animan conservan su propio desenfoque
  hasta terminar.

## WebView de la app de Android

- **Cómo se reconoce:** la app añade `TheShowVerseApp/<versión>` al user agent. Un
  script del `<head>` (`src/app/layout.jsx`) lo detecta antes de pintar y marca
  `<html data-android-app>`, junto con las variables del alto de las barras del
  sistema. En JS, `isAndroidApp()` de `src/lib/android/appBridge.js` comprueba el
  puente nativo `window.TSVAndroidBridge`.
- **Qué cambia:** estilos propios bajo `html[data-android-app]`, el cristal
  compartido, el botón y gesto de atrás (la web avisa al puente de qué modal está
  abierto con `setModalOpen`; ver `src/lib/navigation/modalBackEntry.js`) y el login con
  Google por una vía propia para la app.
- **Lo que sobresale de la pantalla se recorta con `clip-path`:** la prolongación de la
  portada bajo la barra de estado (`StatusStripExtension`, en
  `src/components/details/MobileDetailsHero.jsx`) es 24 px más ancha por lado que la
  portada para que el desenfoque no oscurezca los bordes. Sin recorte ensanchaba la capa del
  póster más allá de la pantalla y, en un Galaxy Note 10+ (densidad 3,5), la WebView dejaba
  en negro la zona bajo la portada al entrar en la ficha. `overflow: hidden` no lo arregla.
- **Dónde, en Android:** `android-companion/app/src/full/java/com/theshowverse/sync/`
  (`WebAppActivity.kt` configura la WebView y el atrás, `WebAppBridge.kt` expone el
  puente). Más en [[Companion-Apps]].

## Toques justo al cargar o al volver

El hilo principal atiende los toques; si al abrir una ficha o volver atrás está midiendo
la página, el toque llega pero tarda. Para no alargarlo:

- **Filas de Swiper:** usan el módulo `SwiperIdleResize` (`src/lib/ui/swiperIdleResize.js`).
  Swiper compara un ancho entero con el exacto y, sin él, recalcula todas las tarjetas
  aunque el tamaño no haya cambiado. Una fila nueva debe llevarlo, y antes de un
  `swiper.update()` a mano conviene preguntar a `isSwiperUpToDate`.
- **Medir y escribir por separado:** `useSharedGlassBlur` lee todas las piezas y después
  cambia los atributos. El título de la ficha (`DetailsHeroTitle`) no se mide en móvil.
- **Menú y búsqueda del móvil:** atrás los cierra (`useModalGuard` con `closeOnBack`, en
  `Navbar.jsx`). Si se quedan abiertos al cambiar de página, tapan los toques.
- **Medida (CPH2769, app, CPU frenada ×4, dos rondas):** el layout y los estilos forzados
  bajan de unos 890 a 790 ms al abrir una ficha y de unos 320 a 285 ms al volver. El
  retraso del primer toque a 0,15 s de navegar varía mucho entre pasadas y no muestra una
  mejora clara. Lo que más pesa al abrir es ya `measureScroll` (framer-motion).
- **Tests:** `src/lib/ui/swiperIdleResize.test.mjs` y `src/lib/ui/tapResponsiveness.test.mjs`.

## Coste gráfico al desplazar

Lo que más pesa en un móvil modesto es lo que la GPU repinta en cada fotograma. Estas
piezas están recortadas para no gastar en lo que no se ve:

- **Barra superior en la app de Android** (`html[data-android-app] .sv-topbar-glass` en
  `src/app/globals.css`): un solo desenfoque. Cada `backdrop-filter` obliga a la GPU a leer
  y desenfocar lo de detrás, y las dos capas de la barra eran lo más caro del scroll. La
  capa del borde suave no se pinta y la máscara del cristal se alarga hasta donde llegaba.

- **Borde suave de la barra superior** (`.sv-topbar-glass-soft`, solo en la web):
  ocupa solo su franja visible más 8 px de margen, no toda la barra. El desenfoque va en
  varias pasadas pequeñas para que el texto no tiemble, y su número depende de la densidad
  de la pantalla (`--sv-soft-blur`): las pasadas suman siempre 2,5 px (en raíz de suma de
  cuadrados) y ninguna pasa de 4 px físicos. Si se cambia el radio, hay que recalcular
  todos los tramos.
- **Esqueletos** (`.sv-skeleton-shimmer`): llevan `content-visibility: auto`, así que los
  que están lejos de la pantalla no se animan ni se pintan.
- **Destacado de Inicio** (`src/components/dashboard/FeaturedHero.jsx` y `.css`): no pasa
  al siguiente título mientras está entero fuera de la pantalla, salvo si suena su música,
  y la flecha que invita a bajar se pausa cuando está oculta. En la app se mueve cinco
  veces y se queda quieta.
- **Cristal compartido** (`src/lib/hooks/useSharedGlassBlur.js`): también vigila a los
  antepasados de su raíz. En la ficha móvil, el bloque de pestañas se medía aún oculto y no
  se volvía a medir, así que cada tarjeta seguía con su propio desenfoque.
- **Iconos de la barra inferior**: sin `transform-gpu`; con la sombra, cada uno era una capa
  más que componer.

### Leer el diseño durante el scroll

Un listener de scroll que lee `scrollHeight`, `getBoundingClientRect()` o `getComputedStyle()`
obliga a maquetar en ese fotograma. En la tablet SM-X920, con Favoritos recién cargada, eso
daba parones de hasta 267 ms. Reglas que siguen las piezas comunes:

- **Posición guardada** (`src/components/navigation/ScrollRestoration.jsx`): se guarda 120 ms
  después de parar, no en cada fotograma. Navegar, volver atrás o cerrar guardan en el acto.
- **Barra inferior** (`Navbar.jsx`): el alto del documento lo da un `ResizeObserver`.
- **Cabeceras de grupo fijas** (`src/lib/hooks/useStickyGroup.js`): solo se lee el estilo de
  las que están a menos de 480 px del borde superior.
- **Imágenes retenidas** (`src/lib/images/retainPageImages.js`): las que están cerca de la
  pantalla las da un `IntersectionObserver` de un solo uso.

Medido con dos builds de producción, cuatro pasadas: el peor parón baja de 233-267 a
92-108 ms y las tareas largas suman 139-483 ms en lugar de 617-687. A cambio, el trabajo de la
carga se reparte en más huecos medianos: los de más de 40 ms pasan de 8-10 a 12-19. Con la
página ya asentada apenas hay huecos en ninguna de las dos (0-2 y 1-4).

### Secciones de las fichas en táctil

Al desplazar rápido una ficha, el móvil no llegaba a rasterizar todas las filas y dejaba
huecos vacíos. En pantallas táctiles, las secciones que están fuera de la pantalla no se
maquetan ni se pintan (`content-visibility: auto`). Vale para título, persona, temporada y
episodio: `src/lib/details/touchSections.js` y `.sv-details-sections` en `src/app/globals.css`.

- **Primero se pinta entera y luego se contiene.** `observeDetailsSections` marca cada
  sección con `sv-details-section--settled` cuando lleva 1,2 s montada: así el navegador ya
  recuerda su alto real. Con un alto estimado, atrás y el menú caerían en otro punto.
- **Si le llega contenido** (premios, vídeos…), se desmarca y se vuelve a asentar.
- **Medir saltos:** `measureWithSectionsRevealed` muestra todas las secciones mientras el
  menú calcula el destino. Cualquier medida nueva de posición debe pasar por ahí.
- **Va en la sección interior**, la que lleva el margen, y `overflow-clip-margin: 48px`
  evita cortar las sombras. Donde el navegador no lo admite, no se contiene nada.
- **`data-section-overflow`** excluye una sección con un desplegable que se sale de su caja. En Películas y Series de una persona solo se pone en escritorio (en móvil los filtros van en una hoja) y se decide tras hidratar, con `useHydrationReady`: React no corrige atributos que no coinciden con el HTML del servidor.
- **Imágenes a su tamaño:** los logos de premios se piden a TMDb en `w500` y no en
  `original`, y los de `public/` van reducidos: descodificarlos frenaba el scroll.

En un Galaxy Note 10+, ficha de película, con la web de producción en local (mediana de 3
pasadas): los fotogramas de scroll con huecos bajan del 43 % al 28 %. Las pasadas varían
bastante (27-36 % con la contención, 31-45 % sin ella), y los huecos no desaparecen.

### Recálculos de estilo

En un móvil modesto, abrir una ficha bloquea el hilo principal sobre todo por recalcular
estilos. Leer una medida (`getComputedStyle`, `getBoundingClientRect`) después de escribir
un estilo obliga a recalcular en ese momento; en un bucle, una vez por elemento.

- **Carruseles de la ficha** (`src/lib/ui/swiperBatchWidths.js`, módulo de Swiper que carga
  `DetailsArrowCarousel`): Swiper lee y escribe tarjeta a tarjeta. El módulo escribe antes
  todos los anchos, con el mismo valor que calculará Swiper. En una película con 6
  carruseles, medirlos pasa de 77 recálculos a 7 en móvil y de 129 a 6 en escritorio, con
  anchos idénticos. En un Galaxy Note 10+, probado como parche sobre producción, esa tarea
  baja de 337-479 ms a 231-259 ms. No actúa con `slidesPerView: "auto"`, en vertical, con
  varias filas ni con tarjetas virtuales.
- **`PinnedBarsShield`:** sin ratón, mide las barras fijadas cuando la página se para, no en
  cada fotograma del desplazamiento.
- **Selectores `[class*="…"] > *`:** no usarlos. Hacen que cualquier cambio de clase
  recalcule el subárbol entero del elemento. Para los hijos que se revelan en la ficha está
  la clase `sv-mobile-reveal-children`; `src/lib/ui/classInvalidationCss.test.mjs` lo protege.
  Quitar el que había no acortó por sí solo la apertura de la ficha en el Note 10+.

- **Variables CSS:** se heredan, así que escribirlas en `<html>` o en la raíz de la ficha
  recalcula todo lo que hay debajo. `--sv-hero-scroll-end` va en una regla propia que solo
  alcanza a las capas que la leen (`src/lib/ui/heroScrollRange.js`; si otra capa la lee, hay
  que añadirla allí). `MobileDetailsHero` mide primero y escribe después sus `--mobile-*`,
  salvo el ancho de los botones, que puede cambiar lo que se mide.
- **Clases y valores que Swiper pone al montar:** ya están en el primer render
  (`ROW_SWIPER_NATIVE_CLASSES`, y los `--swiper-slides-offset-*` a `0px` en `globals.css`),
  para que escribirlos no cambie nada.

Medido con estos dos últimos puntos, en un Galaxy Note 10+ con la build de producción en
local, abriendo la misma película desde `/movies` cinco veces antes y cinco después (dos
tandas seguidas, no alternadas):

| | Antes | Después |
| --- | --- | --- |
| Tarea más larga | 244-269 ms (mediana 263) | 174-209 ms (mediana 179) |
| Bloqueo total | 430-542 ms | 345-427 ms |

**Lo que queda:** al abrir la ficha sigue habiendo dos tareas de unos 120-210 ms, la mitad
de estilos y el resto de React y maquetación.

### Scroll del panel lateral de un título

`DetailModal` marca el panel con `data-drawer-scrolling` al empezar a desplazarse y lo
quita al parar. Con la rueda del ratón eso pasa muchas veces seguidas, así que lo que
cuelgue de esa marca debe ser barato:

- **Nada de `*`:** una regla `[data-drawer-scrolling] *` recalcula los estilos del panel
  entero en cada cambio. Solo se apuntan clases concretas: `sv-liquid-loop` (brillos en
  bucle de `LiquidButton`, en pausa en la vista ancha) y `sv-section-title-fx` (adornos de
  `SectionTitle`, que al pasar bajo el puntero cambian sin transición mientras se desplaza).
- **Cabecera de la vista ancha:** la imagen, el velo y el logo siguen al scroll con
  animaciones CSS ligadas al desplazamiento (`sv-modal-hero-*`). Donde el navegador no las
  admite, lo hace framer con los mismos valores.
- **Vista móvil con ratón, `will-change: scroll-position`** en `.sv-panel-scroller`: en
  pantallas de densidad 1, Chrome no compone un contenedor sin fondo opaco y cada paso de la
  rueda repintaba el panel en el hilo principal. No vale `transform`: crearía un contexto nuevo
  y cambiaría el cristal. Antes se descartó por una medición equivocada: leer `scrollTop` en
  `requestAnimationFrame` no ve el scroll del compositor. Hay que contar los fotogramas
  presentados (`Display::DrawAndSwap` en una traza).

Lo protege `src/lib/ui/detailModalScroll.test.mjs`. Medido en escritorio con la build de
producción y la misma película, desplazando con la rueda (tres pasadas por caso, panel
acoplado; superpuesto da lo mismo):

| | Antes | Después |
| --- | --- | --- |
| Vista móvil, tiempo en estilos | 746-749 ms | 89-100 ms |
| Vista ancha, tiempo en estilos | 104-116 ms | 7-8 ms |
| Vista móvil, CPU ×4 más lenta: fotogramas de más de 20 ms | 95-101 de ~285 | 38-44 de ~475 |
| Vista ancha, CPU ×4 más lenta: fotogramas de más de 20 ms | 21-23 de ~495 | 4-7 de ~515 |

Con el scroll de la vista móvil en el compositor (fotogramas presentados, dos pasadas por caso):

| | Antes | Después |
| --- | --- | --- |
| Sin límite de fotogramas: tiempo en los de más de 8,3 ms (120 Hz) | 63 % | 13-40 % |
| A 60 Hz con CPU ×4 más lenta: fotogramas de más de 25 ms | 59-60 de ~365 | 0-1 de ~330 |

Lo que queda por encima de 8,3 ms es sobre todo el coste del cristal en la GPU.

### Cristal ligero de la ficha en GPU modestas

Solo en la app de Android, en todos los móviles salvo los que tienen una GPU de gama alta
conocida: en la ficha, lo que se desplaza (botones, píldoras, tarjetas) pierde el desenfoque y lleva el mismo
color que las barras fijas (`--sv-light-tint`, abajo), para que tarjetas, menú de secciones y
barra inferior parezcan el mismo material. Va al 72 % de opacidad (`--sv-light-card`), menos
que las barras, porque detrás solo tiene el fondo ya difuminado y no texto. En los paneles `rounded-card`, que suman más
blancos encima, el brillo de arriba baja a `0.05`.

Las barras fijas también lo pierden, en toda la app: barra superior e inferior, píldora de
Actividad, barra de secciones de la ficha y filtros fijados. El contenido pasa por debajo en
cada fotograma, así que era lo más caro del desplazamiento. Como sin desenfoque el texto de
detrás se leería nítido, llevan un gris muy oscuro con un 24 % del color de la página
(`--sv-light-tint`), al 86 % de opacidad (`--sv-light-bar`). Los filtros en reposo solo pierden el desenfoque.

Las secciones de la ficha tampoco hacen el fundido de entrada (`data-sv-section-entry`, en
`AnimatedSection`). Empieza cuando la sección ya ha entrado 100 px y dura 0,46 s: a golpes
rápidos, en un Note 10+, la mayoría cruzaba la pantalla sin llegar a verse (7 de 10 en una
película, 6 de 8 en una serie) y las demás tardaban de 0,3 a 0,7 s. Parecía que las tarjetas
no cargaban, pero sus imágenes ya estaban listas. Sin el fundido se ven al entrar.

A golpes rápidos, la GPU tampoco llegaba a dibujar a tiempo lo que entraba y quedaba media
pantalla vacía. Con el cristal ligero, la ficha evita tres cosas que obligan a pintar en una
textura aparte:

- **La máscara del fundido lateral** de los carruseles (`.sv-row-edge-fade`): las filas acaban
  en un corte recto.
- **El `filter` del fondo fijo** en móvil (`.hero-bg-base`): en vez de desenfocar la portada
  grande, amplía la de 92 px (`--sv-hero-bg-mobile-light`), que ya se ve difuminada. Tampoco
  lleva `brightness(0.9)`: su fundido acaba en opacidad 0,9 sobre el negro de detrás
  (`sv-hero-scroll-in-light`). Un velo encima de la imagen no sirve: medido, deja los mismos
  huecos que el `filter`.
- **Las capas de `transform-gpu`** dentro de la ficha.

- **Cómo se decide:** un script del `<head>` (`src/lib/android/lightGlass.js`) lee el nombre
  de la GPU por WebGL antes de pintar y marca `<html data-sv-glass-light>`. Preguntarlo
  cuesta unos 28 ms en un Note 10+, así que el nombre se guarda en `localStorage`
  (`sv-android-gpu`) y solo se pregunta una vez.
- **Qué GPU:** conservan el cristal completo solo las de la lista `POWERFUL_GPU`, elegidas por
  generación y gama, sin medir. Las demás, las desconocidas y los móviles sin WebGL llevan el
  ligero. Antes era al revés, con una lista de modestas, y cada móvil lento que faltara en
  ella iba a tirones. La única GPU medida es la Mali-G76.
- **Qué se pierde:** algo de color, y se distingue un poco la textura del fondo tras las
  piezas. Con más opacidad (86 %) las tarjetas quedaban demasiado oscuras; con menos (62 %)
  los rótulos grises se perdían sobre fondos claros. El tinte va sin `!important`, porque los botones activos son blancos por `!bg-white`.
- **Medido** desplazando una ficha en un Galaxy Note 10+ (build de producción en local, tres
  rondas alternas):

| Cristal | Fotogramas por segundo | Fotogramas de más de 20 ms |
| --- | --- | --- |
| Completo | 52,7 / 53,3 / 53,0 | 15-16 % |
| Ligero | 58,6 / 58,0 / 59,5 | 5-7 % |

  Con el velo definitivo, en otra tanda de diez pasadas de orden equilibrado, los dos salieron más
  bajos pero con una diferencia parecida: completo 45-51 (media 48), ligero 52-55 (media 53).
  Vale la diferencia, unos 5 fps, no el valor absoluto.

  Quitar además el desenfoque de las barras fijas, a golpes rápidos y en orden alterno (las
  tablas no son comparables entre sí, el gesto es otro):

| Página | Barras con desenfoque | Sin él |
| --- | --- | --- |
| Ficha | 50,2 / 50,8 / 40,3 | 59,1 / 53,1 / 58,4 |
| Historial | 39,6 / 37,0 | 52,1 / 51,7 |
| Favoritos (una pasada) | 50,8 | 56,2 |

  Fotogramas con huecos sin dibujar, a golpes rápidos y alternando las dos versiones en la misma
  carga (CSS inyectado en la app de producción; baila bastante entre pasadas):

| Ficha | Antes | Sin máscara, `filter` ni `transform-gpu` |
| --- | --- | --- |
| Película (`/details/movie/155`) | 44 / 52 / 35 / 41 / 45 % | 23 / 39 / 24 / 20 % |
| Serie (`/details/tv/1396`) | 62 / 50 / 48 / 41 % | 37 / 23 / 14 / 36 % |

### Cristal ligero de los modales

Los modales de los botones de acción entran escalando desde el botón, y con ellos se rehacía en
cada fotograma el desenfoque del velo (a pantalla completa), el cristal del panel y los de
dentro, su `saturate()` y su sombra. Con `data-sv-glass-light` no queda ninguno de los cuatro;
quitar solo los desenfoques dejaba un parón de unos 110 ms al empezar. Es fijo, no solo
mientras se mueve: encenderlos al terminar parpadea.

- **Con una portada a la vista** (la ficha móvil), el velo la lleva ya difuminada y opaca, y el
  panel translúcido la deja ver: parece el mismo cristal. La copia difuminada sale de la
  portada diminuta que ya se mide para el contraste (`src/lib/details/coverContrast.js`,
  `knownBlurredCover`), sin otra descarga. La portada se anuncia con `data-sv-cover-src`
  (`MobileHeroCover`) y `useActionModalMotion` la pone al abrir (`data-sv-cover-glass` y
  `--sv-cover-blur`).
- **Sin portada**, o si aún no se ha medido, tintes casi opacos con el color de la página.
- **Episodios vistos** lleva su cristal en una capa hermana, no en el panel: se marca con
  `sv-modal-glass-panel` y `sv-modal-panel-glass`. Sus menús y submodales conservan el
  desenfoque, porque sin él se leería lo de debajo.
- **Medido** en un Galaxy Note 10+ con la regla inyectada en la app (8 aperturas): de 25 a 50
  fotogramas por segundo, y el parón más largo de 131 a 70 ms.

### En reposo, nada en bucle

Una animación infinita obliga a recomponer la pantalla, cristal incluido, en cada refresco,
aunque no se vea o casi no se mueva. Por eso:

- El destello de la píldora «Hoy» es una pasada que `src/lib/ui/periodicShine.js` lanza una
  vez por minuto, no un bucle de 60 s. Excepción: en la píldora de escritorio, y solo con
  ratón (`hover: hover` y `pointer: fine`), gira sin parar (`sv-today-shine-loop`).
- «Mejor valoradas» avanza con `src/lib/ui/rowAutoplay.js`: un temporizador por espera, solo
  con la fila a la vista. El módulo Autoplay de Swiper pide un fotograma en cada refresco; no
  reintroducirlo.
- El destacado grande avanza con `src/lib/dashboard/featuredRotation.js`: sin temporizador en
  segundo plano y con la espera completa al volver.
- El punto de «OFICIAL» de los vídeos de la ficha late solo cerca de la pantalla
  (`observeNearViewport`).

`src/lib/ui/idleMotion.test.mjs` protege estas reglas.

### Medidas de referencia

Galaxy Note 10+ (Mali-G76, 60 Hz), diciembre de 2026. Millones de ciclos de GPU por
fotograma al desplazar; para llegar a 60 fps el presupuesto es de unos 12,5.

| Pantalla | Antes | Ahora |
|---|---|---|
| Inicio | 13,0 | 7,7 |
| Favoritos (solo con el CSS nuevo sobre producción) | 20,6 | 14,4 |
| Ficha | 27,5 | 15,5 |

Con Inicio en reposo, la CPU de la app pasa del 118 % al 2 %.

**Los fps apenas cambiaron** al comparar antes y ahora en la misma tanda: Inicio 53,5 → 56,1,
ficha 49,3 → 49,0 y Favoritos 31,1 → 30,5. La ocupación de la GPU tampoco bajó (70-80 %), lo
que encaja con que el sistema le baje la frecuencia cuando hay menos trabajo (hipótesis, sin
comprobar). Entre tandas los fps varían mucho con la temperatura, así que solo valen las
comparaciones alternadas. La ficha sigue por encima del presupuesto (38-49 fps): lo que queda
son capas a pantalla completa y cristal, y quitarlas cambiaría el aspecto.

## Retirado

- **Modo ligero (`data-sv-lite`):** se retiró en noviembre de 2026 (ver CHANGELOG). No
  reintroducir referencias. El cristal ligero de la ficha (`data-sv-glass-light`, arriba) es
  otra cosa: solo en la app, salvo con GPU de gama alta, y solo el cristal de la ficha, de las
  barras fijas y de los modales.

## Relacionado
- [[overview]]
- [[lib-offline]]
- [[estrategia-cache]]
- [[components]]
- [[Companion-Apps]]
- [[vista-previa-movil]]
