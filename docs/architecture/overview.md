---
tags: [area/arquitectura, type/referencia]
aliases: [Visión general, Arquitectura, Overview]
---
# Arquitectura: visión general

> Punto de entrada técnico al proyecto. Sustituye a `RESUMEN_TECNICO`,
> `README_MODULOS_FUNCIONALES` y `MODULOS_FUNCIONALES_PROFUNDO` (+ parte 2), que
> describían la app de enero a marzo de 2026 y están en [[Archive]].
> Aquí no hay cifras (rutas, tablas, líneas): cambian cada semana y el código las da.

## Qué es

The Show Verse es una web full-stack (PWA) para descubrir, organizar y seguir películas
y series, con capa social, estadísticas y recap anual. Lo que se ve en Netflix, Prime,
Plex y otras plataformas entra solo gracias a la extensión de navegador y la app de
Android. Está autoalojada en un NAS y se publica en theshowverse.com.

## Capas

```
 Navegador / PWA          App Android             Extensión de navegador
 (service worker)         (WebView + sync)        (detecta lo que se reproduce)
        └──────────────────────┼──────────────────────────┘
                               ▼
         Cloudflare: DNS, TLS, WAF y túnel saliente (sin puertos abiertos)
                               ▼
 ┌─ NAS · Docker Compose (deploy/nas/docker-compose.yml) ───────────────────┐
 │  web       Next.js 16: SSR, rutas /api (BFF), proxy, imágenes OG         │──► TMDb, Trakt, OMDb,
 │     │ http://backend:3001                                                │    Plex, Spotify,
 │     ▼                                                                    │    JustWatch, Letterboxd,
 │  backend   Fastify 5: datos del usuario, dashboards, social, push        │    FilmAffinity, IA
 │     ├─► postgres (Drizzle)     └─► redis (rate limiting)                 │
 │  umami (analítica) · pg-backup · pgweb · cloudflared · github-runner     │
 └──────────────────────────────────────────────────────────────────────────┘
```

- **Los clientes solo hablan con la web.** Las rutas `src/app/api/**` hacen de BFF:
  pasan al backend con la sesión del usuario, agregan y cachean TMDb, Trakt, OMDb y el
  resto, y guardan las claves de API en el servidor. La web llega al backend por la red
  interna de Compose (`BACKEND_API_BASE_URL=http://backend:3001`).
- **El backend es la fuente de verdad** del usuario: biblioteca, historial,
  valoraciones, listas, social, logros y planes. También calcula los dashboards y
  recomendaciones (ver [[dashboards-implementation]] y
  [[dashboard-recommendations-v3]]) y envía las notificaciones push.
- **Datos:** PostgreSQL guarda todo (esquema en `backend/src/db/schema.js`,
  migraciones de Drizzle que el backend aplica al arrancar). Redis respalda el rate
  limiting; si cae, el backend sigue con memoria.
- **Acceso privado:** `src/proxy.js` (el antiguo middleware de Next) solo deja entrar a dispositivos con
  la cookie de acceso (hash SHA-256 de la clave). Deja pasar a los bots de vista previa
  de enlaces para que las tarjetas compartidas se vean.

## Sesión

- Login con correo y contraseña (bcrypt) o con Google ([[google_auth_setup]]).
- El backend emite un *access token* JWT de 15 min y un *refresh token* de 30 días que
  rota en cada uso (`backend/src/lib/jwt.js`, `refreshRotation.js`). Viajan en cookies
  HttpOnly que la web reenvía.
- La rotación es *con confirmación*: el token nuevo se guarda como hijo
  (`refresh_tokens.parent_id`) del usado, y éste sigue valiendo hasta que el
  dispositivo presenta el hijo; entonces el padre y los hermanos sin usar se retiran
  con una gracia de 60 s para refrescos concurrentes. Así, una respuesta de refresco
  que no llega al dispositivo (app congelada en segundo plano, cambio de red) no
  cierra la sesión. El logout revoca toda la cadena del dispositivo.
- Trakt y Plex se conectan aparte, por usuario (OAuth y PIN), y sus tokens no salen
  del servidor.

## Stack

| Capa | Tecnología |
| --- | --- |
| Web | Next.js 16 (App Router, salida standalone), React 19, Tailwind CSS 4 |
| Movimiento y gráficos | Framer Motion 12, Recharts 3, d3-force (vista neuronal), Swiper 12 |
| Backend | Fastify 5 (ESM), Zod, Drizzle ORM, `pg`, ioredis, jose, web-push (VAPID), Resend |
| IA | API de modelos de NVIDIA (`src/lib/ai/nvidia.js`, `backend/src/lib/nvidia.js`) para el [[asistente]] |
| Tests | `node:test` en web y backend |
| Clientes extra | Extensión Manifest V3 (`netflix-extension/`), app Android en Kotlin (`android-companion/`) |
| Producción | Docker Compose en el NAS, Cloudflare Tunnel, GitHub Actions con runner propio |

Versiones exactas: `package.json` y `backend/package.json`.

## Dónde está cada cosa

| Necesitas… | Código | Documento |
| --- | --- | --- |
| Una página | `src/app/**/page.jsx` | [[app-router-pages]] |
| Un componente | `src/components/` | [[components]] |
| Lógica de cliente o integraciones | `src/lib/<área>/` | [[Frontend-Lib]] |
| Una ruta `/api` de la web | `src/app/api/**/route.js` | [[app-router-pages]] |
| Un endpoint del backend | `backend/src/routes/*.js` | [[backend_api_reference]] |
| El esquema de la base de datos | `backend/src/db/schema.js` | [[Backend]] |
| Dashboards y recomendaciones | `backend/src/dashboard/` | [[dashboards-implementation]] |
| Una funcionalidad de cara al usuario | varias | [[Features]] |
| Cachés (servidor, CDN, navegador, Trakt) | varias | [[estrategia-cache]] |
| La extensión y la app de Android | `netflix-extension/`, `android-companion/` | [[Companion-Apps]] |
| Despliegue y entornos | `deploy/nas/`, `.github/workflows/` | [[Infrastructure]] |

## Flujo típico: abrir una ficha

1. `src/app/details/[type]/[id]/page.jsx` pide en el servidor los datos de TMDb
   (ISR, `revalidate = 600`) y pinta la ficha (`DetailsClient`).
2. Ya en el cliente, la ficha pide por `/api` lo que depende del usuario (estado en
   su biblioteca, valoración y vistos de Trakt) y lo que es caro o externo (scoreboard,
   IMDb/OMDb, plataformas, Plex).
3. Cada acción (favorito, pendiente, valoración, visto) va a `/api/...` → backend →
   PostgreSQL. Sin conexión (o con el NAS caído) la ficha se lee de la copia del
   service worker y las acciones que modifican datos se bloquean (ver [[lib-offline]]).

## Relacionado
- [[Architecture]]
- [[Home]]
- [[RESUMEN_TECNICO_ENTREVISTA]]
