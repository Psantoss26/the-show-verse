---
tags: [area/features, type/referencia]
aliases: [Ficha, Ficha de título, Details]
---
# Ficha de título, temporada, episodio y persona

La pantalla de detalle de una película o serie, y sus subpantallas.

## Páginas

| Ruta | Qué es |
| --- | --- |
| `/details/[type]/[id]` | Ficha de película (`movie`) o serie (`tv`). |
| `/details/tv/[id]/season/[season]` | Temporada. |
| `/details/tv/[id]/season/[season]/episode/[episode]` | Episodio. |
| `/details/person/[id]` | Persona (reparto o equipo). |

- Los datos de TMDb se piden en el servidor (ISR) y la ficha se pinta con
  `src/components/details/DetailsClient.jsx`. Lo que depende del usuario o es caro de obtener
  se pide después desde el cliente (ver el flujo en [[overview]]).
- Abierta desde otra página, la ficha va como capa encima (`@overlay`) y al volver la
  página de origen sigue tal cual. En el móvil, al tocar una tarjeta aparece al
  instante la portada. Las dos piezas se explican en [[client-runtime]].
- En dashboards, Favoritos, Pendientes o Descubrir, una tarjeta abre antes una ficha
  rápida (`DetailModal`) en un panel lateral; desde ahí se pasa a la ficha completa.

## Qué contiene

- **Cabecera:** portada, fondo, logo, géneros, duración, fecha y botones de acción
  (favorito, pendiente, visto, valorar, añadir a lista, compartir, tráiler).
- **Marcador de puntuaciones:** TMDb, IMDb, Trakt, Letterboxd, FilmAffinity,
  SeriesGraph y la nota de la comunidad.
- **Dónde verlo:** plataformas de JustWatch y, si está en la biblioteca del usuario, Plex
  con su resolución.
- **Secciones:** temporadas (series), reparto, recomendaciones, colección (películas),
  premios, imágenes y vídeos, sentimiento, comentarios y listas de la comunidad. En el
  móvil cada sección se abre en una hoja propia.
- **Banda sonora:** canciones del título con Spotify.

## Temporada y episodio

- Lista de episodios con progreso, nota de cada uno y marcado como visto.
- En el móvil se pasa a la temporada o episodio anterior o siguiente deslizando.
- La vista previa al mantener pulsada una tarjeta se explica en [[vista-previa-movil]].

## Persona

- Biografía, imágenes, filmografía con filtros por papel y departamento, y «me gusta».

## Código

- `src/app/details/**/page.jsx` (rutas), `src/components/details/DetailsClient.jsx` (ficha),
  `src/components/details/` (piezas: marcador, acciones, episodios, premios,
  compartir…), `src/lib/details/` (datos y utilidades).

## Relacionado
- [[Features]]
- [[client-runtime]]
- [[vista-previa-movil]]
- [[comunidad]]
- [[app-router-pages]]
- [[components]]
