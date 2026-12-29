---
tags: [area/features, type/referencia]
aliases: [Recap, Tu año, Year in review]
---
# Recap anual: «Tu año en The Show Verse»

Resumen anual al estilo *Wrapped*, en pantallas que se pasan como historias.

## Páginas

- `/recap`: el año actual si ya tiene actividad; si no, el último con datos.
- `/recap/[year]`: un año concreto.
- Accesos: menú del navbar, barra inferior móvil (configurable en ajustes) y tarjeta de vista previa en el perfil, en el lateral del resumen y al principio de Stats (`RecapPreviewCard`).
- Tarjeta del perfil (`RecapPreviewCard`): 16:9, como los fondos de TMDb, con 480 px de ancho máximo en el lateral y a todo el ancho de su columna en Stats (`fill`), donde el alto se limita a 224 px (`max-h-56`): si queda más ancha que 16:9, el fondo sale entero a la derecha y se funde con su desenfoque bajo el texto (`.previewBackdrop`). Si un título solo tiene póster sin texto, sale entero a la derecha sobre su propio desenfoque. El pase avanza cuando termina de llenarse la barra activa (`onAnimationEnd`, 3,8 s en `.previewFill`) y se pausa con el ratón encima. Lleva la esquina y la sombra de las demás tarjetas (`rounded-card shadow-lg`). La caja no se mueve ni se escala en hover: en una fracción de píxel asomaba un filo claro de la imagen.
- Pantalla inmersiva: en `/recap` y `/recap/[year]` no se ven la barra superior, la inferior del móvil ni la lateral de escritorio. `Navbar` sigue montado dentro de un contenedor con `display: none` (`hidesAppNavigation` en `src/lib/ui/mobileBottomNav.js`), así que al cerrar el Recap las barras vuelven tal como estaban, y `showsDesktopSideNav` tampoco reserva el hueco de la lateral.

## Pantallas (`src/components/recap/RecapSlides.jsx`)

Intro, minutos vistos, películas frente a series, primer y último título del año, géneros, serie y película del año, top de series y de películas, maratones, ritmo (horas y días de la semana), calendario (mapa de calor), puntuaciones, épocas, mapa del mundo (países de producción), personas (reparto y dirección), hitos, **persona** y resumen final.

La *persona* del año sale de las señales del usuario: El Maratoniano, El Cinéfilo, El Explorador, El Arqueólogo, El Estreno Andante, El Noctámbulo, El Crítico, El Fiel o El Constante (`PERSONAS` en `yearInReviewCore.js`). Cada pantalla puede llevar una banda sonora (`useRecapSoundtrack`).

### Figuras de fondo

Cada pantalla dibuja su propio dato en grande y tenue detrás del texto (`RecapFigures.jsx`; la geometría, con tests, en `src/lib/recap/recapFigures.js`): los días vistos en un dial de 365 marcas, películas y series como dos círculos con área según sus minutos, el año como un camino entre el primer y el último título, los géneros como arcos, las épocas como anillos de árbol, el maratón como una escalera de episodios, etc. Son decorativas (`aria-hidden`): el dato ya está escrito en la pantalla. Las que ya llevan su gráfico delante (reloj, calendario, hitos y resumen) no tienen figura.

### Transiciones

- **Entre pantallas**, «Panorámica» (`recapMotion.js`, usado por `RecapStory`): las dos pantallas se desplazan juntas hacia el lado del avance, como al mover una cámara (720 ms). La figura de fondo va más despacio que la pantalla y el texto llega un poco después (900 ms); al volver atrás, todo va en sentido contrario. No hay fundidos ni escalas: con opacidad o `scale`, el borde quedaba a medias y asomaba otro color.
  - **Solape:** el fondo de cada `motion.section` es un único rectángulo `SLIDE_LEAD` (48 px) más ancho por cada lado, y el contenido va en un hijo recortado al marco. La que entra sale de un saliente más allá del marco y la que se va recorre justo el marco, así que se solapan siempre y no queda rendija en posiciones fraccionarias. Alargar el fondo con `box-shadow` no sirve: deja una costura.
  - **Figura:** va en su propia capa, recortada por la pantalla entera y no por el marco. Recortada al marco, los 48 px de cada lado quedaban lisos y los círculos se cortaban con un borde vertical durante el paso.
  - **Franjas del borde** (`guard`): en posiciones fraccionarias, una imagen animada a sangre (Ken Burns de `BackdropFill`) se sale 1 px de su recorte. Dos franjas de 5 px del color de la pantalla tapan ese borde y se apagan al llegar. No se ponen en las pantallas cuya figura sale del marco (las que tienen figura y no están en `FRAMED_FIGURES`): se verían como una raya encima.
  - **Grano** (`Grain`): oscurece un poco el color plano, así que es el último hijo de la sección y cubre la pantalla entera; si solo cubre el contenido, durante el paso viaja una banda más clara. Su `z-index: 20` va en `.grain`, no en un envoltorio: allí aislaría el `mix-blend-mode: overlay`.
  - Se anima `transform` como cadena para que framer lo mande a WAAPI (compositor), siempre con la forma `100% * k + Npx` para que las interrupciones interpolen en línea recta. Con *reduced motion* el cambio es inmediato, sin desplazamiento.
