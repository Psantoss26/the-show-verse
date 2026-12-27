import { setLocalStorageItem } from "../storage/localStorageBudget.js";

// Portada elegida por el selector para cada tarjeta de Continuar viendo, de una
// visita a otra. Sin esto cada entrada volvía a preguntar por todas y las
// tarjetas llegaban vacías. Solo se guarda la elección real, nunca la imagen de
// respaldo: un fallo puntual no debe fijar la tarjeta durante días.
export const WATCHING_IMAGE_CHOICES_KEY = "showverse:continue-watching:image-choices:v1";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function scheduleIdle(fn) {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(fn, { timeout: 1200 });
  } else {
    window.setTimeout(fn, 0);
  }
}

export function createWatchingImageChoices({
  read = (key) => window.localStorage.getItem(key),
  write = setLocalStorageItem,
  schedule = scheduleIdle,
  now = Date.now,
} = {}) {
  let entries = null;
  let writePending = false;

  const isLive = (entry) => Boolean(entry?.path) && now() - Number(entry.t || 0) <= TTL_MS;

  const load = () => {
    if (entries) return entries;
    try {
      const parsed = JSON.parse(read(WATCHING_IMAGE_CHOICES_KEY));
      entries = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      entries = {};
    }
    return entries;
  };

  return {
    get(kind, key) {
      const entry = load()[`${kind}:${key}`];
      return isLive(entry) ? entry.path : null;
    },
    set(kind, key, path) {
      if (!path) return;
      load()[`${kind}:${key}`] = { path, t: now() };
      if (writePending) return;
      writePending = true;
      schedule(() => {
        writePending = false;
        entries = Object.fromEntries(Object.entries(entries).filter(([, entry]) => isLive(entry)));
        write(WATCHING_IMAGE_CHOICES_KEY, JSON.stringify(entries));
      });
    },
  };
}
