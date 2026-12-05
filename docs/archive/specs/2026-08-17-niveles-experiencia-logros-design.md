# Niveles, experiencia y logros por usuario

Fecha: 2026-08-17
Estado: aprobado, en implementación

## Objetivo

Cada usuario tiene una **experiencia (XP)** derivada de todo su historial y
actividad, un **nivel** (1–40) con **insignia visual** por rango, y un catálogo
de **logros** desbloqueables. Se completan además los huecos de actividad social
necesarios para que la parte social del XP sea real: me gusta en reseñas y en
listas de la comunidad.

## Decisiones tomadas

1. **Enfoque C — híbrido.** El XP y el nivel se **derivan** del estado actual de
   las tablas ya existentes (no hay ledger de eventos). Los **logros sí se
   persisten** cuando se desbloquean, para que su fecha sea real.
2. **Retroactivo íntegro.** Todo el historial cuenta, sin techos ni penalización
   por importaciones.

### Por qué derivar y no un ledger

- Retroactivo íntegro *es* "derivar del estado actual": sale gratis y es
  idempotente.
- `routes/import.js` hace upserts masivos de Trakt/Netflix. Un ledger duplicaría
  eventos en cada reimport y exigiría deduplicación y filas de compensación en
  cada borrado.
- Encaja con el patrón ya establecido en el proyecto: `dashboard_pools` y
  `user_recommendations` calculan y cachean con `expires_at`.

**Consecuencia aceptada:** si el usuario borra un favorito, su XP baja. El XP
refleja la biblioteca, no un saldo acumulado.

## Fórmula de XP

Pesos por fuente (`backend/src/level/rules.js`):

| Clave | Fuente | Peso |
|---|---|---|
| `movies` | películas vistas (títulos únicos) | 10 |
| `movieRewatches` | plays de película por encima del primero | 3 |
| `episodes` | episodios de serie vistos | 2 |
| `completedShows` | series completadas | 25 |
| `ratings` | puntuaciones | 5 |
| `reviews` | reseñas nativas | 40 |
| `longReviews` | bonus por reseña de ≥300 caracteres | 20 |
| `favorites` | favoritos | 3 |
| `watchlist` | pendientes | 1 |
| `lists` | listas creadas | 15 |
| `listItems` | ítems en listas propias | 1 |
| `profileFavorites` | favoritos destacados del perfil | 10 |
| `followers` | seguidores | 5 |
| `following` | seguidos | 2 |
| `likesReceived` | me gusta recibidos (reseñas + listas) | 5 |
| `likesGiven` | me gusta dados | 1 |
| `activeDays` | días distintos con visionado | 5 |

XP total = Σ (recuento × peso). Sin techos.

### Curva de nivel

```
xpAcumuladoParaNivel(n) = 50·(n−1)² + 100·(n−1)      n ∈ [1, 40]
```

Nv.2 = 150 XP · Nv.10 = 4.950 · Nv.20 = 19.950 · Nv.30 = 44.950 · Nv.40 = 79.950.

Calibrada con datos reales de `psantos26` (290 pelis / 364 plays, 643 episodios,
341 puntuaciones, 3 reseñas, 321 favoritos, 207 pendientes, 10 series
completadas, 353 días activos) → **≈9.540 XP → Nivel 13**, rango CINÉFILO.

### Rangos (8 × 5 niveles)

| Niveles | Rango | Color |
|---|---|---|
| 1–5 | ESPECTADOR | zinc |
| 6–10 | AFICIONADO | sky |
| 11–15 | CINÉFILO | emerald |
| 16–20 | CRÍTICO | teal |
| 21–25 | COLECCIONISTA | violet |
| 26–30 | ARCHIVISTA | fuchsia |
| 31–35 | MAESTRO | amber |
| 36–40 | LEYENDA | oro (degradado) |

## Logros

**38 logros** declarados en código (`backend/src/level/achievements.js`),
evaluados contra los mismos agregados que el XP. Familias: visionado, series,
crítica, colección, social, constancia y rareza. Cada logro es declarativo
(`métrica` + `umbral`), de modo que la UI puede pintar el avance ("47/50") sin
lógica propia. El desbloqueo se persiste en `user_achievements` con `unlocked_at`
la primera vez que se detecta; nunca se revoca aunque el recuento baje.

La primera vez que se calcula un perfil, los logros que su historial ya tenía
conseguidos se sellan con la fecha de ese cálculo: no hay forma de reconstruir
cuándo se cumplió cada umbral en el pasado. A partir de ahí las fechas son reales.

Las **rachas** (actual y máxima) se calculan de las fechas distintas de
`watch_history` en `backend/src/level/streaks.js`.

## Esquema nuevo (migración 0013)

| Tabla | Papel |
|---|---|
| `user_level_state` | caché del cálculo: `xp`, `level`, `tier`, `breakdown jsonb`, `stats jsonb`, `computed_at`, `expires_at` |
| `user_achievements` | `(user_id, achievement_id)` único, `unlocked_at` |
| `comment_likes` | `(user_id, comment_id)` único — social nuevo |
| `list_likes` | `(user_id, list_id)` único — social nuevo |

