"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { applyPersonalOrder, createPersonalOrderLoader } from "@/lib/details/personalOrder";

// Pasado este tiempo la fila puede estar ya a la vista: moverla molestaría más
// que dejar el orden público. La respuesta queda guardada para la próxima.
const MAX_WAIT_MS = 2500;

const loadOrder = createPersonalOrderLoader((...args) => fetch(...args));

/** Las recomendaciones de una ficha en el orden del usuario (si hay sesión). */
export function usePersonalOrder(recs, mediaType) {
  const { account } = useAuth();
  const accountId = account?.id ?? null;
  const type = mediaType === "tv" ? "tv" : "movie";
  const [loaded, setLoaded] = useState(null); // { recs, accountId, order }

  useEffect(() => {
    if (!accountId || !Array.isArray(recs) || recs.length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => { active = false; }, MAX_WAIT_MS);
    loadOrder(accountId, type, recs).then((order) => {
      if (active && order) setLoaded({ recs, accountId, order });
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recs, type, accountId]);

  return useMemo(() => {
    if (!accountId || !Array.isArray(recs)) return recs;
    const own = loaded?.recs === recs && loaded.accountId === accountId;
    return applyPersonalOrder(recs, own ? loaded.order : loadOrder.peek(accountId, type, recs), type);
  }, [recs, type, accountId, loaded]);
}
