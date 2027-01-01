// Toque dado en un botón de acción mientras su estado inicial aún se lee: en
// vez de perderse, se guarda y se ejecuta en cuanto el botón queda listo.

// Pasado este tiempo, abrir el modal sorprendería más de lo que ayuda.
export const PENDING_TAP_MAX_AGE_MS = 10000;

// Qué hacer con un toque: "run", "hold" (guardarlo) o "ignore".
export function tapAction({ pending, disabled, loading, readOnly } = {}) {
  if (readOnly) return "ignore";
  if (pending) return "hold";
  return disabled || loading ? "ignore" : "run";
}

export function createPendingTap({ now = Date.now } = {}) {
  let held = null;

  return {
    hold(event) {
      held = { event, at: now() };
    },
    cancel() {
      held = null;
    },
    // Devuelve el toque guardado si ya se puede ejecutar; lo suelta al acabar
    // la lectura, se ejecute o no.
    settle(state) {
      if (!held || tapAction(state) === "hold") return null;
      const { event, at } = held;
      held = null;
      if (tapAction(state) !== "run") return null;
      return now() - at <= PENDING_TAP_MAX_AGE_MS ? event : null;
    },
  };
}
