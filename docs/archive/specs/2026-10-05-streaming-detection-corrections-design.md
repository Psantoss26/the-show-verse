# Corrección de detecciones de streaming y aprendizaje

Fecha: 2026-10-05 · Estado: implementado

## Objetivo

La extensión del navegador y la app Android notifican el título que detectan,
tanto al navegar por una ficha como al reproducir. Cuando la detección es
incorrecta, el usuario puede marcarla:

- **No había ninguna ficha abierta:** se tomó por un título un carrusel, un banner
  o el inicio de la app.
- **El título detectado es otro:** el usuario elige el correcto y, en series, el
  episodio, con la temporada y el episodio que leyó el reproductor ya
  rellenados. También puede indicar que no sabe cuál era.

Cada corrección arregla lo que esa detección guardó y enseña al resolutor a no
repetir el error.

## Decisiones

| Tema | Decisión |
| --- | --- |
| Qué se corrige | Todas las detecciones notificadas: ficha (`detail`) y reproducción (`playback`). |
| Dónde | Botón «No es correcto» en la notificación de Android y «¿No es correcto?» en el indicador de la extensión. Además, la página **Detecciones recientes** (`/detections`, 7 días), enlazada desde Ajustes → Conexiones. |
| Cómo se corrige | Siempre en la web, con la sesión del usuario: `/detections/[id]`. En Android se abre dentro de la app y en el navegador en una pestaña. |
| Aprendizaje | Memoria por **huella**, con reglas exactas y explicables (sin pesos ni ML). |
| Alcance | La regla personal se aplica al instante a quien corrige. La regla global se activa por consenso de N usuarios distintos (`DETECTION_GLOBAL_MIN_SUPPORTERS`, por defecto 3). Lo personal siempre gana. |

## Huella

`plataforma canónica | normalizeText(texto de identidad)`, donde el texto de
identidad es `showName`, si falta `movieTitle` y, si falta también, `mainTitle`.

- Los números de temporada y episodio no entran: corregir el E1 de una serie vale
  para el E2.
- Los textos genéricos («Capítulo 3», «Piloto»), los nombres de plataforma y los
  de menos de 3 caracteres no se aprenden. La corrección arregla los datos, pero
  no crea reglas.
- La plataforma se canoniza (`prime` → `primevideo`, `hbomax` → `max`…) para que lo
  aprendido en la extensión valga en Android y al revés.

Código: `src/lib/netflix/detectionFingerprint.js`.

## Reglas (`detection_rules`)

| Regla | Efecto en el resolutor (`/api/netflix/extension-sync`) |
| --- | --- |
| `override` | La huella se resuelve a ese título sin buscar en TMDb. Con número de episodio va como resuelto; sin él, a nivel de serie, y el flujo existente intenta fijar el episodio por su nombre. |
| `not_a_title` | Responde 422 `reason: "not_a_title"`: no se notifica ni se guarda nada. Los clientes además descartan esos textos antes de tratar la pantalla como ficha. |
| `reject` | Los resultados de búsqueda con ese título se filtran antes de elegir. |

Precedencia: decisión del usuario, después decisión global (salvo que el usuario
haya vetado ese título) y vetos de ambos (salvo el título que el usuario eligió).
Lógica pura y probada en `backend/src/lib/detectionRules.js`.

Las reglas globales se recalculan en cada corrección a partir de
`detection_corrections`: cuenta la última corrección de cada usuario y un empate
en cabeza no decide nada.

## Datos

- `streaming_detections`: una fila por detección notificada, con la señal
  original, el resultado y el estado (`active`/`corrected`). Se purgan a los 30
  días. Una detección idéntica en menos de 10 minutos reutiliza la fila.
- `detection_corrections`: lo que dijo cada usuario. Se conserva para recalcular
  el consenso y para un futuro ajuste de pesos.
- `watch_progress.detection_id` y `watch_history.detection_id`: qué detección
  escribió cada fila.

Migración aditiva: `backend/drizzle/0018_streaming_detections.sql`.

## Flujo

1. El cliente llama a `extension-sync` con `detectionKind`. El servidor consulta
   las reglas (`POST /v1/streaming/detections/lookup`), resuelve y registra la
   detección (`POST /v1/streaming/detections`). Las dos llamadas son de mejor
   esfuerzo: si fallan, la sincronización funciona como antes.
2. `synced.detectionId` vuelve al cliente, que lo muestra en la notificación o el
   indicador y lo manda en cada ping de progreso.
3. Al corregir (`POST /v1/streaming/detections/:id/correction`), en una sola
   transacción:
   - **Título equivocado con título elegido:** el progreso y los visionados de esa
     detección se mueven al título elegido. Si ya había progreso de ese título,
     queda el punto más reciente.
   - **No había ficha, o título equivocado sin elegir otro:** se borran.
   - Nunca se tocan filas sin ese `detection_id`.
   - Se crean las reglas personales y se recalculan las globales.
4. Los pings que sigan llegando con un `detectionId` corregido se aplican al
   título correcto, o se ignoran (`ignored: "detection_dismissed"`). Así funciona
   aunque el reproductor siga abierto en otro dispositivo.
5. Android olvida la ficha recordada como pista de serie
   (`RecentDetail.forgetAfterCorrection`, llamado desde el puente de la web) y
   refresca su lista de textos que no son títulos.

## Endpoints

| Método y ruta (backend `/v1/streaming`) | Autenticación | Uso |
| --- | --- | --- |
| `POST /detections/lookup` | token de sincronización | reglas de una huella |
| `POST /detections` | token de sincronización | registrar una detección |
| `GET /rules/not-a-title` | token de sincronización | textos que no son títulos, por plataforma |
| `GET /detections?days=7` | sesión | Detecciones recientes |
| `GET /detections/:id` | sesión | una detección |
| `POST /detections/:id/correction` | sesión | corregir |

Proxies de Next:
- `/api/streaming/detections`, `/api/streaming/detections/[id]` y `[id]/correction` (sesión).
- `/api/netflix/detection-rules` (token).

## Fuera de alcance (posible siguiente fase)

Ajuste automático de la fiabilidad de cada fuente de texto por plataforma a
partir de `detection_corrections` (opción B del diseño). Los datos ya se guardan
con la señal completa.
