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
| Agrupar por | día, mes, año (se consultan 1, 12 o 24 meses) |
| Orden | fecha o título, ascendente o descendente |
| Vista | lista, compacta, cuadrícula |

Un panel lateral marca cuántos estrenos y episodios caen cada día.

## Qué series salen

Con sesión, el backend (`GET /v1/calendar/episodes`) da los episodios de las series del
usuario en este orden: **en curso**, **favoritas**, **pendientes** y, como relleno,
**recomendadas** para él. Si las recomendaciones fallan, sale solo lo suyo. Sin sesión
se ven las series populares.

## Código

- `src/app/calendar/`, `src/lib/calendar/calendarWindow.js` (ventana de fechas,
  cookies y cuenta por día), `src/lib/api/calendar.js` (películas y episodios por
  rango).
- Rutas `/api/calendar/episodes-range` y `/api/calendar/upcoming-episodes`.
- Backend: `backend/src/routes/calendar.js`.

## Relacionado
- [[Features]]
- [[ficha]]
- [[push-notifications]]
- [[backend_api_reference]]
