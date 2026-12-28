"use client";

// VISTA PREVIA de la vista neuronal para la sección Stats de Perfil: una miniatura
// estática de la red, sin simulación ni worker (no carga d3-force).
//
//   - Posiciones: la disposición guardada de la vista (la misma red que se ve
//     en la pestaña, en pequeño) o, si aún no se ha abierto, las posiciones de
//     partida, que ya salen agrupadas por género.
//   - Datos: se piden solo cuando el bloque entra en pantalla, y son los mismos
//     que usa la pestaña, así que al abrirla después ya están.

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_GROUPS, buildNeuralGraph, previewCamera } from "@/lib/profile/neuralGraph";
import {
  getCachedNeuralGraph,
  getNeuralLayout,
  neuralLayoutKey,
  saveNeuralLayout,
  useNeuralPayload,
} from "@/lib/profile/neuralGraphData";
import { NeuralSkeletonArt } from "./NeuralGraphSkeleton";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER } from "@/lib/ui/listRowSurface";

const TOP_LABELS = 5;
// Hueco de las cifras, en la esquina inferior izquierda del lienzo.
const PREVIEW_STATS_BOX = (height) => ({ x0: 0, x1: 210, y0: height - 42, y1: height });

// Disposición asentada de la red: la guardada por la vista o, si no hay, la
// que calcula su mismo worker en modo instantáneo (fuera del hilo principal).
// Se guarda, así que la pestaña se abre después con esta misma red.
function useSettledLayout(username, payload, graph) {
  const layoutKey = neuralLayoutKey(username, payload, DEFAULT_GROUPS);
  const [layout, setLayout] = useState(null);

  useEffect(() => {
    if (!graph?.nodes.length) return undefined;
    const saved = getNeuralLayout(layoutKey, graph.nodes.length);
    if (saved) {
      setLayout(saved.positions);
      return undefined;
    }
    setLayout(null);
    const worker = new Worker(new URL("./neuralGraph.worker.js", import.meta.url), { type: "module" });
    let lastPositions = null;
    worker.onmessage = ({ data }) => {
      if (data.type === "tick") {
        lastPositions = data.positions;
        return;
      }
      if (data.type !== "end" || !lastPositions) return;
      const positions = lastPositions;
      saveNeuralLayout(layoutKey, { positions, camera: null });
      setLayout(positions);
      worker.terminate();
    };
    worker.postMessage({
      type: "init",
      nodes: graph.nodes.map((node) => ({
        x: node.x,
        y: node.y,
        r: node.r,
        charge: node.kind === "genre" ? -320 : node.kind === "saga" ? -40 : -26,
        saga: node.kind === "saga",
      })),
      links: graph.links,
      instant: true,
    });
    return () => worker.terminate();
  }, [graph, layoutKey]);

  return layout;
}

