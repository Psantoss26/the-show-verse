// Desenfoque COMPARTIDO del cristal (app de Android).
//
// En la ficha móvil, entre los botones redondos y las filas de «Detalles» hay
// ~21 piezas de cristal con `backdrop-filter: blur(7px) brightness saturate`.
// El fondo de la ficha es fijo, así que al deslizar cada pieza vuelve a
// desenfocar lo que tiene detrás en CADA fotograma, y en la WebView lo caro es
// el número de pasadas de desenfoque, no su área (medido en el teléfono a
// 120 Hz: 21 desenfoques → 17 % de fotogramas tarde; uno solo del tamaño de
// toda la zona + las 21 pasadas de color → 1-1,5 %).
//
// Así que el desenfoque se hace UNA vez: una capa detrás de las piezas con
// `backdrop-filter: blur(7px)` recortada con la forma de cada una. Las
// piezas se quedan con su brillo, su saturación y su tinte (los filtros de
// color y el desenfoque conmutan), así que el cristal se ve igual.

/** Valor de `--tw-backdrop-blur` de las piezas que comparten el desenfoque. */
export const SHARED_GLASS_BLUR = "blur(7px)";

/**
 * Filtro ENTERO del cristal de la ficha (liquidGlass.js: `backdrop-blur-[7px]
 * backdrop-saturate-[190%] backdrop-brightness-[1.06]`), tal como lo devuelve
 * getComputedStyle. La capa de la columna de info lo lleva entero y las piezas
 * que lo tienen igual se quedan SIN backdrop-filter: con solo su brillo y su
 * saturación seguían siendo una pasada cada una sobre el fondo. Medido en la
 * tablet (app, 120 Hz) al cambiar de pestaña Detalles/Producción/Sinopsis:
 * fotograma mediano 34 → 27 ms.
 */
export const SHARED_GLASS_FULL_FILTER = "blur(7px) brightness(1.06) saturate(1.9)";

/**
 * Desenfoque de las etiquetas de cristal (géneros, estado) y de los botones
 * redondos de plataformas de la ficha (`backdrop-blur-[6px]`, sin color): van
 * en su propia capa compartida. Con ellas compartidas, 27 → 21 ms.
 */
export const SHARED_CHIP_GLASS_BLUR = "blur(6px)";

/** Atributo de las piezas cuyo desenfoque lo pone la capa compartida. */
export const SHARED_GLASS_ATTR = "data-sv-glass-shared";

/**
 * Máscara de la capa cuando no hay piezas que tapar: la capa sigue montada
 * (con su `backdrop-filter`) pero no deja ver nada. Ocultarla con
 * `display: none` y volver a crearla al terminar las entradas de la ficha
 * hacía que la WebView rasterizara otra vez la portada y la enseñara borrosa
 * 1-2 fotogramas (medido en el móvil: 5 de 18 aperturas con la capa creada
 * tarde, 0 de 18 con la capa montada desde el principio).
 */
export const SHARED_GLASS_EMPTY_MASK = "linear-gradient(transparent, transparent)";

const round = (n) => Math.round(n * 100) / 100;

/**
 * Radio de la esquina de una pieza, acotado a la mitad de su lado menor
 * (`rounded-full` llega como un número enorme).
 */
export function pieceCornerRadius(radiusPx, width, height) {
  const r = Number.parseFloat(radiusPx);
  if (!Number.isFinite(r) || r <= 0) return 0;
  return Math.min(r, width / 2, height / 2);
}

/**
 * Caja que envuelve todas las piezas. `rects` en coordenadas de la ventana.
 * Devuelve null si no hay piezas.
 */
export function piecesBounds(rects) {
  if (!rects.length) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.left + r.width);
    bottom = Math.max(bottom, r.top + r.height);
  }
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Recorte de la capa (`clip-path: path(…)`) con un rectángulo redondeado por
 * pieza, en coordenadas relativas a `bounds`.
 *
 * Antes era una máscara SVG (`mask-image: url("data:…")`), pero una imagen
 * nueva se carga aparte y no está lista en el fotograma en que se pone: la
 * pieza tenía que conservar su propio desenfoque dos fotogramas más, ENCIMA
 * de su hueco ya desenfocado, y en esos fotogramas el cristal salía con el
 * filtro dos veces (más saturado). Medido en la app (2026-12-04): el marcador
 * y los botones al abrir cada ficha, y las tarjetas de Detalles · Producción ·
 * Sinopsis al cambiar de pestaña. Un `path()` se aplica en el mismo fotograma,
 * así que la pieza suelta su desenfoque a la vez que aparece su hueco.
 */
export function buildClipPath(rects, bounds) {
  const shapes = rects.map((r) => {
    const x = round(r.left - bounds.left);
    const y = round(r.top - bounds.top);
    const w = round(r.width);
    const h = round(r.height);
    const k = round(pieceCornerRadius(r.radius, r.width, r.height));
    if (!k) return `M${x} ${y}H${round(x + w)}V${round(y + h)}H${x}Z`;
    const arc = (tx, ty) => `A${k} ${k} 0 0 1 ${round(tx)} ${round(ty)}`;
    return (
      `M${round(x + k)} ${y}H${round(x + w - k)}${arc(x + w, y + k)}` +
      `V${round(y + h - k)}${arc(x + w - k, y + h)}` +
      `H${round(x + k)}${arc(x, y + h - k)}` +
      `V${round(y + k)}${arc(x + k, y)}Z`
    );
  });
  return `path('${shapes.join("")}')`;
}

/**
 * `id` de las animaciones WAAPI con las que una pieza de cristal CRECE o
 * ENCOGE por abajo con un `clip-path: inset(0 0 Npx 0 …)` (la barra de stats
 * del marcador móvil al desplegarse, ver details/MobileDetailsHero). La capa
 * compartida no la cuenta como movimiento: la pieza se queda en la capa y la
 * capa anima su hueco a la vez (buildGrowClipPaths). Soltarla le devolvía su
 * propio desenfoque, cuyo primer fotograma la WebView pinta sin fondo.
 */
export const GLASS_GROW_ANIMATION_ID = "sv-glass-grow";

/**
 * Recorte inferior (px) de un `inset()` de `clip-path`, escrito a mano o como
 * lo devuelve getComputedStyle (que acorta los valores repetidos). 0 si no es
 * un `inset()`.
 */
export function insetBottomOf(clipPath) {
  const match = /^inset\(([^)]*)\)$/.exec(String(clipPath ?? "").trim());
  if (!match) return 0;
  const values = match[1].split(/\s+round\s+/)[0].trim().split(/\s+/).map(Number.parseFloat);
  const [top = 0, , bottom = top] = values;
  return Number.isFinite(bottom) ? bottom : 0;
}

/**
 * Recortes de la capa para cada fotograma clave de la pieza `index` que crece:
 * la misma forma que buildClipPath con esa pieza recortada `insets[i]` px por
 * abajo. Mismos `bounds` en todos (los de la pieza entera) y mismos comandos,
 * así el navegador interpola un `path()` con el otro.
 */
export function buildGrowClipPaths(rects, bounds, index, insets) {
  return insets.map((inset) =>
    buildClipPath(
      rects.map((r, i) =>
        i === index ? { ...r, height: Math.max(0, r.height - inset) } : r,
      ),
      bounds,
    ),
  );
}
