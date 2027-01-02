// Estado inicial de los botones que dependen del visitante (me gusta, progreso…)
// en personas, listas y colecciones: el mismo trato que en la ficha de un título.
// Mientras no se sabe, el botón espera (`pending`); lo que falla se vuelve a
// pedir, nunca se da por leído.

import { statusRetryDelay } from "../trakt/statusRetry.js";

export function httpError(status) {
  const error = new Error(`HTTP ${status}`);
  error.status = status;
  return error;
}

const abortError = () => new DOMException("Aborted", "AbortError");

// Un 4xx no cambia por repetirlo, salvo el límite de peticiones y la espera agotada.
function isPermanent(error) {
  const status = Number(error?.status);
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

function waitFor(ms, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Repite `load` con las esperas de la ficha hasta que responda, se aborte o agote `retries`. */
export async function loadWithRetry(load, { signal, wait = waitFor, retries = Infinity } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    if (signal?.aborted) throw abortError();
    try {
      const value = await load();
      if (signal?.aborted) throw abortError();
      return value;
    } catch (error) {
      if (signal?.aborted) throw abortError();
      if (isPermanent(error) || attempt > retries) throw error;
      await wait(statusRetryDelay(attempt), signal);
    }
  }
}

/** Corazón: «pending» (leyendo), «signed-out» o «ready». */
export function likeButtonState({ hydrated, authenticated, ready }) {
  if (!hydrated) return "pending";
  if (!authenticated) return "signed-out";
  return ready ? "ready" : "pending";
}
