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
  Responden desde que se ven: un toque dado mientras se lee su estado inicial se guarda y
  se ejecuta al quedar listo (`usePendingTap`), y el que cae bajo la fila durante su subida
  de entrada en el móvil va al botón que le toca (`forwardRisingTap`).
- **Marcador de puntuaciones:** TMDb, IMDb, Trakt, Letterboxd, FilmAffinity,
  SeriesGraph y la nota de la comunidad.
- **Dónde verlo:** plataformas de JustWatch y, si está en la biblioteca del usuario, Plex
  con su resolución.
- **Secciones:** temporadas (series), reparto, recomendaciones, colección (películas),
  premios, imágenes y vídeos, sentimiento, comentarios y listas de la comunidad. En el
  móvil cada sección se abre en una hoja propia.
- **Banda sonora:** canciones del título con Spotify.

## Idioma

Con el inglés elegido en [[ajustes-y-cuenta]], la ficha sale en inglés: textos, datos de TMDb, fechas, cifras, premios y portadas. Si falta la sinopsis en un idioma se usa la del otro.

- **Textos (toda la web):** `useLanguage()` da `t`, y la clave es el propio texto en español: `t("Añadir a favoritos")`. Fuera de un componente (ayudantes, avisos, textos de módulo) se usa `tr()` de `activeLanguage.js`; el componente que lo pinte tiene que llamar a `useLanguage()`. El inglés está en `en.js`, `enApp.js` y `enSettings.js` (`src/lib/language/`); si falta una entrada se ve el español.
- **Tests que lo vigilan:** `enCoverage` (texto sin inglés), `memoLanguage` (`useMemo` con textos que no depende del idioma), `translatorDeclared` (`t` sin declarar) y `episodeCodes` (códigos «T1 · E3» escritos a mano, que en inglés son «S1 · E3»).
- **Lo que pinta el servidor va en `en.js`:** la ficha de un título o de una persona sale ya en inglés del servidor, que solo carga ese archivo. Un texto suyo en `enApp.js` se vería primero en español y daría un aviso de hidratación.
- **Personas:** las rutas y ayudantes devuelven datos (`character`, `job`), nunca el texto montado: `creditRole()` (`src/lib/actor/creditRole.js`) redacta «como X» y traduce el trabajo al pintar. La biografía y los nombres de Wikidata se eligen en `src/lib/actor/personTexts.js`.
- **Plurales:** `plural(n, t("premio"), t("premios"))` recibe las palabras ya traducidas; `enCoverage` lo comprueba.
- **Fechas:** `toLocaleDateString(tmdb, …)`, con el `tmdb` de `useLanguage()` (o `activeLocale()` fuera de un componente). Sin idioma o con `undefined` salen en el del navegador; `enCoverage` lo comprueba.
- **Cachés:** las claves con contenido traducido llevan el idioma (`languageCacheKey`); sin idioma elegido no cambian.
- **Sigue en español o en su idioma original:** los correos, las reseñas y comentarios, los títulos de los tráileres, y la vista previa que otras apps muestran de un enlace compartido (`/s/*`).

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
