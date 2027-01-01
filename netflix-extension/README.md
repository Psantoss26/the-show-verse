---
tags: [area/integracion, type/referencia, plataforma/navegador]
---
# Netflix / Web — Extensión de navegador (The Show Verse Sync)

> Extensión de Chrome (Manifest V3) que observa lo que se reproduce en Netflix y otras
> webs de streaming y lo sincroniza en tiempo real con el historial de The Show Verse.

## Qué hace

- Detecta qué título/episodio se está reproduciendo en la pestaña activa (Netflix,
  Prime Video, Max/HBO, Disney+, Plex, Crunchyroll, Movistar+, Apple TV+, Filmin,
  SkyShowtime, Pluto TV, Rakuten TV, Atresplayer, RTVE, y cualquier sitio que el
  usuario añada manualmente) y envía la señal al backend para resolverla contra TMDb
  e insertarla en el historial de visionado.
- Además, para Netflix en concreto, lee el historial real de "Actividad de
  visualización" de la cuenta (API interna `shakti`, reutilizando las cookies de
  sesión) y hace un backfill/sincronización incremental periódica, sin depender de
  tener la pestaña de reproducción abierta.
- Muestra un indicador flotante ("acceso rápido") con enlace directo a la ficha del
  título en The Show Verse en cuanto se resuelve, tanto viendo como navegando el
  catálogo: una tarjeta con el póster de TMDb a sangre (el de inglés primero, como en la ficha, y sin texto encima),
  el logo oficial, «Ver ficha», «¿No es correcto?» (icono de bandera), cerrar (una X en la esquina superior
  derecha que aparece al pasar el ratón) y una
  barra dorada de cuenta atrás de 6 s que se pausa con el ratón encima.
- Se vincula a la cuenta de The Show Verse mediante un token de sincronización
  (`netflixSyncToken`) que la propia web genera y entrega a la extensión.

## Arquitectura (ficheros)

