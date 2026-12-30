# The Show Verse API Reference

Documento oficial de referencia para la API propia de The Show Verse.

## URLs

Produccion (NAS, red interna de Docker; no se publica en Internet, la web la llama desde el servidor):

```text
http://backend:3001
```

Local:

```text
http://localhost:3001
```

Documentacion interactiva:

```text
/docs
```

Contrato OpenAPI:

```text
/openapi.json
/docs/json
/docs/yaml
```

## Autenticacion

La API usa JWT Bearer tokens.

Header:

```http
Authorization: Bearer <accessToken>
```

Puedes obtener tokens desde:

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/tmdb`
- `POST /v1/auth/refresh`

El frontend (Next.js en el NAS) usa el login TMDb existente y, durante el callback, crea una sesion propia del backend con `POST /v1/auth/tmdb`. Despues guarda cookies httpOnly:

- `showverse_access_token`
- `showverse_refresh_token`

Las rutas Next.js de compatibilidad usan esas cookies para llamar al backend como primera opcion.

## Convenciones

Media types internos del backend:

```text
movie
tv
episode
```

Compatibilidad Trakt en el frontend:

```text
show -> tv
```

Errores:

```json
{
  "error": "Validation error",
  "issues": []
}
```

Paginacion habitual:

```text
?page=1&limit=50
```

Las listas ordenadas por fecha desempatan por `id`, para que una fila no salga en dos páginas.

## Endpoints publicos

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/` | Metadata del servicio |
| `GET` | `/health` | Liveness check |
| `GET` | `/ready` | Readiness check con PostgreSQL y Redis |
| `GET` | `/docs` | Swagger UI |
| `GET` | `/openapi.json` | OpenAPI JSON |

## Auth

Prefijo `/v1/auth` (`backend/src/routes/auth.js`).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `POST` | `/v1/auth/register` | No | Registro por email/password |
| `POST` | `/v1/auth/login` | No | Login por email/password |
| `POST` | `/v1/auth/google` | No | Login con Google (ver [google_auth_setup](./google_auth_setup.md)) |
| `POST` | `/v1/auth/tmdb` | No | Crea/recupera usuario backend desde sesion TMDb valida |
| `POST` | `/v1/auth/tmdb/connect` | Si | Vincula TMDb al usuario autenticado actual sin cambiar de cuenta |
| `POST` | `/v1/auth/refresh` | No | Rota refresh token y devuelve access token nuevo. El token usado sigue válido hasta que se usa el nuevo (rotación con confirmación; ver `backend/src/lib/refreshRotation.js`) |
| `POST` | `/v1/auth/logout` | No | Revoca el refresh token y su cadena (padre e hijos sin confirmar) |
| `POST` | `/v1/auth/logout/all` | Si | Revoca todas las sesiones del usuario |
| `GET` | `/v1/auth/me` | Si | Perfil autenticado |
| `PATCH` | `/v1/auth/me` | Si | Actualiza perfil |
| `GET` | `/v1/auth/connections` | Si | Cuentas vinculadas del usuario (Netflix/dispositivos, Letterboxd, etc.) |

### Cuenta (email y contraseña)

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `POST` | `/v1/auth/account/email/change-request` | Si | Pide el cambio de email y envia un enlace de confirmacion al nuevo correo |
| `POST` | `/v1/auth/account/email/confirm` | No | Confirma el cambio con el token de un solo uso del enlace (pagina `/auth/verify-email`) |
| `PUT` | `/v1/auth/account/password` | Si | Cambia la contraseña |
| `POST` | `/v1/auth/account/data/clear` | Si | Borra datos de la cuenta por categorías (`categories`: history, streaming, ratings, favorites, watchlist, lists, social, achievements) sin eliminarla. Exige `confirm` = nombre de usuario (400 `CONFIRMATION_MISMATCH`; sin categorías válidas, 400 `NO_CATEGORIES`). Una transacción; quita también lo pendiente de esas categorías en la cola de Letterboxd y recalcula nivel y recomendaciones (`backend/src/lib/accountDeletion.js`) |
| `POST` | `/v1/auth/account/delete` | Si | Elimina la cuenta y todo lo suyo (cascada desde `users`). Exige `confirm` = nombre de usuario. Antes cancela en Stripe las suscripciones que aún cobran; si no puede, 502 `SUBSCRIPTION_CANCEL_FAILED` y no borra nada. Descuenta los me gusta que dio en comentarios y listas ajenos |

