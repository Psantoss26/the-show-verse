# Notificaciones: dentro de la app y en el dispositivo

Los avisos (progreso sincronizado, vistos, temporadas y series completadas, recordatorios de
puntuar y reseñar, seguidores nuevos) salen de la misma fuente que la campana del navbar:
`getUserNotifications` en `backend/src/lib/notifications.js`. Hay dos formas de
enseñarlos:

| Situación | Dónde se ve | Cómo llega |
|---|---|---|
| App abierta y a la vista | Ventana emergente dentro de la app (`InAppNotifications`) | Push (instantáneo) o, sin push, sondeo de la campana cada minuto |
| App cerrada o en segundo plano | Notificación del sistema | Web Push (navegador, PWA, escritorio) o FCM (app de Android) |

Además, **cualquier acción hecha en la web** (favoritas, pendientes, notas,
vistos, listas, reseñas, seguir, ajustes, conexiones…) muestra su ventana
emergente al terminar bien. `installActionFeedback`
(`src/lib/notifications/actionFeedbackClient.js`) envuelve `fetch` y las reglas
de `src/lib/notifications/actionFeedback.js` traducen cada petición de escritura
a `/api/*` en un aviso. Una ruta nueva que modifique algo solo necesita su regla
allí. Otras partes de la web pueden avisar con `showToast(...)`.

Todas las ventanas emergentes usan el mismo diseño liquid glass
(`LIQUID_GLASS_PANEL`), con los colores de cada sección.

**Móvil (< 768 px):** con dos o más avisos a la vez se apilan: el más reciente
va delante y hasta dos más asoman detrás (escalados y desplazados). Deslizar el
de delante hacia arriba lo manda al fondo y deja ver el siguiente; hacia abajo
vuelve el último que se pasó. Solo corre el temporizador del que está delante.
Al quitar el de delante, deja de ocupar sitio mientras sale (`useIsPresent`),
para que el siguiente pase delante en su posición y no debajo del que se va.
Desde 768 px siguen en columna.

**Gestos (dedo o ratón, todos los tamaños):** deslizar un aviso a un lado lo
descarta y sale por ese lado. El gesto vertical solo cambia de aviso cuando
están apilados. Qué hace cada gesto lo decide `toastSwipeAction` y el orden de
la pila `orderToastStack`, los dos en `src/lib/notifications/toastStack.js`.

**Campana abierta:** al abrir el desplegable de alertas (`AlertsMenu`) se
quitan las emergentes, y mientras siga abierto no entra ninguna nueva: lo que
llegue ya se ve en el desplegable y no reaparece al cerrarlo. La campana lo
avisa con el evento de ventana `tsv:alerts-menu` (`ALERTS_MENU_EVENT`,
`detail.open`).

**Atrás con la campana abierta:** en pantallas táctiles (gesto de atrás de
Android, botón atrás de la APK) cierra solo el desplegable y la página no
cambia. En la app, el panel acompaña al dedo durante el gesto, como los modales
de la ficha (`useModalGuard` con `closeOnBack`, ver
[lib-hooks](../frontend/lib/lib-hooks.md)).

## Flujo

1. Un cambio que puede generar una alerta termina bien:
   - visto manual: `POST /v1/history/*`;
   - progreso con sesión: `POST /v1/progress`;
   - sincronización con token del dispositivo: `/v1/auth/netflix/{sync,progress,sync/batch}`
     (marcan `req.pushUserId`);
   - seguir a alguien: `POST /v1/users/:username/follow` marca `req.pushUserId`
     del SEGUIDO, que recibe «Ha empezado a seguirte» (`new_follower`: va solo,
     sin agrupar con títulos, lleva a `/u/<username>` y usa el avatar como
     imagen salvo que sea `data:`, que no cabe en el mensaje);
   - listas colaborativas: `POST /v1/lists/:id/collaborators` avisa a la persona
     invitada (`list_invite`) y `.../accept`, al dueño (`list_accepted`). Van
     solas y llevan a `/lists/<id>`.
2. `plugins/pushDispatch.js` (hook `onResponse`) programa un despacho para ese
   usuario. Las llamadas seguidas (una temporada marcada, un lote) se agrupan en
   un solo despacho a los 4 s.
