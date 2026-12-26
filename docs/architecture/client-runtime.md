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

### Cristal ligero de la app de Android

En la app de Android, en todos los móviles y tablets (un solo diseño): en la ficha, lo que se
desplaza (botones, píldoras, tarjetas) pierde el desenfoque y cambia el tinte
negro por un velo blanco suave (`rgb(255 255 255 / 0.08)`; en los paneles `rounded-card`,
que suman más blancos encima, `0.04`).

Las barras fijas también lo pierden, en toda la app: barra superior e inferior, píldora de
Actividad, barra de secciones de la ficha y filtros fijados. El contenido pasa por debajo en
cada fotograma, así que era lo más caro del desplazamiento. Como sin desenfoque el texto de
detrás se leería nítido, llevan un negro con un 16 % del color de la página, al 86 % de
opacidad (`--sv-light-bar`). Los filtros en reposo solo pierden el desenfoque.

Las secciones de la ficha tampoco hacen el fundido de entrada (`data-sv-section-entry`, en
`AnimatedSection`). Empieza cuando la sección ya ha entrado 100 px y dura 0,46 s: a golpes
rápidos, en un Note 10+, la mayoría cruzaba la pantalla sin llegar a verse (7 de 10 en una
película, 6 de 8 en una serie) y las demás tardaban de 0,3 a 0,7 s. Parecía que las tarjetas
no cargaban, pero sus imágenes ya estaban listas. Sin el fundido se ven al entrar.

- **Dónde se aplica:** en `src/app/globals.css`, bajo `html[data-android-app]`. Antes dependía
  del modelo de GPU, así que la misma página se veía distinta según el móvil; no volver a
  separarlo. Lo protege `src/lib/ui/androidLightGlass.test.mjs`.
- **Qué se pierde:** algo de color, y se distingue un poco la textura del fondo tras las
  piezas. El velo es claro a propósito: con un tinte oscuro las tarjetas se volvían grises o
  negras. Va sin `!important`, porque los botones activos son blancos por `!bg-white`.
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

### Imágenes de las tarjetas sin escala en táctil

Las tarjetas con acercamiento al pasar el ratón guardan la imagen a mayor tamaño y la reducen
con `scale`. En táctil no hay acercamiento, pero una imagen escalada dentro de una tarjeta de
esquinas redondeadas obliga a la GPU a pintarla aparte. Por eso, sin ratón
(`@media not ((hover: hover) and (pointer: fine))`), `.zoom` de `HoverExpandCard.module.css` y
`.sv-crisp-zoom` miden lo mismo que su caja, sin escala; el encuadre es el mismo. Vale también
para la web en móvil.

Por la misma razón, el icono de las tarjetas de Historial entra con `animation-fill-mode:
backwards`: con `both` se quedaba para siempre en su propia capa.

En un Galaxy Note 10+, Historial pasa de 21 pasadas de GPU por fotograma a entre 1 y 3. Con el
CSS nuevo sobre producción (una sola pasada por página, así que es orientativo): Historial
29 → 47 fps y Favoritos 41 → 49.

### Una capa por tarjeta no, en las fichas de la app

`transform-gpu` es un `translateZ(0)`: cada tarjeta, portada o botón que lo lleva es una capa de
GPU con sus propias texturas, y arrastra a otra capa lo que se le solapa encima. En las fichas de
la app (título, temporada y episodio) pasa a `translate(0)`, que conserva el contexto de apilado y
el recorte, así que se ve igual. Lo que se anima recupera su capa mientras dura. La cabecera, que
se mueve con el desplazamiento, conserva la suya.

Medido en Chrome de escritorio emulando la app, tras cuatro desplazamientos:

| Ficha | Capas antes | Capas después |
| --- | --- | --- |
| Serie con muchas portadas | 689 | 103 |
| Película | 188 | 82 |

La regla está en `src/app/globals.css` y la protege `src/lib/ui/androidLightGlass.test.mjs`.

### Selectores que recalculan la página entera

Un selector de atributo sobre `class` seguido de `*` (`[class*="…"] > *`) hace que cualquier
cambio de clase, en cualquier elemento, recalcule todo lo que cuelga de él: Chrome no sabe a qué
descendientes afecta. `globals.css` tenía uno para congelar entradas al volver atrás, y cada
cambio de clase al desplazar costaba hasta 7200 nodos y 250 ms. Ahora esas animaciones llevan la
clase `sv-mobile-reveal-children` y la regla es `.sv-mobile-reveal-children > *`. Lo protege
`src/lib/ui/classInvalidationCss.test.mjs`.

`PinnedBarsShield`, sin ratón, mide las barras solo al parar el desplazamiento, no en cada
fotograma.

En un Galaxy Note 10+, el tiempo de estilos al desplazar baja de 749 a 203 ms en una serie y de
343 a 157 ms en una película (una pasada). Quitando solo la regla en producción, en pasadas
alternas:

| Página | Con la regla (fps) | Sin ella (fps) |
| --- | --- | --- |
| Historial | 41 / 47 | 54 / 52 |
| Favoritos | 54 / 55 | 56 / 56 |
| Pendientes (una pasada) | 55 | 57 |
| Perfil (una pasada) | 52 | 53 |

**Lo que quedaba tras este cambio:** no llegaba a 60 fps fijos. En la ficha la mejora en fps era
pequeña o dudosa (producción frente al build, este sin sesión iniciada: película 49/46 → 51/48,
serie 38/39 → 47/35), con 2 a 8 huecos de más de 50 ms por pasada, casi siempre a la espera de
que la GPU pintara secciones nuevas. Quitar sombras, filtros, máscaras o degradados no lo arregla
de forma clara (dos rondas), así que no compensa cambiar el aspecto por eso. A esos huecos apunta
la reducción de capas del apartado anterior, cuyo efecto en fps aún no está medido en un teléfono.

### En reposo, nada en bucle

Una animación infinita obliga a recomponer la pantalla, cristal incluido, en cada refresco,
aunque no se vea o casi no se mueva. Por eso:

- El destello de la píldora «Hoy» es una pasada que `src/lib/ui/periodicShine.js` lanza una
  vez por minuto, no un bucle de 60 s.
- «Mejor valoradas» avanza con `src/lib/ui/rowAutoplay.js`: un temporizador por espera, solo
  con la fila a la vista. El módulo Autoplay de Swiper pide un fotograma en cada refresco; no
  reintroducirlo.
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
  reintroducir referencias. El cristal ligero de la app (arriba) es
  otra cosa: el único diseño de la app, y solo quita el desenfoque de la ficha y de las barras
  fijas.

## Relacionado
- [[overview]]
- [[lib-offline]]
- [[estrategia-cache]]
- [[components]]
- [[Companion-Apps]]
- [[vista-previa-movil]]
