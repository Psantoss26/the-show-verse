# Sincronización de streaming: recuperación y pruebas

Esta implementación refuerza la integración propia: extensión 3.0 y Android 1.3
(versionCode 4). Los fallos encontrados en reintentos, cambios de episodio,
persistencia y vinculación eran corregibles sin sustituir el sistema.

## Documentos

La detección en las fichas de cada plataforma está en su propio documento:

- [[streaming-sync-fichas|Detección en las fichas de las plataformas]]. Detección en las fichas de cada plataforma, en el navegador y en la app Android, incluidas las apps sin sesión multimedia.

## Clasificación película/episodio

Lo que decide si algo es una película o un episodio son los campos que el
reproductor DEDICA a describir un episodio: el nombre de la serie, el del
episodio y el badge de temporada/episodio. El **título principal no cuenta**, ni
en el cliente ni en el servidor, porque hay películas que llevan un número de
capítulo en su propio nombre: «John Wick: Capítulo 2» hacía saltar el patrón de
episodio, se buscaba solo en el catálogo de series y se guardaba como el episodio
2 de una serie sin relación. Una vez que un campo dedicado confirma que es un
episodio, el título sí puede aportar los números que falten.

Por el mismo motivo, el título de una película no se recorta por esos patrones
antes de buscarlo en TMDb: «John Wick: Capítulo 2» quedaba en «John Wick», que es
otra película. En series sí se recorta, porque lo que hay que buscar es el nombre
de la serie.

El número de episodio en un campo dedicado, aunque no se sepa de qué serie es,
nunca se declara película: buscar el nombre de un episodio en el catálogo de cine
devuelve la película que más se le parezca. Sin serie no se guarda nada.

### Una película no pasa a ser un episodio al acabar

Al terminar una película, el reproductor pinta encima el «T1:E1» de lo siguiente.
Con «Mujercitas» (2019) eso bastaba para buscarla solo entre series, y en TMDb hay
una serie que se llama igual («Tales of Little Women» en inglés): se guardaba su
primer episodio. Hay dos barreras:

- **Extensión** (`keepFilmIdentity`, `netflix-extension/content.js`): con la película
  ya resuelta, mientras el vídeo dure lo mismo sigue siendo ella, diga lo que diga la
  pantalla. En los primeros 10 minutos el nombre del episodio u otro título aún
  corrigen, por si un episodio largo se leyó como película. Los metadatos de Netflix
  mandan siempre.
- **Servidor** (`episodeRuntimeContradicts`, `src/lib/netflix/contentIdMatch.js`): un
  vídeo de 70 minutos o más no es un episodio que en TMDb dura menos de la mitad (y al
  menos 30 minutos menos). Se busca la película de título exacto cuya duración encaje
  (±12 min), que además distingue entre homónimas. Si no la hay, no se guarda nada,
  salvo que el nombre del episodio case con el de TMDb. Sin duración en TMDb no se
  opina, y lo aprendido por id o corregido por el usuario no se toca.

## Consultas a TMDb por fiabilidad

Un mismo contenido produce varias consultas posibles. No valen lo mismo: el
nombre de la serie, el título principal o el de la pestaña los publica el
reproductor, mientras que el texto de una notificación, el subtítulo o el badge
«T1:E1» son campos de relleno que traen la descripción del episodio, el nombre
del perfil o la duración. La búsqueda libre de TMDb casi nunca devuelve vacío, así
que una consulta de relleno «resolvía» por relevancia un título sin relación y,
como bastaba con que algo resolviera, era ese el que se guardaba.

Ahora gana la primera consulta con coincidencia **exacta** en TMDb, venga de donde
venga. Una coincidencia aproximada solo se acepta de una fuente fiable, y solo si
ninguna otra consulta da una exacta.

## Lectura del título en el navegador

**Netflix (extensión 3.3):** la identidad sale del reproductor y de los metadatos de
Netflix, no del DOM: el vídeo que suena según `playerApp.getState()` y, con su id, la
serie, la temporada y el episodio numerados, o la película con su año. Lo de abajo
queda como respaldo cuando los metadatos no llegan. Detalle en
`netflix-extension/README.md` → *Netflix: reproductor y metadatos*.


