---
tags: [area/features, type/referencia]
aliases: [Búsqueda, Buscador, Search]
---
# Búsqueda

Buscador de películas, series y personas en la barra de navegación. No tiene página
propia: no existe la ruta `/search`.

## Qué ve el usuario

- Un campo en el navbar que busca mientras se escribe y despliega los resultados
  debajo.
- «Más resultados» carga la siguiente tanda; los resultados llegan de 8 en 8.
- Historial de búsquedas recientes (hasta 25), guardado en el navegador.
- La barra y los resultados salen en el idioma elegido en [[ajustes-y-cuenta]]. Un título
  se encuentra por su nombre en español o en inglés («el padrino» da «The Godfather» con
  la web en inglés).
- Al elegir un resultado se abre su ficha (ver [[ficha]]).

### Animación en el móvil

La barra se abre como overlay: el velo anima su desenfoque y color (nunca `opacity`: la WebView de
la app de Android apaga el `backdrop-filter` mientras dura un fundido), la barra baja con
transform y el desplegable de resultados se revela con `clip-path`. El teclado se abre al
terminar la entrada y se suelta al empezar la salida. Los valores viven en
`src/lib/ui/mobileSearchMotion.js` (con test).

## Cómo ordena

1. TMDb devuelve la primera página de `/search/movie`, `/search/tv` y `/search/person`,
   en español y en inglés. De un resultado repetido queda el del idioma elegido, que se
   pide el primero (`searchLanguages`).
2. Cada resultado se puntúa por cómo coincide con el texto (exacto, empieza por,
   contiene, con tolerancia a errores) más lo conocido que es: votos y popularidad en
   escala logarítmica. Así un título conocido que empieza por la consulta gana a uno
   desconocido que coincide exacto.
3. Las personas cuentan con los votos del título más votado por el que se las conoce.
4. Se quitan los resultados vacíos (sin imagen y casi sin votos), salvo que no quede
   ningún otro.

## Añadir título en Continuar viendo

El modal «Añadir título» de `/continue-watching` usa el mismo motor con el filtro
general y muestra solo las películas y series, en el mismo orden. «Más resultados» pide
las páginas siguientes. Ver [[paginas-de-usuario-seguimiento]].

## Código

- `src/components/navigation/Navbar.jsx`: campo, desplegable, filtros y usuarios.
- `src/lib/ui/mobileSearchMotion.js`: movimiento del overlay móvil.
- `src/lib/search/tmdbSearch.js`: motor común (peticiones a TMDb, orden, erratas y páginas
  siguientes).
- `src/lib/search/`: `ranking.js` (peso de lo conocido), `fuzzy.js` (coincidencia
  aproximada), `history.js` (historial en `localStorage`), `titleMatching.js` y
  `titleNames.js` (nombres alternativos y en otros idiomas).

## Relacionado
- [[Features]]
- [[descubrir]]
- [[ficha]]
- [[Frontend-Lib]]
