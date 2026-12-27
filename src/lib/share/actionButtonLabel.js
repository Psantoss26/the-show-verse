// Tamaño de los números de la fila de acciones (visionado y puntuación) en las
// imágenes compartibles. Son los de la ficha móvil, relativos al ancho del botón
// (MOBILE_ACTION_BUTTON_BASE en DetailActionsRow.jsx): `text-2xl` → 46cqw con una
// cifra y `text-xl tracking-tighter` → 42cqw con varias.
const SINGLE = 0.46;
const MULTIPLE = 0.42;
const TIGHT = -0.05; // tracking-tighter, en em
const SUFFIX = 0.5; // el «%», en em del número
// Satori alinea mal la línea base de dos tamaños con `lineHeight: 1` y deja el
// «%» caído; se sube lo medido (en em del propio «%»).
const SUFFIX_LIFT = -0.13;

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

export function actionLabelStyles(label, size, scale) {
  const fontSize = size * scale;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    number: { fontSize: round(fontSize), letterSpacing: label.length > 1 ? round(fontSize * TIGHT) : 0 },
    suffix: {
      fontSize: round(fontSize * SUFFIX),
      position: "relative",
      top: round(fontSize * SUFFIX * SUFFIX_LIFT),
    },
  };
}