El título del reproductor de Netflix son elementos hermanos: `<h4>` con la serie y
sendos `<span>` con «T4:E5» y el nombre del episodio. `textContent` los pega sin
separación («Stranger ThingsT4:E5»), y ahí el patrón de temporada no casa porque
exige un límite antes de la «T». La temporada se perdía justo en la plataforma más
usada, el episodio quedaba sin ella y acababa registrado a nivel serie. El texto
se lee ahora separando los hijos.

De ese bloque de título, además, solo se leen temporada y episodio tras quitar el
nombre de la serie; si no se puede separar, se exige una marca de temporada, que
ningún nombre de película trae. Y cuando el reproductor da los dos números, manda
sobre el rastreo genérico del DOM, que recorre toda la página y puede haber cogido
el badge de una fila de recomendaciones.

## Numeración de la plataforma frente a TMDb

Las plataformas agrupan y parten temporadas a su manera y cuentan episodios que
TMDb no tiene (especiales, recapitulaciones). Su temporada y episodio no siempre
existen en TMDb, o existen pero son otro episodio:

| Serie | Plataforma | TMDb |
| --- | --- | --- |
| *Ataque a los Titanes* | T6 («Temporada 4 Parte 2»), E82 | S4E23 |
| *Jujutsu Kaisen* | T2:E32 | S1E32 (una sola temporada) |
| *My Hero Academia* | T5:E93 (suma especiales) | S5E1 |
| *Dragon Ball Z Kai* | T2:E1 (2 temporadas) | S5E1 (6 temporadas) |

El resolutor lo pasa a TMDb (`reconcileEpisodeNumbers` en
`src/lib/netflix/streamingResolve.js`). La solución general es **alinear por
inicios de temporada**. La extensión da la posición del episodio en la
plataforma (`absoluteEpisode`, contando todas sus temporadas) y dentro de su
temporada (`seasonEpisodeIndex`), sacadas de los metadatos de Netflix. Cuando
una plataforma agrupa o parte temporadas, las suyas empiezan casi siempre donde
empieza alguna de TMDb; lo que se desvía es la cuenta de antes. Por eso:

1. **El par existe y su posición en TMDb cuadra** con la de la plataforma: se
   queda. Si no cuadra (en *Dragon Ball Z Kai* el T2:E1 de TMDb existe, pero es
   otro episodio), no se acepta.
2. **El inicio de la temporada de la plataforma cae cerca** (≤ 6 %) del de una
   temporada de TMDb: el episodio se cuenta desde ahí. Cubre *My Hero Academia* y
   *Dragon Ball Z Kai*, sea cual sea el desfase de la cuenta.
3. **Si no**, la plataforma parte una temporada de TMDb por la mitad: se reparte
   la posición absoluta (*Ataque a los Titanes*, *Jujutsu Kaisen*).
4. **El nombre del episodio**, si casa sin ambigüedad con un episodio de TMDb a
   ±12 del resultado, lo confirma o corrige (`anchorEpisodeByName`). Corrige un
   desfase que quede dentro de una temporada.

Sin esas posiciones (app Android, clientes antiguos, otras plataformas), un par
que existe en TMDb se comprueba por el **nombre del episodio**: si casa EXACTO con
un único episodio distinto de la serie, ese es el bueno (`episodeElsewhereByName`;
la app de Netflix para Android muestra el «T2:E1» relativo de *Dragon Ball Z Kai*,
que en TMDb es otro episodio). Un nombre traducido distinto, genérico o repetido
no cambia nada. Por lo demás se deduce lo que se puede del par: si existe se queda; si el número no cabe en esa temporada es
absoluto; si cae en la misma temporada se usa la posición dentro de ella o, sin
ella, se prueba el nombre en toda la serie (confianza baja); en una serie de una
sola temporada en TMDb se supone absoluto salvo que el nombre diga otra cosa. Sin
ningún par posible se busca por nombre y, si tampoco, se guarda a nivel serie.

