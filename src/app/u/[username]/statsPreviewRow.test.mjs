import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { previewCamera } from "../../../lib/profile/neuralGraph.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const profile = read("./ProfileClient.jsx");
const recap = read("../../../components/recap/RecapPreviewCard.jsx");
const neural = read("../../../components/profile/neural/NeuralPreviewCard.jsx");
const stats = profile.slice(
  profile.indexOf('contentTab === "statistics" ? ('),
  profile.indexOf('contentTab === "neuronal" ? ('),
);

test("Stats abre con el resumen anual a la izquierda y la vista neuronal a la derecha", () => {
  const left = stats.indexOf("<RecapPreviewCard");
  const right = stats.indexOf("<NeuralPreviewCard");
  assert.ok(left > 0 && right > left);
  assert.ok(right < stats.indexOf("<ProfileAnalytics"));
});

test("la vista neuronal solo se previsualiza en Stats, no en el lateral", () => {
  assert.equal(profile.split("<NeuralPreviewCard").length - 1, 1);
});

test("en la fila, las dos tarjetas comparten formato y un tope de alto compacto", () => {
  assert.match(stats, /<RecapPreviewCard\s+fill/);
  assert.match(stats, /<NeuralPreviewCard\s+fill/);
  assert.match(recap, /aspect-video w-full \$\{fill \? "max-h-56" : "max-w-\[480px\]"\}/);
  assert.match(neural, /fill \? "aspect-video max-h-56" : "h-52"/);
});

test("en 16:9, la miniatura encuadra la red entera, sin ampliarla ni cortar nodos", () => {
  const points = Array.from({ length: 60 }, (_, i) => ({
    x: Math.cos(i) * (100 + i * 12) + 40,
    y: Math.sin(i) * (100 + i * 12) - 25,
    r: 6 + (i % 5),
  }));
  for (const [width, height] of [[398, 224], [364, 205], [358, 201]]) {
    const { x, y, k } = previewCamera(points, width, height);
    for (const p of points) {
      assert.ok(Math.abs(p.x * k + x) + p.r * k <= width / 2);
      assert.ok(Math.abs(p.y * k + y) + p.r * k <= height / 2);
    }
  }
});

test("sin sesión no hay fila: el backend no sirve la red a visitantes", () => {
  const guard = stats.indexOf("{isSelf || viewer ? (");
  assert.ok(guard > 0 && guard < stats.indexOf("<RecapPreviewCard"));
});

test("en la fila, las cifras de la red van sobre un fondo que las separa de los nodos", () => {
  assert.match(neural, /fill \? "[^"]*\babsolute\b[^"]*\bbg-black\/\d+[^"]*" : "mt-2 text-zinc-500"/);
});

test("en tarjetas estrechas, la red y sus nombres dejan libre la esquina de las cifras", () => {
  const points = Array.from({ length: 80 }, (_, i) => ({ x: Math.cos(i) * 400, y: Math.sin(i) * 400, r: 8 }));
  for (const [width, height] of [[364, 205], [358, 201]]) {
    const { x, y, k } = previewCamera(points, width, height);
    for (const p of points) {
      const left = p.x * k + x + width / 2;
      const labelBottom = (p.y + p.r) * k + y + height / 2 + 13;
      assert.ok(left > 200 || labelBottom <= height - 36, `${width}px: tapa las cifras`);
    }
  }
});

test("si la red no llega a las cifras, se queda centrada y al mismo tamaño", () => {
  const points = [{ x: -20, y: -400, r: 5 }, { x: 20, y: 400, r: 5 }];
  const { y, k } = previewCamera(points, 540, 300);
  assert.equal(Math.abs(y), 0);
  assert.ok(Math.abs(k - (300 - 32) / 810) < 1e-9);
});

test("en la tarjeta ancha, la red se amplía hasta llenar el ancho en vez de quedarse en el centro", () => {
  // Red redonda con dos nodos sueltos muy arriba, como las sagas sin conectar.
  const points = Array.from({ length: 200 }, (_, i) => ({ x: Math.cos(i) * 2 * i, y: Math.sin(i) * 2 * i, r: 6 }));
  points.push({ x: 10, y: -900, r: 6 }, { x: 30, y: -920, r: 6 });
  for (const [width, height] of [[640, 224], [756, 224]]) {
    const { x, kx, ky, k } = previewCamera(points, width, height);
    const xs = points.map((p) => p.x * kx + x);
    assert.ok(Math.max(...xs) - Math.min(...xs) >= width * 0.85, `${width}px: no llena el ancho`);
    assert.ok(kx / ky <= 2.2 + 1e-9, "se deforma demasiado");
    assert.ok(k >= ky && k <= kx);
  }
});

test("una red de pocos títulos se ensancha, pero sin cortar ningún nodo", () => {
  const points = Array.from({ length: 12 }, (_, i) => ({ x: Math.cos(i) * 300, y: Math.sin(i) * 300, r: 20 }));
  const { y, ky, k } = previewCamera(points, 1304, 224);
  for (const p of points) assert.ok(Math.abs(p.y * ky + y) + p.r * k <= 112);
});

test("la red ampliada no pone nombres de género bajo las cifras ni fuera de la tarjeta", () => {
  assert.match(neural, /const placed = cam\.wide \? \[PREVIEW_STATS_BOX\(rect\.height\)\] : \[\]/);
  assert.match(neural, /box\.y1 > rect\.height/);
});

test("las dos vistas previas llevan la esquina y la sombra de las demás tarjetas de Stats", () => {
  assert.match(recap, /overflow-hidden rounded-card shadow-lg/);
  assert.match(neural, /overflow-hidden \$\{LIST_ROW_SURFACE\} \$\{LIST_ROW_SURFACE_HOVER\}/);
  for (const source of [recap, neural]) assert.doesNotMatch(source, /rounded-2xl/);
});