`user_level_state` se recalcula al leer si está caducado (**TTL 60 s**) o si el
propio usuario pide `?refresh=1`.

La invalidación **no** se reparte por los manejadores: un único hook
(`backend/src/plugins/levelInvalidation.js`) mira método, estado y ruta de cada
respuesta y caduca la fila cuando la mutación toca algo que puntúa. Así no se
puede añadir una ruta nueva y olvidar el invalidado. Las rutas de me gusta añaden
además el invalidado de quien *recibe* el me gusta, que el hook no puede conocer.

Los listados de miembros (`searchUsers`, seguidores/siguiendo) leen **solo lo
cacheado**: un listado no puede recalcular decenas de perfiles. Para que los chips
existan desde el primer día hay un script idempotente,
`npm run level:backfill` (`--username <usuario>` para uno solo).

## Actividad social que falta y se implementa

`title_comments.likes` y `community_lists.likes` ya existen como columnas pero
ningún endpoint las escribe: solo se importaban de Trakt. Se añade:

- `POST/DELETE /v1/community/:type/:tmdbId/comments/:id/like`
- `POST/DELETE /v1/community/lists/:id/like`

Ambos son idempotentes, mantienen el contador denormalizado y alimentan
`likesReceived` / `likesGiven` del XP y los logros sociales.

El contador se **ajusta** (`+1` / `GREATEST(0, −1)`), no se recalcula desde la
tabla de me gusta: en los comentarios y listas importados de Trakt ese contador
trae el recuento de Trakt, y recalcularlo lo pondría a cero. El índice único
garantiza que solo se ajusta cuando la fila realmente se insertó o se borró.

Los GET de comunidad ahora devuelven `liked` por visitante, así que **dejan de
llevar `Cache-Control: public` cuando hay sesión** (pasan a `private, no-store`);
sin sesión la respuesta sigue siendo idéntica para todos y se cachea como antes.

El me gusta interactivo de listas vive en la página de detalle de la lista. En la
rejilla de listas de una ficha la tarjeta entera es un enlace, y meter un botón
dentro anida contenido interactivo: allí el recuento se queda estático.

**Fuera de alcance:** hilos/respuestas en reseñas y notificaciones.

## Módulos

```
backend/src/level/
  curve.js         xpForLevel · levelForXp · tierForLevel · progressForXp
  rules.js         XP_WEIGHTS · computeXpBreakdown(stats)
  streaks.js       computeStreaks(dates)
  achievements.js  ACHIEVEMENTS · evaluateAchievements(stats, breakdown, level)
  stats.js         collectLevelStats(db, userId) — agregados SQL
  store.js         getLevelState / invalidateLevelState / persistencia de logros
backend/src/routes/level.js    GET /v1/users/:username/level
```

```
src/lib/level/tiers.mjs           mapa presentacional por rango (hex + clases)
src/components/level/
  LevelBadge.jsx      insignia: fotograma de 35 mm con perforaciones
  LevelProgress.jsx   barra de XP hacia el siguiente nivel
  LevelChip.jsx       nivel en una línea para listados
  XpBreakdown.jsx     desglose de XP por fuente
  AchievementGrid.jsx rejilla de logros (desbloqueados y pendientes)
  LevelPanel.jsx      contenido completo de la pestaña Nivel
src/components/community/
  CommentLikeButton.jsx  me gusta en reseñas
  ListLikeButton.jsx     me gusta en listas de la comunidad
```

### La insignia

Se descartó el hexágono que preveía este spec: es la forma por defecto de
cualquier sistema de niveles y no dice nada de un producto de cine. La insignia
es un **fotograma de 35 mm** —marco redondeado con cuatro perforaciones por
lado— y el número del nivel ocupa el lugar de la imagen. El color del marco es
el del rango. El numeral usa Anton, que el proyecto ya empaqueta y no usaba en
ninguna parte, para darle una voz condensada distinta de la PT Sans del resto.

## Superficie de UI

- **Cabecera de perfil**: insignia + barra de XP junto al nombre.
- **Pestaña `nivel`** nueva en `PROFILE_TAB_IDS` con desglose y logros.
- **Chip de nivel** en `MemberRow`, en el autor de las reseñas y en las listas
  de seguidores/siguiendo.
- Resumen `{ xp, level, tier }` embebido en `buildUserProfile` para que la
  cabecera no haga una petición extra.
- Corazón de me gusta en reseñas y en listas de la comunidad.
- Proxies Next: `level` añadido al `ALLOWED` de
  `src/app/api/users/[username]/[section]/route.js` y rutas nuevas de like.

## Pruebas

TDD en los módulos puros con `node --test` (`curve`, `rules`, `streaks`,
`achievements`, normalización del store) y `.test.mjs` en el frontend para el
mapa de rangos y el formateo de la insignia.
