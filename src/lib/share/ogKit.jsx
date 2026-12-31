// Piezas comunes de las imágenes compartibles de una ficha (next/og, Satori):
// la imagen de portada (/api/share/details-card) y las capas del vídeo
// (/api/share/details-story) se pintan con EXACTAMENTE las mismas constantes,
// el mismo cristal, los mismos iconos y el mismo fondo.
//
// Solo servidor: lee los logos de `public/` y descarga las imágenes de TMDb.

import { actionButtonFill, actionButtonSurface } from "./actionButtonGlass.js";
import { actionLabelLayout, actionLabelScale } from "./actionButtonLabel.js";
import { registerImageDownload } from "./imageDownloads.js";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  SHARE_CARD_HEIGHT as H,
  SHARE_CARD_WIDTH as W,
} from "@/lib/details/shareCard";
import { loadGoogleFonts } from "@/lib/og/googleFonts";
import { LISTS_ICON_VIEW_BOX, listsIconStrokeWidth } from "@/lib/ui/listsIconGeometry";

export { H, W };

export const TMDB = "https://image.tmdb.org/t/p";
export const FONT = "PT Sans";
// Fondo de la ficha (`bg-[#0a0a0a]`) y color de sus sombreados (`#101010`).
export const BG = "#0a0a0a";
export const SHADE = [16, 16, 16];

// --- Geometría (px de la imagen). Proporciones medidas sobre la ficha móvil.
export const POSTER_H = 1620;
// La fila de acciones (8 botones) y el marcador ocupan todo el ancho salvo un
// margen lateral: en una imagen que se ve en pequeño (historias, chats) a la
// escala exacta del teléfono se quedaban diminutos.
export const SIDE_MARGIN = 40;
export const ACTION_COUNT = 8;
export const BUTTON_GAP = 14;
export const BUTTON = Math.floor((W - SIDE_MARGIN * 2 - (ACTION_COUNT - 1) * BUTTON_GAP) / ACTION_COUNT);
// Escala del texto y los logos del marcador respecto al diseño original.
export const SCORE_SCALE = 1.2;
export const BUTTONS_TOP = 1509;
export const LOGO_MAX_W = Math.round(W * 0.85);
export const LOGO_MAX_H = 210;
export const LOGO_BOTTOM = BUTTONS_TOP - 44;
export const PANEL_TOP = BUTTONS_TOP + BUTTON + 48;
// Ancho del marcador: el de la fila de 8, aunque la fila tenga menos botones.
export const SCORE_PANEL_W = ACTION_COUNT * BUTTON + (ACTION_COUNT - 1) * BUTTON_GAP;
// Fondo ambiental: la portada desenfocada.
//
// OJO CON LOS FILTROS EN SATORI (medido): el resultado de un `filter` se recorta
// a la caja de su <img> y, además, el desenfoque se corta en el borde del
// LIENZO, donde mezcla con transparencia. Da igual cuánto sobresalga la imagen:
// un `blur` siempre oscurece los bordes de la tarjeta (54 de luminancia en el
// borde frente a 144 en el centro). Por eso debajo va una BASE opaca sin
// desenfoque —la portada de 92px ampliada, que ya es borrosa por sí sola— y el
// desenfoque encima: donde este pierde opacidad asoma la base, no el negro.
export const AMBIENT_BLUR = 32;
export const AMBIENT_FILTER = "brightness(0.62) saturate(1.15)";
// Los mismos filtros, para aplicarlos ANTES del render (ver `toneImage`).
export const AMBIENT_TONE = { brightness: 0.62, saturate: 1.15 };
export const AMBIENT = { width: W, height: H, left: 0, top: 0 };
// Marca: el ISOTIPO sin nombre (logo-TSV-sinFondo.png, 351×351). El dibujo
// visible ocupa (107..246, 115..235) del PNG; el resto es margen transparente,
// que se recorta con la caja para poder centrarlo con precisión.
export const BRAND_SOURCE = { size: 351, x: 107, y: 115, width: 139, height: 120 };
export const BRAND_HEIGHT = 72;
export const BRAND_SCALE = BRAND_HEIGHT / BRAND_SOURCE.height;
export const BRAND = {
  imageSize: Math.round(BRAND_SOURCE.size * BRAND_SCALE),
  offsetX: Math.round(BRAND_SOURCE.x * BRAND_SCALE),
  offsetY: Math.round(BRAND_SOURCE.y * BRAND_SCALE),
  width: Math.round(BRAND_SOURCE.width * BRAND_SCALE),
  height: BRAND_HEIGHT,
  top: 32,
};
// Colores de LiquidButton (rgb primario + secundario).
export const COLORS = {
  green: { rgb: [34, 197, 94], secondary: [134, 239, 172] },
  yellow: { rgb: [234, 179, 8], secondary: [253, 224, 71] },
  red: { rgb: [239, 68, 68], secondary: [252, 165, 165] },
  blue: { rgb: [59, 130, 246], secondary: [147, 197, 253] },
  purple: { rgb: [168, 85, 247], secondary: [216, 180, 254] },
  orange: { rgb: [249, 115, 22], secondary: [253, 186, 116] },
};
export const EMERALD_300 = "rgb(110, 231, 183)";
export const rgba = (rgb, alpha) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

// px de la ficha móvil -> px de la imagen (los botones miden 38px en un
// teléfono de 393px y aquí BUTTON).
export const S = BUTTON / 38;
export const px = (value) => Math.round(value * S);

// CRISTAL LÍQUIDO de la app (lib/ui/liquidGlass + LiquidGlassOpticalLayers),
// traducido a lo que Satori sabe pintar. Sin `backdrop-filter`: el desenfoque lo
// pone el fondo ambiental, que ya es la portada difuminada, igual que lo que el
// cristal de la ficha tiene detrás. Encima van las mismas capas y en el mismo
// orden que en la página, SIN borde: el canto lo dan la luz y el halo.
export const GLASS_TINT = "rgba(0, 0, 0, 0.15)"; // bg-black/15
export const GLASS_LAYERS = [
  // Luz superior (volumen).
  "radial-gradient(130% 100% at 50% 0%, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0) 68%)",
  // Especular de las esquinas.
  "linear-gradient(125deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 16%, rgba(255,255,255,0) 40%, rgba(255,255,255,0) 60%, rgba(255,255,255,0.02) 86%, rgba(255,255,255,0.04) 100%)",
  // Refracción del canto: una franja estrecha que se aclara hacia el borde.
  "radial-gradient(115% 135% at 50% 50%, rgba(255,255,255,0) 66%, rgba(255,255,255,0.04) 100%)",
  // bg-gradient-to-b from-white/[0.14] via-white/[0.03] to-black/15
  "linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 50%, rgba(0,0,0,0.15) 100%)",
].join(", ");
// LIQUID_GLASS_ELEVATION: sombra amplia hacia abajo + halo blanco tenue.
export const GLASS_ELEVATION = `0 ${px(16)}px ${px(40)}px -${px(8)}px rgba(0,0,0,0.75), 0 0 ${px(32)}px rgba(255,255,255,0.06)`;

