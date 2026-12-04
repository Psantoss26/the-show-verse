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
// `backdrop-filter: blur(7px)` y una máscara con la forma de cada una. Las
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
 * Máscara SVG (como `url("data:…")`) con un rectángulo redondeado por pieza,
 * en coordenadas relativas a `bounds`.
 */
export function buildMaskImage(rects, bounds) {
  const w = round(bounds.width);
  const h = round(bounds.height);
  const shapes = rects
    .map((r) => {
      const rx = round(pieceCornerRadius(r.radius, r.width, r.height));
      return `<rect x='${round(r.left - bounds.left)}' y='${round(r.top - bounds.top)}' width='${round(r.width)}' height='${round(r.height)}' rx='${rx}'/>`;
    })
    .join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${shapes}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
