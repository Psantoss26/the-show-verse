"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  applyPersonalOrder,
  createPersonalOrderLoader,
  decideOrder,
  recommendationListKey,
} from "@/lib/details/personalOrder";

// Tope de espera, sesión incluida. Pasado, la fila sale en el orden público y
// se queda así; la respuesta tardía queda guardada para la próxima visita.
const MAX_WAIT_MS = 2500;

const loadOrder = createPersonalOrderLoader((...args) => fetch(...args));

/**
 * Las recomendaciones de una ficha en el orden del usuario (si hay sesión).
 * Mientras `pending` no se deben enseñar los títulos. El orden se decide UNA
 * vez por lista: nada de lo que llegue después la recoloca.
 */
export function usePersonalOrder(recs, mediaType) {
  const { account, hydrated } = useAuth();
  const accountId = account?.id ?? null;
  const type = mediaType === "tv" ? "tv" : "movie";
  const listKey = useMemo(() => recommendationListKey(recs, type), [recs, type]);
  const [decision, setDecision] = useState(null); // { listKey, order }

  let current = decision?.listKey === listKey ? decision : null;
  if (!current && listKey) {
    const decided = decideOrder({
      count: recs.length,
      hydrated,
      accountId,
      known: accountId ? loadOrder.peek(accountId, type, recs) : null,
    });
    if (decided) {
      // Durante el render, para que ni el primer fotograma salga sin decidir.
      current = { listKey, order: decided.order };
      setDecision(current);
    }
  }
  const pending = Boolean(listKey) && !current;

  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => {
      setDecision((prev) => (prev?.listKey === listKey ? prev : { listKey, order: null }));
    }, MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pending, listKey]);

  useEffect(() => {
    if (!pending || !accountId) return undefined;
    let active = true;
    loadOrder(accountId, type, recs).then((order) => {
      if (active) setDecision((prev) => (prev?.listKey === listKey ? prev : { listKey, order }));
    });
    return () => {
      active = false;
    };
    // `listKey` ya representa el contenido de `recs`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, listKey, type, accountId]);

  const order = current?.order ?? null;
  const recommendations = useMemo(() => applyPersonalOrder(recs, order, type), [recs, order, type]);
  return { recommendations, pending };
}
