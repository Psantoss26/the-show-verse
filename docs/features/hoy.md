---
tags: [area/features, area/frontend, area/backend, type/referencia]
aliases: [Hoy, Today, Actividad destacada]
---
# Hoy

Vista por defecto de la sección Social (`/social`): lo más destacado de lo que han visto, puntuado y reseñado hoy, ayer o esta semana las cuentas que sigues, o toda la comunidad. La idea viene de la página Today de Trakt (cliente abierto `trakt/trakt-lite`, `projects/client/src/lib/sections/today/`). Comparte el rosa/fucsia de Social.

## Páginas

| Ruta | Qué muestra |
|---|---|
| `/social` | Opción «Actividad» de la barra: historias, historia destacada, destacados, «Para ti», feed agrupado y más activos. |
| `/social?view=activity`, `?view=mine` | Opciones «Siguiendo» y «Yo»: el feed completo de siempre (ver [[social-y-perfiles]]). |
| `/today` | Redirige a `/social` conservando `scope`, `day`, `group` y `story`. |

Hoy es una opción más de la barra sticky de Social (`SocialClient`), junto a Siguiendo y Yo; en la barra se rotula «Actividad»: **Actividad / Siguiendo / Yo**. La barra es la misma en las tres opciones; con Actividad sus desplegables pasan a ser:
- **Quién:** Siguiendo o Comunidad.
- **Día:** Hoy, Ayer, cada día de la semana y Semana. Cada opción lleva su recuento en una insignia redonda, la misma que el número de elementos de los desplegables de Portadas y fondos; el botón muestra solo el día elegido.
- **Agrupar:** por título, por persona o por hora.
- **Vista** (botones de icono): lista (por defecto) o rejilla de carteles. Se recuerda en `localStorage` (`showverse:social:todayLayout:v2`), aparte de la vista de Siguiendo / Yo. La clave cambió de versión al pasar la lista a ser la vista por defecto: con la anterior (`showverse:social:todayLayout`), quien había elegido alguna vez la rejilla se quedaba en ella.

La barra tiene la MISMA base que la de `/lists` (Mis listas · Comunidad · Colecciones): sticky bajo el navbar con entrada de framer (fundido y subida de 10 px), y al fijarse sus superficies toman el cristal del navbar (`[data-menu-pinned]`). El selector Actividad · Siguiendo · Yo es el de `/lists` (`ListsSourceSelector`): un `<nav>` de cristal con la pastilla de la activa que se desliza (`useSlidingSectionIndicator`) y el rótulo de cada sección solo en escritorio; en el móvil va con iconos entre el buscador y el botón de la hoja de filtros. En el escritorio, el selector, el buscador, los desplegables (con el botón y el menú en portal de `/lists`) y el grupo de vistas van en una fila simple, sin el compactado medido de Favoritos (`.sv-page-toolbar`). Las tarjetas de debajo se elevan al pasar el cursor como en el resto de páginas. Diferencia con `/lists`: en reposo (sin fijar) los controles de la barra no llevan `backdrop-filter` (regla `[data-social-toolbar][data-menu-pinned="false"]` en `globals.css`). Detrás solo tienen el fondo ya desenfocado de la página, así que se ven igual, pero en algunos equipos cada repintado del navbar (pasar el cursor o pulsar en él) recalculaba mal ese cristal: el canto de arriba se aclaraba y el rosa de la pastilla activa se corría hacia arriba. Fijada, la barra toma el cristal del navbar.

El buscador filtra lo de Hoy por título o persona. En móvil, como el resto de menús, van en la hoja de filtros (`MobileOptionsSheet`). `TodayClient` es controlado: recibe esos valores como props y devuelve los recuentos de los días (`onDaysChange`). `SocialHub` (`src/app/social/SocialHub.jsx`) pone el fondo y la cabecera «Social.» con las cifras (Actividades, Personas, Activos). Las tarjetas de las cifras se animan como las de `/lists`: al llegar a la página, entre por la sección que entre, el bloque sube 20 px con fundido y cada tarjeta escala desde 0,9 escalonada 0,1 s (framer; al volver atrás, quietas). Al cambiar de sección no se vuelven a montar: `SocialClient` avisa del cambio (`onScopeChange`, no de la de llegada) y `PageStatCard` releva, animados, el icono, la cifra y la etiqueta (`animateChanges`, `swapGroup` = la sección). Cambiar de opción solo reescribe la URL, sin volver a pedir el RSC.

**Entrada animada.** Como en las páginas de usuario, al cambiar de opción (Actividad / Siguiendo / Yo), de vista o de agrupado, el contenido entra en cascada: cada cartel o fila sube, aparece y escala (0,32 s, escalonado por índice y solo lo que cabe en pantalla). Al volver atrás no se anima. Lo hace `EntranceItem` (`src/components/ui/EntranceItem.jsx`), en `TodayFeed` y en las filas de Siguiendo / Yo; la lista de Siguiendo / Yo cambia de `key` con la opción, la vista y el agrupado para repetir la entrada. En Actividad, además, cada bloque (historias del móvil, historia destacada con sus destacados, el feed y Más activos con Seguimientos) sube 0,75 rem y aparece escalonado 70 ms al llegar sus datos o al entrar en la sección, también entrando directamente en `/social` (`.sv-social-enter` en `globals.css`, orden en `--sv-enter-index`); los avisos de vacío y de error entran igual.

