---
tags: [area/frontend, type/guia]
aliases: [Liquid Buttons, LiquidButton]
---
# Liquid Buttons

`src/components/ui/LiquidButton.jsx` es el botón redondo de la app. Tiene dos variantes:

- **`liquidGlass`** (botones de acción de las fichas): cristal con estados en CSS, sin
  canvas ni renders de React al mover el puntero.
- **Clásica** (navegación y ajustes): efecto de gota/cristal líquido dibujado en un
  canvas que solo corre en hover o con `active`.

Demo con todos los colores en `/demo/liquid-buttons` (`src/app/demo/liquid-buttons/page.jsx`).

> Este documento une los antiguos `LIQUID_BUTTONS_SUMMARY.md` (informe de la primera
> implementación) y `TESTING_LIQUID_BUTTONS.md` (guía de pruebas manuales).

## Uso

```jsx
import LiquidButton from "@/components/ui/LiquidButton";

<LiquidButton
  onClick={handleClick}
  active={isActive}
  activeColor="red"
  disabled={isLoading}
  title="Mi botón"
>
  <Heart className="w-5 h-5" />
</LiquidButton>;
```

## Props

| Prop | Tipo | Default | Descripción |
| --- | --- | --- | --- |
| `onClick` | `function` | — | Handler del clic. |
| `disabled` | `boolean` | `false` | Deshabilita el botón. |
| `readOnly` | `boolean` | `false` | Deshabilitado sin aspecto de error; marca `data-online-only` (acciones que necesitan conexión). |
| `active` | `boolean` | `false` | Estado activo (color persistente). |
| `activeColor` | `string` | `'blue'` | `'blue'`, `'red'`, `'yellow'`, `'purple'` o `'green'`. |
| `loading` | `boolean` | `false` | Estado de carga; también deshabilita. |
| `title` | `string` | `''` | Tooltip. |
| `className` | `string` | `''` | Clases extra. `labeled` reduce la escala de hover/pulsado; `!bg-white` activa `data-solid`. |
| `groupId` | `string` | `'default'` | Grupo para la propagación de ondas entre botones cercanos (variante clásica). |
| `liquidGlass` | `boolean` | `false` | Variante de cristal de las fichas. |
| `fillPercentage` | `number` | — | Relleno desde abajo (0–100), p. ej. progreso de una serie. |
| `playsCount` | `number` | — | Insignia con las veces vista. |
| `progressPercent` | `string` | — | Insignia de progreso («42%»); se oculta en «100%». |

## Variante de cristal de las fichas (`liquidGlass`)

Los botones de acción de las fichas (`DetailActionsRow`, `SubrouteDetailsActionRow`, `ActorDetails`, `WatchNextAssistant`, y `StarRating`/`TraktWatchedControl` cuando reciben `liquidGlass`) usan `<LiquidButton liquidGlass>`. En esta variante **no** corren los efectos de abajo (canvas, partículas, ondas, explosión, propagación al grupo, brillo y pulso infinitos): sus estados son CSS (`.sv-lg-btn` en `src/app/globals.css`) y el puntero no provoca renders de React.

El botón va como hijo directo de la fila, sin un `<div>` alrededor: la entrada de la fila en móvil anima la opacidad de sus hijos directos, y en un envoltorio eso deja el cristal sin fondo que desenfocar. Si hace falta un hueco (`ActionSlot`), la animación no debe quedarse fijada al terminar.

| Estado | Cómo se ve | Cómo se activa |
| --- | --- | --- |
| Reposo | Cristal de la familia (`LIQUID_GLASS_SURFACE_CARD` + `LiquidGlassOpticalLayers`) más `.sv-lg-sheen`: un lóbulo de luz arriba y penumbra abajo con degradados radiales que mueren antes del borde | siempre |
| Activo | `.sv-lg-tint`: cristal teñido con el color de `activeColor` (`--lg-rgb`/`--lg-rgb2`) y halo exterior fijo del mismo color, sin aro interior | `data-active` (prop `active`) |
| Hover | Sube 1 px y escala a 1,06 (1,025 en los `labeled`); `.sv-lg-spec` dibuja un reflejo que sigue al puntero (`--lg-mx`/`--lg-my`) | solo `@media (hover: hover) and (pointer: fine)`, para que en táctil no se quede pegado |
| Pulsado | Se hunde a 0,92 (0,965 en `labeled`) en 110 ms; `.sv-lg-press` ilumina desde el punto de contacto (`--lg-px`/`--lg-py`); al soltar vuelve con un muelle (460 ms) | `data-pressed` entre `pointerdown` y `pointerup`/`cancel`/`leave` |
| Foco | Anillo blanco de 2 px separado 3 px | `:focus-visible` |

