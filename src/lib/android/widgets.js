// Vínculo de los widgets de la app Android con la cuenta que ha iniciado sesión.
//
// Los widgets se refrescan sin la web abierta, así que la app guarda un token
// propio, de solo lectura (backend routes/widgets.js). Al cerrar sesión, el
// nativo lo revoca y vacía los widgets.

function widgetsBridge() {
  const api = typeof window === "undefined" ? null : window.TSVAndroidBridge;
  return typeof api?.widgetsState === "function" ? api : null;
}

/**
 * Entrega a la app el token de `userId`, si no lo tiene ya. `isCurrent` dice si
 * la sesión sigue siendo la misma cuando llega la respuesta.
 */
export async function linkAndroidWidgets(userId, isCurrent = () => true) {
  const api = widgetsBridge();
  if (!api || !userId) return false;
  try {
    const state = JSON.parse(api.widgetsState());
    if (state.user === String(userId)) return true;
    const response = await fetch("/api/widgets/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: state.deviceId }),
      cache: "no-store",
    });
    const { token } = response.ok ? await response.json() : {};
    if (!token) return false;
    if (isCurrent()) return api.linkWidgets(token, window.location.origin, String(userId)) === true;
    await fetch("/api/widgets", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  } catch {
    // Sin conexión o con una app anterior: se reintenta en la próxima carga.
  }
  return false;
}

export function unlinkAndroidWidgets() {
  try {
    widgetsBridge()?.unlinkWidgets();
  } catch {
    // App anterior.
  }
}
