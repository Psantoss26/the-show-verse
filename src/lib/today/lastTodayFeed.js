// src/lib/today/lastTodayFeed.js
//
// Última respuesta de «Hoy» guardada en este dispositivo, para que la píldora
// del navbar salga nada más arrancar la app, sin esperar a la red. Se renueva
// en segundo plano: solo vale para la misma cuenta, el mismo día y unas horas.
// Al cerrar sesión AuthContext vacía localStorage y se va con el resto.

import { setLocalStorageItem } from "../storage/localStorageBudget.js";

export const LAST_TODAY_KEY = "showverse:today:last:v1";
export const LAST_TODAY_MAX_AGE_MS = 12 * 60 * 60 * 1000;
// Una respuesta enorme no compensa el sitio que quita a otras cachés.
const MAX_CHARS = 300_000;

let lastSaved = null;

/** ¿Sirve lo guardado para esta cuenta y este momento? Puro. */
export function usableLastToday(saved, accountId, now = Date.now()) {
  if (!saved || !accountId || saved.id !== accountId || !Array.isArray(saved.data?.actions)) return null;
  const age = now - saved.t;
  if (!(age >= 0 && age < LAST_TODAY_MAX_AGE_MS)) return null;
  if (new Date(saved.t).toDateString() !== new Date(now).toDateString()) return null;
  return saved.data;
}

export function readLastToday(accountId) {
  try {
    const raw = window.localStorage.getItem(LAST_TODAY_KEY);
    return raw ? usableLastToday(JSON.parse(raw), accountId) : null;
  } catch {
    return null;
  }
}

export function writeLastToday(accountId, data) {
  // La barra está montada dos veces y comparte la respuesta: se guarda una.
  if (!accountId || !data || lastSaved === data) return;
  lastSaved = data;
  try {
    const raw = JSON.stringify({ t: Date.now(), id: accountId, data });
    if (raw.length <= MAX_CHARS) setLocalStorageItem(LAST_TODAY_KEY, raw);
    else window.localStorage.removeItem(LAST_TODAY_KEY);
  } catch {
    // Sin almacenamiento: la píldora espera a la red, como siempre.
  }
}