**Sin cantos marcados.** Nada sigue el contorno del botón: ni sombras `inset` (dibujan una línea clara arriba y otra oscura abajo alrededor del círculo), ni aro de 1 px en el activo, ni el canto de refracción `.sv-glass-rim` de `LiquidGlassOpticalLayers` (que `.sv-lg-btn` oculta: en piezas de 40-56 px su franja se lee como un aro claro). El volumen sale solo de degradados interiores; el límite del botón es el paso de cristal a fondo.

Los botones de relleno blanco (`className` con `!bg-white`: tráiler y soundtrack) llevan `data-solid`: no se tiñen, y el reflejo y el destello van en oscuro.

**Números de estado.** Las cifras (veces visto, progreso, puntuación) se pintan con `CenteredGlyph` (`src/components/ui/`), que las reparte en dos piezas: una capa que llena el botón, con un `rotate(0.1deg)` que no se ve, y el texto dentro, con el desplazamiento que centra su tinta. Sin ese giro, Chrome ajusta la línea base y el contorno de las cifras al píxel entero en cada escala, y durante el hover saltaban hasta 1 px respecto al botón y se deformaban un poco. El giro no va en el propio texto: ahí Chrome redondea al píxel el sitio donde lo deja flexbox antes de girarlo, y la cifra se pinta hasta medio píxel fuera del centro. Para una cifra nueva en un botón, usa `CenteredGlyph`, no el hook suelto.

Solo se transicionan `transform` y las opacidades de las capas; `box-shadow` y `backdrop-filter` cambian sin transición porque en una fila de nueve botones de cristal es lo más caro. Con `prefers-reduced-motion` no hay escala ni elevación.

**Desenfoque compartido en la app de Android.** En la ficha móvil, la columna de info (botones redondos, puntuaciones, plataformas, Actividad, Enlaces, Compartir y las filas de Detalles, Producción y Sinopsis) tiene unas 20 piezas de cristal con `backdrop-blur-[7px]` sobre el fondo fijo, y al deslizar cada una volvía a desenfocarlo en cada fotograma. En la WebView pesa el número de pasadas de desenfoque, no su área: a 120 Hz, el 17,5 % de los fotogramas llegaba tarde. `useSharedGlassBlur` (`src/lib/hooks/`, con las funciones puras en `src/lib/ui/sharedGlassBlur.js`) pone como primer hijo de la columna una capa `.sv-shared-glass-layer` con un solo `blur(7px)` recortada (`clip-path: path(…)`) a la forma de cada pieza, y marca las piezas con `data-sv-glass-shared`. En `globals.css`, esa marca les quita el desenfoque propio (`--tw-backdrop-blur: initial`), pero les deja el brillo, la saturación y el tinte, que se aplican sobre la capa ya desenfocada. Medido en el teléfono: el 1,2-2,1 % de los fotogramas llega tarde, y las capturas coinciden con las de antes salvo por diferencias de ≤24/255 en los bordes. El hook solo actúa con `html[data-android-app]`. Deja fuera las piezas fijas (sticky o fixed), como el menú de secciones, las que se están animando y las que no se ven: sin tamaño, con `visibility: hidden` u opacidad 0 en ellas o en un antepasado (`checkVisibility`). Una pieza que empieza a animarse recupera su desenfoque al instante, y se vuelve a medir al acabar la animación, al cambiar de tamaño, al montarse nodos o al cambiar los atributos con los que el scroll revela bloques (`data-mobile-reveal`, `data-mobile-reveal-stats`, `data-mobile-actions-reveal`). Las piezas que el scroll revela (puntuaciones, pestañas y sus tarjetas, píldoras) esperan ocultas. Cuando contaban, la capa pintaba su hueco desenfocado sin pieza encima, y bajo el navbar inferior se veían rectángulos como tarjetas en carga. Al revelarse, además, su entrada las sacaba de la capa, y el primer fotograma de su desenfoque propio salía sin fondo: el cristal parpadeaba al hacer scroll. Ahora conservan su desenfoque mientras están ocultas y entran en la capa al acabar la entrada. Una pieza nueva suelta su desenfoque en el mismo fotograma en que aparece su hueco. Antes el recorte era una máscara SVG (`mask-image: url("data:…")`): la imagen se carga aparte y no está lista en el fotograma en que se pone, así que la pieza conservaba su desenfoque dos fotogramas más encima de su hueco ya desenfocado, y en esos fotogramas el cristal salía con el filtro dos veces, más saturado. Se veía en el marcador y los botones al abrir cada ficha. Un `path()` se aplica al instante. El hook se engancha en un efecto de diseño (`useLayoutEffect`) y mide en el acto, de modo que las piezas de un bloque recién montado salen ya en la capa en su primer fotograma.

