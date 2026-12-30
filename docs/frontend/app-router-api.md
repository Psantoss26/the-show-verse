---
tags: [area/frontend, type/referencia]
---
# Rutas de API (`src/app/api`)

Rutas de API internas de la web.

Forma parte de [[app-router-pages]].

## Rutas de API (`src/app/api`)

Todas son *route handlers* (`route.js`) que actúan de BFF: normalizan/cachean respuestas de servicios externos y hablan con el backend propio y cookies de sesión. Documentación funcional detallada en [[Frontend-Lib]] y en `docs/backend` ([[backend_api_reference]]). Agrupadas por dominio:

| Grupo | Rutas destacadas | Propósito |
|---|---|---|
| `api/auth/**` | `login`, `register`, `logout`, `me`, `connections`, `google/start`, `google/callback`, `account/email/{change-request,confirm}`, `account/password` | Sesión propia (email/password), login con Google y gestión de la cuenta. |
| `api/tmdb/**` | `auth/*` (request-token/session v3 y v4), `account/*`, `movies/[id]/*`, `tv/[id]/season/[season]/episode/[episode]/*`, `ratings`, `collection(s)`, `import/*` | Todo lo relativo a TMDb: sesiones, cuenta, valoraciones, créditos, colecciones e importación masiva. `tv/[id]/season/[season]/episode/[episode]/hero-stills` devuelve `{ stills }`, las imágenes de la portada móvil del episodio (la misma selección que hace su ficha en el servidor, `pickEpisodeHeroStills`); la usa la vista previa de pulsación larga. `artwork` (POST `{ items: ["movie:603", "season:1396:2", …] }`) elige en lote el arte de tarjetas, portadas y fondos (`pickListArtwork`): pide la ficha y la galería `/images` por separado, sin filtro de idioma; `append_to_response=images` llega a veces desde el servidor solo con el inglés y dejaba sin los pósters sin idioma al mosaico de las listas. Lo mismo hacen `collections/featured` (vistas previas del catálogo), `lib/dashboard/sectionArtwork.js` (póster y fondo de las primeras tarjetas de `/dashboard/[section]`) y, en el backend, `resolveEnglishPosterPaths` (pósters del perfil; caché `profile:english-poster:v5`). `title-meta` (POST `{ items: ["movie:603", "tv:1396", …] }`) devuelve en lote `{ genres, runtime, year }` de cada título (los dos primeros géneros en español, la duración en minutos —en series, la de un episodio— y el año, que usan las listas cuyos elementos guardados no traen fecha), sacados de la ficha `language=es-ES` y cacheados un día (`lib/tmdb/titleMeta.js`). Lo pide `useTitleMeta` (`lib/tmdb/titleMetaBatch.js`) para las filas `TitleRow` con `showTitleMeta`; las listas de la comunidad guardan `tmdbId`, así que `ListDetailsTools` pasa a la fila el id de TMDb (`id`). `recommendations` (GET `?type=movie|tv&id=…`) devuelve `{ results }`, las recomendaciones de la ficha: los relacionados de Trakt (hasta 30, completados con la ficha de TMDb los que no vienen en TMDb) más las páginas 1 y 2 de `/recommendations` de TMDb, sin el propio título, de adultos, sin póster, sin estrenar ni con menos de 40 votos (salvo que queden menos de 12), ordenados por relevancia (posición en cada fuente, Trakt pesa más, y estar en las dos) y nota bayesiana; hasta 40 títulos (`lib/details/recommendationRanking.js`, `lib/details/titleRecommendations.server.js`). Las páginas `/details/...` lo calculan en el servidor en paralelo con la ficha (Trakt tiene 2,5 s; pasado ese tiempo, solo TMDb) pero NO lo esperan: va como promesa (`recommendationsPromise`) a `DetailsPageLoader`, que lo aplica en su tanda diferida; antes el HTML de la ficha esperaba a Trakt (0,65–1,4 s en frío medidos en producción) y en el móvil se veía mientras tanto la pantalla de carga negra. El cliente lo pide con `getRecommendations` (DetailModal, ficha embebida). |
| `api/trakt/**` | `auth/*` (OAuth + device code), `dashboard/*` (trending/popular/recommended/anticipated/watched/played/collected), `discover/*`, `history/*`, `item/*`, `episode/*`, `show/*`, `season/*`, `calendar/episodes`, `community/*`, `lists`, `list-items`, `recommendations/personal`, `scoreboard`, `stats`, `sync/*`, `import/*` | Integración completa con Trakt: auth, historial/watched, listas, comunidad (comentarios/sentimientos), calendario, importación y motor de recomendaciones/dashboard. |
| `api/plex/**` | `auth/*` (start/callback/session/status/connection/disconnect), `library`, `sync`, `open` | Conexión y sincronización con servidores Plex del usuario. |
| `api/billing/**` | `plans`, `me`, `checkout`, `portal`, `webhook` | Planes y suscripciones (proxies de `/v1/billing/*`). `webhook` reenvía el cuerpo de Stripe sin tocar (la firma va sobre los bytes) y está exento del acceso privado en `src/proxy.js`. `plex/sync` responde 402 `plan_required` sin Pro. |
| `api/spotify/**` | `login`, `callback`, `auth/status`, `auth/disconnect` | OAuth con Spotify (bandas sonoras / `HeroSoundtrackPlayer`). |
| `api/netflix/**` | `connect`, `disconnect`, `pair-mobile`, `poll`, `import`, `simulate`, `extension-sync`, `extension-import`, `extension-progress`, `detection-rules` | Sincronización de visionado de Netflix vía extensión de navegador y notificaciones móviles (`NetflixSyncListener`); `extension-*` quedan públicas en `src/proxy.js` por autenticarse con Bearer token propio. |
| `api/users/**` | `search`, `feed`, `feed/summary`, `today`, `notifications`, `resolve-usernames`, `me/profile-favorites`, `[username]/{profile,follow,followers,following,[section]}` | Capa social: proxies de `/v1/users/*`. |
| `api/community/**` | `[type]/[tmdbId]/{comments,sentiment,lists,artwork,...}`, `artwork` (lote: `?type=&ids=&kinds=`), `seasons/artwork`, `lists/[id]/like`, `collections/*`, `actors/*` | Comentarios, sentimiento, listas, «me gusta» e imágenes más votadas de la comunidad. |
| `api/recap/**` | `route`, `card` | Datos del recap anual e imagen para compartir (1080×1920). |
| `api/share/**` | `details-card`, `details-story`, `list-card`, `list-story` | Imágenes para compartir una ficha o una lista (tarjeta y story). Las opacas salen en JPEG y las capas transparentes del vídeo en PNG; guardan en memoria las imágenes generadas (10 min) y las de TMDb ya reducidas y filtradas (30 min). Ver `src/lib/share/ogKit.jsx`. Las JPEG llevan la cabecera `X-Share-Image-Id`: `GET api/share/export/[id]?name=` devuelve esa imagen como adjunto durante 10 min (`src/lib/share/imageDownloads.js`), para el gestor de descargas de la app de Android; va bajo `export` para que el service worker no la guarde. Los botones de acción de la imagen (`ActionButton`) usan el acabado de los de la ficha (`LiquidButton liquidGlass` + `.sv-lg-btn`) traducido a fondos y sombra de Satori en `src/lib/share/actionButtonGlass.js`: sin aro ni canto de refracción, con la luz interior y, en los activos, el tinte y el halo de su color. El tamaño de sus números sale de `src/lib/share/actionButtonLabel.js`, con las proporciones de la ficha móvil (46 % del botón con una cifra, 42 % con varias, «%» a la mitad) y una sola escala para toda la fila: la grande si algún número tiene una cifra y ninguno pasa de tres caracteres. `actionLabelLayout` centra lo pintado, no la caja del texto: calcula la tinta con las métricas de PT Sans Bold (márgenes de cada cifra y kerning de «7.»), así que al cambiar esa fuente hay que actualizar sus tablas. En `list-card`, una lista sin portada propia lleva de fondo el mismo de su página en el móvil: el cliente resuelve el arte sin texto de los mismos títulos (`prepareListCollage`, con la caché de `resolveCoverArt`) y el servidor compone con sharp la rejilla de la portada (`getPosterCollagePlacement`), sus uniones fundidas y la prolongación difuminada (`src/lib/share/listCollage.js`). En `details-card` de una temporada, el pie del póster es el de su página móvil (`MobileHeroCover` con `blurredUnderlay`): `PosterWithBlurredEdge` pone el póster nítido hasta su borde, encima una copia difuminada que lo prolonga estirando su última fila (máscara smootherstep de la franja de 44 px) y detrás su parte central muy difuminada y oscurecida, con el velo suave de los botones. `loadPosterEdgeLayers` prepara esas copias con sharp en sRGB (`tone.srgb`, como los `filter` CSS de Chrome; la fila, repetida con `tone.lastRow`): un `transform: scaleY()` grande rompe el rasterizado de Satori, y una parada de máscara a alfa 0 deja pasar de más justo antes (las paradas de esta máscara tienen un mínimo de 0,001). Los pósters de los títulos (vista previa, «Contenido» y «Mejor valoradas» de listas, colecciones y personas; favoritos del perfil en `profile-card`) siguen el criterio de las tarjetas de las páginas de usuario: el cliente, antes de pedir la imagen, pone la portada propia o la más votada (`resolveCardArtwork` de `lib/artworkApi.js`, que espera al lote de `/api/community/artwork`) y, sin ninguna, la escalera de idioma (`prepareListShare`) o el póster guardado del favorito (`prepareProfileShare`). |
| `api/push/**` | `config`, `subscriptions`, `test` | Notificaciones push (ver [[push-notifications]]). |
| `api/progress` | — | «Continuar viendo» (proxy de `/v1/progress`). |
| `api/letterboxd/**` | `connection`, `sync`, `extension-sync`, `import` | Conexión, sincronización por RSS e importación de Letterboxd. |
| `api/lists/**` | `route`, `[id]`, `[id]/collaborators/**` | Listas propias y compartidas en el backend, con sus invitaciones y participantes. |
| `api/user/export` | — | Exportación de la biblioteca (CSV, JSON, Letterboxd). |
| `api/dashboard/**` | `[surface]`, `sections/[section]`, `title-order` (orden personal de la ficha) | Motor de filas/recomendaciones que consumen los dashboards de Inicio/Películas/Series (`useEngineRows`). |
| `api/ai/**` | `watch-next`, `health` | Asistente (`WatchNextAssistant`, página `/assistant`): interpreta el mensaje (`lib/ai/watchNextIntent.js`), busca y filtra candidatos con esos criterios (`lib/ai/watchNextCandidates.js`), usa Pendientes, favoritos, notas e historial del backend y deja elegir a la IA entre los ya filtrados. Ver [[asistente]]. |
| `api/calendar/**` | `upcoming-episodes`, `episodes-range` | Próximos episodios para `/calendar` (rango de fechas) y `DashboardCalendarSection`; proxy de `/v1/calendar/episodes`. |
| `api/widgets`, `api/widgets/token` | — | Widgets de la app Android. `token` (`POST`) pide con la sesión web el token de solo lectura del móvil; `api/widgets` lo recibe como Bearer: `GET` con `tz` y `lang` devuelve los datos y `DELETE` revoca el token. Exenta del acceso privado en `src/proxy.js`; proxy de `/v1/widgets`. |
| `api/streaming/detections`, `api/streaming/device` | — | Detecciones de streaming (web y app Android). |
| `api/streaming/**` | `route`, `episode-links` | Enlaces de streaming/plataformas por título y episodio (JustWatch, ver [[JUSTWATCH_INTEGRATION]]). `route` devuelve además `cinema` (cadenas de cine y estreno en España) para películas con `tmdbId`. |
| `api/links/**` | `justwatch`, `letterboxd`, `ratings`, `wikipedia` | Resolución de enlaces externos por título. |
| `api/imdb/**`, `api/omdb`, `api/filmaffinity/rating` | `ratings`, `top-rated`, `import` | Valoraciones externas (IMDb, OMDb, FilmAffinity). |
| `api/seriesgraph/**` | `episode-ratings` | Valoraciones de episodios por temporada (gráfico de notas). |
| `api/ratings/season`, `api/tv/[id]/*` | — | Valoraciones/ratings agregados por temporada y episodio-IMDb. |
| `api/soundtrack` | — | Búsqueda de banda sonora (Spotify) para la ficha de detalle. |
| `api/scoreboard/public` | — | Marcador público reutilizado por `ScoreboardBar`. |
| `api/user/preferences` | — | Lectura/escritura de preferencias (consumida por `AuthContext`). |
| `api/profile` | — | Datos de perfil propio. |
| `api/questions` | — | Preguntas/feedback. |
| `api/private-access` | — | Emite la cookie del gate de acceso privado de `src/proxy.js`. |
| `api/health`, `api/backend/item/status`, `api/backend/items/states` | — | Health checks propios y proxy de estado hacia el backend Node/Fastify. |
| `api/_utils/tmdbMetadata.js` | — | Utilidades internas compartidas entre rutas TMDb (no es un endpoint). |

## Relacionado
- [[app-router-pages]]
- [[Features]]
- [[Home]]
- [[Frontend]]
- [[components]]
- [[Frontend-Lib]]
- [[backend_api_reference]]
- [[JUSTWATCH_INTEGRATION]]
- [[PLEX_INTEGRATION]]
- [[estrategia-cache]]