Vale para cualquier plataforma y para lo que llega del mapa de ids. Cuando el id
lo da el propio reproductor (Netflix con metadatos), el mapa no se descarta porque
sus números no coincidan: van en la numeración de Netflix.

## Anuncios, tráileres y avances

Un vídeo mucho más corto que el título no es el título: un anuncio previo (Pluto
TV pone 95 s y luego 259 s antes de una película de 90 min), un tráiler o el
avance de la ficha. Con su posición (94 de 95 s) el progreso llegaba al 90 % y la
película se daba por vista. El backend compara la duración del reproductor con la
de TMDb (`isPlausibleRuntime` en `backend/src/lib/tmdbRuntime.js`): si es menos de
la mitad, el punto se ignora (`ignored: 'runtime_mismatch'`), sin «Continuar
viendo» ni historial. Solo se compara con la duración de la película o del
episodio concreto; la media de una serie no sirve. La extensión, además, nunca
toma por el vídeo principal el avance de la ficha de Prime Video.

## Serie entera y episodio en Continuar viendo

Continuar viendo guarda una fila por título y episodio; la serie sin episodio
conocido va con temporada y episodio 0. Si un punto llegaba sin episodio de una
serie cuyo episodio ya estaba bien sincronizado, se creaba una segunda tarjeta con
la serie entera. Pasa cuando la app no sabe leer el episodio: Prime Video con los
controles ocultos, o el episodio siguiente que arranca solo.

- **Al guardar** (`POST /auth/netflix/progress`): un punto sin episodio se ignora
  (`ignored: "show_level_has_episode"`) si de esa serie ya hay un episodio en curso,
  que conserva su punto. Al revés, cuando llega el episodio, la tarjeta de la serie
  entera que hubiera de antes se borra.
- **Al leer** (`GET /progress`, `withoutShowLevelDuplicates`): las parejas que
  quedaron de antes no se muestran. Se van borrando solas con el siguiente punto
  del episodio.

Prueba: `streamingProgress.integration.test.js` (opt-in, Postgres desechable) y
`progress.test.js`.

## El progreso avanza mientras se ve

El punto de progreso se envía cada 30 s, pero Continuar viendo se quedaba con el
primero. Había dos causas:

- **En la app Android**, cada punto entra en una cola duradera (`ProgressOutbox`) y
  WorkManager la entrega. Se programaba con `ExistingWorkPolicy.KEEP`: si una
  entrega se estaba reintentando (un fallo de red, un evento que el servidor aún no
  identifica), seguía esperando su retraso, que se duplica en cada intento (10 s,
  20 s, 40 s… hasta horas), y los puntos nuevos no salían. Ahora un punto nuevo
  sustituye la entrega pendiente (`REPLACE`): sale al momento. Si lo único que
  queda en la cola son eventos que el servidor aún no identifica, la entrega
  termina en vez de reintentarse. Abrir la app, quitar la pausa o reconectar el
  servicio de notificaciones también la sustituyen.
- **En la web**, la página y la fila del dashboard leían el progreso solo al
  abrirse (la fila, también al volver a la pestaña). Ahora las dos se releen cada
  60 s mientras están a la vista y al volver a la pestaña, con un mínimo de 30 s
  entre lecturas (`lib/api/progressRefresh.js`).

## Un envío que falla no bloquea la cola

La cola se entregaba en orden estricto: si el primer evento recibía un error 5xx,
agotaba el tiempo o llegaba un 2xx sin `ok`, la pasada terminaba ahí y los de
detrás no salían nunca. Desvincular lo arreglaba solo porque borra la cola (y con
ella, el progreso pendiente). Ahora la app (`ProgressDelivery`) y la extensión
(`sync-reliability.js`) siguen las mismas reglas:

- **Orden:** primero los eventos que nunca han fallado y después los demás,
  empezando por el que falló hace más tiempo. Cada uno se intenta una vez por
  pasada. El orden no altera el resultado: el servidor deduplica por `eventId` e
  ignora los puntos anteriores al último confirmado (`observedAt`).
