---
tags: [area/features, area/backend, type/referencia]
aliases: [Comunidad, Comentarios, Me gusta]
---
# Comunidad

Comentarios y reseñas en las fichas, resumen de sentimiento, listas de la comunidad y «me gusta». Antes todo dependía de Trakt en tiempo real; ahora vive en la base de datos propia (`backend/src/community/`), sembrada desde Trakt y con contenido nativo de los miembros.

## Comentarios

- **Sembrado:** la primera vez que se abre la sección de un título, `seed.js` toma un bloqueo y descarga sus comentarios públicos de Trakt (`trakt.js`, solo con client-id). Se **renuevan cada semana** en segundo plano al abrir la sección, para que lleguen los nuevos y se actualicen «me gusta» y respuestas.
- **Idioma:** Trakt no lo da. `commentLanguage.js` combina alfabeto, palabras funcionales y trigramas para quedarse solo con inglés y español (un detector de trigramas solo fallaba con comentarios cortos).
- **Pestañas** (`tabs.js`): *Populares* (me gusta + respuestas) y *Recientes*. «Ordenar por likes» reordena; en Recientes se limita a los últimos 30 días.
- **Comentarios nativos:** los miembros publican, editan y borran sus reseñas (con aviso de spoiler). Las reseñas importadas de Letterboxd entran aquí a nombre del usuario. En la ficha, «Mis comentarios» solo cuenta como propias las nativas (`isOwnedComment` en `src/lib/community/commentOwnership.js`): una reseña sembrada desde Trakt nunca lo es, aunque su autor coincida con el usuario de Trakt conectado, porque no se puede editar ni borrar desde la app. El modal de comentarios (`TraktCommentModal`, en la ficha y en la vista previa) cambia según haya o no comentario propio: sin ninguno, el cuadro de texto es el protagonista; con alguno, se abre como «Tu comentario» (o «Tus comentarios») con cada uno en grande y con el mismo diseño, del más reciente al más antiguo (fecha, etiqueta de spoiler, editar y borrar), y el cuadro de texto oculto hasta pulsar «Escribir otro comentario» (aparece encima) o editar uno (ocupa su sitio; Cancelar vuelve a verlo). Borrar una reseña propia (papelera de su tarjeta) pide confirmación con el mismo modal que quitar un título de Favoritos (`ListToggleConfirmModal`, tipo `comment`): Cancelar, Escape o un clic fuera lo cierran sin borrar.
- **Autores:** `/v1/users/public/resolve-usernames` decide qué autores son miembros reales para enlazar su perfil y no generar enlaces rotos a autores de Trakt.

## Sentimiento

`GET /v1/community/{type}/{tmdbId}/sentiment` devuelve temas a favor y en contra. Se calcula en el sembrado: si Trakt tiene temas oficiales para el título, se guardan en inglés y traducidos al español (`text_en` y `text_es`; `translate.js`); si no, se usa una heurística sobre los comentarios guardados (`buildHeuristicSentiment` en `sentiment.js`). En `sentiment.js` hay también un generador con la API de modelos de NVIDIA (`generateSentiment`, `provider: 'nvidia'`; necesita `NVIDIA_API_KEY` en el backend), pero hoy no se llama desde ningún sitio.

Cada tema lleva `sentiment_es` y, si se tiene, `sentiment_en`; `formatTraktSentimentList` elige según el idioma de la web y enseña el español cuando falta el inglés. Las frases de la heurística son fijas y su inglés sale de `sentiment.js`, sin guardarse. A los títulos sembrados antes de conservar el original se les completa en su primera visita en inglés (`?language=en`, `englishSentiment.js`): se conserva el español guardado y se le añade el original de Trakt; solo se vuelve a traducir si no hay el mismo número de temas. La respuesta espera 5 s como mucho y el resto sigue en segundo plano. Si Trakt o el traductor fallan, se queda lo guardado y no se reintenta hasta pasados 10 minutos.

## Puntuaciones de los usuarios

