// Tamaño de los números de la fila de acciones (visionado y puntuación) en las
// imágenes compartibles. Son los de la ficha móvil, relativos al ancho del botón
// (MOBILE_ACTION_BUTTON_BASE en DetailActionsRow.jsx): `text-2xl` → 46cqw con una
// cifra y `text-xl tracking-tighter` → 42cqw con varias.
const SINGLE = 0.46;
const MULTIPLE = 0.42;
const TIGHT = -0.05; // tracking-tighter, en em
const SUFFIX = 0.5; // el «%», en em del número
const SUFFIX_GAP = 0.026; // hueco antes del «%», en anchos de botón (1px de la ficha)

// PT Sans Bold, en em: avance y tinta horizontal [izquierda, derecha] de cada
// carácter, leídos del TTF que carga ogKit. Las cifras avanzan todas igual,
// pero su dibujo no está centrado en ese avance.
const DIGIT_ADVANCE = 0.567;
const INK = {
  0: [0.04, 0.528],
  1: [0.063, 0.5],
  2: [0.069, 0.49],
  3: [0.078, 0.498],
  4: [0.019, 0.553],
  5: [0.068, 0.486],
  6: [0.052, 0.52],
  7: [0.06, 0.511],
  8: [0.061, 0.507],
  9: [0.045, 0.517],
  ".": [0.042, 0.204],
  "%": [0.051, 0.808],
};
const DOT_ADVANCE = 0.246;
const KERNING = { "7.": -0.119 }; // el único par con cifras que trae la fuente
const DIGIT_MIDDLE = 0.35; // mitad de la altura de las cifras sobre la línea base
// Línea base dentro de una caja con `lineHeight: 1` (ascendente 1,018, descendente 0,276).
const BASELINE = 0.5 + (1.018 - 0.276) / 2;

/**
 * Escala COMÚN a todos los números de la fila. En la imagen los dos números van
 * juntos y la diferencia entre una cifra y varias («1» junto a «8.5») se leía
 * como un error: si alguno lleva el tamaño grande, lo llevan todos, salvo que
 * haya uno de cuatro cifras, que no cabría en el círculo.
 */
export function actionLabelScale(buttons) {
  const lengths = buttons.filter((button) => button?.label).map((button) => button.label.length);
  return lengths.includes(1) && Math.max(...lengths) <= 3 ? SINGLE : MULTIPLE;
}

const round = (value) => Math.round(value * 100) / 100;

/**
 * Coloca el número (y su «%») con lo PINTADO centrado en el botón. Satori centra
 * la caja del texto, y con ella «7.5» caía 3px a la izquierda y «10» 2px a la
 * derecha: la caja no cuenta el kerning y sí el espaciado de la última cifra y
 * los márgenes de cada dibujo. Cada pieza va suelta en la esquina del botón y se
 * lleva a su sitio con `transform`, que no redondea a píxeles enteros.
 */
export function actionLabelLayout(label, suffix, size, scale) {
  const fontSize = size * scale;
  const spacing = label.length > 1 ? TIGHT : 0;
  const chars = [...label];
  let pen = 0;
  let inkRight = 0;
  chars.forEach((char, index) => {
    pen += KERNING[chars[index - 1] + char] || 0;
    inkRight = pen + (INK[char] || INK[0])[1];
    pen += (char === "." ? DOT_ADVANCE : DIGIT_ADVANCE) + spacing;
  });

  const inkLeft = (INK[chars[0]] || INK[0])[0] * fontSize;
  const suffixSize = fontSize * SUFFIX;
  const suffixX = pen * fontSize + size * SUFFIX_GAP;
  const right = suffix ? suffixX + INK["%"][1] * suffixSize : inkRight * fontSize;
  const x = (size - inkLeft - right) / 2;
  const baseline = size / 2 + DIGIT_MIDDLE * fontSize;

  const place = (left, font) => ({
    position: "absolute",
    left: 0,
    top: 0,
    fontSize: round(font),
    lineHeight: 1,
    whiteSpace: "nowrap",
    transform: `translate(${round(left)}px, ${round(baseline - BASELINE * font)}px)`,
  });

  return {
    number: { ...place(x, fontSize), letterSpacing: round(fontSize * spacing) },
    suffix: suffix ? place(x + suffixX, suffixSize) : null,
    ink: { left: x + inkLeft, right: x + right },
  };
}
