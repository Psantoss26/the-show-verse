// /src/lib/details/coverContrast.js
// CONTRASTE ADAPTATIVO DE LA PORTADA MÓVIL (`adaptiveContrast` de
// details/MobileHeroCover, la ficha): el logo y los botones son blancos sobre
// cristal, y con pósters claros (cielo, nieve, fondos blancos) se perdían.
// Oscurecer siempre apagaba los pósters oscuros, que no lo necesitan. Así que
// se MIDE cada portada: se lee una copia diminuta (w92, ~5 KB; TMDb sirve
// CORS) y se calcula la luminancia relativa (WCAG) de la franja del logo (el
// 30% inferior del póster) y de lo que queda bajo los botones (la última
// franja, que se prolonga, y el centro, que va de fondo difuminado al 70% de
// brillo). De la peor de las dos sale cuánto hay que oscurecer para que el
// blanco tenga contraste ≥ ~5:1 (`TARGET_LUMINANCE`): 0 en pósters oscuros,
// más cuanto más claro. Se usa el percentil 80 y no la media: lo que estorba
// son las zonas claras que quedan detrás del texto.
//
// Fuera del componente para que la capa instantánea al tocar una tarjeta
// (navigation/detailsTapShell, con la predicción de details/mobileHeroPrediction)
// mida la portada ANTES de pintarla: la capa sale con el mismo velo que la
// ficha y la ficha, al montar, lo lee ya medido (`knownCoverContrastScrim`),
// sin el fundido del velo que delataría el relevo.

const TARGET_LUMINANCE = 0.16;
const MAX_SCRIM = 0.82;
// Si la medida falla (sin CORS, error de red): un oscurecido intermedio.
const FALLBACK_SCRIM = 0.4;
// Brillo del fondo difuminado (`blurredUnderlay`) en luminancia lineal
// (0.7 en sRGB ≈ 0.46 lineal).
const UNDERLAY_LINEAR = 0.46;

const pending = new Map(); // clave w92 -> Promise<scrim>
const known = new Map(); // clave w92 -> scrim ya medido
const knownBlurs = new Map(); // clave w92 -> data URL de la portada difuminada

const cacheKey = (src) => src.replace(/\/t\/p\/[^/]+\//, "/t/p/w92/");

function srgbToLinear(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function regionLuminance(data, width, height, fromY, toY, fromX = 0, toX = 1) {
  const values = [];
  const y0 = Math.floor(height * fromY);
  const y1 = Math.max(y0 + 1, Math.ceil(height * toY));
  const x0 = Math.floor(width * fromX);
  const x1 = Math.max(x0 + 1, Math.ceil(width * toX));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * width + x) * 4;
      values.push(
        0.2126 * srgbToLinear(data[i]) + 0.7152 * srgbToLinear(data[i + 1]) + 0.0722 * srgbToLinear(data[i + 2]),
      );
    }
  }
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(values.length * 0.8))] || 0;
}

function scrimForLuminance(luminance) {
  if (luminance <= TARGET_LUMINANCE) return 0;
  return Math.min(MAX_SCRIM, 1 - TARGET_LUMINANCE / luminance);
}

// Velo (0…MAX_SCRIM, a centésimas) para unas luminancias medidas, o el de
// reserva si no se pudieron medir.
export function scrimForCoverLuminance(luminance) {
  const scrim = luminance
    ? Math.max(
      scrimForLuminance(luminance.logo),
      scrimForLuminance(Math.max(luminance.edge, luminance.center * UNDERLAY_LINEAR)),
    )
    : FALLBACK_SCRIM;
  return Math.round(scrim * 100) / 100;
}

// La portada ya difuminada, para el velo de los modales con cristal ligero (app de
// Android, globals.css): la imagen sustituye al desenfoque en vivo, que rehacía la
// GPU en cada fotograma de la entrada. Reproduce lo que hay detrás del modal: la
// portada arriba y su reflejo oscurecido hasta el pie de la pantalla.
const BLUR_WIDTH = 48;
const BLUR_HEIGHT = 104;
const BLUR_PX = 3.5;
const BLUR_BLEED = 8;

function drawBlurredCover(image) {
  const coverHeight = Math.round((BLUR_WIDTH * image.naturalHeight) / image.naturalWidth);
  const sharp = document.createElement("canvas");
  sharp.width = BLUR_WIDTH;
  sharp.height = BLUR_HEIGHT;
  const context = sharp.getContext("2d");
  context.drawImage(image, 0, 0, BLUR_WIDTH, coverHeight);
  context.save();
  context.translate(0, coverHeight * 2);
  context.scale(1, -1);
  context.drawImage(image, 0, 0, BLUR_WIDTH, coverHeight);
  context.restore();
  const shade = context.createLinearGradient(0, coverHeight * 0.7, 0, coverHeight * 1.15);
  shade.addColorStop(0, "rgba(10, 10, 10, 0)");
  shade.addColorStop(1, "rgba(10, 10, 10, 0.85)");
  context.fillStyle = shade;
  context.fillRect(0, 0, BLUR_WIDTH, BLUR_HEIGHT);

  const blurred = document.createElement("canvas");
  blurred.width = BLUR_WIDTH;
  blurred.height = BLUR_HEIGHT;
  const output = blurred.getContext("2d");
  output.filter = `blur(${BLUR_PX}px)`;
  // Más grande que el lienzo: el desenfoque aclararía los bordes.
  output.drawImage(
    sharp, -BLUR_BLEED, -BLUR_BLEED, BLUR_WIDTH + BLUR_BLEED * 2, BLUR_HEIGHT + BLUR_BLEED * 2,
  );
  return blurred.toDataURL("image/png");
}

function measure(key) {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      try {
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        if (document.documentElement.hasAttribute("data-sv-glass-light")) {
          knownBlurs.set(key, drawBlurredCover(image));
        }
        resolve({
          logo: regionLuminance(data, width, height, 0.7, 1),
          edge: regionLuminance(data, width, height, 0.92, 1),
          center: regionLuminance(data, width, height, 0.3, 0.7, 0.2, 0.8),
        });
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = key;
  });
}

// Promesa del velo de una portada (cualquier tamaño TMDb: se mide la w92).
export function readCoverContrastScrim(src) {
  const key = cacheKey(src);
  if (pending.has(key)) return pending.get(key);
  const request = measure(key).then((luminance) => {
    const scrim = scrimForCoverLuminance(luminance);
    known.set(key, scrim);
    return scrim;
  });
  pending.set(key, request);
  return request;
}

// El velo ya medido, o null si aún no se sabe.
export function knownCoverContrastScrim(src) {
  const value = known.get(cacheKey(src));
  return value === undefined ? null : value;
}

// La portada difuminada (data URL), o null: solo se hace con cristal ligero.
export function knownBlurredCover(src) {
  return knownBlurs.get(cacheKey(src)) ?? null;
}