**Capa propia del panel de pestañas.** Al cambiar entre Detalles, Producción y Sinopsis, el panel nuevo entra deslizándose (`.sv-tab-panel`). Con la capa de la columna, sus tarjetas salían de ella mientras se movían, se pintaban con su propio cristal y volvían a entrar al acabar, con los mismos fotogramas de filtro doble. Ahora el panel de `DetailsInfoTabs` lleva `data-sv-glass-scope` y su propia capa (`group: "panel"`, filtro entero), que va dentro del panel y se desliza con él: sus tarjetas no la dejan nunca. Una capa no se lleva las piezas que están dentro de otro `[data-sv-glass-scope]`, y el movimiento de la propia raíz no saca a sus piezas.

**Filtro entero en la capa de la ficha.** Con solo el brillo y la saturación, cada pieza compartida seguía siendo una pasada sobre el fondo. En la tablet (vista de escritorio de la ficha, 16 piezas en la columna de info) cambiar entre Detalles, Producción y Sinopsis daba un fotograma mediano de 34 ms. Por eso `DetailsClient` engancha la capa con `exact` y `group: "full"`: la capa lleva el filtro entero del cristal (`SHARED_GLASS_FULL_FILTER`, `blur(7px) brightness(1.06) saturate(1.9)`), solo entran las piezas cuyo `backdrop-filter` es exactamente ese, y `[data-sv-glass-shared="full"]` las deja sin `backdrop-filter`. Una segunda capa (`group: "chip"`, `blur(6px)`) hace lo mismo con las etiquetas de géneros y estado y los botones redondos de plataformas (`backdrop-blur-[6px]`). El valor del atributo separa los grupos, así que cada capa solo se lleva sus piezas. Resultado: 22 ms de fotograma mediano y unos 525 fotogramas en 9 cambios, frente a 380. Comparado con capturas reales de pantalla (`adb exec-out screencap`), la diferencia es de ≤14/255 en unos pocos píxeles de borde. `Page.captureScreenshot` de CDP no respeta la máscara de una capa con `backdrop-filter` y enseña desenfocado todo su rectángulo, así que para comparar cristal compartido sirve solo la captura de pantalla.

**Cristal recortado en la app de Android (tablet).** En la tablet la app muestra la vista de escritorio, con muchas más piezas de cristal pequeñas a la vez, y al deslizar a 120 Hz llegaban tarde el 34 % de los fotogramas en Favoritos, el 41 % en Historial, el 22,6 % en la ficha y el 14,8 % en Descubrir. Con `html[data-android-app]`, `globals.css` quita el `backdrop-filter` solo donde apenas se ve: las píldoras de hover de las tarjetas (`sv-hover-pill`, que añade `LIQUID_GLASS_HOVER_PILL_CLIP`; desenfocaban aun con opacidad 0, y en la app llevan un tinte `rgba(0,0,0,.62)`), los controles de las cabeceras de agrupación que ya van sobre `.sv-group-surface`, las piezas marcadas `sv-app-flat-glass` que solo tienen detrás el fondo quieto de las páginas de usuario (`PageStatCard` y el calendario de Historial) y las piezas pequeñas de las secciones de la ficha (iconos de título, tarjetas de tráiler y banda sonora, controles y píldoras dentro de los paneles). Los paneles grandes de la ficha (`.rounded-card` con `backdrop-blur-[7px]`) y la barra fija de Favoritos conservan el suyo: sin él se veía nítida la portada o los pósters de detrás. Medido en la tablet: Favoritos 9 %, Historial 6,4 %, ficha 4,2 %, Descubrir 0,3 %. Método: aplicar la regla candidata por CDP sobre la página real y comparar `dumpsys SurfaceFlinger --timestats` deslizando igual antes y después.

