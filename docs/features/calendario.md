---
tags: [area/features, type/referencia]
aliases: [Calendario, Calendar]
---
# Calendario

Estrenos de películas y episodios de series ordenados por fecha.

## Página

- `/calendar` (`src/app/calendar/page.jsx` → `CalendarClient.jsx`). La página de
  servidor ya trae los datos del periodo inicial; el cliente pide los siguientes al
  cambiar de periodo.
- «Hoy» se calcula en la zona horaria del visitante, que el navegador guarda en una
  cookie (`showverse_tz`); sin ella, la de España.

## Opciones

Se guardan en cookies (`showverse_calendar_<opción>`) para que el servidor pinte ya
la vista elegida:

| Opción | Valores |
| --- | --- |
| Tipo | todo, películas, episodios |
| Agrupar por | día, semana (por defecto), mes, año (se consultan 1, 12, 12 o 24 meses) |
| Orden | fecha o título, ascendente o descendente |
| Vista | lista, compacta, cuadrícula |

La agrupación se guarda en `showverse_calendar_grouping`, una clave nueva: la anterior
guardaba «mes» sin que nadie lo hubiera elegido.

## Barra y filtros

En escritorio, Tipo, Agrupar y Ordenar llevan delante su título («Tipo:», «Agrupar:»…)
cuando hay sitio. Es lo primero que se quita: la barra lleva `data-fit-labels="spare"` y
`usePageToolbarSearchFit` solo deja los títulos si además cabe el texto del buscador.

Las mismas piezas y medidas que Historial, en amarillo (ver [[paginas-de-usuario-filtros]]):

- **Filtros** abre los filtros avanzados de las páginas de usuario
  (`useProfileAdvancedFilters`, sección `calendar`), sin «Visto»: casi todo lo del
  calendario está por estrenarse. Se conservan al recargar.
- **Presets** guarda y recupera combinaciones de tipo, orden, agrupación, vista y
  filtros avanzados (`FilterPresetsPanel`, `page="calendar"`).
- En el móvil, las opciones van en la hoja común (`ControlledOptionsSheet`), y el
  calendario se abre con su propio botón.

## Calendario lateral y vista Calendario

- El panel del mes tiñe los días con estrenos o episodios y enseña atenuados los de
  los meses vecinos. En la lista, tocar un día la acota a ese día.
- Su pie cambia entre **Lista** y **Calendario** (`CalendarViewSwitch`). La vista
  Calendario pone cada título en la columna de su día (`WeekCalendarView`).
  Los días pasados se ven igual que los demás, sin atenuar.
- En escritorio ancho el panel sigue a la vista en las dos: en la vista Calendario
  resalta la semana que se está mirando, y tocar un día salta a él.

## Tarjetas de la cabecera

Junto al título, como en las demás páginas de usuario (`PageStatCard`): **Películas**,
**Episodios**, **Series** y **Tuyos** (películas guardadas más series propias, cada
serie una vez). «Tuyos» solo sale con sesión o si hay alguno.

Cuentan el periodo a la vista o el día elegido, sin seguir al filtro de tipo ni al
buscador. Con un día elegido, una pastilla sobre la lista enseña su fecha y una X para
quitarlo. El cálculo está en `src/lib/calendar/calendarStats.js`.

## Carga y cambio de vista

- Las películas y los episodios se piden por separado y se guardan por ventana de fechas
  mientras dure la visita (`src/app/calendar/useCalendarSource.js`). Un error no se guarda:
  se reintenta al volver.
- Al cambiar de vista o de periodo, los botones responden al momento y el contenido
  anterior sigue a la vista hasta que la vista nueva tiene películas y episodios. Entonces
  cambia de una vez (`src/lib/calendar/calendarView.js`).
- Al cambiar de agrupación, cabeceras y tarjetas repiten la entrada en cascada de la
  apertura (`calendarEntryMode`). Otra vista o periodo se ve entero al momento.
- La ventana de la otra vista se pide en un rato libre, para que el primer cambio no espere.
- Al abrir, las dos fuentes vienen en el HTML del servidor. Si alguna no llega a tiempo,
  la pide el navegador y entra en cuanto llega.
- La lista se monta por tandas de 36 tarjetas. Si se baja antes de que lleguen las
  siguientes, se montan en cuanto quedan menos de tres pantallas por delante
  (`useRenderAhead`). Antes de que la página termine de cargar su código se ven solo las
  36 primeras, que ya vienen en el HTML del servidor.

## Indicador al pasar el ratón

En cuadrícula, compacta y vista Calendario, la portada enseña el tipo y la fecha en la
misma píldora que Historial (`PosterIndicatorPill`, en `social/PosterTile.jsx`): mismo
cristal, medidas y animación. En compacta va en `bottomOverlay` de `HoverExpandCard`,
fuera de la tarjeta, para no crecer con ella. La fecha va en blanco y deja a su derecha
el mismo margen que el icono a su izquierda.

## Agrupar por semana

- Empieza en la semana de hoy («Esta semana», «La próxima semana» y luego las fechas);
  tras la octava, un bloque por mes.
- Cada bloque se ve como los de día, mes y año: misma cabecera (`CalendarGroupHeader`) y
  misma rejilla (`CalendarCardGrid`), en cuadrícula, compacta y lista. Películas y series
  van juntas, en el orden elegido.
- Una serie con varios episodios en el bloque sale en una sola tarjeta, en el sitio del
  primero, con el tramo («E4-5») o cuántos son, y lleva a su temporada.
- En vista de lista, las películas y los episodios van en filas con el fondo de las
  páginas de usuario (`LIST_ROW_SURFACE`). Su imagen (`CalendarListArt`) es la elegida
  en la ficha; si no hay, el backdrop con el título en el idioma de portadas, y solo si
  falta, el que trae el calendario. Vale para todas las agrupaciones.
- El reparto en bloques está en `src/lib/calendar/agenda.js`.

## Qué películas salen

`src/lib/calendar/releaseRules.js` decide y `releasesLoader.js` las carga:

- **Lista general:** los estrenos en cines de España (`discover` de TMDb, región ES) y
  las 100 más esperadas en Trakt, con póster y popularidad de 2 o más. Se guarda una
  hora por ventana e idioma.
- **Tuyas:** con sesión, las pendientes y favoritas que caen en la ventana entran
  siempre. Se miran como mucho 100 por visita.
- **Fecha:** la de cines en España; si no hay, otra salida española; y solo si no hay
  ninguna española, la internacional, señalada como tal.

## Qué series salen

Con sesión, el backend (`GET /v1/calendar/episodes`) da los episodios de las series del
usuario en este orden: **en curso**, **favoritas**, **pendientes** y, como relleno,
**recomendadas** para él. Si las recomendaciones fallan, sale solo lo suyo. Sin sesión
se ven las series populares.

## Código

- `src/app/calendar/`, `src/lib/calendar/calendarWindow.js` (ventana de fechas,
  cookies y cuenta por día), `src/lib/api/calendar.js` (películas y episodios por
  rango), `agenda.js`, `calendarStats.js`, `releaseRules.js`, `releasesLoader.js` y `releases.server.js`.
- Ruta `/api/calendar/releases?start=&end=` (fechas `yyyy-MM-dd`): estrenos de la
  ventana. La página usa la misma función sin pasar por la ruta.
- Rutas `/api/calendar/episodes-range` y `/api/calendar/upcoming-episodes`.
- Backend: `backend/src/routes/calendar.js`.

## Relacionado
- [[Features]]
- [[ficha]]
- [[push-notifications]]
- [[backend_api_reference]]
