// Geometría de las figuras de fondo del recap: cada pantalla dibuja su propio
// dato en grande, así que aquí se pasa de cifras a medidas de SVG.

const round = (value) => Math.round(value * 100) / 100;

const MAX_STEPS = 30;

/** Punto de un círculo; `turn` va de 0 (arriba) a 1, en sentido horario. */
export function polar(cx, cy, radius, turn) {
  const angle = turn * Math.PI * 2 - Math.PI / 2;
  return [round(cx + Math.cos(angle) * radius), round(cy + Math.sin(angle) * radius)];
}

/** Posición de un día en su año: 0 es el 1 de enero y 1, el 31 de diciembre. */
export function yearFraction(dayKey) {
  const [year, month, day] = String(dayKey || "").slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;
  const start = Date.UTC(year, 0, 1);
  return (Date.UTC(year, month - 1, day) - start) / (Date.UTC(year, 11, 31) - start);
}

/** Radios de discos cuya ÁREA es proporcional al valor. */
export function discRadii(values, maxRadius) {
  const list = values.map((value) => Math.max(0, Number(value) || 0));
  const max = Math.max(...list, 0);
  return list.map((value) => (max ? round(Math.sqrt(value / max) * maxRadius) : 0));
}

/** Anillos seguidos, como los de un tronco, con grosor proporcional al valor. */
export function treeRings(values, { inner, outer }) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return [];
  let edge = inner;
  return values.map((value) => {
    const width = ((outer - inner) * value) / total;
    const ring = { radius: round(edge + width / 2), width: round(width) };
    edge += width;
    return ring;
  });
}

/** Escalera con un peldaño por episodio (hasta 30, para que sigan viéndose). */
export function episodeSteps(count, { width, height }) {
  const steps = Math.min(MAX_STEPS, Math.max(0, Math.round(count) || 0));
  return Array.from({ length: steps }, (_, index) => {
    const step = (height * (index + 1)) / steps;
    return { x: round((width * index) / steps), y: round(height - step), width: round(width / steps), height: round(step) };
  });
}