**Barras de filtros fijas en la app de Android.** Las barras que usan `useStickyToolbarState` (Favoritos, Pendientes, Historial, Listas, Descubrir, Biblioteca, Calendario, Continuar viendo, En progreso, Social, detalles de listas y secciones del dashboard) tienen ~9 controles `.backdrop-blur-lg`; fijadas, cada uno volvía a desenfocar y saturar lo que pasa por debajo en cada fotograma. `useStickyToolbarGlassBlur` (`src/hooks/`, llamado desde `useStickyToolbarState`) mete en la barra una capa `.sv-toolbar-glass-layer` (primer hijo, `z-index: -1`) enganchada con `attachSharedGlassBlur` (`src/lib/hooks/useSharedGlassBlur.js`, la versión sin React del hook de la ficha). La capa lleva el filtro ENTERO, que sale de `globals.css` y no va en línea (en reposo `blur(7px) saturate(100%) brightness(1)`; fijada `blur(7px) saturate(190%) brightness(1.06)`), y los controles compartidos se quedan sin `backdrop-filter` en los dos estados (regla `[data-menu-pinned] [data-sv-glass-shared]`): con solo su saturación y brillo seguían siendo una pasada cada uno y apenas mejoraba (10-12 % de fotogramas tarde frente a 2,9 % sin ella). Medido en la tablet, Historial: 10-13 % → 3-6 %. La barra de Social en reposo no lleva `backdrop-filter` fuera de la app; en la app comparte la capa como las demás. `attachSharedGlassBlur` ignora las transiciones que solo cambian la pintura de la pieza (`isPaintTransition`: `backdrop-filter`, colores, sombra y variables): contarlas como movimiento la sacaba de la capa y volvía a entrar en bucle. La barra se puede montar tarde (Historial, al conectar la sesión): el hook se vuelve a enganchar en cada render si cambia la barra. Fijarla o soltarla no lo reengancha: al hacerlo, cada control recuperaba su desenfoque unos 220 ms y el cristal parpadeaba. Las animaciones WAAPI (el FLIP del panel acoplado, entradas de framer) no emiten eventos al acabar: el script espera a su `finished` para devolver las piezas a la capa. Sin eso, al abrir la vista lateral de Favoritos 6 de los 8 controles se quedaban con su desenfoque propio, y abrirla y cerrarla iba con un 30 % de fotogramas tarde; así, 16-22 %. Lo que queda son unos 10 fotogramas de más de 25 ms por apertura (trabajo de JS, igual con o sin cristal) y los controles que se mueven durante el FLIP, que llevan su propio desenfoque mientras dura.

**Tarjetas de listas en la app de Android.** `ListShowcaseCard` (rejilla de /lists y Listas del Perfil) lleva `sv-app-flat-glass` y sus píldoras de elementos y me gusta, dentro de `.sv-list-card-pills`, se quedan sin `backdrop-filter`: eran dos pasadas por tarjeta (7 px y 14 px anidado). Comunidad en rejilla, tablet a 120 Hz: 93 % → 1 % de fotogramas tarde; a la vista, la cabecera de la tarjeta pierde un poco de saturación.

**Tarjetas de póster de listas y colecciones en la app de Android.** `ListPosterCard` lleva `backdrop-blur-[28px]` en la caja de cada tarjeta, pero no se ve: encima va siempre el póster opaco o su pulso de carga. Con unas 64 tarjetas montadas, la WebView repetía los 64 desenfoques en cada fotograma, en el teléfono y en la tablet. La caja lleva la clase `sv-list-poster-card`, y con `html[data-android-app]` `globals.css` le quita el `backdrop-filter`. Medido en el teléfono a 120 Hz, deslizando: una lista de la comunidad pasa del 27-32 % de fotogramas tarde al 0,9-1 %, y una colección del 12-15 % al 4,7-4,9 %. En la web no cambia nada.