| Fichero | Responsabilidad |
|---|---|
| `manifest.json` | Manifest V3. Declara permisos (`cookies`, `storage`, `alarms`, `scripting`, `activeTab`), `host_permissions` fijos (Netflix + orígenes de The Show Verse), `optional_host_permissions` (`*://*/*`, para sitios añadidos por el usuario), `externally_connectable` (para que la web hable con la extensión) y las dos listas de `content_scripts`: una para las plataformas de streaming soportadas y otra para los orígenes de The Show Verse. |
| `background.js` | Service worker. Orquesta todo: recibe mensajes de los content scripts (`syncWatch`, `syncNetflix`, `getNetflixDetails`, `storeSyncConfig`/`clearSyncConfig`, `setSyncPaused`, `registerSite`/`unregisterSite`...), hace fetch al backend, gestiona el registro dinámico de content scripts para sitios añadidos por el usuario y ejecuta el polling periódico de la actividad real de Netflix (`chrome.alarms`). También expone `onMessageExternal` para que la web (orígenes en `externally_connectable`) pueda vincular/desvincular la sincronización directamente. |
| `content.js` | Content script "universal" inyectado en las plataformas soportadas. Sondea cada 2s (`POLL_MS`), construye el `PlaybackSignal` con `detection-core.js` + `platform-enhancers.js`, filtra nombres de plataforma sueltos, deduplica por clave de contenido y envía `syncWatch` al service worker. También monta y da vida al indicador flotante de acceso rápido (Shadow DOM). |
| `indicator-card.js` | Aspecto del indicador de acceso rápido: CSS y marcado (`TSVIndicatorCard.buildMarkup`), sin texto sobre el póster (el título solo en `aria-label`, siempre escapado). Radios de 10/6 px, dorado #eab308, iconos de lucide como en la web y logo oficial (`icon-48.png`, recurso accesible). |
| `content-showverse.js` | Content script inyectado solo en las páginas de The Show Verse. Puente evento↔mensaje: registra el origin activo, responde al ping de "extensión instalada", y reenvía a `background.js` las peticiones de la web para detectar cuenta de Netflix, vincular/desvincular el token de sync y forzar una sincronización manual del historial. |
| `detection-core.js` | Núcleo puro y testeable (patrón UMD, sin tocar `document`/`location`). Expone `self.TSVDetection`: parseo de temporada/episodio multi-idioma, limpieza de título de pestaña, escaneo de "badges" T/E en el DOM, elección de la carátula más grande de Media Session, composición completa de la señal (`composePlaybackSignal` + `fillMissingTitles`, el DOM y el refinador se inyectan) y construcción de la URL de detalles de The Show Verse. |
| `detection-core.test.js` | Tests unitarios de `detection-core.js` (`node:test`), sin navegador. |
| `fake-dom.js` | DOM mínimo **solo para pruebas** (no está en el manifest, así que nunca se carga en el navegador). Soporta el subconjunto de CSS que usan la detección y los refinadores, y su `textContent` concatena los hijos sin separación igual que el DOM real. |
| `players.test.js` | La detección reproductor a reproductor, con película y con episodio: reconstruye el DOM real de Netflix, Prime Video, Max, Disney+, Crunchyroll y Plex y comprueba la señal completa. Su contraparte en el servidor es `src/lib/netflix/playbackSignals.test.mjs`. |
| `netflix-source.js` | Netflix desde su reproductor y sus metadatos (`self.TSVNetflix`, puro y testeable): lectura de `playerApp.getState()`, validación del mensaje de la página, URLs de metadatos (`memberapi/release`, versionadas con `BUILD_IDENTIFIER`, `shakti/mre`), análisis de la respuesta y fusión con la señal. Pruebas en `netflix-source.test.js`. |
| `netflix-page.js` | Único script en el **mundo de la página** (`"world": "MAIN"`, solo `www.netflix.com`): cada segundo, en `/watch/`, publica por `postMessage` el id del vídeo que suena, si está en pausa y el `BUILD_IDENTIFIER`. No hace peticiones. |
| `browse-detection.js` | Detección de la FICHA (navegando, sin reproducir), pura y testeable (`self.TSVBrowse`): rutas de ficha por plataforma con su tipo, selectores de título, encabezado más visible, pestaña limpia, JSON-LD, año y tipo seguro (`mediaTypeHint`). Ver *Fichas en todas las plataformas* en `docs/architecture/streaming-sync.md`. |
| `diagnostic-capture.js` | Captura de diagnóstico (`self.TSVDiagnostic`): URL sin parámetros de sesión, DOM con texto en un formato que `fake-dom.js` rehace, JSON-LD y metas públicas, sin cookies, tokens ni scripts. La usa `self.__tsvDiagnostic()` de `content.js`. |
| `diagnostic-replay.js` | Solo pruebas y análisis: rehace la señal a partir de una captura con el código actual (`node netflix-extension/diagnostic-replay.js captura.json`). |
| `diagnostics/` | Capturas reales reducidas (`slimCapture`) de fichas, portadas y reproducción de plataformas con páginas públicas, con su `expected`: cada una es una prueba de `diagnostic.test.js`. Ver su `README.md`. |
| `platform-enhancers.js` | Refinadores opcionales por plataforma (`self.TSVEnhancers`). Uno por sitio (Netflix, Prime, Max, Disney+, Plex, Crunchyroll) que solo *afina* campos concretos (contentId desde la URL, selectores de título/subtítulo propios) sobre la señal base; nunca lanzan y si un selector cambia la señal genérica se mantiene intacta. |
| `popup.html` / `popup.js` | UI del icono de la extensión, con el aspecto de Ajustes de la web y del panel de The Show Verse Sync en Android (tarjetas de cristal, filas con icono + título + descripción, interruptores esmeralda, botones tonales, etiquetas de sección en mayúsculas). Estado de la sincronización con un punto de color (verde activa, ámbar pausada/pendiente/con error de envío, rojo sin sesión o sin conexión), cuenta y perfil de Netflix vinculados y la acción que toque (Configuración, iniciar sesión, abrir la web); interruptores de pausa (solo vinculada) y del acceso rápido a la ficha; sitios de streaming: el de la pestaña actual con «Añadir» (solicita permiso de host y registra el content script en caliente) y los añadidos como píldoras con su X; actividad reciente (`chrome.storage.local.logs`) con un punto por tipo; captura de diagnóstico; versión de la extensión al pie. Los textos se ponen con nodos, nunca con `innerHTML`. |

