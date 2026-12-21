// src/lib/navigation/earlyNavTap.js
//
// TOQUES EN LA BARRA ANTES DE HIDRATAR. El HTML del servidor ya enseña los
// botones de la barra (menú, buscar, alertas), pero hasta que React hidrata no
// hacen nada y el toque se perdía: en un móvil, varios segundos al arrancar.
// Un script del <head> (EARLY_NAV_TAP_SCRIPT) apunta el último toque sobre un
// `data-nav-tap` y Navbar lo repite (replayEarlyNavTap) en cuanto está lista.
//
// Solo para botones: los enlaces ya funcionan sin JavaScript.

export const EARLY_NAV_TAP_MAX_AGE_MS = 10_000;

export const EARLY_NAV_TAP_SCRIPT =
  '(function(){var w=window,s=w.__svNavTap={key:null,at:0};s.on=function(e){var t=e.target&&e.target.closest&&e.target.closest("[data-nav-tap]");s.key=t?t.getAttribute("data-nav-tap"):null;s.at=Date.now()};document.addEventListener("click",s.on,true)})();';

/** Deja de apuntar y repite el toque pendiente, si lo hay. */
export function replayEarlyNavTap(now = Date.now()) {
  const state = window.__svNavTap;
  if (!state) return;
  document.removeEventListener("click", state.on, true);
  delete window.__svNavTap;
  if (!state.key || now - state.at > EARLY_NAV_TAP_MAX_AGE_MS) return;
  const button = [...document.querySelectorAll(`button[data-nav-tap="${state.key}"]`)].find(
    (el) => el.getClientRects().length > 0,
  );
  // Si React hidrató a tiempo de atender ese mismo toque, ya está abierto.
  if (!button || button.getAttribute("aria-expanded") === "true") return;
  button.click();
}
