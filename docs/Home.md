---
tags: [type/indice, area/home]
aliases: [Inicio, Mapa de documentación, MOC]
---
# 🏠 Home — The Show Verse

> Nodo central del vault. Desde aquí llegas a cualquier sección de la documentación.
> Para ver el grafo ("vista neuronal") y cómo abrir el proyecto en Obsidian, mira **[[OBSIDIAN]]**.

**The Show Verse** es tu universo personal de películas y series: una web (Next.js) con
integraciones (Trakt, Plex, JustWatch, Spotify), dashboards de recomendaciones,
calendario de estrenos, **sincronización universal de streaming** (extensión de
navegador + app companion de Android), capa social con niveles y logros, comunidad
y recap anual. Lo último, en el [CHANGELOG](../CHANGELOG.md).

---

## 🗺️ Mapas de sección (MOCs)

| Sección | Qué encontrarás |
|---|---|
| [[Features]] | Funcionalidades y pantallas: Descubrir, búsqueda, ficha, calendario, listas, biblioteca, estadísticas, niveles, social, comunidad, recap, detecciones, páginas de usuario. |
| [[Frontend]] | La app web Next.js: páginas, componentes, hooks y librerías (`src/`). |
| [[Frontend-Lib]] | Módulos de lógica e integraciones en `src/lib`. |
| [[Backend]] | API propia (Fastify + PostgreSQL + Redis). |
| [[Architecture]] | Diseño técnico y módulos funcionales. |
| [[Getting-Started]] | Arranque local y cómo abrir la documentación en Obsidian. |
| [[Infrastructure]] | Docker, NAS, Cloudflare y CI/CD. |
| [[Integrations]] | Plex, JustWatch, caché (incluido Trakt) y notificaciones push. |
| [[UI]] | Piezas de interfaz con documentación propia (Liquid Buttons). |
| [[Companion-Apps]] | Extensión de navegador y app Android de sincronización. |
| [[ROADMAP]] | Estado de los planes y lo pendiente. |
| [[Agents]] | Perfiles de contexto para asistentes de IA. |
| [[Archive]] | Histórico: documentos obsoletos, planes ejecutados ([[Plans]]) y specs de diseño ([[Specs]]). |

---

## 🚀 Empezar rápido

- [[ARRANQUE-LOCAL|Arranque local (guía exacta)]] — levantar todo el proyecto.
- [[overview|Arquitectura: visión general]] — capas, stack y dónde está cada cosa.
- [[RESUMEN_TECNICO_ENTREVISTA|Resumen técnico para entrevistas]] — repaso rápido de tecnologías, decisiones y preguntas típicas.
- [[backend_api_reference|Referencia de la API del backend]].
- [[client-runtime|Piezas de cliente]] — service worker, capa al tocar, cristal compartido, pantallas vivas y WebView de la APK.

---

## 🧭 Convenciones del vault

- Cada sección tiene una nota **MOC** (`Frontend`, `Backend`, …) que enlaza sus documentos.
- Los documentos originales conservan su nombre; los MOCs y las notas nuevas usan
  `[[wikilinks]]` y `tags` (`#area/…`, `#type/…`) para tejer el grafo y colorearlo.
- Índice para GitHub: [README](README.md). Índice para Obsidian: **esta nota**.

## Relacionado
- [[OBSIDIAN]]
- [[Features]]
- [[ROADMAP]]
- [[Frontend]]
- [[Backend]]
- [[Architecture]]
- [[Infrastructure]]
