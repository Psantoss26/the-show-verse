// QUÉ SE APLAZA CON DATOS MÓVILES.
//
// `navigator.connection.type` solo lo da Android (Chrome y la app). En
// escritorio, iOS y con wifi estas reglas no cambian nada: `downlink` es una
// estimación poco fiable, así que solo se tiene en cuenta con `cellular`.

// Por debajo de estos Mbps, los originales de TMDb (varios MB) y las portadas
// sobremuestreadas retrasan lo que ya está en pantalla.
const SLOW_CELLULAR_MBPS = 5;
const SLOW_TYPES = new Set(["slow-2g", "2g", "3g"]);
const POLL_MS = 500;

export function currentConnection() {
  if (typeof navigator === "undefined") return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

// Datos móviles o ahorro de datos: lo que no se está viendo puede esperar.
export function isMobileData(connection = currentConnection()) {
  return Boolean(connection && (connection.saveData || connection.type === "cellular"));
}

// Además va lenta: conviene bajar imágenes más ligeras.
export function isSlowNetwork(connection = currentConnection()) {
  if (!connection) return false;
  if (connection.saveData || SLOW_TYPES.has(connection.effectiveType)) return true;
  return connection.type === "cellular" && connection.downlink < SLOW_CELLULAR_MBPS;
}

// La copia sin conexión (decenas de MB) que arrancó sola se corta al salir del
// wifi; la que pide el usuario desde Ajustes sigue hasta el final.
export function shouldAbortCopy(copy, connection = currentConnection()) {
  return Boolean(copy && !copy.manual && isMobileData(connection));
}

function visibleImagesPending() {
  return [...document.images].some((image) => {
    if (image.complete) return false;
    const box = image.getBoundingClientRect();
    return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight
      && box.right > 0 && box.left < window.innerWidth;
  });
}

// Ejecuta `run` cuando las imágenes en pantalla han llegado, o al cumplirse el
// tope. Espera al menos un ciclo: al montar, las imágenes aún no existen.
export function afterVisibleImages(run, { pending = visibleImagesPending, timeout = 20_000 } = {}) {
  let waited = 0;
  let timer;
  const wait = () => {
    timer = setTimeout(() => {
      waited += POLL_MS;
      if (waited < timeout && pending()) wait();
      else run();
    }, POLL_MS);
  };
  wait();
  return () => clearTimeout(timer);
}