**Cambio de sección.** En el selector Actividad / Siguiendo / Yo la pastilla de la activa se desliza de un botón a otro, igual que en En progreso · Completadas (`useSlidingSectionIndicator`, también en la versión de solo iconos del móvil). El selector marca el botón pulsado en su propio estado y la sección nueva llega en una transición (`startTransition`): así el clic solo vuelve a pintar los tres botones y la pastilla arranca en el acto, aunque montar Actividad o una lista larga cueste. La sección entera (también Actividad, con la historia destacada, los destacados y Más activos) entra desde el lado de su botón con un desplazamiento de 2 rem y un fundido de 0,36 s (`.sv-section-switch` en `globals.css`, dirección en `data-tab-dir`); dentro, las filas siguen con su cascada. La sección inicial no se desliza: su contenido entra con la cascada de arriba. Desde Actividad se precargan Siguiendo y Yo en un hueco libre, para que el primer cambio no entre vacío y la lista aparezca de golpe al llegar la respuesta.

Parámetros de URL (`src/lib/today/params.js`):
- `scope=following|community`
- `day=today|yesterday|week|YYYY-MM-DD`
- `group=title|person|time`
- `story=<título>`: abre el reproductor en esa historia y se quita de la URL al consumirse.

Los valores por defecto (`following`, `today`, `title`) no se escriben en la URL.

**Entrada por defecto.** Al abrir `/social` sin `view`, `day` ni `story`, si en las últimas 24 h no hay nada se abre la Semana (`day=week`), y si la semana también está vacía se abre Siguiendo (`view=activity`). Para pasar a Siguiendo tampoco puede haber `scope` ni `group` en la URL (un enlace con esos parámetros es a Actividad; en ese caso se queda en la Semana). Un día elegido a mano, también `?day=today`, se respeta. Lo decide `page.jsx` con los recuentos del RSC (`implicitSocialEntry` y `defaultSocialLanding` de `src/lib/today/params.js`); si el RSC llega sin datos, `SocialClient` aplica la misma regla una sola vez, con los primeros recuentos y si todavía no se ha tocado nada (`initialToday.autoLanding`).

**Preferencias del menú guardadas.** Lo que el usuario elige en el menú se mantiene al salir y volver a entrar (también recargando): la sección (Actividad · Siguiendo · Yo), Quién, Día y Agrupar de Actividad, y Filtro y Orden de Siguiendo / Yo. Van en la cookie `showverse_social_prefs` (`src/lib/today/socialPrefs.js`, tests en `socialPrefs.test.mjs`), como la pestaña de `/lists`, para que `page.jsx` abra ya con ello y pida los datos de esa ventana, sin saltos al hidratar. Lo que diga la URL gana; un enlace con algo de Actividad (`scope`, `day`, `group`, `story`) no cambia a la sección guardada. Un día concreto (`AAAA-MM-DD`) no se guarda; «Ayer» y «Semana» sí. Solo se escribe cuando el usuario elige algo (`eligioRef` en `SocialClient`): los saltos de la entrada por defecto no cuentan, y mientras no haya nada guardado esa entrada sigue igual; con algo guardado se respeta lo elegido y no se salta. La vista y el agrupado de Siguiendo / Yo y la vista de Actividad siguen en `localStorage`.

## Píldora «Actividad» del navbar

`TodayNavbarEntry` (`src/components/today/`), como `TodayNavbarEntry.svelte` de trakt-lite. Solo aparece con sesión y si hay historias. Es de cristal líquido, el de la casa (`LIQUID_GLASS_BAR` + `LiquidGlassOpticalLayers`). Las caras van «recortadas» como el AvatarStack *cutout* de Trakt: cada una vacía con una máscara el hueco de la siguiente, en vez de llevar un aro oscuro. El contador es rosa.
- **Escritorio** (junto a Buscar): caras de hasta 3 personas con historias, «Actividad» y un contador de historias sin ver.
- **Móvil** (junto a la campana): un círculo con dos carteles inclinados y el contador en la esquina.
- **Hover:** se ilumina con una capa propia (`HoverSheen`, fondo blanco al 8 %), SIN `filter`. Antes era `hover:brightness-110`: un filtro sobre un elemento con cristal dentro del navbar obligaba a recomponer sus capas y, en algunos equipos, el borde difuminado que el cristal del navbar deja por debajo (`.sv-topbar-glass-soft`, hasta 34 px bajo la barra) desenfocaba la parte de arriba de la barra fijada de Social, que se fija solo 16 px por debajo del navbar. No se reproducía en todos los equipos; no volver a usar filtros en el hover de piezas del navbar.
- **Brillo:** mientras queda algo sin ver, una luz recorre el borde (`.sv-today-shine` en `globals.css`). En escritorio con ratón gira sin parar, una vuelta cada 4,5 s, con la punta blanca y la estela rosa (`data-loop`). El anillo es un trazo SVG usado como máscara, con radio 20 (la píldora mide 40px de alto): si cambia la altura, hay que cambiar el radio. No se hace restando dos cajas (`mask-composite: exclude`), que dejaba el grosor desigual y puntas en las curvas. En el círculo del móvil y en pantallas táctiles es un destello tenue una vez por minuto, lanzado por `src/lib/ui/periodicShine.js`, para no gastar batería. Sin animación con reduced-motion.
- **Al pulsarla:** abre el visor (`TodayStoryViewer`) en la primera historia sin ver, sobre la página actual y sin navegar. Al cerrarlo se sigue donde se estaba; para ir a Social está el botón «Ver toda la actividad» del visor. Los grupos se congelan al abrir, así que una actualización de datos no cambia la historia que se está viendo.
- **Enlace a una historia:** `/social?story=<título>` sigue abriendo el visor sobre Social. `TodayClient` lo abre una vez por clave (`storyHandledRef`) y la quita de la URL.
- **Datos:** usa la misma petición que la vista (`src/lib/today/todayFeedClient.js`: petición en curso compartida y copia de 60 s). Se actualiza al navegar. Al arrancar sale con la última respuesta guardada en el dispositivo (`src/lib/today/lastTodayFeed.js`: misma cuenta, mismo día y 12 h como mucho) mientras llega la nueva.
- **Sesión:** la barra lee la cuenta guardada con `useNavbarAuth` (`AuthContext`), sin esperar a que termine de cargar la página. Los toques en Menú, Buscar y Alertas anteriores a la hidratación se apuntan y se repiten (`src/lib/navigation/earlyNavTap.js`).
- **Contador:** baja al momento al ver historias, porque `writeSeenStories` emite `today-seen-stories-change`.
- **Centrado de la cifra:** la cifra no es texto, sino el trazado de las cifras de PT Sans Bold en un SVG (`src/lib/ui/countGlyphs.js`), centrado por sus bordes pintados. Como texto, Chrome la colocaba en píxel de dispositivo y quedaba descentrada según la cifra y la escala de la pantalla. Con dos o más cifras la píldora crece.

