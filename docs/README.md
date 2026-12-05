# Documentación de The Show Verse

Índice general de la documentación del proyecto. Todo vive bajo `docs/`
(antes repartido entre `.docs/` y `docs/`; unificado aquí).

> 🧠 **¿Usas Obsidian?** Abre este proyecto como vault y navega desde
> [`Home.md`](Home.md) (mapa central) con su vista de grafo. Cómo abrirlo y ver la
> "vista neuronal": [`OBSIDIAN.md`](getting-started/OBSIDIAN.md).

## 🚀 Empezar

- **[Arranque local (guía exacta)](./getting-started/ARRANQUE-LOCAL.md)** — levantar el proyecto completo en tu máquina. Todo lo de esta etapa, en [`getting-started/`](./getting-started/Getting-Started.md).
- **[Infraestructura (índice)](./infrastructure/README.md)** — despliegue, Docker, NAS, Cloudflare, CI/CD.
- **[Cómo contribuir](../CONTRIBUTING.md)** — preparar el entorno, abrir un PR y qué documentar. Ver también el [código de conducta](../CODE_OF_CONDUCT.md), la [política de seguridad](../SECURITY.md) y la [licencia AGPL-3.0](../LICENSE).

## 🆕 Al día

- **[CHANGELOG](../CHANGELOG.md)** — qué ha cambiado, mes a mes.
- **[Roadmap](./ROADMAP.md)** — estado de los planes y lo que falta.

## 📂 Secciones

### [`features/`](./features/Features.md) — funcionalidades
- [Niveles y logros](./features/niveles-y-logros.md)
- [Social y perfiles públicos](./features/social-y-perfiles.md)
- [Comunidad: comentarios, sentimiento, listas y «me gusta»](./features/comunidad.md)
- [Recap anual](./features/recap-anual.md)
- [Detecciones de streaming](./features/detecciones-streaming.md)
- [Páginas de usuario y ajustes](./features/paginas-de-usuario.md): [cabecera y vista](./features/paginas-de-usuario-cabecera.md) · [Continuar viendo e Historial](./features/paginas-de-usuario-seguimiento.md) · [Favoritos y Pendientes](./features/paginas-de-usuario-favoritos.md) · [Perfil y filtros](./features/paginas-de-usuario-filtros.md) · [fichas superpuestas](./features/paginas-de-usuario-fichas.md) · [ajustes y cuenta](./features/ajustes-y-cuenta.md)
- Pantallas: [Descubrir](./features/descubrir.md) · [Búsqueda](./features/busqueda.md) · [Ficha de título, temporada, episodio y persona](./features/ficha.md) · [Calendario](./features/calendario.md) · [Listas](./features/listas.md) · [Biblioteca de Plex](./features/biblioteca.md) · [Estadísticas](./features/estadisticas.md)

### [`frontend/`](./frontend/Frontend.md) — la app web (Next.js)
- [Páginas del App Router](./frontend/app-router-pages.md): [fichas](./frontend/app-router-fichas.md) · [rutas de API](./frontend/app-router-api.md)
- [Componentes](./frontend/components.md): [raíz](./frontend/componentes-raiz.md) · [ficha](./frontend/componentes-ficha.md) · [modales de la ficha](./frontend/componentes-modales.md) · [resto de carpetas](./frontend/componentes-carpetas.md)
- [Librerías de `src/lib`](./frontend/lib/Frontend-Lib.md): API, backend, ficha, hooks, offline, búsqueda, servidor, Spotify, listas y utilidades

### [`backend/`](./backend/) — API propia (Fastify + PostgreSQL + Redis)
- [Referencia de la API](./backend/backend_api_reference.md)
- [Cobertura funcional](./backend/backend_functionality_coverage.md)
- [Arranque y pruebas manuales](./backend/backend_manual_testing.md)
- [Configuración de login con Google](./backend/google_auth_setup.md)

### [`infrastructure/`](./infrastructure/) — despliegue y entornos
Docker, autoalojamiento en el NAS, túnel de Cloudflare y CI/CD con
GitHub Actions. Ver su [índice](./infrastructure/README.md).

### [`architecture/`](./architecture/) — diseño técnico
- **[Visión general](./architecture/overview.md)** — capas, sesión, stack y dónde está cada cosa
- [Resumen técnico para entrevistas](./architecture/RESUMEN_TECNICO_ENTREVISTA.md)
- [Piezas de cliente](./architecture/client-runtime.md) — service worker y modo sin conexión, capa al tocar, cristal compartido, pantallas vivas y WebView de la APK
- [Sincronización de streaming: fiabilidad](./architecture/streaming-sync.md) · [detección en las fichas de cada plataforma](./architecture/streaming-sync-fichas.md)
- [Implementación de los dashboards](./architecture/dashboards-implementation.md) · [criterios de recomendación (v3)](./architecture/dashboard-recommendations-v3.md)

### [`integrations/`](./integrations/Integrations.md) — servicios externos
- [Plex: integración y arranque rápido](./integrations/PLEX_INTEGRATION.md)
- [JustWatch](./integrations/JUSTWATCH_INTEGRATION.md)
- [Estrategia de caché](./integrations/estrategia-cache.md) (incluye el cliente de Trakt `fetchWithCache`)
- [Notificaciones push](./integrations/push-notifications.md)

### [`apps/`](./apps/Companion-Apps.md) — extensión y app de Android
- [Apps complementarias](./apps/Companion-Apps.md)
- [Publicar en Google Play](./apps/android-play-store.md)

### [`ui/`](./ui/UI.md) — piezas de interfaz
- [Liquid Buttons](./ui/LIQUID_BUTTONS.md) (uso, variantes y pruebas)

### [`agents/`](./agents/) — perfiles de agente IA
Perfiles de contexto para asistentes de código:
[backend (Node/Fastify)](./agents/backend-node-fastify-agent.md) ·
[web (Next.js)](./agents/nextjs-web-agent.md).

### [`archive/`](./archive/Archive.md) — histórico
Documentos que ya no describen el proyecto (etapa anterior al NAS, resúmenes de
principios de 2026), [planes ejecutados](./archive/plans/Plans.md) y
[specs de diseño](./archive/specs/Specs.md). El estado de lo pendiente está en el
[ROADMAP](./ROADMAP.md).

> Los specs y planes nuevos de superpowers se escriben en `superpowers/` mientras se
> implementan y pasan a `archive/` al terminar.

---

> **Mantener al día:** cada cambio visible actualiza el [CHANGELOG](../CHANGELOG.md) y su documento de
> `docs/` en el mismo PR (regla en [`AGENTS.md`](../AGENTS.md)).

> **Convención:** los documentos conservan sus nombres originales; solo se han
> reorganizado en subcarpetas temáticas. Los enlaces internos entre documentos son
> relativos y se han verificado tras el movimiento.
