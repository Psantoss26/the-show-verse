import "server-only";
import { cookies, headers } from "next/headers";
import {
  backendFetchJson,
  getBackendAccessToken,
} from "@/lib/backend/server";

export const FOLLOW_LIST_PAGE_SIZE = 30;

// Lo que puede esperar el servidor a la lista antes de responder. Sin
// loading.jsx, la navegación espera al RSC con el perfil todavía a la vista; si
// se pasa, la página llega sin la lista y la pide el cliente.
const SSR_BUDGET_MS = 2500;

// Primera página de seguidores o seguidos, ya en el RSC: la página abre con la
// lista completa, sin icono de carga.
//
// La sesión va con el token de acceso de la cookie y NUNCA con el de refresco
// (como en /dashboard/[section]): un render no puede escribir cookies, así que
// refrescar aquí rotaría el token sin guardar el nuevo. Sin token de acceso
// devuelve null y la lista la pide el cliente por la ruta de la API, que sí
// refresca y guarda.
//
// Devuelve { status: 'ready', users, hasMore, offset } | { status: 'notfound' }
// | null (que la pida el cliente).
export async function loadInitialFollowList(username, relation) {
  if (relation !== "followers" && relation !== "following") return null;
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const request = {
    cookies: {
      get: (name) => (/refresh/i.test(name) ? undefined : cookieStore.get(name)),
    },
    headers: headerList,
  };
  if (!getBackendAccessToken(request)) return null;

  let timer = 0;
  const budget = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), SSR_BUDGET_MS);
  });
  try {
    const backend = await Promise.race([
      backendFetchJson(
        request,
        `/v1/users/${encodeURIComponent(username)}/${relation}?limit=${FOLLOW_LIST_PAGE_SIZE}&offset=0`,
        { cache: "no-store" },
      ),
      budget,
    ]);
    if (!backend) return null;
    if (backend.status === 404) return { status: "notfound" };
    if (!backend.ok || !backend.json) return null;
    const data = backend.json;
    return {
      status: "ready",
      users: Array.isArray(data.users) ? data.users : [],
      hasMore: Boolean(data.hasMore),
      offset: Number(data.offset) || 0,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
