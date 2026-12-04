"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

// Revelado CONJUNTO de los pósters de la primera pantalla de una parrilla.
//
// Cada póster aparecía con su propio fundido en cuanto llegaba su imagen: con
// red lenta (la app Android con datos móviles) la primera pantalla se iba
// rellenando hueco a hueco durante ~0,5 s. Ahora las tarjetas visibles al
// entrar forman un grupo: cada una avisa cuando su imagen está lista y se
// enseñan todas a la vez en cuanto lo están todas, o `settleMs` después de la
// primera, para que un póster lento no deje vacías a las demás.
//
// Las que se unen después de revelarse (o fuera del grupo) no esperan.
export function createPosterRevealGroup({
  settleMs = 450,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  const members = new Map();
  const listeners = new Set();
  let released = false;
  let timer = null;

  const release = () => {
    if (released) return;
    released = true;
    if (timer != null) clearTimer(timer);
    timer = null;
    listeners.forEach((listener) => listener());
  };

  const check = () => {
    if (released || members.size === 0) return;
    for (const ready of members.values()) if (!ready) return;
    release();
  };

  return {
    join(id) {
      if (!released) members.set(id, members.get(id) || false);
      return () => {
        members.delete(id);
        check();
      };
    },
    markReady(id) {
      if (released || !members.has(id)) return;
      members.set(id, true);
      if (timer == null) timer = setTimer(release, settleMs);
      check();
    },
    isReleased: () => released,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const noopSubscribe = () => () => {};
const alwaysReleased = () => true;

// ¿Puede enseñarse ya el póster? Sin grupo, siempre. `ready` = imagen cargada
// y decodificada (useImageLoadReady). Devuelve también si tuvo que esperar al
// grupo: entonces aparece con fundido aunque su imagen viniera de caché.
export function usePosterRevealGate(group, ready) {
  const idRef = useRef(null);
  if (idRef.current == null) idRef.current = Symbol("poster");
  const released = useSyncExternalStore(
    group ? group.subscribe : noopSubscribe,
    group ? group.isReleased : alwaysReleased,
    alwaysReleased,
  );
  useLayoutEffect(() => {
    if (!group) return undefined;
    return group.join(idRef.current);
  }, [group]);
  useEffect(() => {
    if (group && ready) group.markReady(idRef.current);
  }, [group, ready]);
  const [held, setHeld] = useState(false);
  if (ready && !released && !held) setHeld(true);
  return { released, held };
}
