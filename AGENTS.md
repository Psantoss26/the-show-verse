# The Show Verse Agent Guidance

This project uses Chrome for Developers Modern Web Guidance.

Before implementing UI, CSS, HTML, accessibility, client-side interaction, animation, image loading, or frontend performance work, consult the installed Modern Web Guidance CLI:

```sh
npm run mw:search -- "<task description>"
```

Then retrieve the relevant guide:

```sh
npm run mw:retrieve -- "<guide-id>"
```

Project Baseline target: Baseline 2024.

Use modern platform features when they meet this target. For newer or limited-availability features, prefer progressive enhancement and feature detection, and avoid adding polyfills or dependencies unless the benefit is clear for this app.

For Next.js web development assistance, use the local agent profile at:

```sh
docs/agents/nextjs-web-agent.md
```

For backend Node.js, Fastify, PostgreSQL, Redis, Drizzle, NAS deployment,
and frontend-backend integration work, use the local agent profile at:

```sh
docs/agents/backend-node-fastify-agent.md
```

## Flujo de trabajo

- **Ramas:** se trabaja en `develop` (o en una rama que sale de ella) y los PR van contra `develop`. Un push a `main` despliega en producción (`.github/workflows/deploy-nas.yml`): no se hace push ni merge a `main` sin que lo pida el mantenedor.
- **Comprobaciones antes de dar algo por hecho:**

  ```sh
  npm run lint                          # ESLint
  npm test                              # tests de la web, la extensión y scripts (node --test; no corre los *.browser.test.mjs)
  node --test ruta/al/archivo.test.mjs  # un solo archivo
  npm --prefix backend test             # backend; necesita el Postgres local de `npm run db:up`
  npm run build                         # build de producción de Next
  ```

- **Commits:** cortos, en castellano y empezando por el área que tocan (`Ficha: …`, `Perfil: …`, `Backend: …`, `App de Android: …`).
- **Mapa del repo:** `src/` (web Next.js), `backend/` (API Fastify y migraciones de Drizzle en `backend/drizzle/`), `netflix-extension/` (extensión de navegador), `android-companion/` (app de Android), `deploy/` (Docker local, NAS y Postgres), `docs/` (documentación; vault de Obsidian). Más en [`CONTRIBUTING.md`](CONTRIBUTING.md) y [`docs/architecture/overview.md`](docs/architecture/overview.md).

## Documentación (obligatorio en cada cambio)

Todo cambio que añada, quite o modifique algo visible para el usuario, una ruta de `src/app`, un endpoint de `backend/src/routes` o una variable de entorno debe actualizar la documentación **en el mismo commit o PR**:

1. Añade una línea arriba del todo de la sección del mes en curso de `CHANGELOG.md` (`## <Mes> de <año>`, p. ej. `## Diciembre de 2026`; si el mes aún no tiene sección, créala encima de la anterior), en castellano y desde el punto de vista del usuario: qué cambia para quien usa la app, no cómo se hizo (sin px, ms, z-index ni nombres de APIs del navegador).
2. Actualiza el documento afectado:
   - endpoint del backend → `docs/backend/backend_api_reference.md`;
   - página o ruta de API de Next → `docs/frontend/app-router-pages.md` (las fichas, en `app-router-fichas.md`; las rutas de API, en `app-router-api.md`);
   - funcionalidad → su documento en `docs/features/` (o crea uno y enlázalo en `docs/features/Features.md`). Si un documento pasa de unos 40 KB, divídelo por temas y deja el original como índice que enlaza las partes;
   - variable de entorno → `.env.example` y la guía de infraestructura correspondiente;
   - esquema de la base de datos → migración generada con `npm --prefix backend run db:generate` (nunca editada a mano) y `docs/backend/Backend.md` si cambia el modelo de datos;
   - extensión o app de Android → `docs/apps/Companion-Apps.md` y el README de su carpeta (`netflix-extension/README.md`, `android-companion/README.md`); su línea del changelog empieza por «Extensión:» o «App de Android:».
3. Si cambia `README.md`, haz el mismo cambio en `README.en.md`: son el mismo documento en castellano e inglés. `scripts/readme-sync.test.mjs` (dentro de `npm test`) falla si no tienen los mismos títulos, capturas, enlaces y bloques de código.
4. Si cierra o abre trabajo planificado, actualiza `docs/ROADMAP.md`.
5. Los documentos nuevos siguen el formato del vault de Obsidian: `tags` en el frontmatter y sección *Relacionado* con `[[wikilinks]]`.

Los cambios puramente internos (refactor sin efecto visible, estilos menores, tests) no necesitan entrada en el changelog.

### Cómo se escribe y se ordena `docs/`

1. **Referencia, no diario de implementación.** Los documentos de `docs/` dicen qué hace algo, cómo se usa y dónde está su código. Cómo se ajustó al píxel (z-index, tiempos de animación, trucos de WAAPI o de WebView) va en un comentario junto al código o en `CHANGELOG.md`, nunca en una celda de tabla.
2. **Unos 40 KB como máximo por documento.** Si uno crece más, se divide por tema y el índice de su carpeta enlaza las partes.
3. **Lo terminado pasa a `docs/archive/`.** Un plan ejecutado va a `archive/plans/`, un spec implementado a `archive/specs/` y un documento que ya no describe el proyecto a `archive/` con un aviso arriba. Los specs y planes en curso de superpowers se escriben en `docs/superpowers/` (la carpeta se crea con el primero) y se mueven al terminar. Siempre con `git mv`.
4. **Cada carpeta tiene un índice que lista todos sus documentos** (`Features.md`, `Integrations.md`, `Plans.md`…). Un documento nuevo se añade a ese índice y, si es una sección nueva, a `docs/README.md` y `docs/Home.md`.
5. **Dónde va cada cosa:** arranque → `getting-started/`; diseño técnico y piezas transversales → `architecture/`; funcionalidades y pantallas → `features/`; servicios externos → `integrations/`; extensión y app de Android → `apps/`; piezas de interfaz con documento propio → `ui/`; despliegue → `infrastructure/`.
