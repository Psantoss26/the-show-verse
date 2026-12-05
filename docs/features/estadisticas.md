---
tags: [area/features, type/referencia]
aliases: [Estadísticas, Stats]
---
# Estadísticas

Gráficas de lo que ha visto el usuario. No tienen ruta propia: son la pestaña
**Estadísticas** del perfil.

## Dónde se ven

- Perfil propio y perfiles públicos (`/u/[username]`, `src/app/u/[username]/ProfileClient.jsx`).
- Son una función **Pro**: van dentro de `ProGate feature="stats"` (ver
  [[planes-y-suscripciones]]).
- En el perfil propio, encima, el banner del [[recap-anual]].
- Si el miembro aún no tiene datos, sale «Estadísticas en preparación».

## Gráficas

Actividad por mes, reparto del tiempo entre películas y series, horas del día, días de
la semana, radar de géneros y reparto de valoraciones (`src/app/stats/profileCharts.jsx`,
con Recharts). Se cargan aparte (`src/lib/profile/loadProfileCharts.js`) para no pesar
en la primera carga del perfil.

## Datos

- `/api/profile` reúne lo del perfil y pide al backend `GET /v1/stats` y
  `GET /v1/stats/profile`.
- Las mismas rutas `/v1/stats/*` del backend dan las series en curso y completadas y
  el recap anual.

## Relacionado
- [[Features]]
- [[recap-anual]]
- [[niveles-y-logros]]
- [[social-y-perfiles]]
- [[backend_api_reference]]