- **Caída general:** tres fallos transitorios seguidos cortan la pasada, sin
  descartar nada.
- **401, 403 y 429** afectan a toda la cola, no a un evento: la pasada para y no
  cuenta como fallo de ninguno. En Android, un 401 desvincula la app.
- **400, 410 y 413** descartan el evento; **404 y 422**, a la tercera respuesta.
  Los fallos de red no gastan esos tres intentos.
- **Abandono:** un evento con fallos transitorios solo se descarta si ha fallado
  al menos 5 veces a lo largo de 24 h en pasadas en las que el servidor sí
  confirmó otro antes. Una caída, por larga que sea, no descarta nada.

La extensión envía hasta 20 eventos por pasada (hay una cada minuto); Android
vacía la cola entera. La entrega periódica de Android (15 min) no acumula retraso
entre reintentos.

## Corrección de detecciones

Cada título que se notifica (ficha o reproducción) queda registrado como una
detección con su `detectionId`. Desde la notificación de Android («No es
correcto»), desde el indicador de la extensión («¿No es correcto?») o desde
**Detecciones recientes** (`/detections`, enlazada en Ajustes → Conexiones), el
usuario puede indicar que no había ninguna ficha abierta o que el título era otro.
En ese caso elige el correcto y, en series, el episodio, ya rellenado con lo que
leyó el reproductor.

La corrección mueve o borra lo que guardó esa detección (y solo eso), redirige los
pings posteriores y crea reglas sobre la **huella** de lo que había en pantalla:

- **Título fijo:** la huella se resuelve directamente al título elegido.
- **Veto:** el título propuesto no vuelve a ofrecerse para esa huella.
- **«No es un título»:** esa huella se ignora; los clientes además descartan el
  texto antes de tratar la pantalla como ficha.

Una reproducción cuya serie era **prestada** (`seriesFromHint`: la ficha o la
tarjeta de la portada vista antes) no crea reglas al corregirse ni cuenta para el
consenso (`correctionTeachesRules`). Ese texto no lo dijo el reproductor: la
corrección solo dice que la pista era de otro título. Antes, un «Outlander» leído
de la tarjeta equivocada mientras sonaba *Breaking Bad* dejaba la regla
«Outlander = Breaking Bad» con Outlander vetado, y cada episodio de Outlander se
registraba después como Breaking Bad. La migración `0032` quitó las reglas ya
aprendidas así.

Las reglas valen al momento para quien corrige y para todos cuando coinciden 3
usuarios distintos (`DETECTION_GLOBAL_MIN_SUPPORTERS`). Diseño completo:
`docs/archive/specs/2026-10-05-streaming-detection-corrections-design.md`.

## Flujo

1. El reproductor aporta título, episodio y posición; el servidor resuelve TMDb.
2. Cada cliente guarda los puntos de progreso antes de enviarlos. Si no pudo
   resolver el título, guarda la observación para resolverla al recuperar conexión.
3. Los reintentos conservan `eventId` y `observedAt`. La extensión usa almacenamiento
   persistente y alarmas; Android usa preferencias cifradas y WorkManager.
4. El backend serializa las escrituras de cada usuario/contenido en una transacción,
   conserva recibos de eventos e ignora puntos anteriores al último confirmado.
   Repetir un envío no duplica el historial ni resucita un episodio completado.
5. Se conserva el umbral de finalización del 90%. Una posición estimada no marca
   un visionado completo. Verlo de nuevo después sigue pudiendo crear otro visionado.

Las respuestas de resolución de un episodio anterior no pueden modificar el nuevo.
Los fallos de resolución se reintentan con espera creciente. Las observaciones
que siguen sin resolverse tras tres respuestas 404/422 se descartan con diagnóstico
para no ocupar la cola. Los fallos de red y servidor se conservan (la excepción,
en *Un envío que falla no bloquea la cola*). Cada
respuesta 404/422 del resolutor queda además medida en el backend
(`streaming_discards`, ver [[detecciones-streaming]] → *Medición por plataforma*).