## Qué se ve

Maqueta como la Today de Trakt. En escritorio hay tres columnas con su título alineado arriba (`ColumnHeading`, con la misma letra que «Películas favoritas» del perfil: 12 px en negrita, versalitas espaciadas y gris, con una línea horizontal fina debajo, alineada en las tres): **Historia destacada** (con «Reproducir todo»), **De la gente que sigues** o **De la comunidad** (con el número de títulos) y **Más activos**. Por debajo de `xl`, Más activos baja bajo las otras dos; en móvil todo va en una columna. El texto va a 12 px como mínimo y los iconos a 14–16 px, para que se lean nítidos. Las tarjetas son superficies lisas, sin desenfoque y sin bordes: en Hoy nada va contorneado. Las caras apiladas se recortan una sobre otra con una máscara, sin aro.

- **Controles:** los desplegables Quién, Día y Agrupar de la barra (ver arriba).
- **Cifras de la cabecera** (`SocialHub`, `tarjetasDeSeccion`): cambian con la sección de la barra.
  - **Actividad:** **Actividades** y **Personas** de Hoy, con lo elegido en Quién y Día. Las manda `TodayClient` (`onSummaryChange`) al cargar cada ventana; al entrar por Siguiendo o Yo salen de la petición compartida de Hoy. **Activos**: cuentas que sigues con actividad en los últimos 7 días.
  - **Siguiendo:** **Actividades** de las cuentas que sigues en los últimos 7 días, **Personas** (cuántas sigues) y **Activos** (cuántas de ellas se han movido).
  - **Yo:** tus **Actividades** de los últimos 7 días, **Títulos** distintos que has tocado y **Días activos** (días, en tu zona horaria, con algo hecho; «Días» en la mini tarjeta del móvil).
  - Las de Siguiendo y Yo vienen de `GET /v1/users/feed/summary` (`summary.sections.following` / `.me`), calculadas en el servidor y no del feed, que va paginado. Cuentan las mismas fuentes que «Activos» (reseñas, vistos, pendientes, favoritos, puntuaciones, listas públicas y sus elementos; no los me gusta ni los seguimientos), con los episodios vistos juntos como una sola actividad, igual que en el feed. Los recuentos están en `backend/src/lib/socialSummaryCore.js` (tests en `socialSummaryCore.test.js`).

  Sustituyen a Siguiendo y Seguidores, y a la antigua línea «N actividades de M personas».
