"use client";

import { useEffect, useRef } from "react";

import { attachSharedGlassBlur } from "@/lib/hooks/useSharedGlassBlur";

// Desenfoques de cada estado de la barra: en reposo, el de `backdrop-blur-lg`;
// fijada, el del navbar (regla `[data-menu-pinned="true"] .backdrop-blur-lg`
// en globals.css).
export const TOOLBAR_GLASS_BLUR = { resting: "blur(16px)", pinned: "blur(7px)" };

// Filtro entero de la capa: fijada, los controles llevan además la saturación
// y el brillo del navbar; la capa se los lleva y ellos se quedan sin ninguno.
export const TOOLBAR_GLASS_FILTER = {
  resting: TOOLBAR_GLASS_BLUR.resting,
  pinned: `${TOOLBAR_GLASS_BLUR.pinned} saturate(190%) brightness(1.06)`,
};

export const TOOLBAR_GLASS_LAYER_CLASS = "sv-shared-glass-layer sv-toolbar-glass-layer";

// UN desenfoque para todos los controles de cristal de una barra de filtros
// fija (Favoritos, Pendientes, Historial, Listas, Descubrir…), solo en la app
// de Android. La barra queda fija mientras la página pasa por debajo, así que
// cada control (buscador, desplegables, grupos de botones: ~9 en la tablet)
// volvía a desenfocar lo de detrás en CADA fotograma del deslizamiento; en la
// WebView pesa el número de desenfoques. Medido en la tablet a 120 Hz, en el
// Historial: 11-13 % de fotogramas tarde → 1,3 % con una sola capa con
// máscara. Mismo mecanismo que la ficha (src/lib/ui/sharedGlassBlur.js), pero
// aquí la capa lleva el filtro ENTERO (desenfoque, saturación y brillo; todos
// los controles comparten el mismo) y los controles se quedan sin
// backdrop-filter: con solo su saturación y brillo seguían siendo una pasada
// cada uno y apenas mejoraba (10-12 % → 2,9 % al quitársela).
//
// La capa la crea este hook dentro de la barra (primer hijo, `z-index: -1`
// para pintarse debajo de los controles) y se queda montada mientras exista
// la barra: crear un backdrop-filter a mitad de un deslizamiento hace que la
// WebView pinte un fotograma sin fondo.
//
// La barra puede montarse más tarde que la página (el Historial la enseña al
// conectar la sesión): el efecto corre en cada render y solo vuelve a
// engancharse si cambian la barra o su estado.
export default function useStickyToolbarGlassBlur(toolbarRef, isPinned) {
  const attached = useRef(null);

  useEffect(() => {
    const toolbar = toolbarRef.current ?? null;
    const current = attached.current;
    if (current?.toolbar === toolbar && current.isPinned === isPinned) return;
    current?.detach?.();
    attached.current = { toolbar, isPinned, detach: attach(toolbar, isPinned) };
  });

  useEffect(
    () => () => {
      attached.current?.detach?.();
      attached.current = null;
    },
    [],
  );
}

function attach(toolbar, isPinned) {
  if (!toolbar) return null;
  if (!document.documentElement.hasAttribute("data-android-app")) return null;

  let layer = toolbar.firstElementChild;
  if (!layer?.classList.contains("sv-toolbar-glass-layer")) {
    layer = document.createElement("div");
    layer.className = TOOLBAR_GLASS_LAYER_CLASS;
    layer.setAttribute("aria-hidden", "true");
    toolbar.prepend(layer);
  }

  return attachSharedGlassBlur(toolbar, layer, {
    selector: ".backdrop-blur-lg",
    blur: isPinned ? TOOLBAR_GLASS_BLUR.pinned : TOOLBAR_GLASS_BLUR.resting,
    filter: isPinned ? TOOLBAR_GLASS_FILTER.pinned : TOOLBAR_GLASS_FILTER.resting,
  });
}
