"use client";

// Un botón cuyo estado inicial aún se lee (`pending`) acepta el toque y lo
// ejecuta al quedar listo, con el `onClick` de ese momento. Cualquier otro
// gesto del usuario lo descarta. Reglas en src/lib/ui/pendingTap.js.

import { useCallback, useEffect, useRef } from "react";
import { createPendingTap, tapAction } from "@/lib/ui/pendingTap";
import { rememberActionOrigin } from "@/hooks/useActionModalMotion";

// React ya ha soltado el evento original cuando se ejecuta: uno inerte con el
// botón, que es lo que miran los manejadores.
const replayEvent = (el) => ({
  type: "click",
  target: el,
  currentTarget: el,
  preventDefault() {},
  stopPropagation() {},
  nativeEvent: { stopImmediatePropagation() {} },
});

export default function usePendingTap(buttonRef, { pending, disabled, loading, readOnly, onClick }) {
  const tapRef = useRef(null);
  const stopRef = useRef(null);

  const cancel = useCallback(() => {
    tapRef.current?.cancel();
    stopRef.current?.();
    stopRef.current = null;
  }, []);

  const hold = useCallback(
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      cancel();
      tapRef.current ??= createPendingTap();
      tapRef.current.hold(true);

      const controller = new AbortController();
      const options = { capture: true, passive: true, signal: controller.signal };
      for (const type of ["pointerdown", "wheel", "keydown"]) {
        document.addEventListener(type, cancel, options);
      }
      document.addEventListener("visibilitychange", cancel, options);
      window.addEventListener("popstate", cancel, options);
      stopRef.current = () => controller.abort();
    },
    [cancel],
  );

  useEffect(() => {
    if (!tapRef.current || pending) return;
    const ready = tapRef.current.settle({ pending, disabled, loading, readOnly });
    cancel();
    const el = buttonRef.current;
    // Ficha que sigue montada pero ya no está a la vista: no se abre nada.
    if (!ready || !el?.getClientRects().length) return;
    rememberActionOrigin(el);
    onClick?.(replayEvent(el));
  }, [buttonRef, cancel, pending, disabled, loading, readOnly, onClick]);

  useEffect(() => cancel, [cancel]);

  return { hold, action: tapAction({ pending, disabled, loading, readOnly }) };
}