3. `lib/push.js` recalcula las alertas y `lib/pushMessages.js` elige las de los
   últimos 15 minutos que no se hayan enviado (`push_deliveries`). Las del
   mismo título van en una sola notificación: *"Has terminado S01E03. Puntúa
   el episodio S01E03"*.

   Terminar una temporada (todos sus episodios emitidos vistos por primera
   vez) da la novedad `season_completed` y, si aún no la has puntuado, el
   recordatorio de la temporada: *"Has completado la temporada 2. Puntúa la
   temporada 2"*, que lleva a la ficha de la temporada. Marcar varias
   temporadas de golpe avisa solo de la última del lote, y la temporada que
   cierra la serie no se avisa aparte: la cubre *"Has completado la serie"*
   (`seasonCompletionEvents` en `lib/notificationsCore.js`).

   Para saber qué temporadas tiene la serie se usa su ficha de TMDb con
   menos de 12 horas (`getMediaMetadataMap(..., { maxAgeMs })`): con una
   copia vieja de antes de anunciarse la temporada 2, terminar la 1 pasaba
   por terminar la serie. Una temporada anunciada sin episodios todavía
   también cuenta como pendiente.
4. Se envía a cada dispositivo de `push_subscriptions`. Los destinos que el
   servicio da por muertos (404/410, `UNREGISTERED`) se borran.
5. En el dispositivo:
   - **Navegador:** `public/sw.js`. Si hay una pestaña a la vista, le pasa el
     mensaje (`TSV_PUSH`) y no pinta nada; si no, `showNotification`. Al tocar
     la notificación se enfoca la app y navega con el router (`TSV_NAVIGATE`).
   - **Android:** `PushMessagingService`. Los mensajes son solo de datos, así
     que siempre los recibe el nativo: con la app delante lanza el evento
     `tsv:push` en la web; si no, pinta la notificación con la portada.

El usuario activa las notificaciones del dispositivo en **Ajustes → Preferencias →
Notificaciones en este dispositivo**, donde también puede enviar una prueba. Las
ventanas emergentes dentro de la app funcionan sin activar nada.

## Puesta en marcha

### Web Push (navegador, PWA, escritorio)

```sh
cd backend
npx web-push generate-vapid-keys
```

Variables del backend (`deploy/nas/backend.env` en producción, `backend/.env` en local):

```env
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:admin@theshowverse.com
```

La clave pública llega al navegador por `GET /api/push/config`; no hace falta
ninguna variable `NEXT_PUBLIC_*`. **No cambies las claves una vez en
producción**: las suscripciones existentes dejarían de funcionar y cada
dispositivo tendría que volver a activarlas.

El service worker solo se registra en producción (`PwaManager`), así que en
`npm run dev` el interruptor avisa de que no hay service worker.

### Firebase Cloud Messaging (app de Android)

1. En la [consola de Firebase](https://console.firebase.google.com/), crea un
   proyecto (o usa uno existente) y añade una app **Android** con el paquete
   `com.theshowverse.app`.
2. Descarga `google-services.json` y guárdalo en
   `android-companion/app/google-services.json`. Sin ese fichero la app compila
   igual, pero sin push (`BuildConfig.PUSH_CONFIGURED = false`) y la web no
   ofrece la opción.
3. En **Configuración del proyecto → Cuentas de servicio**, genera una clave
   privada nueva (JSON). Ponla en el backend, en una línea o en base64:

   ```env
   FCM_SERVICE_ACCOUNT_JSON=eyJ0eXBlIjoic2VydmljZV9hY2NvdW50Ii...
   ```

   Esta clave **sí es secreta**: solo en `deploy/nas/backend.env` del NAS, nunca en git.
4. Compila y publica una versión nueva de la app.

## Comprobar

- `GET /v1/push/config` → `{ webPushPublicKey, web: true, fcm: true }` cuando
  todo está configurado.
- Ajustes → *Enviar prueba* manda una notificación a todos los dispositivos de
  la cuenta.
- Tests: `backend/src/lib/pushMessages.test.js`,
  `backend/src/plugins/pushDispatch.test.js`,
  `src/lib/notifications/alerts.test.mjs`.
