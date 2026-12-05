---
tags: [area/features, type/referencia]
aliases: [Biblioteca, Biblioteca Plex, Plex library]
---
# Biblioteca de Plex

Panel con lo que el usuario tiene en su servidor de Plex.

## Página

- `/biblioteca` (`src/app/biblioteca/page.jsx` → `BibliotecaClient.jsx`).
- Necesita la cuenta de Plex conectada (ver [[PLEX_INTEGRATION]]).

## Qué ve el usuario

- Películas y series de la biblioteca, con búsqueda, filtros y orden.
- Resolución de cada título (SD, 720p, 1080p, 4K…) con su etiqueta de color, y cuánto
  de la biblioteca hay en cada resolución.
- Valoraciones, duración y fecha en que se añadió cada título (orden por defecto: lo
  último añadido).

En la ficha de un título, si está en la biblioteca, sale Plex entre los sitios donde
verlo, con un filtro por resolución (ver [[ficha]]).

## Datos

- `GET /api/plex/library`: el servidor de la web pide la biblioteca a Plex con el token
  del usuario, que no sale del servidor.

## Relacionado
- [[Features]]
- [[PLEX_INTEGRATION]]
- [[ficha]]
