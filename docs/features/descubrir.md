---
tags: [area/features, type/referencia]
aliases: [Descubrir, Discover]
---
# Descubrir

Explorador de películas y series con filtros avanzados, sobre el catálogo de TMDb.

## Página

- `/discover` (`src/app/discover/page.jsx` → `src/components/discover/DiscoverClient.jsx`).
- Al pulsar una tarjeta se abre la ficha rápida (`DetailModal`) como panel lateral
  desde la derecha, igual que en Favoritos (`DetailModalProvider placement="right"`).

## Filtros

- **Contenido:** películas o series.
- **Orden:** popularidad, nota, fecha y otros preajustes (`sortPreset`).
- **Plataformas** y **tipo de acceso** (suscripción, alquiler, compra…), géneros,
  calificación por edades, idioma original, palabras clave.
- **Rangos:** fechas de estreno, nota de TMDb, nota de IMDb, votos mínimos y duración.
- **Vistas / Por ver:** con sesión iniciada, oculta o deja solo lo que el usuario ya ha
  visto (`seenMode`: `all`, `seen`, `unseen`).

Los filtros se guardan en `localStorage` y se restauran al volver. Hasta que no se
restauran (y, si hace falta, se cargan los vistos del usuario) no se pide la primera
página, para no pintar resultados que enseguida cambian.

## Datos

- Resultados: `discover/movie` y `discover/tv` de TMDb, página a página según se
  desplaza (TMDb no da más de 500 páginas).
- Vistos del usuario: los del backend, para el filtro *Vistas / Por ver*.

## Relacionado
- [[Features]]
- [[busqueda]]
- [[ficha]]
- [[paginas-de-usuario]]
- [[app-router-pages]]
