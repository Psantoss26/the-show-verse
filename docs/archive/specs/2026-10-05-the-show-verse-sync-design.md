# The Show Verse Sync: app de sincronización independiente

Fecha: 2026-10-05

## Objetivo

Poder usar **la PWA The Show Verse junto a una APK ligera, The Show Verse Sync**,
sin instalar la APK completa. El registro de detección de fichas vive en Sync y
no en The Show Verse:

- la lista de detecciones del móvil, con su corrección;
- el registro de eventos nativo.

## Decisiones

| Pregunta | Decisión |
|---|---|
| Qué es «el registro» | Los dos: la lista de detecciones (con corrección) y el registro de eventos. |
| Detecciones de la extensión del navegador | Se quedan en la web (`/detections`). Las del móvil se ven y se corrigen solo en la app. |
| Papel de la APK completa | Lo conserva todo y se aparta si Sync está instalada: deja de detectar y su panel remite a Sync. |
| Paquete de Sync | `com.theshowverse.sync`, el de la antigua APK sideload. versionCode 20 > 13, así que la sustituye si la firma coincide. |
| Cómo salen las dos apps | Sabores de Gradle (`full` / `sync`) en `android-companion`, con el código común en `src/main`. |
| Lista y corrección en Sync | Pantallas nativas que se autentican con el token de vinculación. Sin WebView ni sesión web. |

## Arquitectura

### Backend

- `streaming_detections.origin`: `'android' | 'browser' | null` (migración
  0019). Se rellena al registrar la detección, a partir del `providerUid` del
  token: `mobile:` es Android y `browser:` es la extensión
  (`lib/detectionOrigin.js`). Las filas antiguas quedan en null y siguen
  saliendo en la web.
- Sesión web: `GET /streaming/detections` excluye las de `android`.
- Token del móvil (rutas nuevas `/streaming/device/*`):
  - `GET /device/detections`
  - `GET /device/detections/:id`
  - `POST /device/detections/:id/correction`
  - `GET /device/titles?q=`: búsqueda en TMDb normalizada por
    `lib/titleSearch.js`.

  Un token de la extensión recibe 403.
- La corrección es una sola función (`correctDetection`) para la web y el
  móvil.

### Next

- Proxies `/api/streaming/device/*` que reenvían el `Authorization: Bearer`.
- El middleware los exime del gate de acceso privado, como las demás rutas con
  token. De paso se exime `/api/netflix/detection-rules`, que también usa la
  app.
- Ajustes, en el navegador o la PWA: «Vincular app Android» abre Sync con un
  `intent://` dirigido a `com.theshowverse.sync`
  (`lib/android/syncPairLink.js`). Así no contesta la completa si también está
  instalada.
- La página `/detections` pasa a ser «Detecciones del navegador».
- Dentro de la completa:
  - con Sync instalada (`syncStatus().delegatedToSyncApp`), el panel explica la
    cesión y ofrece «Abrir Sync» y «Vincular Sync» (puente `pairSyncApp`);
  - si no, añade «Detecciones de este móvil» (puente `openDetections`).

### Android

- `src/main` (las dos apps):
  - servicios de detección, aviso de acceso rápido, panel `MainActivity`,
    `PairingActivity`;
  - `DeteccionesActivity` y `CorreccionActivity`, con `DeteccionesApi` y
    `DeteccionesJson`;
  - `Portadas`, `Delegacion`.
- `src/full`: WebView, puente JS, login con Google, push, ajustes de servidor,
  diagnóstico de rendimiento.
- `src/sync`: `MainActivity` como lanzador y los textos propios (nombre, ayuda
  para vincular).
- `AppVariante`, una por sabor, decide dónde se abre la ficha:
  - completa: en su WebView;
  - Sync: un `ACTION_VIEW` del enlace, que recoge la PWA si está instalada o,
    si no, el navegador.
- «No es correcto» en el aviso abre `CorreccionActivity` en las dos apps.
- `Delegacion.cedida()` solo puede ser cierta en la completa, y solo con Sync
  instalada. La consultan en cada vuelta `MediaListenerService.pollOnce`,
  `AccessibilityStreamingService` y `QuickAccessNotifier`, con una caché de
  10 s. Para poder ver si Sync está instalada, la completa declara
  `<queries><package>` en su manifiesto.
- Firebase (push) es solo de la completa. Con `google-services.json`, la tarea
  de Google Services de Sync se desactiva.

## Fallos y bordes

- Sync sin vincular: el panel explica cómo hacerlo y abre los Ajustes de la
  web. El registro muestra el mismo aviso.
- Token caducado o revocado (401): el registro pide volver a vincular.
- Al instalar o quitar Sync, el cambio surte efecto en ≤10 s, sin reiniciar
  servicios.
- Un `providerUid` sin prefijo (emparejamientos muy antiguos o pruebas) da una
  detección sin origen. Esa detección sale en la web, y el token sí puede usar
  las rutas del móvil.

## Pruebas

- Backend:
  - `detectionOrigin.test.js` y `titleSearch.test.js`;
  - `streamingDetections.integration.test.js`: 2 casos nuevos sobre el origen,
    las rutas del móvil y el 403 de la extensión.
- Web: `syncPairLink.test.mjs`.
- Android: `DeteccionesJsonTest`, `DetailsUrlTest` (`isDetectionId`) y la
  suite de las dos variantes (`testFullDebugUnitTest`,
  `testSyncDebugUnitTest`).
