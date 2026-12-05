# Páginas de usuario: tres direcciones de marca

Fecha: 2026-11-28 · Estado: **propuesta, pendiente de elección** · Prototipos: `design-lab/user-pages-brand/` (servidor `brand-lab` en `.claude/launch.json`, puerto 4310)

## Intención

Dar a las páginas de usuario (Favoritos, Pendientes, Historial, En progreso, Completadas, Listas, Perfil, `/u/[usuario]`) un aspecto propio y reconocible. El cambio afecta al fondo, la tipografía, las animaciones y los elementos que rodean al contenido. La rejilla de portadas sigue siendo la protagonista.

**Hoy:** negro, halo radial del color de cada página (rojo en Favoritos), títulos en Anton, texto en PT Sans y cristal. Funciona, pero se parece a cualquier app oscura de cine.

## Objetivos, no-objetivos y anti-objetivos

- **Objetivo:** una identidad que se reconozca en una captura sin ver el logo. Se conserva el sistema de un color por página.
- **No-objetivo:** cambiar los datos, los filtros ni la lógica de las páginas, o rediseñar las fichas (DetailsClient/DetailModal).
- **Anti-objetivo:** fondos que tapen las portadas o que provoquen tirones al desplazar, sobre todo en la APK (90/120 Hz) y en los equipos con modo ligero (`data-sv-lite`).

## Las tres direcciones

| | A · Sala | B · Órbita | C · Cartel |
|---|---|---|---|
| Herramienta protagonista | Shader GLSL | Spline (3D) | Framer/Motion |
| Fondo | Haz de proyector animado, polvo, grano y viñeta, teñido del color de la página | Estrellas en dos capas con paralaje y aurora del color de la página | Negro cálido con grano de papel fijo y número gigante en contorno |
| Tipografía | Anton enorme con degradado de luz + JetBrains Mono (código de tiempo) | Unbounded en minúsculas + PT Sans | Anton + Instrument Serif en cursiva |
| Elementos de marca | Tira de película como separador, «Sala N», contador en código de tiempo, punto REC | Cabecera-tarjeta con escena 3D, chips de estadísticas, dock flotante entre páginas | Cinta superior con los títulos de la colección, etiqueta tipo pegatina, título que pasa a la barra |
| Animación | Letras que suben con desenfoque, reflejo del haz sobre la portada al pasar | Inclinación 3D con muelle y brillo, píldora deslizante | Título que sube por máscara, reordenación al filtrar (FLIP), cabecera ligada al desplazamiento |
| Coste en ejecución | 1 canvas a ½ resolución (se puede pausar) | Runtime de Spline (~1 MB o más) + WebGL de la escena | Casi nulo: transform/opacity |
| Riesgo | Rendimiento en la APK; hay que medirlo | La escena se hace en el editor de Spline; el runtime 2.x falla con escenas antiguas (ruta WebGPU) y hubo que usar el 1.12.98 | Poco; es el estilo más «editorial» y el que menos cine transmite |

Capturas: `design-lab/user-pages-brand/shots/` (`a-sala*.jpg`, `b-orbita*.jpg`, `c-cartel*.jpg`).

## Recomendación

**A · Sala como identidad, con el sistema de movimiento de C.**

- A es la única dirección que cuenta qué es The Show Verse (una sala de cine personal) y no solo cómo se mueve. El haz teñido amplía el halo actual por página en lugar de sustituirlo, así que el paso es natural. Mantiene Anton y añade una segunda voz (mono de código de tiempo) que sirve para cifras, fechas y duraciones en todo el producto.
- De C se toman las animaciones, que cuestan poco y ya se pueden hacer con `framer-motion` 12.43 instalado: título por máscara, contador, marca deslizante del filtro, reordenación al filtrar y título compacto en la barra al desplazar. La reordenación debe ir con `<FlipReorder>` (WAAPI), no con `layout` de framer (ver la memoria `flip-reorder-cards`).
- B se descarta como base: el runtime pesa, depende de una escena hecha a mano y compite con las portadas. Si se quiere Spline, el sitio correcto es la cabecera del **Perfil** (un logo TSV en 3D o un avatar), cargado bajo demanda y solo en escritorio.

## Si se elige A: lo que hay que decidir al construir

- El shader se escribe a mano (~40 líneas de GLSL, sin dependencia). `@paper-design/shaders-react` es la alternativa si se quieren más efectos de catálogo.
- El canvas va fijo detrás de la página, a ½ resolución, y se **pausa** con `data-sv-modal-open`, con la vista lateral abierta, con la pestaña oculta y fuera de foco. En modo ligero y con `prefers-reduced-motion` se pinta un fotograma fijo en CSS (el prototipo ya lo hace cuando no hay WebGL).
- El color sale del acento que ya tiene cada página; falta asignarlo a En progreso, Completadas y Perfil.
- Las fuentes: JetBrains Mono se añade como fuente local (`src/app/fonts.js`), solo 400 y 600.
- Hay que medir en la APK con el método de `apk-medir-dev-server` antes de darlo por bueno.