- **Historias:** en móvil, carril de carteles 2:3 (antes, círculos que recortaban la portada) cuyo ancho se mide sobre el propio carril (`@container`, `100cqw`): caben 4 carteles enteros y medio quinto asomando en cualquier teléfono (unos 69 px de ancho a 360 px, 76 a 390, 85 a 430), con 8 px de hueco, y en tabletas se quedan en 112 px. El cartel lleva el redondeo de las tarjetas (`rounded-card`, 8 px) y sus dos anillos son concéntricos (10 y 12,5 px). El carril usa `no-scrollbar`: sin barra de desplazamiento horizontal en ningún navegador, uno por título más uno de «Para ti»; el marco es de color mientras quede algo sin ver. Solo el cartel, sin texto debajo (antes, el título y «N personas»; el nombre sigue en la `aria-label` del botón). En escritorio se abren desde la destacada, desde «Reproducir todo» o desde cada cartel. Todas abren el **reproductor a pantalla completa** (`TodayStoryViewer`):
  - Cada fotograma dura 5 s. En un título con dos o más personas, el primero es un resumen que dice qué han hecho con él, contado por persona (`storySummaryLines` de `src/lib/today/stories.js`): lo que han hecho todas va en el titular («2 personas la han visto», «… la han puntuado», «… han visto episodios») y el resto debajo («1 ha escrito reseña»), con el hito y la media de notas. Si nada lo han hecho todas, el titular es solo «2 personas». Un visionado con nota cuenta también como puntuación. Antes decía siempre «N personas lo han tocado».
  - Tocar el tercio izquierdo vuelve atrás y el resto avanza. Mantener pulsado pausa.
  - Deslizar en horizontal cambia de título y hacia abajo cierra. Un arrastre que se mueve más de 10 px ya no cuenta como «mantener pulsado»: antes, un deslizamiento lento pausaba y no hacía nada.
  - **Entrada y salida animadas** (ordenador, móvil y app Android): el visor sube un tramo corto mientras el fondo se funde, y el cartel, la cabecera y el pie llegan escalonados. Al cerrar (X, Esc, fin de las historias) baja entero, sin encoger, hasta salir por abajo y deja ver la página. El movimiento es propio de las historias (`buildStoryMotion` en `src/lib/today/storyViewerMotion.js`); lo ejecuta el hook de los modales de acción, `useActionModalMotion`, con la opción `buildMotion`. Con «Reducir movimiento» solo hay un fundido.
  - **Deslizar hacia abajo sigue al dedo** (también con ratón en ordenador): el visor baja a su tamaño, con las esquinas de arriba redondeadas en el móvil, y el fondo se apaga (`dragDismissFrame`). Al soltar cierra si pasó el 15 % del alto (90 px como poco) o con un tirón rápido (`shouldDismissDrag`); si no, vuelve a su sitio. La salida parte de donde quedó el visor. Solo `transform` y `opacity`, para que corra en el compositor también en la WebView.
  - Teclado: ← y → cambian de fotograma, espacio pausa y Esc cierra.
  - En pantallas táctiles, atrás (gesto o botón) cierra las historias y deja la página como estaba.
  - Los fotogramas vistos se guardan en `localStorage` (`today-seen-stories`) durante 24 h.
  - El reproductor se dimensiona con la pantalla: en ordenador ocupa hasta el 96 % del alto (1100 px como mucho) y el ancho justo para que el cartel lo llene. En 2K el cartel mide unos 571 × 856 px y en Full HD unos 452 × 678.
  - El cartel va **siempre a 2:3, entero y sin recortar**: su ancho es el menor entre el ancho del hueco y dos tercios de su alto (`container-type: size` y `min(100cqw, 66.6667cqh)`).
  - Debajo, en un hueco de alto fijo (126 px), el **mismo recuadro que las filas de actividad de Social y de la Actividad del perfil** (`FilaTitulo` / `TitleActivityRow`): fondo `LIST_ROW_SURFACE`, cara de 32 px, el título en negrita y debajo la línea de nota e iconos (`ActivityMarksLine` con `feedMarks` de `TodayMarks.jsx`: nota en ámbar, ojo, corazón, marcador, bocadillo) seguida de cuándo, quién, el episodio («T2·E5») y el hito. Una reseña va debajo como cita con filete naranja, a dos líneas, alineada con la cara; con spoiler, tras «Contiene spoilers · Mostrar». El resumen de un título y «Para ti» usan el mismo recuadro. Antes era una fila sin fondo con cara de 44 px y la frase («Ha visto T1 · E2»); el hueco medía 116 px. El texto nunca cambia el tamaño del cartel.
  - **Abrir el perfil:** pulsar el recuadro de una persona (su foto y lo que hizo) abre su perfil (`/u/<usuario>`). El botón «Contiene spoilers · Mostrar» sigue mostrando la reseña, y deslizar sobre el recuadro sigue cambiando de título o cerrando. El resumen de varias personas y «Para ti» no llevan a ningún perfil.
  - **Volver a la historia:** al ir desde una historia al perfil de una persona o a la ficha del título (la cabecera del visor), la historia no se cierra: espera en pausa hasta que aparece la página y queda oculta. Atrás la muestra tal como estaba, en el mismo fotograma y con su tiempo, sin animación de entrada ni de salida; la cuenta sigue desde ahí. El visor vive por encima de las páginas (`TodayStoryHost`, en el layout) y lo abren con `openStories` la píldora y la vista Actividad. La entrada del historial que se deja lleva el id de la historia (`src/lib/today/storySessions.js`, tests en `storySessions.test.mjs`). Se guardan hasta tres historias en espera y se pierden al recargar.
  - En la cabecera, junto a pausa y cerrar, el botón de cuadrícula («Ver toda la actividad») cierra las historias y lleva a la vista Actividad de `/social`, como el de Trakt.
  - **Cerrar (X) fiable en táctil.** El visor lleva `touch-action: none` y algunos navegadores móviles (Firefox, Samsung Internet; reproducido en Chrome con un toque que se desplaza 20 px) no generan `click` si el dedo se mueve un poco: la X no cerraba. Con dedo o lápiz la X cierra en `pointerup` sobre ella (con 12 px de margen; el puntero táctil queda capturado por el botón donde empezó) y se descarta el clic que llegaría después durante 700 ms, porque caería en la barra superior de debajo (la píldora «Hoy» reabre las historias). Con ratón y teclado sigue el `click`. La X mide 44 px (antes 36) y toda la fila de la cabecera es zona de controles (`data-story-control`): un toque en ella no pasa a la historia siguiente.
  - El cartel es solo la portada, sin vista previa: pasar el ratón por encima no cambia nada y tocarlo o pulsarlo cuenta como cualquier otro toque (el tercio izquierdo vuelve atrás y el resto avanza). Antes, el ratón o un toque le daban la vuelta y enseñaban la ficha del título (`TodayStoryDetails`, retirado).
  - **Una historia por persona y título** (`toPersonEntries` en `lib/today/stories.js`): lo que alguien ha hecho con un título en la ventana (verlo, puntuarlo, reseñarlo) sale junto, con su nota, todos los iconos, el episodio, el hito y su reseña más reciente. La hora es la de lo último que hizo; si después añade algo, la historia vuelve a salir sin ver.
  - **La nota sale siempre que la tenga** (`personRating`): la que acaba de poner al título; si no, la media de los episodios o temporadas que ha puntuado en la ventana; si no, la que ya le tenía puesta, sea de cuando sea (`titleRating` en cada acción, de `addTitleMarks`). Vale también para el feed y los destacados. Un «me gusta» suelto no crea historia: el corazón acompaña a las demás acciones.
  - Las flechas laterales (ordenador) van pegadas a la tarjeta, no en los bordes de la pantalla, y pasan **de historia en historia**, también dentro del mismo título (antes saltaban de título). Al avanzar desde la última historia de un título se entra en la PRIMERA del siguiente, sin saltarse las ya vistas; al retroceder desde la primera, en la ÚLTIMA del anterior. Es el mismo paso que el de los toques, el teclado y el avance automático (`goFrame`); deslizar en horizontal sigue cambiando de título (`goGroup`, que abre el siguiente por su primera historia sin ver).
  - **Paso entre historias animado** (al tocar, con las flechas, el teclado, deslizando o cuando avanza solo): lo nuevo entra desde el lado hacia el que se va. Si cambia el título, el cartel entra desde 2,5 rem con escala 0,96 y fundido (0,38 s, `.sv-story-card`) y los dos fondos se funden (`.sv-story-fade`). El pie (recuadro de la persona y su acción) cambia sin animar, para que no parpadee; si solo cambia el fotograma, el cartel se queda quieto. Al abrir no se anima. Cada imagen guarda el sentido con el que entró (capas de `StoryPictures`), así la que se queda no repite la entrada, y el sentido se pone a cero en el render al abrir, porque el visor sigue montado mientras está cerrado. Sin cristal en el visor, el fundido no apaga nada.
  - **Imágenes sin cortes** (`StoryPictures.jsx` y `lib/today/storyPictures.js`, tests en `storyPictures.test.mjs`): cartel, miniatura y fondos son pilas de capas.
    - La imagen nueva espera invisible hasta estar descargada y decodificada; entonces entra, y la de debajo se quita a los 700 ms. Si tarda más de 400 ms, el cartel del título anterior se retira (`.sv-story-leave`) y queda el hueco gris. Los fondos no se retiran: el nuevo se funde encima, sin bajón a negro.
    - El reloj de la historia no corre hasta que se ve el cartel, con un tope de 4 s (`PICTURE_WAIT_MS`).
    - Con el cartel a la vista se precargan, con prioridad baja, los dos títulos siguientes, el anterior y los de los grupos a los que lleva deslizar (`nearbyMedia`). Se retienen las últimas 24 imágenes.
    - El cartel espera hasta 600 ms a saber qué portada toca (la elegida o la más votada), para no cambiarla a la vista.
    - El fondo desenfocado de la pantalla usa `w300`; el de la tarjeta, `w1280`.