El modal de puntuación (`StarRating`, prop `communityRatings`; en `DetailActionsRow` llega como `rate.community` desde la ficha, el DetailModal y las vistas previas del dashboard; no en temporadas ni episodios) muestra la media y el reparto de las notas que los miembros han dado al título (`CommunityRatingsSummary`). `GET /v1/community/{type}/{tmdbId}/ratings` agrupa `user_ratings` del título completo (sin temporadas ni episodios) en `community/ratingStats.js`: `{ count, average, histogram: [{ score: 1..10, count }] }`. La escala va de 1 a 10 en medias notas; cada media nota cuenta en la barra de su entero inferior (9,5 → «9»), y la media usa la nota exacta. La respuesta no se cachea: el modal la pide cada vez que se abre (pintando antes la copia en memoria de `src/lib/details/communityRatings.js`), así incluye la nota recién guardada. La barra de la nota que se está eligiendo en el deslizador se ilumina.

## Listas de la comunidad

- Listas importadas de Trakt y **listas de usuario publicadas** (`userLists.js`): una lista propia y pública se copia a `community_lists` y se resincroniza al editarla. Si pasa a privada se retira; si se borra, se va con sus «me gusta».
- **Qué listas de Trakt entran** (`listQuality.js`): solo las públicas con al menos 50 «me gusta» y 5 títulos, y sin sexo, palabrotas ni piratería en el nombre. El mismo criterio se aplica al importarlas (de cada título se miran 50 candidatas y se copian las 12 mejores) y al servirlas en el índice y en las fichas, así que las guardadas de antes tampoco salen. Las listas de usuarios de la app no pasan por este filtro. El detalle por enlace directo sigue abriéndose. `npm run community:prune-lists` (en `backend/`; simulación, con `-- --apply` se aplica) borra de la base las que no lo cumplen, salvo las que tienen algún «me gusta» de un usuario de la app. Para cambiar el listón o las palabras vetadas se editan las constantes de ese archivo.
- Páginas: `/lists` (pestaña de comunidad), `/lists/community/[id]` (detalle) y la sección de listas de cada ficha (`/v1/community/{type}/{tmdbId}/lists`).
- Notas de IMDb en el detalle de listas (comunidad, propias y colecciones; `useListImdbRatings`): la media del marcador sale de una muestra de 120 títulos repartida por la lista. El resto pide su nota en el mismo hover (ratón) o al recibir el foco (`onTitleHover` de `FilterableListItems`), con prioridad: tiene su propia cola y no espera al lote de muestra aunque el título vaya en él. Esa petición incluye las 6 tarjetas vecinas a cada lado (precalentado sin peticiones extra: al pasar a la siguiente, su nota ya está). Lo que cruza bajo el cursor mientras la página se desplaza no pide nada; al parar el scroll (300 ms) se pide solo la tarjeta donde quedó el cursor. Usa la misma caché persistente que Favoritos y Pendientes (`showverse:scores:imdb:v2`, `listScoreCache.js`): sus «sin nota» confirmados no se vuelven a pedir y los fallos pasajeros (`unresolved`) sí.
- Carga del detalle de listas y colecciones (`FilterableListItems`): mientras no hay títulos, tarjetas en carga (`loading` + `loadingCount`, el recuento del índice). Las reales las relevan en su sitio sin volver a entrar. Los pósters de la primera pantalla se revelan juntos (`lib/ui/posterRevealGroup.js`: cuando todos están listos o 450 ms después del primero). La entrada (`useCardEntrance`, `skipOffscreen`) no anima tarjetas montadas fuera de pantalla. La colección espera la precarga en curso del toque en /lists (`waitListDetailsPrefetch`) antes de pedir sus datos.

## «Me gusta»

Idempotentes (repetir la llamada no infla el contador) en comentarios, listas, colecciones (sagas de TMDb) y actores. Cuentan XP para quien da y quien recibe (ver [[niveles-y-logros]]). Componentes: `CommentLikeButton`, `ListLikeButton`, `useCollectionLike`, `useActorLike` (los dos últimos, sobre `useTmdbLike`). Mientras se lee el estado el corazón espera en `pending` y guarda el toque; si la lectura falla se repite. Ver [[listas]].

## Endpoints

Sección *Comunidad* de [[backend_api_reference]]. Proxies de Next en `src/app/api/community/**`.

## Relacionado
- [[Features]]
- [[social-y-perfiles]]
- [[2026-07-08-community-content-migration]] (plan original)