### Sincronizacion de streaming (extension y app Android)

Las rutas `sync`/`progress` se autentican con el **token de sincronizacion** del dispositivo (`tsv_netflix_...`), no con la sesion web. Ver [streaming-sync](../architecture/streaming-sync.md) y [Companion-Apps](../apps/Companion-Apps.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `POST` | `/v1/auth/netflix/connect` | Si | Genera el token de la extension de navegador |
| `POST` | `/v1/auth/netflix/pair-mobile` | Si | Empareja la app Android con un token propio (no pisa el de la extension) |
| `POST` | `/v1/auth/netflix/sync` | Token | Registra un visionado detectado |
| `POST` | `/v1/auth/netflix/sync/batch` | Token | Registra varios visionados de una vez |
| `POST` | `/v1/auth/netflix/progress` | Token | Progreso de reproduccion; al cruzar el 90% registra un play (ver `lib/rewatchCompletion.js`) |
| `POST` | `/v1/auth/netflix/disconnect` | Si | Revoca vinculaciones: `scope: "browser"` solo las de la extension; sin `scope` o `"all"`, todas (tambien la app Android) |

## Datos privados de usuario

### Favoritos

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/favorites` | Lista favoritos |
| `POST` | `/v1/favorites` | Anade o refresca favorito; lo quita de pendientes (trigger `favorites_leave_watchlist`) y devuelve `removedFromWatchlist` |
| `DELETE` | `/v1/favorites/{tmdbId}/{mediaType}` | Elimina favorito |
| `GET` | `/v1/favorites/check/{tmdbId}/{mediaType}` | Comprueba favorito |

### Watchlist

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/watchlist` | Lista pendientes |
| `POST` | `/v1/watchlist` | Anade o refresca pendiente |
| `DELETE` | `/v1/watchlist/{tmdbId}/{mediaType}` | Elimina pendiente |
| `PATCH` | `/v1/watchlist/{tmdbId}/{mediaType}` | Actualiza prioridad |
| `GET` | `/v1/watchlist/check/{tmdbId}/{mediaType}` | Comprueba pendiente |

### Historial

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/history` | Historial paginado. La página 1 añade `totals` (`plays`, `titles`, `movies`, `episodes`, `movieTitles`, `showTitles`) de todo el historial con los mismos filtros |
| `POST` | `/v1/history` | Anade entrada de historial. El mismo titulo con menos de 2 minutos entre fechas es el mismo visionado: devuelve el existente |
| `DELETE` | `/v1/history/{id}` | Elimina entrada por UUID |
| `DELETE` | `/v1/history/bulk` | Elimina varias entradas |
| `GET` | `/v1/history/movies/{tmdbId}` | Plays de pelicula |
| `GET` | `/v1/history/shows/{tmdbId}` | Episodios vistos agrupados por temporada |
| `GET` | `/v1/history/episodes/{tmdbId}/{season}/{episode}` | Plays de episodio |
| `POST` | `/v1/history/episodes` | Marca/desmarca episodio |
| `POST` | `/v1/history/episodes/bulk` | Marca/desmarca varios episodios (rewatches, fechas personalizadas) |
| `POST` | `/v1/history/seasons` | Marca/desmarca temporada |

### Progreso ("Continuar viendo")

`backend/src/routes/progress.js`. Las escrituras automaticas llegan por `/v1/auth/netflix/progress`; con sesion se lee la fila y se pueden añadir entradas a mano.

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/progress` | Entradas en curso del usuario |
| `POST` | `/v1/progress` | Añade una entrada manual (plataforma, porcentaje < 90%, episodio opcional) |
| `POST` | `/v1/progress/{id}/complete` | Marca la entrada como terminada: la quita y registra el visionado en el historial (en una transacción) |
| `DELETE` | `/v1/progress/{id}` | Descarta una entrada |

### Ratings

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/ratings` | Lista ratings |
| `POST` | `/v1/ratings` | Crea o actualiza rating (peliculas, series, temporadas y episodios) |
| `DELETE` | `/v1/ratings/{tmdbId}/{mediaType}` | Elimina rating |

### Listas

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/lists` | Listas propias (`results`), ajenas en las que colabora (`shared`) e invitaciones pendientes (`invitations`) |
| `GET` | `/v1/lists/membership` | En que listas, propias o compartidas, esta un titulo (`locked`: lo anadio otra persona y no puede quitarlo) |
| `POST` | `/v1/lists` | Crea lista |
| `GET` | `/v1/lists/{id}` | Detalle de lista |
| `PATCH` | `/v1/lists/{id}` | Actualiza lista (solo el dueno). `isCollaborative: false` borra participantes e invitaciones. Una lista publica se publica en "Listas de la comunidad" (`community/userLists.js`) |
| `DELETE` | `/v1/lists/{id}` | Elimina lista |
| `POST` | `/v1/lists/{id}/items` | Anade item(s) a lista |
| `DELETE` | `/v1/lists/{id}/items` | Elimina varios items |
| `DELETE` | `/v1/lists/{id}/items/{tmdbId}/{mediaType}` | Elimina item de lista |
| `PATCH` | `/v1/lists/{id}/items/reorder` | Reordena items |
| `GET` | `/v1/lists/{id}/collaborators/candidates?q=` | Seguidores a los que el dueno puede invitar |
| `POST` | `/v1/lists/{id}/collaborators` | Invita a un seguidor (`userId`) |
| `POST` | `/v1/lists/{id}/collaborators/accept` | Acepta la invitacion propia |
| `DELETE` | `/v1/lists/{id}/collaborators/{userId}` | El dueno quita a alguien, o la persona rechaza o sale |

### Estado unificado

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/items/{tmdbId}/{mediaType}/status` | Estado privado de item: favorito, watchlist, visto, rating y episodios vistos |
| `POST` | `/v1/items/states` | Estados del visitante para un grupo de titulos (decora tarjetas en perfiles ajenos) |

### Preferencias, exportacion y alertas

Prefijo `/v1/users` (`backend/src/routes/users.js`), todo con sesion.

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/users/preferences` | Lee preferencias personales del usuario autenticado. |
| `PATCH` | `/v1/users/preferences` | Actualiza preferencias personales: vista por defecto, idioma, contenido adulto, notificaciones y ajustes UI. Con `artworkChanges`, guarda las selecciones de «Portadas y fondos» y, en la misma transaccion, mueve o retira el voto del usuario en `artwork_votes`. Cada cambio admite `language` (`es` o `en`; `es` si falta), que solo cuenta en las imagenes con texto |
| `GET` | `/v1/users/me/export?include=favorites,watchlist,ratings` | Exportacion completa de la biblioteca (el navegador la convierte en CSV, JSON o formato Letterboxd). Limite 10/min |
| `GET` | `/v1/users/notifications` | Alertas de la campana del navbar: actividad propia, recordatorios de puntuar/reseñar y novedades (ver [push-notifications](../integrations/push-notifications.md)) |

## Social y perfiles

Ver [social-y-perfiles](../features/social-y-perfiles.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/users/search` | Si | Busca miembros |
| `GET` | `/v1/users/feed?scope=following\|me` | Si | Feed de la seccion Social |
| `GET` | `/v1/users/feed/summary` | Si | Cifras de la cabecera de Social: seguidores, seguidos, `activeWeek` y `sections` (`following`: actions/people/active; `me`: actions/titles/days, en 7 días) |
| `GET` | `/v1/users/today?scope=following\|community&day=today\|yesterday\|week\|YYYY-MM-DD` | Si | Pagina Hoy: vistos, notas y resenas de la ventana (zona horaria del usuario, sin fechas de importacion), recuentos por dia (`days`), `forYou` y `viewerFollows` (a quien sigue el usuario entre los autores y los seguimientos de la respuesta). 400 si `day` no es valido. Ver [hoy](../features/hoy.md) |
| `GET` | `/v1/users/me/profile-favorites` | Si | 5 peliculas y 5 series destacadas del perfil |
| `PUT` | `/v1/users/me/profile-favorites` | Si | Guarda los destacados |
| `GET` | `/v1/users/{username}/profile` | Si | Perfil (con `isSelf`/`isFollowing`; `user.plan` es el plan de pago visible o `null`) |
| `POST` | `/v1/users/{username}/follow` | Si | Seguir |
| `DELETE` | `/v1/users/{username}/follow` | Si | Dejar de seguir |
| `GET` | `/v1/users/{username}/followers` | Si | Seguidores (cada uno con `plan`: `pro`, `adfree` o `null`) |
| `GET` | `/v1/users/{username}/following` | Si | Seguidos (cada uno con `plan`) |
| `GET` | `/v1/users/{username}/{reviews\|watched\|watchlist\|favorites\|ratings\|lists\|activity}` | Si | Secciones del perfil |
| `GET` | `/v1/users/{username}/neural?v=` | Si | Vista neuronal (grafo de titulos, generos y sagas). Con la firma `v` ya vigente responde `{ unchanged: true }` |
| `GET` | `/v1/users/public/resolve-usernames?usernames=a,b` | No | Que handles son miembros reales (para enlazar autores de comentarios) |
| `GET` | `/v1/users/public/{username}/profile` | Opcional | Perfil publico y estadisticas agregadas |
| `GET` | `/v1/users/public/{username}/activity` | Opcional | Actividad publica |

## Nivel y logros

`backend/src/routes/level.js`, montado bajo `/v1/users`. Ver [niveles-y-logros](../features/niveles-y-logros.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/users/level/catalog` | No | Catalogo estatico: rangos, fuentes de XP y logros |
| `GET` | `/v1/users/{username}/level` | No | Nivel, XP, rango, rachas y logros. `?refresh=1` solo para el propio usuario |

## Comunidad

`backend/src/routes/community.js`. `{type}` es `movie` o `tv`. Ver [comunidad](../features/comunidad.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/community/{type}/{tmdbId}/comments` | Opcional | Comentarios por pestaña (`popular`, `recent`) y orden (`sort=likes`) |
| `POST` | `/v1/community/{type}/{tmdbId}/comments` | Si | Publica una reseña/comentario (201). Si el usuario ya tiene en ese título una con el mismo texto (sin contar espacios), no guarda otra: responde 200 con esa y `duplicate: true` |
| `PATCH` | `/v1/community/{type}/{tmdbId}/comments/{id}` | Si | Edita un comentario propio |
| `DELETE` | `/v1/community/{type}/{tmdbId}/comments/{id}` | Si | Borra un comentario propio |
| `POST`/`DELETE` | `/v1/community/{type}/{tmdbId}/comments/{id}/like` | Si | Me gusta en un comentario (idempotente) |
| `GET` | `/v1/community/{type}/{tmdbId}/sentiment` | No | Resumen de sentimiento (temas a favor/en contra). Con `?language=en` espera, 5 s como mucho, a completar el texto en inglés si falta |
| `GET` | `/v1/community/{type}/{tmdbId}/ratings` | No | Puntuaciones de los miembros para el titulo: `{ count, average, histogram: [{ score, count }] }` con 10 barras (1–10; las medias notas van a su entero inferior). Sin cache (`no-store`). Ver [comunidad](../features/comunidad.md) |
| `GET` | `/v1/community/{type}/{tmdbId}/summary` | Opcional | Resumen de comunidad del titulo (incluye `artwork`, las imagenes mas votadas) |
| `GET` | `/v1/community/{type}/{tmdbId}/artwork` | No | Las cuatro rutas de imagenes votadas admiten `?art=es\|en` (idioma de portadas; `es` si falta): cuentan los votos de ese idioma y los comunes. `type`: `movie`, `tv` o `collection` (solo en esta ruta). Imagen mas votada de cada tipo (`poster`, `mobilePoster`, `backdrop`, `cardBackdrop`, `background`, `logo`); solo los tipos con algun voto. Cada usuario vale un voto: su seleccion actual en «Portadas y fondos» (tabla `artwork_votes`). Empate: la elegida mas recientemente |
| `GET` | `/v1/community/{type}/{tmdbId}/artwork/votes` | No | `type`: `movie`, `tv`, `collection` o `season` (id de TMDb de la temporada). Cuántas veces está elegida cada imagen del título, por tipo de imagen: `{ votes: { poster: { "/x.jpg": 3 } } }`, solo las que tienen algún voto. Sin caché (`no-store`). Lo enseñan las tarjetas de «Portadas y fondos» |
| `GET` | `/v1/community/artwork?type=movie&ids=1,2,3[&kinds=poster,cardBackdrop]` | No | Imagen mas votada de cada tipo para varios titulos de un tipo (`movie`, `tv` o `collection`; hasta 100 ids): `{ artwork: { [id]: { poster, cardBackdrop, … } } }`, solo los titulos y tipos con votos; `kinds` limita los tipos de imagen. La usan las tarjetas de las paginas de usuario, dashboards y DetailModal, por lotes |
| `GET` | `/v1/community/seasons/artwork?ids=1,2,3` | No | Poster mas votado de varias temporadas (id de TMDb de la temporada, hasta 100): `{ posters: { [id]: "/x.jpg" } }`, solo las que tienen votos. Mismos votos (`artwork_votes`, `media_type = season`): cada eleccion de «Editar portada» de la temporada |
| `GET` | `/v1/community/{type}/{tmdbId}/lists` | Opcional | Listas de la comunidad que contienen el titulo |
| `GET` | `/v1/community/{type}/{tmdbId}/following` | Si | "Tus amigos": que han hecho con este titulo las cuentas que sigues |
| `GET` | `/v1/community/lists/discover` | Opcional | Descubrir listas de la comunidad: las publicadas por usuarios y, de las importadas de Trakt, solo las populares y con un nombre apropiado (ver [[comunidad]]); el mismo filtro se aplica a `/v1/community/{type}/{tmdbId}/lists` |
| `GET` | `/v1/community/lists/{id}` | Opcional | Detalle de una lista de la comunidad (`?page=&limit=`). `hasMore` dice si queda otra página. `list.item_count` (aquí y en el índice) son los títulos guardados, no el total de la lista en Trakt: la importación copia como mucho 150 por lista. Se recalcula al importar, al borrar títulos sin póster y al abrir una lista que no cuadra; `npm run community:sync-item-counts -- --apply` corrige todas de una vez |
| `POST`/`DELETE` | `/v1/community/lists/{id}/like` | Si | Me gusta en una lista |
| `GET` | `/v1/community/collections/likes` | Opcional | Me gusta de colecciones (sagas TMDb) |
| `POST`/`DELETE` | `/v1/community/collections/{id}/like` | Si | Me gusta en una coleccion |
| `GET` | `/v1/community/actors/likes` | Opcional | Me gusta de actores |
| `POST`/`DELETE` | `/v1/community/actors/{id}/like` | Si | Me gusta en un actor |

## Dashboard, calendario y recomendaciones

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/dashboard/{surface}` | Opcional | Filas del dashboard para `home`, `movies` o `series`. Con sesion añade filas personales. Ver [dashboards-implementation](../architecture/dashboards-implementation.md) |
| `GET` | `/v1/dashboard/sections/{key}` | Opcional | Lista completa de una seccion (`anticipated`, `for_you`, `trending`) para su pagina "Ver todos" |
| `POST` | `/v1/dashboard/title-order` | Opcional | Ordena según los gustos del usuario los títulos recibidos (`type`, `keys`). `order: null` sin sesion o si no hay actividad o datos suficientes |
| `GET` | `/v1/calendar/episodes` | Opcional | Proximos episodios. Anonimo: series populares; con sesion prioriza en progreso, favoritos y pendientes. Nunca consulta Trakt |

## Notificaciones push

`backend/src/routes/push.js`. Ver [push-notifications](../integrations/push-notifications.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/push/config` | No | Clave publica VAPID y canales activos |
| `POST` | `/v1/push/subscriptions` | Si | Registra este navegador (Web Push) o la app Android (FCM) |
| `DELETE` | `/v1/push/subscriptions` | Si | Deja de avisar a este dispositivo |
| `POST` | `/v1/push/test` | Si | Notificacion de prueba |

## Widgets de Android

`backend/src/routes/widgets.js`. Los piden los widgets de la app Android con un token propio (`tsv_widget_...`), de solo lectura y valido solo aqui. Se guarda su hash en `connected_accounts` con proveedor `android-widgets`, una fila por movil: pedir otro invalida el anterior. Ver el [README de la app](../../android-companion/README.md#widgets-de-la-pantalla-de-inicio).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `POST` | `/v1/widgets/token` | Si | Genera el token de este movil (`{ deviceId }` → `{ token }`) |
| `DELETE` | `/v1/widgets/token` | Token | Revoca el token con el que se llama; siempre `204` |
| `GET` | `/v1/widgets?tz=Europe/Madrid` | Token | Datos de todos los widgets: `continueWatching`, `upNext`, `upcoming`, `countdown`, `tonight`, `rhythm`, `onThisDay` y `level`. `tz` decide que dia es hoy. Una seccion que falla llega a `null` y su nombre va en `failed` |

## Detecciones de streaming

`backend/src/routes/streamingDetections.js`. Ver [detecciones-streaming](../features/detecciones-streaming.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `POST` | `/v1/streaming/detections/lookup` | Token sync | Reglas aprendidas para una huella (`fingerprint`) y título conocido del id de contenido (`contentId` → `content`); basta uno de los dos |
| `POST` | `/v1/streaming/detections` | Token sync | Registra una deteccion notificada; con `contentId` y confianza alta en reproduccion, ensena el id al mapa |
| `POST` | `/v1/streaming/discards` | Token sync | Registra una observacion que no se pudo resolver (`reason`: `unresolved`, `not_a_title`, `hint_mismatch`, `empty_title`); repetida en 10 min suma `attempts` |
| `GET` | `/v1/streaming/rules/not-a-title` | Token sync | Textos que no son titulos, por plataforma, y `language`: idioma de la cuenta (`es`/`en`, o `null` si no se pudo leer) |
| `GET` | `/v1/streaming/device/detections` | Token movil | Detecciones de la app Android |
| `GET` | `/v1/streaming/device/detections/{id}` | Token movil | Una deteccion |
| `POST` | `/v1/streaming/device/detections/{id}/correction` | Token movil | Corrige una deteccion desde la app |
| `GET` | `/v1/streaming/device/titles?q=` | Token movil | Busca el titulo correcto |
| `GET` | `/v1/streaming/detections` | Si | Detecciones recientes (salvo las del movil) |
| `GET` | `/v1/streaming/detections/{id}` | Si | Una deteccion |
| `POST` | `/v1/streaming/detections/{id}/correction` | Si | «No habia ficha» / «es otro titulo» |
| `GET` | `/v1/streaming/discards?days=&origin=` | Si | Observaciones sin resolver recientes (`origin`: `all`, `browser`, `android`) |
| `GET` | `/v1/streaming/stats?days=&origin=` | Si | Resumen por plataforma: resueltas, corregidas, descartadas por motivo y acierto |

## Planes y facturacion

`backend/src/routes/billing.js`. Ver [planes y suscripciones](../features/planes-y-suscripciones.md).

| Metodo | Ruta | Auth | Descripcion |
| --- | --- | --- | --- |
| `GET` | `/v1/billing/plans` | No | Catalogo de planes y `billingEnabled` |
| `GET` | `/v1/billing/me` | Si | `entitlements` (plan efectivo, anuncios, funciones, limites, origen), `subscription` y `portalAvailable` |
| `POST` | `/v1/billing/checkout` | Si | `{ plan: 'adfree'\|'pro', interval: 'month'\|'year' }` → `{ url }` de Stripe Checkout; 503 `billing_unavailable` si la facturacion esta apagada |
| `POST` | `/v1/billing/portal` | Si | `{ url }` del portal de cliente; 404 `no_customer` sin suscripcion previa |
| `POST` | `/v1/billing/webhook` | Firma Stripe | Eventos de Stripe sobre el cuerpo crudo; sincroniza `subscriptions` y `users.plan` |

`POST /v1/lists` responde 402 `plan_limit` (con `limit`) cuando el plan no permite mas listas.

## TMDb cache/proxy

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/tmdb/movie/{id}` | Detalle de pelicula |
| `GET` | `/v1/tmdb/tv/{id}` | Detalle de serie |
| `GET` | `/v1/tmdb/person/{id}` | Detalle de persona |
| `GET` | `/v1/tmdb/search` | Busqueda TMDb |
| `GET` | `/v1/tmdb/discover/movies` | Discover peliculas |
| `GET` | `/v1/tmdb/discover/tv` | Discover series |
| `GET` | `/v1/tmdb/trending` | Trending |
| `GET` | `/v1/tmdb/{type}/{id}/providers` | Watch providers |
| `GET` | `/v1/tmdb/title-names?keys=movie:603,tv:1396` | Nombre en ingles, español y original (hasta 100) para el buscador de las paginas de usuario |

## Importacion

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `POST` | `/v1/import/trakt` | Inicia importacion desde Trakt. Body: `{ accessToken, mode?: "history_ratings" \| "all" }` |
| `POST` | `/v1/import/trakt/data` | Importa datos de Trakt ya descargados |
| `POST` | `/v1/import/trakt/data/chunk` | Importa un lote de datos de Trakt |
| `GET` | `/v1/import/trakt/status` | Estado de importacion |
| `POST` | `/v1/import/tmdb/data/chunk` | Importa un lote de favoritos, pendientes y puntuaciones de TMDb descargado por Next. Las puntuaciones sobrescriben ratings existentes |
| `GET` | `/v1/import/tmdb/status` | Estado de importacion TMDb |
| `POST` | `/v1/import/imdb/data/chunk` | Importa un lote de IMDb (puntuaciones, vistos, watchlist y listas, ya resueltos a TMDb por `/api/imdb/import`) |
| `POST` | `/v1/import/letterboxd/data/chunk` | Importa un lote de la exportacion oficial de Letterboxd (incluye reseñas). Con `dryRun: true` no escribe y devuelve lo que entraria (`preview`: recuentos y titulos). Un elemento con `replaces: [tmdbId]` mueve antes a su pelicula lo que otra importacion guardo en esos ids por error con la misma fecha (`chunk.repaired`: filas corregidas). Con `film` (`título|año`) en cada elemento, el backend busca tambien por su cuenta las fichas equivocadas; `rivals` son las claves de otras peliculas de la cuenta con titulo parecido, que no se tocan, y `chunk.unconfirmed` las que no se pudieron comprobar en TMDb y hay que reenviar |
| `GET` | `/v1/import/letterboxd/status` | Estado de importacion Letterboxd |
| `GET` | `/v1/import/letterboxd/connection` | Cuenta de Letterboxd vinculada |
| `POST` | `/v1/import/letterboxd/connection` | Vincula un usuario de Letterboxd (sincronizacion por RSS). Una cuenta nueva queda con «Traer de Letterboxd» apagado y no importa nada; si ya estaba encendido para ese mismo usuario, hace una pasada y la devuelve en `sync` |
| `DELETE` | `/v1/import/letterboxd/connection` | Desvincula. Lo pendiente de enviar se conserva para ese usuario de Letterboxd: vuelve a la cola al vincularlo de nuevo y se descarta si se vincula otro |
| `PUT` | `/v1/import/letterboxd/connection/pull` | `{ enabled }`: enciende o apaga «Traer de Letterboxd» (RSS periodico y exportacion diaria; apagado, la pasada periodica salta la cuenta). Si la cuenta aun no se habia sincronizado, al encenderlo hace la primera pasada y la devuelve en `sync` |
| `POST` | `/v1/import/letterboxd/sync` | "Traer ahora" sin la extension (lee el RSS; tambien corre cada pocas horas) |
| `POST` | `/v1/import/letterboxd/sync/preview` | Simula esa lectura del RSS sin escribir: recuentos y titulos que entrarian (para el aviso de confirmacion) |
| `POST` | `/v1/import/letterboxd/extension-sync` | Sincronizacion enviada por la extension |
| `PUT` | `/v1/import/letterboxd/connection/push` | `{ enabled }`: activa o apaga el envio a Letterboxd (apagarlo vacia lo pendiente) |
| `POST` | `/v1/import/letterboxd/connection/push/release` | «Enviar ahora»: lo fallido vuelve a pendiente con los intentos a cero y nada de la cola espera el margen de 10 minutos de los visionados ni su reintento. Devuelve `{ retried, released }` |
| `GET` | `/v1/letterboxd/outbox` | Cola de envios a Letterboxd para la extension (Bearer = token de sincronizacion). `{ enabled, items }`; vacia con la opcion apagada |
| `POST` | `/v1/letterboxd/outbox/ack` | `{ results: [{ id, ok, error?, retry? }] }`: resultado de cada envio. Un fallo se reintenta hasta 12 veces con espera creciente (2, 4, 8… minutos, como mucho 6 horas; `payload.retryAt`), sin frenar al resto de la cola; `retry: false` lo da por fallido |
| `POST` | `/v1/import/netflix/data/chunk` | Importa un lote del historial de Netflix |
| `GET` | `/v1/import/netflix/status` | Estado de importacion Netflix |
| `GET` | `/v1/import/netflix/poll` | Sondeo de visionados nuevos sincronizados: solo filas de `watch_history` con `source` (plataforma que las sincronizó por el token del dispositivo); lo marcado a mano no sale |
| `POST` | `/v1/import/netflix/simulate` | Simula un visionado (pruebas) |

## Estadisticas

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/v1/stats` | Totales basicos |
| `GET` | `/v1/stats/profile` | Perfil completo de estadisticas desde PostgreSQL (`?compact=1` reduce el historial) |
| `GET` | `/v1/stats/year-in-review?year=&refresh=` | "Tu año en The Show Verse" (recap). Ver [recap-anual](../features/recap-anual.md) |
| `GET` | `/v1/stats/calendar` | Calendario de actividad |
| `GET` | `/v1/stats/shows/in-progress` | Series en progreso |
| `GET` | `/v1/stats/shows/completed` | Series candidatas a completadas |

## Ejemplos

Registro:

```bash
curl -sS -X POST http://localhost:3001/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{
    "email": "demo@example.com",
    "username": "demo_user",
    "password": "DemoPassword123",
    "displayName": "Demo User"
  }'
```

Favorito autenticado:

```bash
curl -sS -X POST http://localhost:3001/v1/favorites \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "tmdbId": 550,
    "mediaType": "movie",
    "title": "Fight Club",
    "posterPath": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg"
  }'
```

Estado unificado:

```bash
curl -sS http://localhost:3001/v1/items/550/movie/status \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

## Relacion con frontend

El frontend no llama siempre directamente a `/v1`. Muchas pantallas mantienen rutas historicas de Next.js, por ejemplo:

- `/api/trakt/item/status`
- `/api/trakt/history`
- `/api/tmdb/account/favorite`
- `/api/tmdb/account/watchlist`

Estas rutas actuan como compatibilidad y usan el backend propio como primera opcion cuando existen `showverse_access_token` y `showverse_refresh_token`.

## Gaps conocidos

Ya tienen endpoints propios (antes dependian de Trakt): comentarios y sentimiento de la comunidad, listas de la comunidad, calendario de episodios, recomendaciones del dashboard y estadisticas del perfil.

Todavia no estan completamente reemplazados por backend propio:

- Parte del descubrimiento publico y algunas filas que mezclan Trakt/TMDb.
- Plex, Spotify, OMDb, IMDb (valoraciones), Filmaffinity, SeriesGraph, soundtrack e IA, que siguen como rutas de Next (`src/app/api`).

Mantener fallback hasta que cada area tenga endpoints propios equivalentes y QA manual.

> Ultima revision de esta referencia: 22-10-2026, contra `backend/src/routes/*.js`.
