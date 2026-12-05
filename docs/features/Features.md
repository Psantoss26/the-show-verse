---
tags: [area/features, type/indice]
aliases: [Funcionalidades, Features MOC]
---
# ✨ Funcionalidades

> Documentación funcional de cada pantalla y área de la app.
> Cada documento explica qué ve el usuario, dónde vive el código y qué endpoints usa.

| Documento | Contenido |
|---|---|
| [[niveles-y-logros]] | Nivel, XP, rangos, rachas y logros del perfil. |
| [[social-y-perfiles]] | Perfiles públicos `/u/[username]`, seguir, sección Social, Miembros, vista neuronal. |
| [[hoy]] | Vista «Actividad» (antes «Hoy») de Social y píldora del navbar: historias, destacada, «Para ti», feed por título/persona/hora y más activos (Siguiendo o Comunidad; Hoy, Ayer, Semana). |
| [[trakt-comparativa-sync]] | Análisis de la sincronización de streaming de Trakt frente a la nuestra, y huecos. |
| [[comunidad]] | Comentarios y reseñas, sentimiento, listas de la comunidad, «me gusta», «Tus amigos». |
| [[recap-anual]] | «Tu año en The Show Verse» (`/recap`). |
| [[detecciones-streaming]] | Detecciones de la extensión y la app Android, corrección y aprendizaje. |
| [[paginas-de-usuario]] | Continuar viendo, Completadas, exportación, importaciones y fichas en overlay. |
| [[planes-y-suscripciones]] | Planes Gratis, Sin anuncios y Pro: `/planes`, Ajustes → Suscripción, bloqueos Pro, anuncios y Stripe. |
| [[vista-previa-movil]] | Vista previa al mantener pulsada una tarjeta en el móvil: portada con logo, botones y puntuaciones. |
| [[asistente]] | Asistente «Qué ver con IA» (`/assistant`): qué entiende del mensaje (géneros, ánimo, duración, nota, plataformas, cines, época, «parecida a», pendientes) y cómo elige los títulos. |

Pantallas principales:

| Documento | Contenido |
|---|---|
| [[descubrir]] | `/discover`: explorador con filtros (plataformas, géneros, notas, fechas, vistas). |
| [[busqueda]] | Buscador del navbar: orden por coincidencia y popularidad, historial. |
| [[ficha]] | Ficha de película, serie, temporada, episodio y persona. |
| [[calendario]] | `/calendar`: estrenos y episodios por día, mes o año; qué series salen. |
| [[listas]] | `/lists`: listas personales, de Trakt y colecciones; detalle de cada lista. |
| [[biblioteca]] | `/biblioteca`: la biblioteca de Plex del usuario y sus resoluciones. |
| [[estadisticas]] | Pestaña Estadísticas del perfil (Pro): gráficas de lo visto. |

Otras funcionalidades ya documentadas fuera de esta carpeta:

- Notificaciones push y en la app: [[push-notifications]].
- Sincronización de streaming: [[streaming-sync]] y [[Companion-Apps]].
- Dashboards y recomendaciones: [[dashboards-implementation]] y [[dashboard-recommendations-v3]].
- Piezas transversales del cliente (modo sin conexión, capa al tocar, pantallas vivas, WebView): [[client-runtime]].

## Relacionado
- [[Home]]
- [[app-router-pages]]
- [[backend_api_reference]]
