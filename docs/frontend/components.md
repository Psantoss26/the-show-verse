---
tags: [area/frontend, type/referencia]
---
# Componentes (`src/components`)

> Mapa navegable de los componentes de UI, agrupados por carpeta. No detalla props: para eso, abrir el fichero.

Casi todos son Client Components (`"use client"`); consumen `useAuth()` de [[Frontend#Organización de src|AuthContext]] y la lógica de dominio de `src/lib` (ver [[Frontend-Lib]]). Los que renderizan `page.jsx` de una ruta completa se documentan también en [[app-router-pages]].

## Documentos

El detalle de cada carpeta está en su propio documento:

- [[componentes-raiz|Componentes de layout y de página]]. Layout global, dashboards y clientes de las páginas grandes, cada uno en la carpeta de su sección.
- [[componentes-ficha|Componentes de la ficha]]. Piezas de la ficha de título, temporada y episodio (`src/components/details/`).
- [[componentes-modales|Modales de la ficha]]. Modales de la ficha: banda sonora, enlaces, listas, comentarios, tráiler y valoraciones.
- [[componentes-carpetas|Componentes por carpeta]]. Carpetas `auth/`, `dashboard/`, `lists/`, `social/`, `trakt/` y `ui/`.

## Mapa de carpetas

La raíz de `src/components/` no tiene archivos sueltos: cada componente va en la carpeta de su sección o, si se usa en toda la app, en `ui/`. Sus tests (`*.test.mjs`) y su CSS van junto a él.

| Carpeta | Qué contiene |
|---|---|
| `details/` | Ficha de película o serie (`DetailsClient`, `DetailsPageLoader`, `DetailsSectionMenu`), temporada y episodio (`SeasonDetailsClient`, `EpisodeDetailsClient`, `EpisodeRatingsGrid`) y sus piezas, hooks y modales. |
| `person/` | Ficha de persona (`ActorDetails`). |
| `dashboard/` | Inicio, Películas y Series: `MainDashboardClient`, `FeaturedHero`, `ContinueWatchingSection`, `DashboardCalendarSection`, filas y `DetailModal`. |
| `discover/` | Descubrir (`DiscoverClient`). |
| `assistant/` | Asistente (`WatchNextAssistant`) y su ruleta. |
| `navigation/` | `Navbar`, `ScrollRestoration`, `PageScrollbar` ([barra de scroll](#barra-de-scroll)), `PinnedBarsShield` ([barras fijadas](#barras-fijadas)), gesto entre páginas de usuario (`MobileUserPageSwipeNavigation`), menús de sección de Historial y En progreso, y capas de ruta. |
| `ui/` | Piezas compartidas: `LiquidButton`, `StarRating`, `OptimizedImage`, `CardPosterImage`, desplegables, hojas y tarjetas. |
| `pwa/` | Service Worker y modo sin conexión: `PwaManager`, `OfflineManager`, `OfflineBanner`, `OfflineQueueBadge`, `OfflineStorageStatus`, `OnlineOnlyForm`. |
| `integrations/` | Servicios de fondo sin pantalla propia: `NetflixSyncListener`, `UmamiAnalytics`. |
| `auth/`, `billing/`, `community/`, `level/`, `lists/`, `notifications/`, `preview/`, `profile/`, `recap/`, `settings/`, `social/`, `today/`, `trakt/`, `userLists/`, `android/` | Cada una, su sección (ver [[componentes-carpetas]]). |

## Radio de las tarjetas (`rounded-card`)

Todas las tarjetas de las páginas de usuario (Favoritos, Pendientes, Historial, En progreso, Calendario, Hoy, Listas, Social, Perfil y Estadísticas) y de las fichas (`DetailsClient`, temporada, episodio, actor, `DetailModal` y sus vistas laterales) usan un único radio: la utilidad `rounded-card`, generada por el token `--radius-card` (8 px) de `@theme` en `src/app/globals.css`. Cuenta como tarjeta todo póster, fondo o miniatura de un título, persona, temporada, episodio o lista, sus skeletons y los paneles de contenido de la ficha. Las capas interiores (anillos, máscaras, brillo `.sv-card-sheen`) heredan con `rounded-[inherit]` o usan también `rounded-card`. No lo usan botones, píldoras, avatares, iconos, menús, hojas ni modales. Para cambiar el radio de todas las tarjetas basta con tocar el token. Fuera de esto quedan las teselas del mosaico de portada de las listas (`listCoverArt`, `ListsClient`) y las imágenes compartibles del recap.

Excepción: las tarjetas de las cuadrículas (vistas compacta y cuadrícula, con póster o con fondo) de Favoritos, Pendientes, Historial, Biblioteca, Calendario, Descubrir, En progreso, Continuar viendo, Listas y Estadísticas usan un radio proporcional al lado corto de la tarjeta, el 5,16 % (8 px en el póster compacto de escritorio, 155 px): `rounded-card-poster` para 2:3 (`5.16% / 3.44%`) y `rounded-card-video` para 16:9 (`2.9% / 5.16%`), `@utility` en `globals.css`. El porcentaje de `border-radius` va por ejes, por eso cada proporción lleva su par para que la esquina siga circular. Con 8 px fijos, el póster de ~84 px del móvil se veía el doble de curvo y las tarjetas grandes casi rectas. Las capas interiores heredan con `rounded-[inherit]`. Las vistas de lista, las fichas, `SeasonCard`, `ActorDetails` y los dashboards siguen con `rounded-card` o su radio propio. El contador de episodios agrupados de la vista compacta del Historial va fuera de la tarjeta (`fixedOverlay` de `HoverExpandCard`), así que lo envuelve una caja del tamaño de la tarjeta con la misma utilidad y `overflow-hidden`; no se le pone un radio propio.

## Zoom de imagen al pasar el ratón (`sv-crisp-zoom`)

La imagen se maqueta ya ampliada y en reposo se reduce a su caja (`src/app/globals.css`; con `<NextImage fill>`, además `CRISP_ZOOM_FILL_STYLE`).

Para que no se recoloque al terminar la transición, con ratón la imagen lleva `will-change: transform` fijo: sin él Chrome la compone solo mientras se anima y al acabar la repinta con otro ajuste de píxel. Lo hacen `.sv-crisp-zoom`, la imagen de `HoverExpandCard` (solo en tarjetas cercanas a la pantalla o ampliadas) y, con `pointer-fine:will-change-transform`, los demás zooms de imagen (mosaicos de listas y top 10). Un zoom de imagen nuevo necesita lo mismo. Sin ratón no se pone: cada capa cuesta memoria en móvil y tablet.

## Fondo de la tarjeta ampliada (`HoverExpandCard`)

La capa `.shadow` de `HoverExpandCard.module.css` va justo debajo de la tarjeta ampliada, con la misma caja, transformación y radio, y lleva `background-color: #000`. Con escala de pantalla fraccionaria (125 %, 150 %) el canto inferior de la tarjeta ampliada cae a medio píxel y esa fila queda semitransparente. El `box-shadow` no se pinta bajo su propia caja, así que sin ese fondo una tarjeta clara de debajo asomaba como una línea en el borde. No hay que quitarlo. Lo comprueba `src/components/ui/HoverExpandCard.test.mjs`.

## Píldora indicadora del hover (`LIQUID_GLASS_HOVER_PILL_CLIP`)

Las píldoras de cristal que aparecen sobre la tarjeta al pasar el ratón (Favoritos, Pendientes, Biblioteca, Calendario, Descubrir, En progreso, Continuar viendo, Listas, dashboards, recomendaciones de la ficha y Social) llevan `LIQUID_GLASS_HOVER_PILL_CLIP` (`src/lib/ui/liquidGlass.js`) y no llevan `shadow-xl`. Mientras la tarjeta anima su hover, Chrome pinta el `backdrop-filter` de la píldora ~1 px más arriba que su caja: por arriba sobraba una fila (línea oscura sobre la imagen) y por abajo faltaba otra (la última fila enseñaba el póster sin desenfocar). Al acabar la animación todo volvía a su sitio de golpe y los cantos parpadeaban.

La constante hace crecer la caja del cristal 2 px por arriba y por abajo (`py-0.5`, con `-mb-0.5` para que el contenido no se mueva) y la recorta de vuelta a la píldora con `clip-path: inset(2px 0 round 9999px)`, así que el desfase cae fuera de lo visible. El brillo interior del canto superior se baja esos 2 px para que siga viéndose. Por eso toda píldora que la use debe ir anclada con `bottom-*` y sin `py-*` propio. La sombra exterior quedaría recortada y se quitó (sobre el póster apenas se veía). No lo arreglan ajustar a píxel entero, quitar el transform, la sombra o el degradado, ni usar una máscara. Lo comprueba `src/lib/ui/hoverPillClip.test.mjs`.

Las píldoras **no se desplazan en vertical al aparecer** (nada de `translate-y-*` en reposo ni `group-hover:translate-y-0`): entran solo con fundido y escala. Mientras una píldora sube una fracción de píxel, Chrome pinta su cristal una fila de píxel de dispositivo por debajo del recorte, y bajo el canto inferior se ve una línea de cristal sin tinte que desaparece al acabar. Ajustar el canto a píxel entero no lo evita; quitar el desplazamiento sí. Lo comprueba `src/lib/ui/hoverPillClip.test.mjs`.

## Barra de scroll

Una sola barra, fina y sin fondo, en toda la web (reglas en `src/app/globals.css`).

- **Página, con ratón:** `PageScrollbar` (`src/components/navigation/`, montado en `layout.jsx`) pinta una píldora flotante y la nativa de `<html>` se oculta por CSS, así que no se reserva hueco. Solo la píldora recibe el ratón (se arrastra; no hay pista). Al arrastrar, la página se desliza hacia el destino con una inercia de 60 ms (`getGlideStep`) sobre las medidas tomadas al empezar. No aparece si la página no se desplaza, con un modal o un panel lateral abierto ni en la ficha embebida. La posición va ligada al scroll con `ScrollTimeline` (sin soporte, un `transform` por fotograma). Al cargar o cambiar de ruta sigue oculta hasta que el alto lleva 700 ms sin cambiar (2 s mientras la página apenas desborda; tope de 5 s); los cambios posteriores se animan. La geometría y la espera están en `src/lib/ui/floatingScrollbar.js`, con sus tests.
- **Contenedores internos** (paneles, menús, modales, carruseles con barra visible): heredan el mismo aspecto de la regla global. No añadas `scrollbar-width`, `scrollbar-color` ni clases de barra propias: en Chrome y Safari anulan la regla. Para ocultarla sigue `no-scrollbar`.
- **Táctil:** sin cambios.
- **Colores forzados** (`forced-colors: active`): se conserva la barra nativa.
- **Rendimiento:** `PageScrollbar` no escribe en `<html>` al desplazar; solo cambia su propio elemento.

## Barras fijadas

`PinnedBarsShield` (`src/components/navigation/`, montado en `layout.jsx`) es una capa invisible (`z-[29]`) que, mientras hay una barra fijada arriba, cubre desde el borde superior hasta el inferior de la más baja, para que el contenido que pasa por detrás no tenga hover ni clic. Queda por debajo del navbar, de las barras y de la navegación lateral, y no impide desplazar la página. Sin ratón no hay hover que tapar, así que solo se mide al parar el desplazamiento. Las barras viven en el contexto de apilamiento de la página (`z-10`), por debajo de la capa, así que el escudo lleva un `clip-path` con un hueco por cada barra fijada para que reciban el puntero y el toque.

Toda barra `sticky` nueva que flote sobre el contenido debe llevar el atributo `data-sv-pinned-bar`; `src/lib/ui/pinnedBarsShield.test.mjs` lo comprueba en los archivos que enumera, así que un archivo nuevo con barra se añade ahí. El cálculo del alto está en `src/lib/ui/pinnedBarsShield.js`.

## Desplegables de menú

Todo menú que abre un botón usa `ui/DropdownPresence` como caja. El componente solo se ocupa de la presencia y la animación; la posición, el aspecto y el portal los pone quien lo usa.

- `show`: abierto o cerrado. Al pasar a falso sigue montado hasta que termina la salida, sin admitir pulsaciones ni foco (`inert`), y conserva el último `style` abierto aunque quien lo usa borre la posición.
- La animación es CSS (`.sv-inline-menu` en `globals.css`; la clase la pone el componente): 180 ms al abrir y 130 ms al cerrar, desplegando la caja con `clip-path` mientras se funde el contenido. La caja no anima `opacity` ni `transform`, que le quitan el cristal o lo vuelven a muestrear en cada fotograma.
- Con «Reducir movimiento» no hay animación.

No usan este componente las hojas de opciones del móvil, los modales ni el desplegable de notificaciones.

## Precalentado del cristal en la app de Android

La GPU del WebView compila los programas de dibujo (pipelines de Vulkan) la primera vez que los necesita, así que el primer modal tras arrancar la app daba un fotograma de 170-430 ms. [`AndroidGlassWarmup`](../../src/components/android/AndroidGlassWarmup.jsx), montado en `layout.jsx`, pinta unos 2,5 s después del arranque una muestra de modal casi transparente (`opacity: 0.01`, `inert`, sin toques) durante 700 ms. Fuera de la app no hace nada.

- La muestra copia el modal «Actividad de amigos» con cuatro filas. En el móvil, con piezas sueltas o con una sola fila no se compilaban los mismos programas: tras cambiarla hay que volver a medir.
- Medido en el móvil con los cinco modales: de 13-27 compilaciones y un peor fotograma de 174-431 ms a 2-5 compilaciones y 40-85 ms.
- Si cambia el acabado de los modales (`LIQUID_GLASS_PANEL`, sombras, degradados), la muestra debe seguir el cambio.
- La muestra no cubre todos los modales (valoración de episodios, episodios vistos), así que además, en la app, [`useActionModalMotion`](../../src/hooks/useActionModalMotion.js) deja la entrada en su primer fotograma y la arranca cuando el panel ya se ha pintado (dos `requestAnimationFrame`, con un temporizador de 120 ms de respaldo). Un primer fotograma lento ya no se come el arranque de la animación. El rastreador del botón pulsado se instala al precargar los modales de la ficha, no al montar el primero.

### Superficies ya usadas

Los programas dependen de la combinación exacta de recortes, sombras, degradados y desenfoques, y se pierden al cerrar la app. Por eso, además de la muestra fija, se repintan las superficies abiertas en sesiones anteriores:

- **Guardar:** 700 ms después de un toque, [`surfaceWarmup.js`](../../src/lib/android/surfaceWarmup.js) guarda una muestra de lo que haya abierto (menú, modal o página), una vez por sesión. Capturar cuesta entre 3 y 22 ms. Caben 20, en la caché `showverse-android-surfaces-v1`; al pasarse se borran las más antiguas.
- **Privacidad:** [`surfaceSamples.js`](../../src/lib/android/surfaceSamples.js) solo guarda aspecto. El texto va enmascarado, sin enlaces ni etiquetas, y las portadas se cambian por una imagen de relleno.
- **Repintar:** al acabar la muestra fija se pintan de una en una, 300 ms cada una, primero los modales. Al tocar o desplazar se retiran y siguen tras 1,2 s sin tocar.
- **Medido en el móvil**, fotogramas perdidos en la primera apertura, sin y con muestras: menú 26 → 2-9, buscador 59 → 25-32, favoritos 20 → 5-18, gráficas de episodios 29-35 → 14-23, vistos 34-43 → 21-23, valorar en la ficha 22-26 → 7-13. Avisos, plataformas e Historial apenas cambian.
- **Límites:** la primera sesión tras instalar, o tras cambiar el aspecto de una superficie, sigue siendo lenta. Quedan programas sin cubrir; repintar con animación, sin `opacity: 0.01` o con otra muestra a mitad de la entrada no los redujo.

## Relacionado
- [[Home]]
- [[Frontend]]
- [[app-router-pages]]
- [[Frontend-Lib]]
- [[dashboards-implementation|Implementación de dashboards]]
- [[LIQUID_BUTTONS]]
- [[overview]]