function PreviewCanvas({ username }) {
  const { t } = useLanguage();
  const { status, payload } = useNeuralPayload(username);
  const canvasRef = useRef(null);
  const graph = useMemo(() => (payload ? buildNeuralGraph(payload) : null), [payload, t]);
  const positions = useSettledLayout(username, payload, graph);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !graph?.nodes.length || !positions) return undefined;
    const P = positions;
    const px = (i) => (P ? P[i * 2] : graph.nodes[i].x);
    const py = (i) => (P ? P[i * 2 + 1] : graph.nodes[i].y);

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext("2d");
      const points = graph.nodes.map((node, i) => ({ x: px(i), y: py(i), r: node.r }));
      const cam = previewCamera(points, rect.width, rect.height);
      // Todo en píxeles de la tarjeta: ampliada, la red se separa más a lo ancho
      // que a lo alto y los nodos deben seguir siendo redondos.
      const sx = (i) => px(i) * cam.kx + rect.width / 2 + cam.x;
      const sy = (i) => py(i) * cam.ky + rect.height / 2 + cam.y;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(161,161,170,0.16)";
      ctx.beginPath();
      for (const [a, b] of graph.links) {
        ctx.moveTo(sx(a), sy(a));
        ctx.lineTo(sx(b), sy(b));
      }
      ctx.stroke();

      // Títulos primero y géneros encima, un trazo por color.
      const byColor = new Map();
      graph.nodes.forEach((node, i) => {
        const key = `${node.kind === "title" ? 0 : 1}|${node.color}`;
        if (!byColor.has(key)) byColor.set(key, []);
        byColor.get(key).push(i);
      });
      for (const key of [...byColor.keys()].sort()) {
        const indices = byColor.get(key);
        ctx.fillStyle = graph.nodes[indices[0]].color;
        ctx.beginPath();
        for (const i of indices) {
          const r = graph.nodes[i].r * cam.k;
          ctx.moveTo(sx(i) + r, sy(i));
          ctx.arc(sx(i), sy(i), r, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      // Nombres de los géneros principales, en tamaño de pantalla.
      ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.fillStyle = "#ffffff";
      // Un nombre que pisaría a otro ya colocado (más importante) se omite;
      // con la red ampliada, también el que quedaría bajo las cifras o cortado.
      const placed = cam.wide ? [PREVIEW_STATS_BOX(rect.height)] : [];
      graph.nodes
        .map((node, i) => ({ node, i }))
        .filter(({ node }) => node.kind === "genre")
        .sort((a, b) => b.node.degree - a.node.degree)
        .slice(0, TOP_LABELS)
        .forEach(({ node, i }) => {
          const lx = sx(i);
          const ly = sy(i) + node.r * cam.k + 2;
          const half = ctx.measureText(node.label).width / 2 + 3;
          const box = { x0: lx - half, x1: lx + half, y0: ly - 1, y1: ly + 13 };
          if (cam.wide && (box.x0 < 0 || box.x1 > rect.width || box.y0 < 0 || box.y1 > rect.height)) return;
          if (placed.some((o) => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0)) return;
          placed.push(box);
          ctx.strokeText(node.label, lx, ly);
          ctx.fillText(node.label, lx, ly);
        });
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [graph, positions]);

  if (status === "error" && !graph) {
    return <p className="flex h-full items-center justify-center text-xs font-semibold text-zinc-500">{t("No se pudo cargar la red.")}</p>;
  }
  if (graph && !graph.stats.titles) {
    return <p className="flex h-full items-center justify-center text-xs font-semibold text-zinc-500">{t("Aún no hay títulos que conectar.")}</p>;
  }

  return (
    <>
      {!positions ? <NeuralSkeletonArt /> : null}
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />
    </>
  );
}

function PreviewStats({ username, className }) {
  const { t } = useLanguage();
  const { payload } = useNeuralPayload(username);
  if (!payload?.titles?.length) return null;
  return (
    <p className={`text-center text-[11px] font-semibold ${className}`}>
      {t("{n} títulos ·", { n: payload.titles.length })}{" "}{payload.genres?.length || 0} {t("géneros ·")} {payload.sagas?.length || 0} {t("sagas")}
    </p>
  );
}

/**
 * Miniatura de la red que abre la vista neuronal. `onOpen` navega a ella y
 * `onIntent` adelanta su carga. Con `fill` toma el formato de la tarjeta del
 * recap (mismo tope de alto) y las cifras van sobre el lienzo.
 */
export default function NeuralPreviewCard({ username, onOpen, onIntent, fill = false }) {
  const { t } = useLanguage();
  const ref = useRef(null);
  // Solo se piden los datos cuando el bloque llega a verse (o si ya están).
  const [visible, setVisible] = useState(() => Boolean(getCachedNeuralGraph(username)));

  useEffect(() => {
    if (visible) return undefined;
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div className={fill ? "relative" : undefined}>
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onTouchStart={onIntent}
      aria-label={t("Abrir la vista neuronal")}
      className={`relative block ${fill ? "aspect-video max-h-56" : "h-52"} w-full overflow-hidden ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70`}
    >
      {visible ? <PreviewCanvas username={username} /> : <NeuralSkeletonArt />}
    </button>
    {visible ? <PreviewStats username={username} className={fill ? "pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-zinc-300" : "mt-2 text-zinc-500"} /> : null}
    </div>
  );
}
