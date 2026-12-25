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
- **Dónde, en Android:** `android-companion/app/src/full/java/com/theshowverse/sync/`
  (`WebAppActivity.kt` configura la WebView y el atrás, `WebAppBridge.kt` expone el
  puente). Más en [[Companion-Apps]].

## Coste gráfico al desplazar

Lo que más pesa en un móvil modesto es lo que la GPU repinta en cada fotograma. Tres
piezas están recortadas para no gastar en lo que no se ve:

- **Borde suave de la barra superior** (`.sv-topbar-glass-soft` en `src/app/globals.css`):
  ocupa solo su franja visible más 8 px de margen, no toda la barra. El desenfoque va en
  varias pasadas pequeñas para que el texto no tiemble, y su número depende de la densidad
  de la pantalla (`--sv-soft-blur`): las pasadas suman siempre 2,5 px (en raíz de suma de
  cuadrados) y ninguna pasa de 4 px físicos. Si se cambia el radio, hay que recalcular
  todos los tramos.
- **Esqueletos** (`.sv-skeleton-shimmer`): llevan `content-visibility: auto`, así que los
  que están lejos de la pantalla no se animan ni se pintan.
- **Destacado de Inicio** (`src/components/dashboard/FeaturedHero.jsx` y `.css`): no pasa
  al siguiente título mientras está entero fuera de la pantalla, salvo si suena su música,
  y la flecha que invita a bajar se pausa cuando está oculta.

## Retirado

- **Modo ligero (`data-sv-lite`):** se retiró en noviembre de 2026 (ver CHANGELOG). El
  cristal ya no depende de ningún modo de rendimiento; no reintroducir referencias.

## Relacionado
- [[overview]]
- [[lib-offline]]
- [[estrategia-cache]]
- [[components]]
- [[Companion-Apps]]
- [[vista-previa-movil]]