**Capas sobrantes en la app de Android (tablet).** Sin desenfoque, las píldoras de hover (`sv-hover-pill`) seguían siendo una capa compuesta cada una: conservaban `filter: saturate(140%)`, `will-change: transform` y, en algunas, `transform-gpu`. Con `html[data-android-app]` pierden las tres cosas. `transform-gpu` solo añade `translateZ(0)`: el centrado y la escala van en las propiedades `translate`/`scale` y se conservan. En la misma línea, `.sv-app-no-layer` quita `transform`/`will-change` en reposo a las tarjetas que los llevaban para un hover de framer que en táctil no existe (las filas de /lists, `ListsClient`); al tocar, framer escribe su `transform` en línea y gana. Las píldoras de recuento de las listas (`ListCountPills`) llevan `sv-app-flat-glass`. Medido en la tablet a 120 Hz, deslizando: Historial pasa de 432 a 171 capas que pintan y del 16-24 % al 7,5-8,8 % de fotogramas tarde; /lists en filas, del 13-18 % al 2,3 %. Lo que queda en la ficha de escritorio (~7 %) es el fondo fijo del hero, dos imágenes 3840×2160 y cinco degradados recompuestos en cada fotograma. Se deja así porque es parte del diseño y ninguna pieza por separado mejora fuera del ruido.

**Números centrados por su tinta.** Los números de dentro de los botones (veces vista, progreso de serie con su «%», la nota decimal de `StarRating`) se centran por lo que se dibuja, no por su caja: flexbox centra cajas, y la caja de línea reserva más arriba que abajo, cada cifra tiene márgenes laterales propios, `tracking-tighter` deja espacio negativo tras la última cifra y el «%» pequeño pesa a la derecha. `useCenteredGlyphOffset(text)` (`src/hooks/`), que usa `CenteredGlyph`, devuelve `{ ref, style }` para el elemento del número (o el grupo número+«%») y `layerStyle` para la capa que lo contiene; mide con `measureInkCenterShift` (`src/lib/ui/measureGlyphOffset.js`) dónde empieza cada trozo de texto y su línea base (sonda 0×0) y, con Canvas a 10× para no heredar su redondeo al píxel, qué ocupa la tinta; lleva la unión de tintas al centro del botón: la x con `left` en el texto, y la y repartida por `splitBaselineShift` entre `top` (texto) y `translateY` (capa), porque Chrome redondea siempre la línea base al pintar. El desplazamiento ya aplicado se lee del DOM, no de la última medida: si se mide dos veces antes de pintar, la cifra acababa sin corregir. Vuelve a medir si cambia el texto, el tamaño del botón o del número, o al cargar las fuentes, y descuenta la escala de hover/pulsado. Medido en capturas a 4×, en reposo y durante la entrada y la salida del hover: ≤0,12 px en la ficha y en la vista previa de los dashboards; en el móvil, ≤0,25 px.

## Variante clásica

La usan los botones de navegación y de ajustes.

- **Ondas (ripples):** gota con degradado radial que se expande al entrar o hacer clic.
- **Partículas:** 8 por botón, con movimiento sinusoidal y rebote en los bordes.
- **Brillo:** degradado diagonal animado; el borde pulsa de escala 1,0 a 1,1.
- **Propagación:** evento `liquidSpread` a los botones del mismo `groupId` a menos de
  200 px (`data-liquid-button="true"`), con un retraso según la distancia.
- **Colores (RGB):** blue `59,130,246` · red `239,68,68` · yellow `234,179,8` ·
  purple `168,85,247` · green `34,197,94`.

**Rendimiento:** el canvas solo se anima con hover o `active`
(`requestAnimationFrame`, cancelado al salir y al desmontar) y las ondas se eliminan
al acabar. Todo va dentro del `<button>` (`relative overflow-hidden`), sin afectar
al layout.

## Cómo probarlo

1. `npm run dev` y abre `http://localhost:3000/demo/liquid-buttons`. Comprueba los
   cinco colores, las ondas al entrar, las partículas, el brillo y la propagación al
   hacer clic.
2. En una ficha (`/details/movie/550`, `/details/tv/1396`), los botones de acción
   (variante `liquidGlass`) deben mostrar reposo, hover (solo con ratón), pulsado,
   activo y foco con teclado como en la tabla de arriba.
3. En DevTools → Performance, al pasar el cursor no debe haber fotogramas largos; sin
   hover, el canvas no debe pintar.
4. La consola debe quedar limpia: nada de `addColorStop`, `CanvasGradient` ni avisos de
   React.

**Si algo falla:** sin efectos → el botón está `disabled`/`readOnly` o no hay hover;
sin propagación → revisa `data-liquid-button` y que compartan `groupId`; errores de
canvas → color fuera de formato `rgba` o un `rect` sin tamaño.

## Relacionado
- [[components]]
- [[UI]]
