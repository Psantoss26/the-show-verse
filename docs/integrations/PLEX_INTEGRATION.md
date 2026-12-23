---
tags: [area/integracion, type/guia]
aliases: [Plex, PLEX_QUICKSTART]
---
# Integración con Plex

La app detecta si una película, serie, temporada o episodio está en un servidor Plex y
añade Plex, con un punto verde, al final de la fila de plataformas de la ficha. Al
pulsarlo abre el título en Plex (la app de Plex en Android y la web en escritorio).

Hay dos formas de conectar un servidor:

- **Por usuario (PIN):** Ajustes → Conexiones, solo con plan Pro (ver
  [[planes-y-suscripciones]]). Rutas en `src/app/api/plex/auth/*` y lógica en
  `src/lib/plex/userAuth.js`. El token del usuario va en una cookie.
- **Global (fallback):** `PLEX_URL` y `PLEX_TOKEN` en el entorno. `/api/plex` usa el
  token del usuario y, si no hay, este.

> Este documento une el antiguo `PLEX_QUICKSTART.md`.

## Arranque rápido (token global)

1. **Consigue el token.** En [app.plex.tv](https://app.plex.tv), abre cualquier título
   → clic derecho en el reproductor → **Get Info / Ver XML**, y copia el valor de
   `X-Plex-Token=` de la URL. También vale la [guía oficial](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/).
   El token sirve para todas las bibliotecas del servidor.
2. **Configura el entorno.** En local, `.env.local` (plantilla en `.env.example`); en
   el NAS, `deploy/nas/web.env` (plantilla en `deploy/nas/web.env.example`):

   ```bash
   # Local: http://localhost:32400 · IP: http://192.168.1.100:32400
   # Plex Direct: la URL completa con HTTPS y puerto
   PLEX_URL=https://<ip-con-guiones>.<id-del-servidor>.plex.direct:32400
   PLEX_TOKEN=tu_token_aqui
   ```

3. **Reinicia** `npm run dev` (en el NAS, el contenedor `web`).

El token no sale nunca al navegador: todas las llamadas a Plex son de servidor a
servidor, y `.env.local`/`web.env` no se versionan.

## Cómo funciona

### Búsqueda

1. Cuando accedes a los detalles de una película o serie, la aplicación consulta automáticamente tu servidor Plex
2. La búsqueda utiliza:
   - **Título**: Busca coincidencias exactas o parciales
   - **Título en español**: con la web en inglés, si no aparece por el título inglés se prueba el español (`src/lib/plex/findByTitle.js`), porque la biblioteca suele estar en español
   - **Año**: Verifica que el año coincida (con margen de ±1 año)
   - **IMDB ID**: Si está disponible, lo usa para mayor precisión
   - **Tipo de contenido**: Diferencia entre películas (`movie`) y series (`tv`)
3. Para series, limpia automáticamente las rutas `/children` para acceder a los detalles correctos
4. Si encuentra una coincidencia, muestra el logo de Plex con el punto verde
5. Al hacer clic en el logo, te lleva directamente al contenido en Plex Web con la URL correctamente formateada

### Caché

`usePlexProvider` (`src/lib/streaming/usePlexProvider.js`) y `DetailsClient` guardan
la respuesta en `sessionStorage` durante 7 días (se pierde al cerrar la pestaña),
con claves `plex-v13:<tipo>:<id>`. Para un título recién añadido a Plex, abre otra
pestaña o vacía el `sessionStorage`.

## API: `/api/plex`

La integración usa el endpoint `/api/plex` que acepta:

**Parámetros:**
- `title` (requerido): Título de la película o serie
- `type` (requerido): `movie` o `tv`
- `year` (opcional): Año de lanzamiento
- `imdbId` (opcional): ID de IMDB para mayor precisión
- `tmdbId` (opcional): ID de TMDb (para el slug de watch.plex.tv si no hay IMDb)
- `season` (opcional, solo series): número de temporada. Solo hay `available: true` si esa temporada está en el servidor, y los enlaces apuntan a ella
- `episode` (opcional, requiere `season`): número de episodio dentro de la temporada; igual, enlaza a ese episodio

**Ejemplo para películas:**
```
GET /api/plex?title=Inception&type=movie&year=2010&imdbId=tt1375666
```

**Ejemplo para series:**
```
GET /api/plex?title=Normal+People&type=tv&year=2020&imdbId=tt9059760
```

**Ejemplo para un episodio (fichas de temporada y episodio):**
```
GET /api/plex?title=Breaking+Bad&type=tv&tmdbId=1396&imdbId=tt0903747&season=2&episode=5
```
Devuelve la ficha del episodio en tu servidor (`plexUrl`) y su página de watch.plex.tv (`plexUniversalUrl`: `https://watch.plex.tv/show/{slug}/season/{n}/episode/{m}`; sin `episode`, `/season/{n}`). La temporada y el episodio se buscan por su `index` entre los hijos de la serie y de la temporada.

**Respuesta exitosa:**
```json
{
  "available": true,
  "plexUrl": "https://your-server.plex.direct:14466/web/index.html#!/server/a946784.../details?key=%2Flibrary%2Fmetadata%2F1526",
  "title": "Normal People",
  "year": 2020,
  "ratingKey": "1526",
  "thumb": "https://your-server.plex.direct:14466/library/metadata/1526/thumb?X-Plex-Token=..."
}
```

**Respuesta cuando no está disponible:**
```json
{
  "available": false,
  "plexUrl": null
}
```

### Detalles Técnicos

- **Limpieza de rutas para series**: Las series en Plex devuelven rutas con `/children`, pero para acceder a los detalles se necesita la ruta base sin este sufijo. El endpoint lo maneja automáticamente.
- **Codificación de URLs**: Las claves de metadata se codifican correctamente con `encodeURIComponent` para asegurar que funcionen en todos los navegadores.
- **Machine Identifier**: Se obtiene dinámicamente del servidor Plex para construir URLs correctas.
- **Fichas de temporada y episodio**: `SeasonDetailsClient` y `EpisodeDetailsClient` usan `usePlexProvider` (`src/lib/streaming/usePlexProvider.js`), que pide `/api/plex` con `season`/`episode` y añade Plex al final de la fila de plataformas, como en la ficha de la serie. El enlace sale de `getPlexLink`: en Android (PWA o Chrome) es un `intent://watch.plex.tv/show/{slug}/season/{n}[/episode/{m}]` a `com.plexapp.android` con la web como reserva (el `assetlinks.json` de watch.plex.tv delega `/*` en la app, así que abre esa temporada o ese episodio); en la app Android de The Show Verse, el HTTPS directo, que la app manda a la de Plex (`WebOrigin.isPlexTitle` acepta también `/season/{n}` y `/episode/{m}`; con una APK anterior abría la web); en escritorio, la ficha del elemento en tu servidor. En el panel lateral (iframe), `EmbeddedDetailsBridge` abre el enlace en la ventana principal.
- **Caché de versión**: las claves llevan el prefijo `plex-v13:`; se sube al cambiar la forma de la respuesta.


Otras rutas: `/api/plex/library` (biblioteca completa, ver [[estrategia-cache]]) y
`/api/plex/sync` (sincronización de vistos, plan Pro).

## Solución de problemas

### El logo de Plex no aparece

- Comprueba que `PLEX_URL`/`PLEX_TOKEN` están en el entorno del proceso o que el usuario
  ha conectado Plex en Ajustes. Sin ninguno, `/api/plex` responde que Plex no está conectado.
- Abre `http://<servidor>:32400/web`: si no carga, Plex Media Server no está en marcha.
- El resultado puede venir de la caché de la pestaña (ver arriba).

### El logo aparece pero no abre Plex correctamente

**Para películas:**
- Verifica que el token sea correcto
- Comprueba que tengas permisos para acceder a la biblioteca de películas

**Para series que se quedan cargando:**
- Verifica que la URL generada NO incluya `/children` al final
- Revisa los logs del servidor, deberías ver:
  ```
  [Plex] Removing /children from key for TV show: /library/metadata/1526/children
  [Plex] Cleaned key: /library/metadata/1526
  [Plex] Encoded key: %2Flibrary%2Fmetadata%2F1526
  ```
- Limpia el caché del navegador completamente
- Reinicia el servidor de desarrollo

**Problemas generales:**
- Revisa la consola del navegador (F12) para ver errores
- Verifica que la URL de tu servidor Plex sea correcta (con puerto y protocolo)
- Asegúrate de que el token sea el mismo que aparece en las URLs de "View XML" de Plex

### Búsquedas lentas

La primera búsqueda de cada título no tiene caché. Si siempre va lenta, revisa la red
hasta el servidor; una IP fija suele ir mejor que un nombre que se resuelve cada vez.

## Pendiente

- Varios servidores Plex.
- Calidad del archivo (4K, HDR, códec, tamaño) y subtítulos disponibles.

## Relacionado
- [[Integrations]]
- [[Frontend-Lib]]
- [[planes-y-suscripciones]]