Cada dispositivo tiene una vinculación independiente, asociada al usuario de
The Show Verse. Compartir un correo de Netflix no transfiere la vinculación entre
usuarios. Cambiar de cuenta elimina los pendientes de la vinculación anterior.
La extensión del navegador (`browser:<usuario>:<dispositivo>`) y la app Android
(`mobile:<usuario>:<dispositivo>`) guardan filas `netflix` distintas: vincular o
volver a vincular una no revoca la otra. «Desconectar» en la tarjeta de la
extensión llama a `/netflix/disconnect` con `scope: "browser"` y solo borra las
vinculaciones de navegador (también las antiguas sin prefijo); la app se
desvincula desde su propio panel. Sin `scope` (o con `"all"`) se revocan todos
los dispositivos. Si el servidor rechaza el token de la app (401), la app lo
olvida y se muestra sin vincular, en lugar de seguir como vinculada sin enviar
nada. Lo comprueba `backend/src/routes/netflixDevices.integration.test.js`.

## Activación

1. Comprobar las variables reales del backend y ejecutar `npm --prefix backend run
   deploy:check`. En esta sesión la configuración existente falló al conectar con
   PostgreSQL y Redis; la comprobación sí pasó con servicios locales aislados.
   No se cambiaron las credenciales ni se migró producción.
2. Aplicar `npm --prefix backend run db:migrate` en el entorno de destino. La
   migración aditiva `0016_calm_hannibal_king.sql` crea `streaming_events`, y
   `0018_streaming_detections.sql`, las tablas de detecciones y su aprendizaje. `0026_streaming_content_ids.sql`
   añade el mapa de ids de contenido y `0027_streaming_discards.sql`, los descartes. El comando
   de arranque actual del backend también aplica las migraciones pendientes.
3. Desplegar backend y frontend antes de actualizar los clientes.
4. En Chrome, actualizar la extensión o descomprimir el ZIP y cargar la carpeta
   desde `chrome://extensions` con el modo de desarrollador. Conceder acceso a
   los sitios de streaming elegidos, volver a vincular desde ajustes y recargar
   las pestañas de los reproductores.
5. Instalar el APK de Android, vincular desde ajustes y habilitar el acceso a
   notificaciones. Habilitar accesibilidad si se necesita su detección auxiliar.
   El APK generado es de depuración: una instalación firmada con otra clave
   requiere el proceso de actualización con su clave original o una instalación
   independiente. No se ha publicado ni firmado una versión de distribución.

La extensión muestra pendientes y el último error. Android muestra el número de
pendientes y registra las confirmaciones. «Guardado para sincronizar» indica cola
local, no confirmación del servidor. Las colas admiten 1000 eventos; al llenarse se
informa del fallo en lugar de borrar eventos antiguos silenciosamente.

## Validación reproducible

```sh
node --test netflix-extension/*.test.* src/lib/netflix/*.test.mjs
npm --prefix backend test
npm run lint
npm run build
```

La detección se prueba reproductor a reproductor, con película y con episodio, en
dos mitades que comparten las mismas señales:

- `netflix-extension/players.test.js` reconstruye el DOM real de cada reproductor
  (con su estructura de nodos, que es la que rompía la lectura) sobre el DOM mínimo
  de `netflix-extension/fake-dom.js`, y comprueba la señal completa: si es serie o
  película, la serie, el episodio y sus números.
- `src/lib/netflix/playbackSignals.test.mjs` pasa esas señales por el endpoint real
  contra un TMDb simulado que se comporta como el de verdad —su búsqueda libre
  devuelve siempre algo— y comprueba qué se guarda: tipo, id de TMDb, temporada y
  episodio, y qué llega al backend en los pings de progreso.

Ese arnés transpila el endpoint a ESNext. Con el objetivo por omisión (ES5)
TypeScript degrada los spreads de iteradores del endpoint y algunos devuelven
listas vacías: las pruebas pasaban sin ejercitar el camino.

Las pruebas de integración usan PostgreSQL real y requieren una base
**desechable** con las migraciones aplicadas. No usar la base de producción:

```sh
STREAMING_TEST_DATABASE_URL=postgresql://USER:PASS@HOST/TEST_DB \
  node --test backend/src/routes/streamingProgress.integration.test.js \
  backend/src/routes/streamingDetections.integration.test.js
```

Una base desechable en local, con las migraciones aplicadas:

```sh
docker run -d --rm --name tsv-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=tsv_test \
  -p 55432:5432 postgres:16-alpine
U=postgresql://postgres:test@127.0.0.1:55432/tsv_test
(cd backend && NODE_ENV=test DATABASE_URL=$U DATABASE_URL_UNPOOLED=$U node src/db/migrate.js)
```

Android, con JDK 17, Gradle 8.7 y Android SDK instalado:

```sh
cd android-companion
gradle testDebugUnitTest assembleDebug
```

Se comprobaron automáticamente la detección de cada reproductor (película y
episodio), la clasificación película/serie, la resolución a TMDb frente a
resultados señuelo, la persistencia y los reintentos de la extensión, las
respuestas tardías entre episodios, el cierre antes de resolución, las
observaciones sin conexión, las coincidencias ambiguas, las escrituras
concurrentes, la repetición de eventos, el progreso antiguo, los visionados
repetidos, los tokens revocados y las vinculaciones independientes.

Los cambios de la app Android (`SignalBuilder`) llevan sus pruebas JVM en
`SignalBuilderTest`, pero **no se han compilado ni ejecutado**: la máquina donde se
hicieron no tiene JDK, Gradle ni Android SDK. Antes de publicar el APK hay que
ejecutar el comando de arriba.

## Capturas de diagnóstico

Para arreglar una plataforma con datos reales, la extensión guarda lo que lee la
detección en la pestaña (**Capturar diagnóstico**, en su ventana). Cada captura,
con lo que debería detectarse (`expected`), se copia a
`netflix-extension/diagnostics/` y pasa a ser una prueba de
`netflix-extension/diagnostic.test.js`. Detalle en `netflix-extension/README.md`
→ *Diagnóstico*.

## Matriz de comprobación con cuentas reales

Repetir estos casos en cada servicio habilitado en navegador y Android. Estas
pruebas con reproductores reales quedan pendientes; las pruebas automatizadas
no certifican el comportamiento de aplicaciones externas.

| Caso | Resultado esperado |
| --- | --- |
| Película al 30% y al 95% | Progreso primero; un solo visionado al finalizar |
| Autoplay al siguiente episodio | Cada punto pertenece a su episodio |
| Cortar red, avanzar y reconectar | Pendientes enviados con la hora original |
| Cerrar pestaña o app después de guardar | La cola persiste y se recupera |
| Respuesta perdida y reenvío | No duplica el historial |
| Pausar y reanudar sincronización | No envía mientras está pausada |
| Revocar token | Informa de revinculación, sin dar por enviado el progreso |
| Dos dispositivos y cuenta de streaming compartida | Vinculaciones independientes |
| Título o episodio ambiguo | No inventa una coincidencia segura |
| Posición estimada de accesibilidad | No completa automáticamente el visionado |

## Límites y alternativa

Este sistema observa reproducción en dispositivos vinculados. No importa por sí
solo el historial completo de una cuenta ni lo visto en televisores o dispositivos
sin la integración. Las plataformas pueden ocultar o cambiar sus metadatos;
Android puede restringir la ejecución y diferir WorkManager. La recuperación
periódica de Android es de 15 minutos y no garantiza una hora exacta de envío.
Forzar la detención de Android requiere abrir de nuevo la aplicación.

No se puede garantizar compatibilidad universal con todas las plataformas. Para
evaluar importación de cuentas mediante Younify Connect haría falta acceso real
de partner, documentación y claves del proveedor. No se ha añadido una integración
simulada ni se ha contratado un servicio. La implementación propia queda lista
para comparar sus resultados con esa alternativa cuando se disponga de acceso.

Referencias: [ciclo de vida de extensiones](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle),
[trabajo persistente Android](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work).