## Detección de reproducción

El motor es **Media-Session-first**: prioriza `navigator.mediaSession.metadata`
(que la mayoría de reproductores web rellenan para los controles del sistema/
pestaña) sobre cualquier selector CSS específico de plataforma. `detection-core.js`
(`buildPlaybackSignal`) decide:

1. Si hay `artist`/`album` en Media Session, se trata como serie (`showName` =
   artist/album, `episodeName` = title); si no, como película (`movieTitle` = title).
2. Temporada/episodio: escaneo genérico multi-idioma de "badges" en el DOM
   (`findSeasonEpisodeBadge`, admite `T4:E5`, `S4 E1`, `Temporada 4: Episodio 1`,
   `Cap. 5`...). La temporada **nunca se asume 1** si no aparece explícita: se deja
   `null` y la decide el backend (evita registrar T1 al ver, por ejemplo, la T4).
3. Fallback: título de la pestaña (`document.title`), limpiando prefijos/sufijos de
   plataforma (`stripPlatformPrefix`) — nunca se sincroniza un nombre de plataforma
   suelto ("Netflix") como si fuera un título real.
4. `platform-enhancers.js` afina después, si aplica, el `contentId` (parseado de la
   URL: `/watch/<id>` en Netflix, `gti=`/`/detail/` en Prime, etc.) y los selectores
   de título/subtítulo propios de cada plataforma (`REFINERS`: netflix, prime, max,
   disney, appletv, plex, crunchyroll). Max lee el id entero de
   `/player/urn:hbo:episode:…` (antes quedaba «urn» para todo); Prime Video lee también
   `.atvwebplayersdk-episode-info` y quita el sufijo de colección («Serie Season 2»);
   Apple TV+ lee `player-metadata-title`/`-subtitle`, lo mismo que Universal Trakt
   Scrobbler.

`content.js` solo considera que hay reproducción real cuando existe un `<video>`
principal (≥320×180px, para descartar miniaturas/anuncios en iframes) con
`currentTime ≥ 15s`; por debajo de ese umbral no cuenta para el historial, aunque sí
puede mostrarse el indicador de ficha (`resolveOnly`, ver más abajo), que se vuelve
a pedir hasta tres veces si la petición falla. Cachea el
último título bueno detectado por vídeo (`lastGood`) porque en Netflix el overlay de
título desaparece del DOM durante la reproducción.

### Netflix: reproductor y metadatos (desde la 3.3)

En Netflix la identidad ya no sale del DOM. `netflix-page.js` dice qué vídeo suena
según el propio reproductor (si calla, vale el id de `/watch/<id>`), y `content.js`
pide con ese id los metadatos a Netflix (`/metadata?languages=en-US&movieid=<id>`,
con las cookies de la sesión, una vez por vídeo). Con ellos la señal lleva la serie,
el nombre del episodio, la temporada y el episodio numerados (`seq`), o la película,
y el año (`releaseYear`), marcada con `identitySource: "netflix_metadata"`:

- **Mandan sobre el DOM.** Un badge o un título de otra fila no los contradice.
- **Colecciones** (`hiddenEpisodeNumbers`): la numeración de Netflix no es la de
  TMDb, así que van sin números y el servidor localiza el episodio por su nombre.
- **Espera corta.** Mientras llegan (hasta 6 s) no se resuelve con el DOM, para que
  la detección no cambie de identidad a mitad. Si no llegan o fallan, se sigue con
  el DOM como antes y se reintenta al cabo de un minuto.
- **Solo en el reproductor.** Fuera de `/watch/` (avances del catálogo) no se usa.
- **Numeración de Netflix.** `seq` es la de Netflix: temporadas partidas («Parte 2»
  es otra temporada) y, en anime, episodios absolutos. Por eso la señal lleva
  también `absoluteEpisode`, la posición del episodio contando todas las
  temporadas de Netflix en orden, y `seasonEpisodeIndex`, la posición dentro de
  su temporada; el servidor elige con cuál pasar a la numeración de TMDb (ver *Numeración de la plataforma frente a TMDb* en
  `docs/architecture/streaming-sync.md`).

## Diagnóstico (desde la 3.3)