- **Arranque del paso**: las dos pantallas esperan 80 ms (`SLIDE_WAIT`) antes de moverse. En ese hueco la nueva se monta y se pinta fuera del marco; cuando el movimiento empezaba a la vez, en el móvil se perdían fotogramas al arrancar. Vale para todas las pantallas.
- **Frase de avance** (`TeaserStage`, serie y película del año): la frase va sobre el color plano de la pantalla y el contenido espera con opacidad 0 hasta el relevo (1,9 s, fundido de 0,6 s). No se tapa con un rectángulo opaco: en la app de Android a esa cortina le faltaban trozos durante un fotograma y se veía la imagen de detrás.
- **Entre vistas** (`RecapClient`): cargando, mensajes (sin sesión, Pro, error, año vacío) y el resumen se relevan con un fundido de 350 ms; la vista anterior se queda opaca debajo hasta el final. Las frases de «cargando» también se relevan con un fundido.
- **Segmentos de progreso**: claves estables y transición CSS en los que no son el activo; al saltar o volver atrás, el segmento que se deja se llena o se vacía deslizando en vez de saltar. El activo lo pinta el temporizador en cada fotograma, fuera de React.
- **Entradas dentro de cada pantalla** (`recapUi`): `Reveal` y `WordsReveal` animan `transform` como cadena (compositor). `CountUp` escribe la cifra en el nodo de texto en cada fotograma, sin re-renderizar la pantalla 60 veces por segundo.

## Reglas de cálculo (`backend/src/lib/yearInReviewCore.js`)

- Días, meses y horas en la **zona horaria del usuario**.
- Los visionados **marcados en bloque** (temporada entera, importación) cuentan para los totales pero no para horas, días de la semana ni maratones, porque no dicen cuándo se vieron de verdad.
- Duración: la de la fila, si no la de TMDb, y si no un valor por defecto.

## Coste y caché (`backend/src/lib/yearInReview.js`)

1. Firma del estado del usuario: si no cambió, el resumen sale de Redis.
2. Metadatos leídos de `tmdb_cache` extrayendo solo los campos necesarios en SQL.
3. Lo que falte se pide a TMDb en tandas con tope de tiempo; si no da tiempo, el resultado se guarda poco tiempo y se completa en la siguiente visita.

Los pósters con título salen en el idioma de portadas elegido en Ajustes: el backend guarda los de TMDb en español y `/api/recap` los cambia (`src/lib/recap/recapPosters.js`) con el mismo selector que las demás tarjetas, `resolveArtworkPicks`. Si TMDb falla o tarda más de 6 s, se queda el que había. Los fondos y el muro de pósters van sin texto y no cambian.

En el cliente, `src/lib/recap/recapCache.js` y `recapModel.js`. Cambiar las reglas implica subir `YEAR_IN_REVIEW_VERSION`.

## Compartir

`/api/recap/card` genera la imagen en formato story (1080×1920) a partir del resumen que ya tiene el cliente, sin volver a pedirlo ni tocar cookies. Valida y recorta todo porque es pública.

## Endpoints

- `GET /v1/stats/year-in-review?year=&refresh=` (backend).
- `GET /api/recap` y `GET /api/recap/card` (Next).

## Relacionado
- [[Features]]
- [[backend_api_reference]]
