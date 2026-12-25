---
tags: [area/frontend, type/referencia, capa/lib]
---
# lib/utils (+ ficheros sueltos de `src/lib`)

> Utilidades generales de bajo tamaño que no encajan en ningún otro módulo: traducción de tipo de media, overrides de carátulas, i18n de la UI y título de página.

## Responsabilidad

Incluye la carpeta `src/lib/utils/` (un único fichero) y los tres ficheros sueltos en la raíz de `src/lib`: `artworkApi.js`, `i18n.js` y `pageTitle.js`. Son utilidades pequeñas, independientes entre sí, agrupadas aquí por no justificar cada una su propio módulo/nota.

## Ficheros principales

| Fichero | Qué hace |
|---|---|
| `utils/translate.js` | `translateMediaType(type)`: `'movie'`→`'Película'`, `'tv'`→`'Serie'`, resto→`'Otro'`. **Sin importadores** en el código actual (código muerto). |
| `artworkApi.js` | Portadas, fondos y logos elegidos. `saveArtworkOverride({type, id, kind, filePath})` y `saveArtworkOverrides` guardan la selección en las preferencias de la cuenta (`uiSettings.artworkOverrides`, `/api/user/preferences`); `fetchArtworkOverride(s)` la lee, y `fetchCommunityArtwork`/`resolveCardArtwork` traen las más votadas por la comunidad. Las imágenes con texto se guardan y se leen por idioma de portadas (`language/artworkLanguage.js`); al cambiar de idioma sin recargar, la memoria de las más votadas se vacía. Lo importan la ficha, los dashboards, las listas, el perfil y `AuthContext`. |
| `i18n.js` | `useTranslation()`: hook que devuelve `{t, lang}` con el idioma elegido (o el fijado con `{ lang }`). `t(key, defaultText)` busca la clave en los diccionarios de `i18nKeys.js` y cae al texto por defecto si no la encuentra. Lo usan la barra superior, el historial, favoritos, pendientes, la biblioteca y ajustes. Los textos nuevos no van aquí: usan `useLanguage()` (ver *Idioma* en [[ficha]]). |
| `pageTitle.js` | `SITE_TITLE_SHORT = "TSV"`, `TITLE_SEPARATOR = "•"`, `formatPageTitle(title)` → `"{title} • TSV"` (o solo `"TSV"` si no hay título). Usado por la plantilla de `metadata.title` de `layout.jsx` y por `usePageTitle` (`lib/hooks/usePageTitle.js`). |

## Cómo se usa

Cada fichero se importa de forma puntual donde hace falta esa utilidad concreta: `artworkApi.js` donde se elige o se pinta el arte de un título; `i18n.js` en componentes que renderizan texto de UI traducible; `pageTitle.js` en `layout.jsx` y en `usePageTitle`.

**Título de la pestaña desde el cliente:** nunca `document.title = …` (reescribe el `<title>` de Next y, al cambiar a una página cuyo título de Next es el mismo, React no lo toca y se queda el anterior). Las vistas cliente usan `usePageTitle("Listas")` (o `<PageTitle title=… />` desde un componente de servidor). El registro (`lib/navigation/documentTitle.js`, con tests) pinta el título de la pantalla visible más reciente en un `<title data-sv-page-title>` propio, el primero del `<head>`, y lo quita cuando nadie lo pide; las pantallas ocultas en `<Activity>` limpian sus efectos y sacan su título solas. `utils/translate.js` no tiene consumidores activos.

## Dependencias

- `artworkApi.js` → rutas internas `/api/user/preferences` y `/api/community/**`; `network/accessScope.js`.
- `i18n.js`/`pageTitle.js`/`utils/translate.js` → ninguna (funciones puras / sin red).

## Relacionado
- [[Frontend-Lib]]
- [[Frontend]]
- [[Home]]
- [[components]]