- **Historia destacada:** la más reciente con un **hito** (estreno o final de temporada o de serie). Si ninguna tiene hito, la que ha juntado a más gente. Tarjeta con:
  - quién la protagoniza y la etiqueta del hito (o «Serie» / «Película»);
  - el cartel centrado sobre el fondo del título;
  - el título, la línea de resumen y la hora;
  - la nota media y el botón «Reproducir historia».
- **Destacados:** filas compactas con la primera reseña sin spoiler y la primera nota de una película o serie entera, sin repetir el título destacado. Cada fila va como la vista lista del feed: título, «@usuario» en gris y más pequeño (para que no se confunda con el título) y la línea de nota, iconos y cuándo de lo que hizo esa persona con el título (`ownStoryActions` en `lib/today/stories.js`, pintada por `TodayMarks.jsx`), con su foto a la derecha. El texto de la reseña no se muestra (se lee en su historia): así todas las filas miden lo mismo.
- **«Para ti»:** episodios estrenados en la ventana de series que estás viendo y estrenos de tu lista de Pendientes. Debajo de cada cartel solo va una etiqueta corta en rosa: «Estreno» para los de Pendientes y el episodio («T2 · E5») para los nuevos episodios (o el hito, si lo hay). El título ya va en la portada y queda en el `title` y la `aria-label` del enlace. Los carteles van en una rejilla de tres por fila que se reparte el ancho de la columna (`grid-cols-3`), así que en la columna de la historia destacada caben enteros sin cortarse contra el borde; si hay más de tres, siguen en filas nuevas. Antes era una fila de carteles de 104 px con scroll horizontal. El título es el de las columnas (`ColumnHeading`: versalitas grises con línea debajo y el número de carteles), como «Seguimientos».
- **Feed:** rejilla de carteles. Encima de cada cartel solo va la foto de perfil de quien lo vio (o las de dos personas), pegada a la esquina inferior izquierda y asomando 4 px por debajo, con un canto oscuro que la separa de la portada: la nota y el hito se ven en la vista lista y en la historia. Debajo, fuera de la imagen, la persona más reciente se firma como en el modal «Actividad de amigos» de la ficha (`PersonNameLine` y `ActivityMarksLine`, en `components/social/PersonActivity.jsx`): una línea solo con «@usuario», en gris y más pequeño que un título («+N» si son varias; el modal sigue con nombre y @) y otra con lo que hizo **esa persona**, no la suma de todas (`FeedMarks` en `TodayMarks.jsx`, piezas de `actionBadges`): su nota como número ámbar, sin estrella, un ojo esmeralda si lo ha visto (también si fue otro día: `titleWatched`; de una serie basta un episodio), un corazón rojo si tiene el título en favoritos, un marcador azul si lo tiene en pendientes y no lo ha visto (`personMarks` en `stories.js`, la misma regla que el modal) y un bocadillo naranja si escribió reseña (favoritos y pendientes llegan en cada acción como `favorite` y `watchlist`, `addTitleMarks` en `todayActivityCore.js`; en episodios y temporadas cuentan los de la serie), con iconos de 18 px; detrás, en gris (en carteles estrechos, debajo), el episodio («T1·E2») o cuántos («3 ep.») y cuándo (`shortWhenLabel`: «ahora», «25 min», «3 h», «ayer», «jue»). El título ya va en la portada. La frase completa («Visto y puntuado», «2 personas», de `summarizeActions`) y la hora completa van en la etiqueta accesible del cartel, y el título en su `title`. La frase («Visto T1 · E2», «Vistos 3 episodios», «Visto y puntuado»…) usa el castellano del resto de la app (puntuar, no calificar).

  En **vista lista** (`ListRow`), cada título es una fila con el cartel pequeño; el título (y el hito); las mismas dos líneas que la rejilla («@usuario», y nota, iconos, episodio y cuándo, aquí con la hora completa de `whenLabel`) y las caras. La píldora de nota (`RatingBadge` en `TodayParts.jsx`: fondo suave sin borde, estrella ámbar delante de la cifra, «★ 9,5», 24 px de alto) queda en la historia destacada. Desde `xl`, y más en `2xl` (monitores 2K), las filas crecen: cartel de 64 px, título a 16 px y caras de 36 px. Al pulsar un cartel o una fila se abre su historia. Tres agrupaciones, en cualquiera de las dos vistas:
  - por título (por defecto);
  - por persona, con un bloque por persona;
  - por hora, en franjas mañana 5–12, tarde 12–18, noche 18–23 y madrugada. Cada persona sale una vez por título, en la franja de lo último que hizo. La madrugada cuenta como el final del día anterior.
