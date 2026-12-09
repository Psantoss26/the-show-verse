---
tags: [area/features, type/referencia]
aliases: [Listas, Lists, Colecciones]
---
# Listas

Listas del usuario, listas de Trakt y colecciones de películas.

## Página `/lists`

Tres pestañas (la elegida se guarda en la cookie `showverse_lists_source`, para que el
servidor la pinte ya):

- **Personales:** listas propias, guardadas en el backend.
- **Trakt:** las listas de la cuenta de Trakt conectada (pestaña por defecto).
- **Colecciones:** sagas de películas de TMDb.

Cada lista se ve como tarjeta con mosaico de portadas o en filas.

## Detalle de una lista

| Ruta | Qué es |
| --- | --- |
| `/lists/[listId]` | Lista personal o de Trakt. |
| `/lists/collection/[collectionId]` | Colección de TMDb. |
| `/lists/community/[id]` | Lista pública de otro usuario. |

- Cabecera con portada, descripción y progreso (cuántos títulos ha visto el usuario).
- Ordenar, filtrar y cambiar de vista.
- En el móvil, el marcador de la cabecera (media TMDb, media IMDb y estadísticas) reserva el hueco de
  cada nota mientras se calcula, para que no crezca ni mueva el contenido al llegar. La lógica está
  en `reserveRatingSlot` (`src/lib/lists/ratingSummary.js`) y el hook `useListImdbRatings` indica
  con `pending` si faltan notas por resolver.
- Desde la ficha de un título se añade a cualquier lista con «Añadir a lista».
- «Añadir títulos» (listas propias): busca o recorre un catálogo y añade con el botón «+» de cada
  portada. Esas tarjetas no tienen efecto al pasar el ratón, para que no tapen el botón. Si el
  título ya está en la lista, el botón se ve en verde con una ✓.

Las listas públicas, los «me gusta» y «Tus amigos» se explican en [[comunidad]].

## Código

- `src/app/lists/` (páginas), `src/components/lists/` (cabecera y piezas del detalle),
  `src/lib/lists/` (preferencias y datos).
- Rutas `/api/lists/**` hacia el backend y hacia Trakt.

## Relacionado
- [[Features]]
- [[comunidad]]
- [[ficha]]
- [[app-router-pages]]