En la ventana de la extensión, **Capturar diagnóstico** guarda un JSON con lo que lee
la detección en la pestaña activa, en todos sus marcos (el reproductor de
Crunchyroll va en un iframe): URL sin parámetros de sesión, título de la pestaña,
Media Session, JSON-LD, metas públicas, el `<video>`, el DOM con texto, la señal que
se envía y la última respuesta del servidor; en Netflix, además, el estado del
reproductor y sus metadatos. No incluye cookies ni tokens, pero sí texto de la
página (el aviso de la ventana lo dice).

El DOM se guarda en un formato que `fake-dom.js` rehace tal cual, así que una
captura real, con su `expected`, pasa a ser una prueba que ejecuta la misma cadena
de detección que el navegador (`diagnostics/README.md`). Se comprobó cargando la
extensión en Chromium con Playwright sobre una ficha pública de Netflix.

## Flujo de datos hacia The Show Verse

Hay dos vías de sincronización, ambas hacia el mismo backend Next.js:

- **Reproducción en vivo (todas las plataformas soportadas).** `content.js` envía un
  mensaje `syncWatch` al service worker con el `PlaybackSignal` completo (título,
  temporada/episodio, `seasonEpisodeText`, `tabTitle`, carátula, duración/posición).
  `background.js` reenvía esto por `POST` a **`/api/netflix/extension-sync`**
  (ruta Next.js en `src/app/api/netflix/extension-sync/route.js`) con
  `Authorization: Bearer <netflixSyncToken>`. Esa ruta arma variantes de consulta
  (`buildQueryVariants`), resuelve contra TMDb (`resolveStreamingEntity`, proxy
  backend + fallback directo es-ES/en-US) y, si hay match, hace `POST` al backend
  Fastify (`/v1/auth/netflix/sync`) que inserta en `watch_history`. Si no se puede
  fijar el episodio exacto se registra a nivel de serie con `confidence: "low"` en
  vez de descartarse. Cuando el mensaje lleva `resolveOnly: true` (el usuario está
  navegando la ficha, sin reproducir) la ruta solo resuelve el título contra TMDb y
  lo devuelve —sin tocar el historial— para pintar el indicador de acceso rápido.
- **Backfill/histórico de Netflix (solo Netflix).** `background.js` reutiliza las
  cookies de sesión del usuario (`credentials: "include"`) para leer la API interna
  `https://www.netflix.com/api/shakti/<BUILD_ID>/viewingactivity` y descarga páginas
  de actividad real. Las normaliza y las envía en lotes de 200 a
  **`/api/netflix/extension-import`** (`src/app/api/netflix/extension-import/route.js`).
  Se ejecuta un backfill completo al vincular la cuenta y, después, una
  sincronización incremental cada 30 minutos vía `chrome.alarms`, avanzando una
  marca de agua (`netflixActivityHighWater`) para no reprocesar lo ya importado.

La vinculación inicial (obtener y guardar el `netflixSyncToken`) ocurre desde la
propia web: `content-showverse.js` escucha eventos custom (`request-netflix-bind`,
`request-netflix-unbind`, `request-netflix-details`, `request-netflix-sync`)
disparados por la página de ajustes de The Show Verse y los reenvía como mensajes
internos (`storeSyncConfig`, `clearSyncConfig`, `getNetflixDetails`,
`syncNetflixActivity`) a `background.js`. La web también puede hablar directamente
con la extensión vía `chrome.runtime.sendMessage` externo gracias a
`externally_connectable` (`onMessageExternal` en `background.js`), sin pasar por el
content script puente.

## Instalación (modo desarrollador)

1. Abre `chrome://extensions` (o el equivalente en un navegador basado en Chromium).
2. Activa el **Modo de desarrollador** (interruptor arriba a la derecha).
3. Pulsa **Cargar descomprimida** y selecciona la carpeta `netflix-extension/` de
   este repo (contiene el `manifest.json`, Manifest V3, versión declarada `3.6`).
4. Verifica que el icono de "The Show Verse - Streaming Sync" aparece en la barra de
   extensiones. Abre el popup para comprobar el estado ("Sesión no detectada" hasta
   vincular la cuenta).