- **Seguimientos:** solo los tuyos: quién empezó a seguirte y a quién empezaste a seguir en la ventana, igual en Siguiendo y en Comunidad (`follows` de la respuesta, hasta 30, de `loadViewerFollows` en `todayActivity.js`; las dos cuentas tienen que estar activas). Los seguimientos entre otras personas no se muestran. En Comunidad se calculan fuera de la respuesta compartida, como «Para ti», y seguir o dejar de seguir borra la caché de Hoy de las dos cuentas. No son historias (no tienen título): van en su propio bloque.
- **Más activos:** las 5 personas con más historias (títulos distintos) en la ventana: puesto, cara, nombre, «N historias» y una barra fina proporcional al primero.
- **Panel de persona** (`TodayPersonDrawer`): el mismo panel lateral que las secciones de DetailsClient (`SectionSheet`, acento `pink` y la foto en `leading`). Tiene:
  - pestañas Todo / Vistos / Notas / Reseñas con recuento;
  - buscador si hay más de 4 títulos;
  - filas `TitleRow` con lo que hizo («Ha puntuado · 8,5/10 · hace 1 h»), y la reseña si la hay;
  - botón Seguir y enlace al perfil, junto al de cerrar: los tres redondos de 40 px y solo con icono (`FollowButton iconOnly`: verde con «seguir», gris con «siguiendo»; el nombre va en `aria-label` y `title`).
  - el estado del botón sale de `viewerFollows` (a quién sigues entre los autores de las historias y las dos personas de cada seguimiento), en los dos ámbitos, así que también acierta con quien abres desde Seguimientos o tapa el buscador. Lo que sigas o dejes de seguir desde el panel se guarda en `TodayClient` (`followOverrides`, por el `onChange` de `FollowButton`) y manda hasta la próxima carga: al reabrir el panel no vuelve al estado de la respuesta.

  Pulsar un título abre su ficha rápida.
- Al pulsar un título en la destacada, los destacados o «Para ti» se abre la ficha rápida (`DetailModalProvider placement="right"`).

### Reglas

- **Maratones:** los episodios de una misma serie vistos por la misma persona se funden en una acción con `episodeCount` y el hito más fuerte. La nota de un episodio suelto se pega a su visionado.
- **Ventanas:** se cortan en la zona horaria del usuario (`users.timezone`, por defecto Europe/Madrid).
  - «Hoy» son las **últimas 24 h móviles**, como en Trakt.
  - Ayer y los demás días van de medianoche a medianoche.
  - Se puede mirar hasta 30 días atrás.
- **Importaciones fuera:** no cuentan las fechas falsas de importación (00:00/12:00 UTC exactos, o 3 o más filas en el mismo instante; `backend/src/lib/realActivityInstant.js`). Tampoco las series marcadas enteras de una vez (`activity_group`).
- **Comunidad:** incluye a todas las cuentas activas salvo las que desactivan en Ajustes «Mostrar mi actividad en Hoy · Comunidad», que se guarda como `ui_settings.hideFromCommunityToday`.

## Cómo está hecho

- **Backend:** `GET /v1/users/today`, implementado en `backend/src/lib/todayActivity.js` (consultas) y `todayActivityCore.js` (rangos, hitos, normalización; puro y con tests).
  - Hace **una consulta por tabla** (`watch_history`, `user_ratings`, `title_comments` nativos) para todas las cuentas a la vez, acotada por fecha. El feed de `/social` hace 11 consultas por cuenta.
  - La consulta cubre la semana entera, así que los recuentos de las pestañas salen de la misma respuesta.
  - Tope de 2000 filas por tabla (`truncated`).
  - Caché en Redis: 30 s por usuario en Siguiendo, que se invalida al seguir o dejar de seguir; 60 s compartidos en Comunidad. «Para ti» y `viewerFollows` se calculan aparte para quien mira; `viewerFollows` también en Siguiendo, fuera de la caché.
- **Frontend:**
  - `src/app/social/page.jsx` (RSC: con la vista «Hoy» carga sus datos con presupuesto de 2,5 s y solo con el token de acceso, como `/calendar`), `SocialHub.jsx` y `TodayClient.jsx`.
  - Componentes en `src/components/today/`.
  - Las historias, la destacada, los destacados, las agrupaciones y el ranking se calculan en el cliente, en `src/lib/today/stories.js` (tests en `stories.test.mjs`). Cambiar de agrupación no vuelve a pedir nada.
- **Acceso:** la píldora del navbar y Social (menú de perfil, menú móvil y barra inferior). La entrada propia «Hoy» de los menús se quitó al fusionar; quien la tenía en la barra inferior la conserva como Social (`LEGACY_KEYS` en `mobileBottomNav.js`).

## Datos de prueba

`npm run demo:social -- --viewer <usuario>` (en `backend/`, solo contra la base
local) crea estas cuentas. Ver [[01-local-development]].

| Cuenta | Qué cubre |
|---|---|
| `demo_lucia` | Maratón de Peaky Blinders T6E3–E6 con final de serie, nota de la serie, reseña, favorito y pendiente. |
| `demo_marcos` | Final de Peaky Blinders con reseña con spoiler, Dune 2 vista, puntuada y reseñada. Una lista pública y una privada, que no debe salir. |
| `demo_sara` | Estreno de Separación (T1E1 con nota del episodio pegada al visionado, más E2–E3) y Parásitos. Stranger Things T4E1 (estreno de temporada) hace 4 días. |
| `demo_dani` | Oppenheimer ayer, The Bear T1E8 (final de temporada) con nota de temporada, una lista y The Last of Us. |
| `demo_elena` | Nadie de la demo la sigue, así que solo sale en Comunidad. Final de Breaking Bad e Interstellar, más un bloque importado (5 películas en el mismo instante en punto) que Hoy no debe contar. |
| `demo_oculto` | Tiene activado `hideFromCommunityToday`: no debe salir ni en Comunidad. |

