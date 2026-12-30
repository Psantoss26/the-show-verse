---
tags: [area/integracion, type/indice, area/sync]
aliases: [Companion Apps, Apps de sincronización, Sync]
---
# 📱 Companion-Apps — Sincronización de streaming

> Clientes que capturan tu actividad de reproducción y la envían a The Show Verse
> para el **Universal Streaming Sync**: una extensión de navegador y una app Android.

## Clientes
| Cliente | Qué hace | Doc |
|---|---|---|
| Extensión de navegador | Captura reproducción en Netflix/plataformas web y la sincroniza. | [[netflix-extension/README\|Extensión de navegador]] |
| Apps de Android | Dos variantes del mismo proyecto: la **app completa** (`com.theshowverse.app`, la web en WebView más la sincronización) y **The Show Verse Sync** (`com.theshowverse.sync`, solo sincronización). Sincronizan desde las apps nativas (Netflix, Disney+, Prime, Max, Crunchyroll, Movistar+…), reciben notificaciones push (FCM) y tienen su propio registro de detecciones. La completa añade ocho widgets para la pantalla de inicio. Sus pantallas nativas siguen el idioma elegido en la web. | [[android-companion/README\|App companion de Android]] |

## Diseño e implementación
- [[detecciones-streaming|Detecciones y su corrección]]
- [[streaming-sync|Fiabilidad del sync]]
- [[android-play-store|Publicar en Google Play]]
- [[2026-07-03-universal-streaming-sync-design|Diseño del Universal Streaming Sync]]
- [[2026-07-03-universal-streaming-sync|Plan de implementación del sync]]

## Relacionado
- [[Home]]
- [[Backend]] — recibe y almacena la actividad sincronizada.
- [[Frontend-Lib]] — lógica de streaming en `src/lib/streaming` y `src/lib/netflix`.