5. Entra en The Show Verse (local `http://localhost:3000` o el dominio de
   producción, ambos ya cubiertos por `host_permissions`) → `Perfil → Ajustes →
   Plataformas de streaming → Conectar` para generar y guardar el token de
   sincronización en la extensión.
6. Reproduce algo en Netflix (u otra plataforma soportada) durante al menos 15
   segundos; revisa el registro de "Actividad reciente" en el popup o la consola del
   content script (`[The Show Verse] ...`) para confirmar que se sincroniza.
7. Tras editar cualquier fichero, vuelve a `chrome://extensions` y pulsa
   **Actualizar** en la tarjeta de la extensión para recargar el código.

Desde la versión 3.6, al instalarse o actualizarse la extensión inyecta
`content-showverse.js` en las pestañas de The Show Verse que ya estaban abiertas
(`injectBridgeIntoOpenTabs` en `background.js`). Chrome solo mete los content
scripts del manifiesto en las páginas que se cargan después, y sin el ID de la
Store configurado en la web (`NEXT_PUBLIC_NETFLIX_EXTENSION_ID`) el puente es la
única forma de detectarla: antes había que recargar Ajustes para que «Conectar»
la viera.

## Relacionado

- [[Home]]
- [[Companion-Apps]]
- [[2026-07-03-universal-streaming-sync-design|Diseño del Universal Streaming Sync]]
- [[android-companion/README|App companion de Android]] — misma sincronización pero desde
  apps nativas (Netflix, Disney+, Prime Video...) vía `NotificationListenerService`,
  reutilizando el mismo endpoint `/api/netflix/extension-sync`.

## Letterboxd (desde la versión 3.2)

Letterboxd no tiene API pública y bloquea las lecturas desde servidores. Para
sincronizar **todo** el historial, la extensión descarga la exportación oficial
de datos de Letterboxd (la misma de *Settings → Data → Export your data*) con la
sesión que ya tienes iniciada en letterboxd.com en este navegador, y se la pasa a
The Show Verse, que la importa (`letterboxd-export.js`, permiso de host
`https://letterboxd.com/*`).

- Se lanza desde Ajustes → Conexiones → Letterboxd y, después, una vez al día al
  abrir The Show Verse (solo se envía lo nuevo o cambiado).
- Requisito: tener la sesión iniciada en letterboxd.com en el mismo navegador.

### Envío a Letterboxd (desde la versión 3.4)

La otra dirección: lo que haces con películas en The Show Verse se registra en
tu Letterboxd (`letterboxd-push.js`). Solo con la opción «Enviar también a
Letterboxd» activada en Ajustes → Conexiones → Letterboxd.

- Cada 2 minutos (alarma `letterboxdPush`, solo con el token puesto y la
  sincronización sin pausar) pide la cola a `GET /api/letterboxd/outbox` y
  confirma cada envío en `POST /api/letterboxd/outbox/ack`.
- Desde la 3.5, «Enviar ahora» en Ajustes lanza esa pasada al momento
  (mensaje `letterboxdPush`, o el evento DOM `request-letterboxd-push` →
  `response-letterboxd-push`); si ya hay una en marcha, espera a esa y devuelve
  su resultado (`sent`, `failed`, `skipped` o `code: not_logged_in`).
- Letterboxd no tiene API pública de escritura: usa la API interna de su web
  (`letterboxd.com/api/v0`) con la cookie de sesión y la cabecera
  `X-CSRF-TOKEN` (`supermodelCSRF` de la ficha). La película se resuelve con
  `letterboxd.com/tmdb/<id>/`.
  - Visionado → `POST /api/v0/production-log-entries` (fecha, revisionado, nota y «me gusta»).
  - Reseña → la misma ruta con `review`.
  - Nota → `PATCH /api/v0/me/rate/<lid>`; watchlist → `PATCH /api/v0/me/watchlist/<lid>`.
  - «Me gusta» → `POST /s/film:<id>/like/` (formulario con `__csrf`).
- Visionados y reseñas crean entradas: se apuntan en `chrome.storage`
  (`letterboxdPushSent`) antes de enviarlos para no duplicarlos si la
  confirmación se pierde.
- Sin sesión en letterboxd.com no gasta intentos: todo sigue pendiente.