Cada cuenta lleva una foto de perfil generada: un degradado con sus iniciales, en WebP como data URL, igual que una foto subida desde Ajustes. Ninguna es la cara de una persona real. La genera `sharp`, que llega con Next; si no está, la cuenta se queda sin foto.

Con `--viewer`, esa cuenta sigue a Lucía, Marcos, Sara y Dani, y Dani la sigue a ella.

## Usuarios automáticos

Seis cuentas automáticas mantienen viva la Comunidad en producción: `nachocinefilo`, `martaseries`, `alexsofa`, `irene_maraton`, `pauvos` y `jorgecritico`. Se ven como cuentas normales (nombre, bio y foto de degradado con iniciales) y cualquiera puede seguirlas; ellas solo se siguen entre sí, para no mandar avisos de «te sigue» a nadie. No tienen contraseña y su correo es `bot+<cuenta>@theshowverse.invalid`, así que nadie puede iniciar sesión con ellas.

**Qué hacen.** Cada una tiene entre 2 y 5 sesiones al día, a horas al azar entre las 9:30 y las 23:45 (hora de Madrid). En cada sesión hace una de estas cosas, según sus gustos (proporción cine/series, géneros preferidos, nota más dura o más generosa):

- Ver una película estrenada en los últimos 60 días, o en los últimos 180 si sigue en tendencias (con al menos 50 votos en TMDb).
- Ver un episodio emitido hoy o en los dos días anteriores, a veces con uno o dos anteriores de la misma temporada seguidos (maratón).
- Ver el 1x01 de una serie estrenada en los últimos 30 días.
- Apuntar un próximo estreno en pendientes, sobre todo de los más esperados (y quitarlo de ahí cuando lo ve).

**Títulos conocidos primero.** Cada título recibe una puntuación de fama según en qué listas está y lo arriba que aparece: Tendencias (Trakt + TMDb) es la que más pesa, luego tendencias semanales de TMDb, más esperados, top en España y populares. Los candidatos se ordenan por esa fama y solo entra en el sorteo la cabeza de cada lista (20 películas, 6 estrenos de serie, 10 episodios, 15 próximos estrenos), con mucho más peso para los primeros. Si hay al menos 4 títulos conocidos, los desconocidos ni se consideran; si no, se completa con los más populares de TMDb, pero nunca con series desconocidas de más de 60 episodios por temporada (culebrones diarios, anime largo) ni con estrenos de serie de menos de 50 votos.

Tras ver algo puede puntuarlo (la nota pública de TMDb ± su sesgo y algo de ruido, en medios puntos), reseñarlo con una frase corta acorde a la nota (películas y estrenos de serie, una sola vez por título) y, si le pone 9 o más, marcarlo como favorito. Nunca repite un título o episodio que ya tiene.

**Coste.** Los títulos salen de los pools del dashboard ya cacheados (`new_releases`, `trending`, `trending_section`, `popular`, `region_top`, `anticipated` y `calendar_episodes_v3`): ninguna llamada extra a TMDb. El servidor (`server.js`) lanza un tic cada 10 minutos que solo calcula en memoria; va a la BD únicamente cuando a alguna cuenta le toca actuar (unas 20 veces al día) y cada vez hace una sesión por cuenta como mucho. Escriben directamente en las tablas, sin pasar por las rutas, así que no disparan notificaciones push.

**Cómo está hecho.** `backend/src/lib/socialBotsCore.js` (parte pura: cuentas, plan del día, elección de títulos, notas y reseñas) y `backend/src/lib/socialBots.js` (consultas y escritura). El plan de cada día es determinista (semilla = cuenta + día) y lo hecho hoy se cuenta en la BD dentro de un candado de Postgres (`pg_try_advisory_xact_lock`): un reinicio no duplica acciones y dos procesos contra la misma base no actúan a la vez. Tras un parón, se ponen al día de una en una por tic.

**Configuración.** Activo por defecto solo con `NODE_ENV=production`. `SOCIAL_BOTS_MS` ajusta el tic (0 lo desactiva; en local, un valor mayor que 0 lo activa). Las cuentas se crean solas en el primer tic.

```bash
cd backend
npm run bots:social               # crea las cuentas que falten y enseña el plan de hoy
npm run bots:social -- --tick     # además pone al día ahora lo que ya tocaba
npm run bots:social -- --remove   # borra las cuentas y toda su actividad
```

## Cuentas espejo de Letterboxd

Usuarios de The Show Verse que copian la actividad pública de otra persona en Letterboxd. Se dan de alta a mano, una por usuario de Letterboxd. A partir de ahí se mantienen al día solas y aparecen en Social y en su perfil como cualquier otro usuario, sin descripción en el perfil.

**Qué copian.** Lo que publica el RSS del perfil (`letterboxd.com/<usuario>/rss/`): los visionados del diario con su fecha y si son revisionados, las notas, los «me gusta» (pasan a Favoritas) y las reseñas (pasan a reseñas de la ficha, con su aviso de spoilers). El RSS solo trae las últimas ~50 entradas: al dar de alta la cuenta entra eso y, desde ahí, todo lo nuevo. El historial anterior y la watchlist no salen en el RSS; se traen una vez a mano con la importación completa (abajo).

**Visionados que no se duplican.** `selectLetterboxdHistory` (`backend/src/lib/letterboxdImport.js`), la misma regla en el RSS («Traer ahora» sin extensión y la pasada periódica) y en la importación completa: un visionado de Letterboxd solo entra si esa película **no tiene ningún visionado** en The Show Verse. La fecha del diario de Letterboxd suele ir uno o varios días desfasada de la que se marcó aquí, y comparar por día la dejaba entrar como otro visionado. De una película que aún no está, entran todos sus visionados del diario (revisionados incluidos), cada día una vez.

