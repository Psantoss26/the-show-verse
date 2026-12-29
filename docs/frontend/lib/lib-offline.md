---
tags: [area/frontend, type/referencia, capa/lib]
---
# Consulta sin conexión

La PWA conserva una copia de consulta del usuario en el navegador. Detecta también la caída del NAS aunque el dispositivo siga conectado a Internet. Las acciones que modifican datos se bloquean; no se guardan ni se reenvían cambios pendientes al recuperar conexión.

## Preparación

El service worker se activa en producción (`npm run build` y `npm start`), en HTTPS o localhost. En `npm run dev` se desactiva para evitar servir código antiguo durante el desarrollo.

Tras iniciar sesión, `OfflineManager` prepara en segundo plano las páginas personales, las secciones paginadas del perfil, las listas y los estados de los títulos. Las páginas de detalles se guardan en cuanto se muestran sus datos; `useOfflineTitle` encarga al service worker las consultas complementarias y temporadas. El trabajo continúa aunque se cierre la ficha o se cambie de página. Cada ficha preparada deja una marca estable en `showverse-offline-meta-v1` (`/__offline/title/<tipo>/<id>`, con la cuenta), que no depende del build: `OFFLINE_ROUTES` devuelve, además de las páginas guardadas, la ficha de todos los títulos marcados por la cuenta, así cada preparación vuelve a guardar en el build nuevo todo título visitado, aunque su copia se hubiera perdido.

Con datos móviles o ahorro de datos (Android), esa preparación automática espera al wifi y se corta si se pierde a mitad; la de Ajustes funciona con cualquier red. Las copias de la página y de la ficha abiertas se hacen igual, cuando han llegado las imágenes en pantalla. Ver [[client-runtime]].

Tras un despliegue conviven las cachés de páginas de dos builds. Cada página que se guarda en el nuevo retira su copia del anterior, y un build que se queda sin páginas se borra con su JavaScript. `PRUNE_BUILDS` (al terminar una preparación sin fallos) quita de los builds anteriores solo las páginas que ya tienen copia en el actual y conserva el resto con su JavaScript: si el worker cambia a mitad de la preparación, parte de las páginas pueden haberse guardado con el worker anterior. Un worker nunca poda un build posterior al suyo. Ajustes del perfil muestra el resultado de la preparación y permite repetirla. Conviene esperar a que termine antes de apagar el servidor.

La copia representa la última información descargada en ese navegador. No puede proporcionar títulos nunca visitados, actualizaciones posteriores a la desconexión ni contenido de servicios externos que no se haya descargado. Vídeos, reproducción y servicios externos requieren su propia disponibilidad. El navegador puede borrar datos por falta de espacio o por una limpieza del usuario; se solicita almacenamiento persistente y se informa de errores de cuota o preparación incompleta.

## Componentes

| Archivo | Responsabilidad |
| --- | --- |
| `public/sw.js` | Documentos, recursos y lecturas API; copias privadas por cuenta, paginación local y bloqueo de escrituras. |
| `src/lib/offline/prepare.js` | Preparación completa de colecciones, estados de tarjetas y documentos personales. |
| `src/lib/offline/useOfflineTitle.js` | Preparación de los detalles visitados y sus consultas asociadas. |
| `src/components/pwa/OfflineManager.jsx` | Preparación, navegación entre documentos guardados y bloqueo de controles de edición. |
| `src/context/ServerStatusContext.jsx` | Sondeo de salud del frontend y backend; recuperación automática. |
| `src/lib/offline/syncQueue.js` | Compatibilidad con consumidores antiguos; descarta la cola antigua y exige conexión para modificar datos. |

El modo solo lectura (aviso «Sin conexión · solo lectura») solo se activa con el servidor confirmado como caído. Lo decide la página con `checkConnection` (`src/lib/offline/connectionCheck.js`, usado por `ServerStatusContext`): una sonda de `/api/health` fallida se repite a los 3 s y a los 6 s, y solo si fallan las tres se pasa a solo lectura. Con service worker cada sonda son dos (`HEALTH_CONFIRM_MS` en `public/sw.js`). Con la página oculta no se sondea ni se cambia el estado, y una sonda que empezó antes de un paso por segundo plano (`visibilitychange`/`freeze`) no cuenta: al volver, la petición que estaba en vuelo falla aunque haya conexión. El aviso `OFFLINE_CONNECTION` con `online: false` que manda el service worker es solo una pista que lanza la comprobación de la página; `online: true` se aplica directamente. El evento `offline` del navegador tampoco activa el modo por sí solo, y el estado guardado del service worker al recargar (`OFFLINE_STATUS`) solo se aplica si el dispositivo está sin red. Con el dispositivo sin red no se espera. Ya en solo lectura se comprueba cada 15 s y el aviso desaparece solo al volver el servidor.

Las respuestas de red válidas actualizan las copias. Ante errores de conexión, 408, 429 o 5xx se recupera la copia disponible; un 401/403 no se sustituye por una respuesta autenticada antigua. Las sesiones y los enlaces de autenticación no se almacenan como respuestas reutilizables. El cierre o cambio de cuenta elimina las copias privadas. Las respuestas Next Flight no se reproducen fuera de su contexto: la navegación offline utiliza documentos completos y los recursos correspondientes a su versión.

Favoritos, watchlist, valoraciones y vistos conservan su estado visual mientras sus acciones quedan deshabilitadas. La navegación, las pestañas y los filtros locales siguen disponibles. Antes de abrir enlaces, fichas o navegar mediante botones sin conexión se comprueba que exista un documento guardado para la cuenta. Si no existe, se mantiene la vista actual sin cambiar la URL ni mostrar avisos. Las navegaciones directas no interceptadas reciben HTTP 204, que conserva el documento actual en el navegador; no se sirve una pantalla alternativa. La excepción es el arranque en frío (ninguna ventana de la app abierta, como al abrir la app de Android sin servidor): ahí un 204 dejaría la pantalla en blanco o el panel de error, así que el service worker redirige (302) a la primera ruta guardada de `FALLBACK_ROUTES` (portada, Favoritos…). Solo si no hay ninguna copia responde con error de red. El worker recuerda qué ventanas sirvió desde la copia y `OFFLINE_STATUS` lo devuelve como `servedOffline`; con eso `OfflineManager` pone el aviso de solo lectura al momento, sin esperar a la comprobación completa. En la app de Android (sabor full), si la carga del marco principal falla en una página que no es la portada, se intenta una vez la portada antes de mostrar el panel de «servidor no disponible». Una pestaña nueva sin ninguna página guardada no puede mostrar contenido que nunca se descargó.

## Verificación

Ejecutar `node --test src/lib/offline/*.test.mjs`, `npm run lint` y `npm run build`.

Para comprobar el comportamiento real:

1. Arrancar una compilación de producción local con el backend disponible e iniciar sesión.
2. Esperar la preparación en Ajustes y visitar un detalle de película y otro de serie.
3. Detener únicamente el servidor web de prueba, manteniendo Internet disponible.
4. Cerrar y abrir el navegador con el mismo perfil. Abrir directamente los detalles guardados, el perfil y sus secciones, historial, favoritos, watchlist y listas.
5. Verificar datos y estados visuales, paginación y bloqueo de modificaciones.
6. Arrancar de nuevo el servidor y comprobar que desaparece el aviso de solo lectura y no se reenvían operaciones.

Las pruebas automatizadas cubren errores de origen y de integraciones, cuentas y respuestas en vuelo, documentos exactos, estados solicitados en lotes distintos, paginación de colecciones e historial, respuestas inválidas y bloqueo de mutaciones.