// Iconos de lucide-react (mismos trazados, viewBox 24).
export const ICONS = {
  play: [["polygon", { points: "6 3 20 12 6 21 6 3" }]],
  music: [
    ["circle", { cx: "8", cy: "18", r: "4" }],
    ["path", { d: "M12 18V2l7 4" }],
  ],
  chart: [
    ["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
    ["path", { d: "M18 17V9" }],
    ["path", { d: "M13 17V5" }],
    ["path", { d: "M8 17v-3" }],
  ],
  eye: [
    ["path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }],
    ["circle", { cx: "12", cy: "12", r: "3" }],
  ],
  eyeOff: [
    ["path", { d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" }],
    ["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242" }],
    ["path", { d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" }],
    ["path", { d: "m2 2 20 20" }],
  ],
  star: [
    ["path", { d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" }],
  ],
  heart: [
    ["path", { d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" }],
  ],
  bookmark: [
    ["path", { d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" }],
    ["line", { x1: "12", x2: "12", y1: "7", y2: "13" }],
    ["line", { x1: "15", x2: "9", y1: "10", y2: "10" }],
  ],
  list: [
    ["path", { d: "M12 12H3" }],
    ["path", { d: "M16 6H3" }],
    ["path", { d: "M12 18H3" }],
    ["path", { d: "m16 12 5 3-5 3v-6Z" }],
  ],
  message: [["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }]],
  // Los de las secciones del vídeo.
  calendar: [
    ["path", { d: "M8 2v4" }],
    ["path", { d: "M16 2v4" }],
    ["rect", { width: "18", height: "18", x: "3", y: "4", rx: "2" }],
    ["path", { d: "M3 10h18" }],
  ],
  clock: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["polyline", { points: "12 6 12 12 16 14" }],
  ],
  info: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M12 16v-4" }],
    ["path", { d: "M12 8h.01" }],
  ],
  tv: [
    ["rect", { width: "20", height: "15", x: "2", y: "7", rx: "2", ry: "2" }],
    ["polyline", { points: "17 2 12 7 7 2" }],
  ],
  users: [
    ["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
    ["circle", { cx: "9", cy: "7", r: "4" }],
    ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }],
    ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }],
  ],
  quote: [
    ["path", { d: "M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }],
    ["path", { d: "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }],
  ],
  clapperboard: [
    ["path", { d: "M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" }],
    ["path", { d: "m6.2 5.3 3.1 3.9" }],
    ["path", { d: "m12.4 3.4 3.1 4" }],
    ["path", { d: "M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" }],
  ],
  // Los de las tarjetas de la ficha (Detalles y Producción).
  dollar: [
    ["path", { d: "M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" }],
    ["path", { d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" }],
    ["path", { d: "M12 18V6" }],
  ],
  trending: [
    ["polyline", { points: "22 7 13.5 15.5 8.5 10.5 2 17" }],
    ["polyline", { points: "16 7 22 7 22 13" }],
  ],
  badgeCheck: [
    ["path", { d: "M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" }],
    ["path", { d: "m9 12 2 2 4-4" }],
  ],
  building: [
    ["path", { d: "M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" }],
    ["path", { d: "M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" }],
    ["path", { d: "M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" }],
    ["path", { d: "M10 6h4" }],
    ["path", { d: "M10 10h4" }],
    ["path", { d: "M10 14h4" }],
    ["path", { d: "M10 18h4" }],
  ],
  trophy: [
    ["path", { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6" }],
    ["path", { d: "M18 9h1.5a2.5 2.5 0 0 0 0-5H18" }],
    ["path", { d: "M4 22h16" }],
    ["path", { d: "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" }],
    ["path", { d: "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" }],
    ["path", { d: "M18 2H6v7a6 6 0 0 0 12 0V2Z" }],
  ],
  film: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M7 3v18" }],
    ["path", { d: "M3 7.5h4" }],
    ["path", { d: "M3 12h18" }],
    ["path", { d: "M3 16.5h4" }],
    ["path", { d: "M17 3v18" }],
    ["path", { d: "M17 7.5h4" }],
    ["path", { d: "M17 16.5h4" }],
  ],
  layers: [
    ["path", { d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" }],
    ["path", { d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" }],
    ["path", { d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" }],
  ],
  arrowLeft: [
    ["path", { d: "m12 19-7-7 7-7" }],
    ["path", { d: "M19 12H5" }],
  ],
  arrowRight: [
    ["path", { d: "M5 12h14" }],
    ["path", { d: "m12 5 7 7-7 7" }],
  ],
  monitorPlay: [
    ["path", { d: "M10 7.75a.75.75 0 0 1 1.142-.638l3.664 2.249a.75.75 0 0 1 0 1.278l-3.664 2.25a.75.75 0 0 1-1.142-.64z" }],
    ["path", { d: "M12 17v4" }],
    ["path", { d: "M8 21h8" }],
    ["rect", { x: "2", y: "3", width: "20", height: "14", rx: "2" }],
  ],
};

// Encuadre de los iconos que en la ficha no van tal cual: el de listas ampliado
// (`ListsIcon`) y el centrado óptico del corazón (1/24 abajo) y del globo de
// reseñas (1/24 a la derecha y abajo), como en `DetailActionsRow`. Satori recorta
// lo que sale del `viewBox` y la punta del de listas se pasa medio píxel: `bleed`
// agranda el lienzo por cada lado sin mover ni escalar el dibujo.
const ICON_FRAMES = {
  list: { viewBox: LISTS_ICON_VIEW_BOX, strokeWidth: listsIconStrokeWidth(2), bleed: 1 / 24 },
  heart: { viewBox: "0 -1 24 24" },
  message: { viewBox: "-1 -1 24 24" },
};

export function Icon({ name, size, color, filled = false, style }) {
  const nodes = ICONS[name] || [];
  const { viewBox = "0 0 24 24", strokeWidth = 2, bleed = 0 } = ICON_FRAMES[name] || {};
  const [x, y, w, h] = viewBox.split(" ").map(Number);
  const canvas = size * (1 + 2 * bleed);
  return (
    <svg
      width={canvas}
      height={canvas}
      viewBox={`${x - w * bleed} ${y - h * bleed} ${w * (1 + 2 * bleed)} ${h * (1 + 2 * bleed)}`}
      fill={filled ? color : "none"}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={bleed ? { margin: -size * bleed, ...style } : style}
    >
      {nodes.map(([Tag, attrs], index) => (
        <Tag key={index} {...attrs} />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- imágenes

export function imageSize(buffer) {
  const bytes = new Uint8Array(buffer);
  // PNG: cabecera IHDR.
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(buffer);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  // JPEG: primer marcador SOF.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return {
          height: (bytes[offset + 5] << 8) | bytes[offset + 6],
          width: (bytes[offset + 7] << 8) | bytes[offset + 8],
        };
      }
      offset += 2 + length;
    }
  }
  return null;
}

export function mimeOf(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  return null;
}

// --- Ajuste de tamaño (sharp).
//
// QUIÉN SE LLEVA EL TIEMPO: el render de resvg (WASM), no las descargas. Una
// portada `original` de TMDb mide 2000×3000 y resvg la decodifica y remuestrea
// entera aunque se pinte a 1080 de ancho: medido, ~390 ms de render frente a
// ~190 ms con la misma imagen ya reducida a 1080. Por eso cada imagen se
// reduce a lo que de verdad ocupa en el lienzo (`maxWidth`/`maxHeight`, sin
// ampliar) antes de pasársela. Si sharp no estuviera (es una dependencia
// opcional de Next), se usa la imagen tal cual: más lento, mismo resultado.
let sharpPromise = null;
export function loadSharp() {
  if (!sharpPromise) {
    sharpPromise = import("sharp").then((mod) => mod.default || mod).catch(() => null);
  }
  return sharpPromise;
}

async function fitBuffer(buffer, mime, fit) {
  const { maxWidth, maxHeight } = fit || {};
  const size = imageSize(buffer);
  const tooWide = maxWidth && size?.width > maxWidth;
  const tooTall = maxHeight && size?.height > maxHeight;
  if (!size || (!tooWide && !tooTall)) return { buffer, mime, size };
  const sharp = await loadSharp();
  if (!sharp) return { buffer, mime, size };
  try {
    const pipeline = sharp(Buffer.from(buffer)).resize({
      width: maxWidth || undefined,
      height: maxHeight || undefined,
      fit: "inside",
      withoutEnlargement: true,
    });
    // Los PNG (logos) conservan el canal alfa; las fotos, JPEG casi sin
    // pérdida: se vuelven a comprimir al final igualmente.
    const { data, info } = await (mime === "image/png"
      ? pipeline.png({ compressionLevel: 2 })
      : pipeline.jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    ).toBuffer({ resolveWithObject: true });
    return { buffer: data, mime, size: { width: info.width, height: info.height } };
  } catch {
    return { buffer, mime, size };
  }
}

// --- Filtros aplicados de antemano.
//
// `filter: brightness() saturate()` sobre las capas del fondo, que ocupan el
// lienzo entero, costaba ~270 ms de cada imagen en resvg (medido). Se aplican
// aquí, sobre la foto pequeña, y el componente pinta la imagen sin filtro.
// Se aplican en RGB LINEAL, que es como los pintaba resvg (los filtros SVG) y
// con lo que se ajustaron estos valores. Desde Next 16.5 el `filter` de
// ImageResponse sale más oscuro: solo queda de reserva, sin sharp. Se pasa a
// lineal, se desenfoca en 16 bits y se aplica la matriz antes de volver a sRGB.
// Desenfoque y matriz son lineales, así que el orden no altera el resultado.
const SRGB_TO_LINEAR = new Uint16Array(256);
for (let value = 0; value < 256; value += 1) {
  const c = value / 255;
  SRGB_TO_LINEAR[value] = Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
}
const SRGB_IDENTITY = Uint8Array.from({ length: 65536 }, (_, value) => Math.round(value / 257));
let linearToSrgb = null;
function linearToSrgbTable() {
  if (!linearToSrgb) {
    linearToSrgb = new Uint8Array(65536);
    for (let value = 0; value < 65536; value += 1) {
      const c = value / 65535;
      linearToSrgb[value] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
    }
  }
  return linearToSrgb;
}

// Matriz de `brightness(b) saturate(s)` (Filter Effects, feColorMatrix).
function toneMatrix({ brightness = 1, saturate = 1 }) {
  const s = saturate;
  return [
    [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
  ].map((row) => row.map((value) => value * brightness));
}

/**
 * `tone`: { brightness, saturate, blur, box, lastRow, srgb }. `blur` va en px del LIENZO (el
 * de `filter: blur()`) y se pasa a px de la foto con lo que se amplía al
 * cubrir `box` ({ width, height }, `objectFit: cover`).
 */
const LAST_ROW_HEIGHT = 64;

async function toneImage(image, tone) {
  const sharp = await loadSharp();
  if (!sharp || !tone) return image;
  try {
    const { data, info } = await sharp(image.buffer)
      .removeAlpha()
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    const pixels = width * height;
    let linear = new Uint16Array(pixels * 3);
    // `srgb`: desenfoque y filtros sobre los valores sRGB, como los `filter`
    // CSS de Chrome (lo que hay que imitar cuando la capa copia una página).
    const toLinear = tone.srgb ? (value) => value * 257 : (value) => SRGB_TO_LINEAR[value];
    for (let index = 0; index < pixels * 3; index += 1) linear[index] = toLinear(data[index]);

    if (tone.blur) {
      const box = tone.box || { width: W, height: H };
      const scale = Math.max(box.width / width, box.height / height);
      const sigma = Math.max(0.3, tone.blur / scale);
      // `rgb16` de entrada a salida: sin él, sharp pasa la imagen a 8 bits
      // por el camino y devuelve valores ~256 veces menores (casi negro).
      const blurred = await sharp(linear, { raw: { width, height, channels: 3 } })
        .pipelineColourspace("rgb16")
        .blur(sigma)
        .toColourspace("rgb16")
        .raw({ depth: "ushort" })
        .toBuffer();
      linear = new Uint16Array(blurred.buffer, blurred.byteOffset, pixels * 3);
    }

    const [r, g, b] = toneMatrix(tone);
    const toSrgb = tone.srgb ? SRGB_IDENTITY : linearToSrgbTable();
    const out = Buffer.alloc(pixels * 3);
    const clamp = (value) => (value <= 0 ? 0 : value >= 65535 ? 65535 : Math.round(value));
    for (let index = 0; index < pixels * 3; index += 3) {
      const R = linear[index];
      const G = linear[index + 1];
      const B = linear[index + 2];
      out[index] = toSrgb[clamp(r[0] * R + r[1] * G + r[2] * B)];
      out[index + 1] = toSrgb[clamp(g[0] * R + g[1] * G + g[2] * B)];
      out[index + 2] = toSrgb[clamp(b[0] * R + b[1] * G + b[2] * B)];
    }
    // `lastRow`: solo la última fila, repetida (LAST_ROW_HEIGHT px), para
    // estirarla en el render. Un `transform: scaleY()` grande rompe el
    // rasterizado de Satori, y una fila de 1 px ampliada deja una raya al final.
    let pipeline = sharp(out, { raw: { width, height, channels: 3 } });
    if (tone.lastRow) {
      const row = await pipeline.extract({ left: 0, top: height - 1, width, height: 1 }).raw().toBuffer();
      pipeline = sharp(Buffer.concat(Array.from({ length: LAST_ROW_HEIGHT }, () => row)), {
        raw: { width, height: LAST_ROW_HEIGHT, channels: 3 },
      });
    }
    const buffer = await pipeline.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
    const size = tone.lastRow ? { width, height: LAST_ROW_HEIGHT } : { width, height };
    return { buffer, mime: "image/jpeg", size, toned: true };
  } catch {
    return image;
  }
}

// --- Caché de imágenes de TMDb por proceso.
//
// La imagen y el vídeo piden las mismas portadas (la del fondo, el logo…), y
// volver a compartir el mismo título o abrir la hoja en otra pestaña las
// repetía. Dos niveles: la descarga (por URL) y cada versión ya reducida o
// tratada. Con tope de entradas y de tiempo: las rutas de TMDb no cambian de
// contenido, pero no hace falta guardarlas para siempre.
const IMAGE_CACHE_MAX = 80;
const IMAGE_CACHE_TTL = 30 * 60_000;
const downloadCache = new Map();
const imageCache = new Map();

function remember(cache, max, key, value) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > max) cache.delete(cache.keys().next().value);
}

// Guarda la promesa de `start()` por `key`; un resultado vacío (fallo de red,
// tiempo agotado) no se guarda y el siguiente intento vuelve a probar.
function cachedPromise(cache, key, start) {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < IMAGE_CACHE_TTL) {
    remember(cache, IMAGE_CACHE_MAX, key, cached);
    return cached.promise;
  }
  const entry = { at: Date.now(), promise: start() };
  remember(cache, IMAGE_CACHE_MAX, key, entry);
  entry.promise.then((value) => {
    if (!value && cache.get(key) === entry) cache.delete(key);
  });
  return entry.promise;
}

/** Descarga una imagen tal cual (`{ buffer, mime }`), con la caché de las demás. */
export function download(url, timeout) {
  return cachedPromise(downloadCache, url, async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      if (!res.ok) return null;
      const buffer = await res.arrayBuffer();
      const mime = mimeOf(buffer);
      if (!mime || buffer.byteLength > 12_000_000) return null;
      return { buffer, mime };
    } catch {
      return null;
    }
  });
}

async function prepareImage(url, timeout, fit, tone) {
  const raw = await download(url, timeout);
  if (!raw) return null;
  let image = await fitBuffer(raw.buffer, raw.mime, fit);
  if (tone) image = await toneImage(image, tone);
  return {
    src: `data:${image.mime};base64,${Buffer.from(image.buffer).toString("base64")}`,
    size: image.size,
    toned: Boolean(image.toned),
  };
}

/**
 * Descarga una imagen como data URI (lo que espera Satori) con su tamaño.
 * `fit`: `{ maxWidth, maxHeight }` del hueco que ocupa en el lienzo.
 * `tone`: filtros que se aplican aquí en vez de en el render (ver
 * `toneImage`); la imagen vuelve con `toned: true` si se aplicaron, y si no
 * (sin sharp) el componente debe poner el `filter` CSS de siempre.
 */
export function fetchImage(url, timeout, fit = null, tone = null) {
  const key = `${url}|${fit?.maxWidth || 0}x${fit?.maxHeight || 0}|${tone ? JSON.stringify(tone) : ""}`;
  return cachedPromise(imageCache, key, () => prepareImage(url, timeout, fit, tone));
}

// Lo más ancho que se pinta una foto: el lienzo entero.
const FULL_WIDTH = { maxWidth: W };

// --- Salida.
//
// ImageResponse devuelve PNG: con una foto a sangre son ~4 MB, que en el
// móvil tardaban más en llegar que en generarse, y el navegador aún tenía que
// pasarlos a JPEG para compartir. Las imágenes OPACAS salen en JPEG
// (~0,6 MB, 4:4:4 para que el texto no se emborrone); las capas
// transparentes del vídeo siguen en PNG.
async function encodeOutput(imageResponse, { jpeg }) {
  const png = Buffer.from(await imageResponse.arrayBuffer());
  if (!jpeg) return { body: png, type: "image/png" };
  const sharp = await loadSharp();
  if (!sharp) return { body: png, type: "image/png" };
  try {
    const body = await sharp(png).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
    return { body, type: "image/jpeg" };
  } catch {
    return { body: png, type: "image/png" };
  }
}

// --- Caché de imágenes generadas.
//
// Mismo cuerpo de petición → misma imagen. La hoja de compartir puede pedirla
// por adelantado (al pasar por el botón) y otra vez al abrirse: la segunda
// petición se engancha a la primera en vez de pintarla de nuevo.
const RENDER_CACHE_MAX = 24;
const RENDER_CACHE_TTL = 10 * 60_000;
const renderCache = new Map();

/**
 * Responde con la imagen que pinta `render()` (una ImageResponse), en JPEG si
 * `jpeg` y guardada por `key` (la ruta y el cuerpo de la petición).
 */
export async function shareImageResponse(key, render, { jpeg = false } = {}) {
  let entry = renderCache.get(key);
  if (!entry || Date.now() - entry.at > RENDER_CACHE_TTL) {
    entry = {
      at: Date.now(),
      promise: Promise.resolve()
        .then(render)
        .then((response) => (response ? encodeOutput(response, { jpeg }) : null)),
    };
    remember(renderCache, RENDER_CACHE_MAX, key, entry);
    entry.promise.catch(() => null).then((result) => {
      if (!result && renderCache.get(key) === entry) renderCache.delete(key);
    });
  } else {
    remember(renderCache, RENDER_CACHE_MAX, key, entry);
  }
  const result = await entry.promise;
  if (!result) return null;
  return new Response(new Uint8Array(result.body), {
    headers: {
      "Content-Type": result.type,
      "Cache-Control": "private, no-store",
      // Para descargarla por URL en la app de Android (/api/share/export/[id]).
      ...(jpeg ? { "X-Share-Image-Id": registerImageDownload(result) } : {}),
    },
  });
}

// Póster a la máxima calidad; si el original no llega a tiempo, w780.
export async function loadPoster(posterPath) {
  if (!posterPath) return null;
  return (
    (await fetchImage(`${TMDB}/original${posterPath}`, 6000, FULL_WIDTH)) ||
    fetchImage(`${TMDB}/w780${posterPath}`, 4000)
  );
}

// El fondo ambiental va desenfocado: basta una versión pequeña. La base (ver
// AMBIENT_BLUR) usa la mínima, cuya ampliación ya es un desenfoque.
//
// Con `tone`, vienen ya desenfocadas y atenuadas (ver `toneImage`):
// `loadAmbientLayers` da las dos capas de `AmbientBackground` así. La base sin
// tratar (`loadAmbientBase` sin `tone`) es la continuación del póster de
// `PosterWithContinuation`, que se pinta tal cual.
export function loadAmbient(posterPath, tone = null) {
  return posterPath ? fetchImage(`${TMDB}/w342${posterPath}`, 4000, null, tone) : null;
}

export function loadAmbientBase(posterPath, tone = null) {
  return posterPath ? fetchImage(`${TMDB}/w92${posterPath}`, 4000, null, tone) : null;
}

/** Las dos capas de `AmbientBackground`, ya con sus filtros. */
export function loadAmbientLayers(posterPath) {
  return Promise.all([
    loadAmbient(posterPath, { ...AMBIENT_TONE, blur: AMBIENT_BLUR }),
    loadAmbientBase(posterPath, AMBIENT_TONE),
  ]);
}

// Bandas de la portada de un episodio (stills 16:9 a lo ancho de la imagen):
// w1280 basta para 1080 px; si no llega a tiempo, w780.
export async function loadStill(stillPath) {
  if (!stillPath) return null;
  return (
    (await fetchImage(`${TMDB}/w1280${stillPath}`, 5000, FULL_WIDTH)) ||
    fetchImage(`${TMDB}/w780${stillPath}`, 4000)
  );
}

// Fondo de las secciones del VÍDEO: la portada RECONOCIBLE (apenas difuminada),
// así que hace falta más resolución que para el ambiental.
export async function loadStoryPoster(posterPath, tone = null) {
  if (!posterPath) return null;
  return (
    (await fetchImage(`${TMDB}/w780${posterPath}`, 5000, null, tone)) ||
    fetchImage(`${TMDB}/w342${posterPath}`, 4000, null, tone)
  );
}

// TMDb sirve los logos SVG también como PNG cambiando la extensión; Satori
// necesita un raster con tamaño conocido para encajarlo.
export async function loadLogo(logoPath) {
  if (!logoPath) return null;
  const pngPath = logoPath.replace(/\.svg$/i, ".png");
  const image =
    (await fetchImage(`${TMDB}/original${pngPath}`, 5000, { maxWidth: LOGO_MAX_W, maxHeight: LOGO_MAX_H * 2 })) ||
    (await fetchImage(`${TMDB}/w500${pngPath}`, 4000));
  return image?.size?.width && image.size.height ? image : null;
}

// Logos locales del marcador y de la marca, leídos una vez por proceso.
export const LOCAL_ASSETS = {
  tmdb: { file: "logo-TMDb.png", mime: "image/png" },
  trakt: { file: "logo-Trakt.png", mime: "image/png" },
  imdb: { file: "logo-IMDb.png", mime: "image/png" },
  brand: { file: "logo-TSV-sinFondo.png", mime: "image/png" },
};
let localAssetsPromise = null;

export function loadLocalAssets() {
  if (!localAssetsPromise) {
    localAssetsPromise = Promise.all(
      Object.entries(LOCAL_ASSETS).map(async ([key, { file, mime }]) => {
        try {
          const data = await readFile(path.join(process.cwd(), "public", file));
          return [key, `data:${mime};base64,${data.toString("base64")}`];
        } catch {
          return [key, null];
        }
      }),
    ).then((entries) => Object.fromEntries(entries));
  }
  return localAssetsPromise;
}

// ------------------------------------------------------------------- piezas

/** Ancho de un botón de la fila: el ampliado (`wide`) ocupa dos y su hueco. */
export const actionButtonWidth = (button, size = BUTTON) =>
  button?.wide ? size * 2 + BUTTON_GAP : size;

// `labelScale`: tamaño del número, común a toda la fila (actionLabelScale).
export function ActionButton({ button, size = BUTTON, labelScale = actionLabelScale([button]) }) {
  const color = COLORS[button.color];
  const isSolid = button.variant === "solid";
  const isActive = button.variant === "active" && color;
  const isDisabled = button.variant === "disabled";

  const foreground = isSolid
    ? "#000000"
    : isActive
      ? rgba(color.secondary, 1)
      : isDisabled
        ? "rgba(255, 255, 255, 0.3)"
        : "#e4e4e7";

  // Misma receta que los botones de acción de la ficha (`.sv-lg-btn`), sin
  // bordes: ver actionButtonGlass.js.
  const surface = actionButtonSurface(button, color, px);

  const fill = isActive && Number.isFinite(button.fill) && button.fill > 0 ? Math.min(100, button.fill) : 0;
  const iconSize = Math.round(size * 0.46);
  const width = actionButtonWidth(button, size);
  const iconColor = button.iconColor === "emerald" ? EMERALD_300 : foreground;
  const labelLayout =
    button.label && !button.wide ? actionLabelLayout(button.label, button.labelSuffix, size, labelScale) : null;

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width,
        height: size,
        borderRadius: size,
        // Satori no admite propiedades a `undefined`: `surface` solo trae las que existen.
        ...surface,
        overflow: "hidden",
      }}
    >
      {fill ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: "100%",
            height: `${fill}%`,
            display: "flex",
            ...actionButtonFill(color, px),
          }}
        />
      ) : null}
      {button.wide ? (
        // PÍLDORA AMPLIADA (visionado): el ojo y el estado escrito al lado —
        // "45%", "100%", "2 veces", "Vista"—, con el relleno de progreso detrás.
        <div style={{ display: "flex", alignItems: "center", lineHeight: 1 }}>
          {button.icon ? <Icon name={button.icon} size={iconSize} color={iconColor} /> : null}
          {button.label ? (
            <div style={{ display: "flex", alignItems: "baseline", marginLeft: Math.round(size * 0.14), color: foreground }}>
              <span style={{ fontSize: Math.round(size * 0.4), fontWeight: 700, letterSpacing: -1 }}>{button.label}</span>
              {button.labelSuffix ? (
                <span
                  style={{
                    fontSize: Math.round(size * (button.labelSuffix.trim().length > 1 ? 0.24 : 0.2)),
                    fontWeight: 700,
                    color: "#ffffff",
                    marginLeft: 1,
                    whiteSpace: "pre",
                  }}
                >
                  {button.labelSuffix}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : button.label ? (
        <div style={{ position: "absolute", left: 0, top: 0, width: size, height: size, display: "flex" }}>
          <span style={{ ...labelLayout.number, fontWeight: 700, color: foreground }}>{button.label}</span>
          {labelLayout.suffix ? (
            <span style={{ ...labelLayout.suffix, fontWeight: 700, color: "#ffffff" }}>{button.labelSuffix}</span>
          ) : null}
        </div>
      ) : (
        <Icon
          name={button.icon}
          size={iconSize}
          color={iconColor}
          filled={button.icon === "play" ? isSolid : !!button.filledIcon}
          // El triángulo de "play" se centra ópticamente, como `ml-0.5` en la ficha.
          style={button.icon === "play" ? { marginLeft: 5 } : undefined}
        />
      )}
    </div>
  );
}

export const scoreSize = (value) => Math.round(value * SCORE_SCALE);
export const SCORE_LOGOS = {
  tmdb: { width: scoreSize(72), height: scoreSize(52) },
  trakt: { width: scoreSize(52), height: scoreSize(52) },
  imdb: { width: scoreSize(100), height: scoreSize(50) },
};

export function ScoreBadge({ logo, size, score }) {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} width={size.width} height={size.height} alt="" style={{ objectFit: "contain" }} />
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", marginLeft: scoreSize(22), lineHeight: 1 }}>
        <div style={{ display: "flex", fontSize: scoreSize(50), fontWeight: 700, color: "rgba(255, 255, 255, 0.9)", letterSpacing: -1 }}>
          {score.value}
        </div>
        {score.votes ? (
          <div style={{ display: "flex", fontSize: scoreSize(29), fontWeight: 700, color: "rgba(255, 255, 255, 0.62)", marginTop: scoreSize(6), letterSpacing: 1 }}>
            {score.votes}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// Logo del título encajado en su caja máxima, apoyado sobre la fila de
// acciones; sin logo, el título en texto (salvo que la portada ya lo traiga).
// Alto del antetítulo con su margen (32 px de letra + 22 de aire).
const KICKER_H = 64;

export function TitleArt({ card, logo, bottom = LOGO_BOTTOM }) {
  let box = null;
  if (logo) {
    const ratio = logo.size.width / logo.size.height;
    const width = Math.min(LOGO_MAX_W, LOGO_MAX_H * ratio);
    box = { width: Math.round(width), height: Math.round(width / ratio) };
  }
  if (!box && !card.showTitle) return null;
  const height = box ? box.height : 220;
  const kickerH = card.kicker ? KICKER_H : 0;
  // Antetítulo (episodios: «Episodio N · Temporada M»), como en la cabecera
  // móvil: pequeño, en mayúsculas y espaciado, justo encima del nombre.
  const kicker = card.kicker ? (
    <div
      style={{
        display: "flex",
        marginBottom: 22,
        fontSize: 32,
        fontWeight: 700,
        letterSpacing: 6,
        textTransform: "uppercase",
        color: "rgba(212,212,216,0.95)",
        textShadow: "0 2px 16px rgba(0,0,0,0.9)",
      }}
    >
      {card.kicker}
    </div>
  ) : null;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        width: W,
        top: bottom - height - kickerH,
        height: height + kickerH,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
      }}
    >
      {kicker}
      {box ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo.src}
          width={box.width}
          height={box.height}
          // Sin `drop-shadow`: Satori lo recorta a la caja del logo y sobre
          // portadas claras se veía un rectángulo oscuro con una línea
          // horizontal en su borde. El contraste lo da el fondo, que se
          // oscurece hacia abajo (ver los sombreados de Card).
          alt=""
        />
      ) : (
        <div
          style={{
            display: "flex",
            maxWidth: "88%",
            textAlign: "center",
            justifyContent: "center",
            fontSize: card.title.length > 28 ? 66 : 84,
            fontWeight: 700,
            lineHeight: 1.08,
            textShadow: "0 4px 28px rgba(0,0,0,0.9)",
          }}
        >
          {card.title}
        </div>
      )}
    </div>
  );
}


// Tipografía de la ficha (PT Sans: solo trae 400 y 700).
export function loadShareFonts() {
  return loadGoogleFonts([
    { name: FONT, query: "PT+Sans:wght@400", weight: 400 },
    { name: FONT, query: "PT+Sans:wght@700", weight: 700 },
  ]);
}

// Fondo ambiental: la misma portada difuminada y atenuada que la ficha pinta
// detrás de todo (`.hero-bg-base`). Es lo que el cristal de los botones y de los
// paneles tiene detrás. Base opaca + desenfoque: ver AMBIENT_BLUR.
export function AmbientBackground({ ambient, ambientBase }) {
  return (
    <>
      {ambientBase ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={ambientBase.src}
          width={W}
          height={H}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: W,
            height: H,
            objectFit: "cover",
            ...(ambientBase.toned ? {} : { filter: AMBIENT_FILTER }),
          }}
        />
      ) : null}
      {ambient ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={ambient.src}
          width={AMBIENT.width}
          height={AMBIENT.height}
          alt=""
          style={{
            position: "absolute",
            top: AMBIENT.top,
            left: AMBIENT.left,
            width: AMBIENT.width,
            height: AMBIENT.height,
            objectFit: "cover",
            ...(ambient.toned ? {} : { filter: `blur(${AMBIENT_BLUR}px) ${AMBIENT_FILTER}` }),
          }}
        />
      ) : null}
    </>
  );
}

// Marca: el isotipo, centrado arriba. El PNG trae mucho margen transparente: se
// recorta con la caja (ver BRAND).
export function Brand({ src }) {
  if (!src) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: BRAND.top,
        left: Math.round((W - BRAND.width) / 2),
        width: BRAND.width,
        height: BRAND.height,
        display: "flex",
        overflow: "hidden",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        width={BRAND.imageSize}
        height={BRAND.imageSize}
        alt=""
        style={{ position: "absolute", left: -BRAND.offsetX, top: -BRAND.offsetY }}
      />
    </div>
  );
}

// --- PÓSTER CON EL TÍTULO IMPRESO (colecciones, y temporadas o títulos cuyo
// póster ya trae el texto). Va A SANGRE, a todo el ancho y con su proporción,
// pero NO con el fundido largo ni el sombreado de la ficha: abajo suelen estar
// el título y los rótulos («COLECCIÓN», «SEASON 1»…), y ese fundido los dejaba
// a medio desvanecer. El póster SUBE lo justo para que su final caiga un poco
// por debajo de lo primero que va encima (la vista previa de la colección, la
// fila de acciones de la ficha) y el fundido del borde inferior es CORTO y pasa
// casi entero bajo esa fila.

// Fundido del borde inferior: empieza FADE_LEAD por encima de lo que va encima
// (`stackTop`) y acaba FADE_TAIL por debajo, que es donde termina el póster.
export const POSTER_FADE_LEAD = 40;
export const POSTER_FADE_TAIL = 34;
// Lo máximo que se recorta arriba: un póster más alargado que 2:3 cede el resto
// por abajo (bajo la fila) en vez de perder más cabeza.
export const POSTER_MAX_SHIFT = 140;
// Hasta dónde se ve el reflejo del póster bajo la costura.
export const MIRROR_FADE_PX = 150;

/** Encaje del póster a sangre de proporción `ratio` (alto/ancho) sobre `stackTop`. */
export function posterFit({ ratio = 1.5, stackTop, tail = POSTER_FADE_TAIL }) {
  const height = Math.round(W * ratio);
  // Dónde debería acabar el póster y cuánto hay que subirlo para ello (nada si
  // ya cabe: un póster más bajo no se baja, se queda pegado arriba).
  const end = stackTop + tail;
  const shift = Math.max(0, Math.min(POSTER_MAX_SHIFT, height - end));
  const bottom = height - shift;
  const fadeStart = Math.max(0, Math.min(bottom, stackTop) - POSTER_FADE_LEAD);
  return {
    height,
    top: -shift,
    // Recorte arriba y lo que tapa la fila del póster (px de imagen).
    cropTop: shift,
    covered: Math.max(0, bottom - stackTop),
    // Fundido en px del PROPIO póster (la máscara va en la imagen).
    fadeStart: fadeStart + shift,
    fadeEnd: height,
  };
}

// COSTURA SIN ESCALÓN. Debajo del póster no va otra imagen (el fondo ambiental
// es la portada sin texto, de otro tono: el fundido dejaba un escalón visible),
// sino la CONTINUACIÓN del propio póster: su versión diminuta (w92, `coverBlur`)
// ampliada —borrosa por sí sola— detrás del póster nítido y, bajo la costura,
// su REFLEJO vertical. En la costura las dos muestran la misma fila del póster,
// así que no hay corte; el nítido se funde con una versión borrosa de SÍ MISMO.
// Sin `filter: blur` a propósito: en Satori el desenfoque se recorta al borde
// de cada imagen y lo oscurece, justo en la costura.
export function PosterWithContinuation({ cover, coverBlur, fit }) {
  const fade = (fit.fadeStart / fit.height) * 100;
  const mid = fade + (100 - fade) * 0.45;
  const posterBottom = fit.top + fit.height;

  return (
    <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex" }}>
      {/* La continuación del póster: borroso detrás y reflejado debajo,
          oscureciéndose desde la costura hacia lo que va encima. */}
      {coverBlur ? (
        <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverBlur.src}
            width={W}
            height={fit.height}
            alt=""
            style={{ position: "absolute", top: fit.top, left: 0, width: W, height: fit.height, objectFit: "cover" }}
          />
          <div
            style={{
              position: "absolute",
              top: posterBottom,
              left: 0,
              width: W,
              height: Math.max(0, H - posterBottom),
              display: "flex",
              overflow: "hidden",
            }}
          >
            {/* Volteado: la fila de arriba de esta caja es la última del póster. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverBlur.src}
              width={W}
              height={fit.height}
              alt=""
              style={{ position: "absolute", top: 0, left: 0, width: W, height: fit.height, objectFit: "cover", transform: "scaleY(-1)" }}
            />
          </div>
          <div
            style={{
              position: "absolute",
              top: posterBottom,
              left: 0,
              width: W,
              height: Math.max(0, H - posterBottom),
              display: "flex",
              // El reflejo solo hace falta junto a la costura: más abajo se leería
              // el texto del póster al revés. Transparente en la costura y casi
              // opaco a ~150 px (`MIRROR_FADE_PX`).
              backgroundImage: `linear-gradient(180deg, ${rgba(SHADE, 0)} 0px, ${rgba(SHADE, 0.6)} ${Math.round(MIRROR_FADE_PX * 0.45)}px, ${rgba(SHADE, 0.92)} ${MIRROR_FADE_PX}px, ${rgba(SHADE, 1)} ${Math.round(MIRROR_FADE_PX * 1.6)}px)`,
            }}
          />
        </div>
      ) : null}

      {/* El póster a sangre, con su proporción (solo cede `cropTop` arriba),
          fundido por máscara: no se oscurece hacia negro, se vuelve
          transparente y deja ver su continuación. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.src}
        width={W}
        height={fit.height}
        alt=""
        style={{
          position: "absolute",
          top: fit.top,
          left: 0,
          width: W,
          height: fit.height,
          objectFit: "cover",
          maskImage: `linear-gradient(180deg, #000 0%, #000 ${fade}%, rgba(0,0,0,0.55) ${mid}%, rgba(0,0,0,0) 100%)`,
        }}
      />
    </div>
  );
}

// --- PIE DEL PÓSTER DE LA TEMPORADA: el de su página móvil (MobileHeroCover
// con `blurredUnderlay` y la franja corta de SeasonDetailsClient), capa por
// capa y a la escala de la imagen (`EDGE_SCALE`, el teléfono de 400 px a
// 1080). El póster NO se desvanece: llega nítido a su borde y encima entra
// poco a poco (smootherstep) una copia difuminada que lo prolonga hacia abajo
// estirando su última fila; detrás, su parte central muy difuminada y
// oscurecida hasta el pie, y un velo suave bajo los botones. Los desenfoques
// vienen hechos de sharp (`loadPosterEdgeLayers`): el `blur` de Satori se
// recorta a la caja de cada imagen y oscurece sus bordes.
const EDGE_SCALE = W / 400;
const edgePx = (value) => Math.round(value * EDGE_SCALE);
// Medidas de la página (px CSS del teléfono).
export const SEASON_EDGE = Object.freeze({ bandPx: 44, shadeLeadPx: 32 });
const EDGE_EXTEND_PX = 100; // MOBILE_COVER_EXTEND_SHORT_PX
const EDGE_EXTEND_BLUR = 12;
const EDGE_UNDERLAY_BLUR = 32;
const EDGE_SCALE_X = 1.12; // MOBILE_COVER_EXTEND_SCALE_X
// El borde de la portada cae a ~77 % del alto de los botones (la página:
// botones de 48 px, borde 37 px por debajo de su parte de arriba).
export const SEASON_EDGE_TAIL = Math.round(BUTTON * 0.77);

const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);
// Sin paradas a 0 del todo: Satori, al acercarse a una parada transparente,
// deja pasar de más (una raya clara justo antes); 0,001 no se ve.
const maskStop = (alpha, at) => `rgba(0,0,0,${Math.max(alpha, 0.001).toFixed(3)}) ${Math.round(at)}px`;

/**
 * Las copias difuminadas del pie, ya tratadas: prolongación, fondo y la
 * última fila de la prolongación (la que se estira hacia abajo).
 */
export function loadPosterEdgeLayers(posterPath) {
  if (!posterPath) return Promise.resolve([null, null, null]);
  const box = { width: Math.round(W * EDGE_SCALE_X), height: 1 };
  return Promise.all([
    fetchImage(`${TMDB}/w342${posterPath}`, 4000, null, { blur: edgePx(EDGE_EXTEND_BLUR), box, srgb: true }),
    fetchImage(`${TMDB}/w342${posterPath}`, 4000, null, {
      blur: edgePx(EDGE_UNDERLAY_BLUR),
      brightness: 0.7,
      saturate: 1.15,
      box,
      srgb: true,
    }),
    fetchImage(`${TMDB}/w342${posterPath}`, 4000, null, { blur: edgePx(EDGE_EXTEND_BLUR), box, srgb: true, lastRow: true }),
  ]);
}

export function PosterWithBlurredEdge({ cover, extend, extendRow, underlay, fit, bandPx = SEASON_EDGE.bandPx, shadeLeadPx = SEASON_EDGE.shadeLeadPx }) {
  const edge = fit.top + fit.height;
  const band = edgePx(bandPx);
  const extendH = edgePx(EDGE_EXTEND_PX);
  const wideW = Math.round(W * EDGE_SCALE_X);
  const wideLeft = -Math.round((wideW - W) / 2);
  // Prolongación: caja desde `band` por encima del borde hasta `extendH` por
  // debajo; su máscara es la de buildCoverExtendMaskSmooth.
  const extendTop = edge - band;
  const extendMask = [
    maskStop(0, 0),
    ...Array.from({ length: 9 }, (_, i) => maskStop(smootherstep((i + 1) / 10), band * ((i + 1) / 10))),
    maskStop(1, band),
    maskStop(1, band + edgePx(16)),
    maskStop(0.784, band + extendH * 0.35),
    maskStop(0.5, band + extendH * 0.55),
    maskStop(0.216, band + extendH * 0.75),
    maskStop(0.058, band + extendH * 0.9),
    maskStop(0, band + extendH),
  ].join(", ");
  // Fondo difuminado: entra en los 48 px sobre el borde y llega pleno 8 px
  // por debajo (MOBILE_COVER_UNDERLAY_MASK).
  const underlayTop = edge - edgePx(48);
  const underlayH = H - underlayTop;
  // Velo de los botones (buildCoverShadeSoft).
  const lead = edgePx(shadeLeadPx);
  const shadeTop = edge - lead;
  const shade = (alpha) => rgba([10, 10, 10], alpha);
  const fallbackFilter = (image, filter) => (image?.toned ? {} : { filter });

  return (
    <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex" }}>
      {underlay ? (
        <div
          style={{
            position: "absolute",
            top: underlayTop,
            left: 0,
            width: W,
            height: underlayH,
            display: "flex",
            overflow: "hidden",
            maskImage: `linear-gradient(180deg, rgba(0,0,0,0) 0px, #000 ${edgePx(56)}px)`,
          }}
        >
          {/* `cover` al ancho del lienzo y luego ensanchado, como la página. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={underlay.src}
            width={W}
            height={underlayH}
            alt=""
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: W,
              height: underlayH,
              objectFit: "cover",
              objectPosition: "50% 50%",
              transform: `scaleX(${EDGE_SCALE_X})`,
              ...fallbackFilter(underlay, `blur(${edgePx(EDGE_UNDERLAY_BLUR)}px) brightness(0.7) saturate(1.15)`),
            }}
          />
        </div>
      ) : null}

      {/* El póster, nítido hasta su borde. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.src}
        width={W}
        height={fit.height}
        alt=""
        style={{ position: "absolute", top: fit.top, left: 0, width: W, height: fit.height, objectFit: "cover" }}
      />

      {extend ? (
        <div
          style={{
            position: "absolute",
            top: extendTop,
            left: 0,
            width: W,
            height: band + extendH,
            display: "flex",
            overflow: "hidden",
            maskImage: `linear-gradient(180deg, ${extendMask})`,
          }}
        >
          {/* El póster difuminado, en su sitio y ensanchado solo a lo ancho
              (`fill`, como el `scaleX` de la página: sus filas siguen
              alineadas con las del póster nítido). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={extend.src}
            width={wideW}
            height={fit.height}
            alt=""
            style={{
              position: "absolute",
              top: fit.top - extendTop,
              left: wideLeft,
              width: wideW,
              height: fit.height,
              objectFit: "fill",
              ...fallbackFilter(extend, `blur(${edgePx(EDGE_EXTEND_BLUR)}px)`),
            }}
          />
          {/* Su última fila, estirada hasta el final de la caja. */}
          {extendRow?.toned ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={extendRow.src}
              width={wideW}
              height={extendH}
              alt=""
              style={{ position: "absolute", top: band, left: wideLeft, width: wideW, height: extendH }}
            />
          ) : null}
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          top: shadeTop,
          left: 0,
          width: W,
          height: H - shadeTop,
          display: "flex",
          backgroundImage: `linear-gradient(180deg, ${shade(0)} 0px, ${shade(0.08)} ${Math.round(lead * 0.5)}px, ${shade(0.2)} ${lead}px, ${shade(0.36)} ${lead + edgePx(90)}px, ${shade(0.46)} ${lead + edgePx(220)}px, ${shade(0.52)} 100%)`,
        }}
      />
    </div>
  );
}