**Importación completa del historial.** `backend/src/lib/letterboxdBackfill.js` y `scripts/letterboxd-mirrors-backfill.js`. Las páginas públicas del perfil (diario, películas vistas, «me gusta», watchlist y reseñas) se leen desde un navegador, porque Letterboxd pone Cloudflare delante del diario para peticiones de servidor, y llegan al script como JSON (`{ "<usuario>": { diary, watched, likes, watchlist, reviews } }`). El script pasa cada película a TMDb leyendo su ficha (eso sí funciona desde el servidor; guarda una caché `slug → tmdbId`) e importa con las reglas de la importación del ZIP: los visionados no se duplican por día, las notas y favoritas que ya existen se respetan y las reseñas con el mismo texto no se repiten. Las películas vistas que no están en el diario no tienen fecha: entran todas en un mismo instante, a mediodía UTC del día antes de la primera entrada del diario, y solo si esa película no tiene ya otro visionado. Ese bloque de instantes iguales ya se descarta en las estadísticas temporales.

Dos detalles de las reseñas. El texto se lee con las entidades HTML resueltas (`&nbsp;` pasa a espacio): si no, la misma reseña que ya había llegado por el RSS no se reconocía y entraba dos veces. Y en la lista de reseñas del perfil las que llevan spoilers solo traen el aviso («This review may contain spoilers. I can handle the truth.»): el script lee el texto de la página de cada una (`/<usuario>/film/<slug>/` y, si tiene varias de esa película, `/1/`, `/2/`…) y se queda con la que lleva spoilers y no es ninguna de las ya conocidas. Las páginas `/1/`, `/2/`… dan 403 de Cloudflare al servidor: esas se leen desde el navegador y se pasan con `--pages` (`{ "<url>": { html, spoiler } }`, el `html` es el contenido de `div.js-review-body`). Una reseña con spoilers cuyo texto no se encuentra no se importa. Además, ninguna vía guarda dos reseñas del mismo usuario y título con el mismo texto (`backend/src/community/reviewText.js`: se comparan sin contar los espacios, el espacio duro incluido); con distinto texto sí entran varias. Sin `--apply` solo cuenta lo que entraría:

```bash
docker exec theshowverse-backend-1 node src/scripts/letterboxd-mirrors-backfill.js /tmp/lb/perfiles.json --cache /tmp/lb/slugs.json [--pages /tmp/lb/review-pages.json] [--apply]
```

**Títulos comprobados en TMDb.** `backend/src/lib/letterboxdTmdb.js`. Letterboxd enlaza cada película con un id de TMDb, pero ese enlace se queda viejo: TMDb borra o fusiona fichas (series y episodios dados de alta como película, vídeos de YouTube…) y Letterboxd sigue apuntando al id muerto. Guardado tal cual, el título no tenía ficha ni portada y no salía en ninguna parte. Ahora, antes de guardar nada del RSS o de la importación completa, cada id se pide a TMDb. Si ya no existe se busca por título y año (película y, si no, serie; mismo nombre o nombre original y año con uno de margen). Si es una serie, su nota, favorita, pendiente o reseña pasan a la serie, pero el visionado se descarta (sin episodio no es un visionado). Si no está en TMDb, el título no entra. Se guarda además el título sin el año pegado («La La Land», no «La La Land (2016)») y la portada de TMDb. Si TMDb no responde, el título no se guarda y la siguiente pasada lo reintenta.

Lo ya guardado se repara con `scripts/letterboxd-repair-titles.js [usuario…] [--apply]` (sin usuarios, todas las cuentas espejo; sin `--apply` solo cuenta). En las cuentas espejo había 23 títulos sin ficha en TMDb (25 visionados, 14 notas, 2 favoritas y 13 reseñas, que se borran), 4 con el id cambiado (L'Orfeo, The Young Pope, Over the Garden Wall y Band of Brothers, las tres últimas series) y unas 10.000 filas con el año en el título o sin portada:

```bash
docker exec -w /app theshowverse-backend-1 node src/scripts/letterboxd-repair-titles.js [--apply]
```

**Cómo está hecho.** `backend/src/lib/letterboxdMirrors.js`. Cada espejo es un usuario sin contraseña (nadie puede entrar en él) con el correo `mirror+<usuario>@theshowverse.invalid`, del mismo dominio que los usuarios automáticos. Lleva una fila normal en `connected_accounts` (proveedor `letterboxd`), así que lo sincroniza la misma pasada que a las cuentas conectadas por su dueño (`syncAllLetterboxdAccounts`, cada 2 h, `LETTERBOXD_SYNC_MS`), con sus reglas: solo añade, nunca reescribe, y no manda notificaciones push. El nombre de usuario es el de Letterboxd (con sufijo si ya está en uso) y la bio dice de quién es espejo. La baja solo borra cuentas con ese correo de espejo, así que nunca toca un usuario real. Al borrar la cuenta se va en cascada todo lo copiado.

```bash
cd backend
npm run letterboxd:mirrors -- add <usuario|url> [--handle nombre]   # crea, vincula y trae su RSS ya
npm run letterboxd:mirrors -- list                                   # espejos y su última pasada
npm run letterboxd:mirrors -- remove <usuario|url>                   # borra la cuenta y lo copiado
```

En local el script va a la Postgres de desarrollo (`backend/.env.local`). La base de producción solo es accesible dentro del stack del NAS, así que contra producción se lanza en su contenedor: `docker exec theshowverse-backend-1 node src/scripts/letterboxd-mirrors.js add <usuario>`.

## Endpoints

`GET /v1/users/today`, en la sección *Social y perfiles* de [[backend_api_reference]]. Proxy de Next en `src/app/api/users/today/route.js`.

## Relacionado
- [[social-y-perfiles]]
- [[trakt-comparativa-sync]]
- [[Features]]
