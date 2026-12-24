"use client";

// src/components/today/TodayStoryHost.jsx
// Anfitrión único de las historias (montado en el layout, fuera de las
// páginas): las abren con `openStories` la píldora del navbar y la vista «Hoy»
// de Social. Al salir de una historia hacia un perfil o una ficha se queda
// aquí, oculta, y atrás la descubre donde estaba (ver lib/today/storySessions).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "@/lib/navigation/usePathname";

import { usesBackGestureCapture, navigateWithCleanBackCapture } from "@/lib/navigation/backGestureCapture";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { SEEN_STORIES_EVENT, readSeenStories, writeSeenStories } from "@/lib/today/seenStories";
import {
  STORY_ENTRY_KEY,
  addSession,
  closeSession,
  hideOnPath,
  onOpenStories,
  resumeSession,
  setLeaving,
} from "@/lib/today/storySessions";
import TodayStoryViewer from "./TodayStoryViewer";

// Si la página de destino no llega (sin red, servidor caído), la historia sigue.
const LEAVE_TIMEOUT_MS = 10_000;

// Marca (o desmarca) la entrada actual del historial, conservando el resto de
// su estado (el de Next y el del modal abierto).
function markEntry(id) {
  const state = { ...window.history.state };
  if (id) state[STORY_ENTRY_KEY] = id;
  else delete state[STORY_ENTRY_KEY];
  window.history.replaceState(state, "");
}

function markSeen(frameKey) {
  const current = readSeenStories();
  if (!current[frameKey]) writeSeenStories({ ...current, [frameKey]: Date.now() });
}

export default function TodayStoryHost() {
  const pathname = usePathname();
  const router = useRouter();
  const pathRef = useRef(pathname);
  const [sessions, setSessions] = useState([]);
  const [seen, setSeen] = useState({});

  useEffect(() => {
    const sync = () => setSeen(readSeenStories());
    window.addEventListener(SEEN_STORIES_EVENT, sync);
    window.addEventListener("storage", sync);
    const off = onOpenStories((groups, index) => {
      setSeen(readSeenStories());
      setSessions((list) => addSession(list, { groups, index, path: pathRef.current }));
    });
    // En el propio `popstate`, sin esperar a que Next ponga la página: la
    // historia tapa el cambio y lo primero que se ve al volver es ella.
    const onPopState = () => {
      const id = window.history.state?.[STORY_ENTRY_KEY];
      if (id) setSessions((list) => resumeSession(list, id));
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      off();
      window.removeEventListener(SEEN_STORIES_EVENT, sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // En el mismo fotograma en que aparece la página de destino, no antes: si se
  // ocultara al pulsar, se vería la de debajo mientras carga.
  useLayoutEffect(() => {
    pathRef.current = pathname;
    setSessions((list) => hideOnPath(list, pathname));
  }, [pathname]);

  const close = useCallback((id) => {
    if (window.history.state?.[STORY_ENTRY_KEY] === id) markEntry(null);
    setSessions((list) => closeSession(list, id));
  }, []);

  // Clic en un enlace de la historia (perfil o ficha).
  const leave = useCallback(
    (id, event) => {
      const link = event.currentTarget;
      if (link.pathname === window.location.pathname) {
        close(id); // ya se está en esa página
        return;
      }
      markEntry(id);
      setSessions((list) => setLeaving(list, id, true));
      window.setTimeout(() => setSessions((list) => setLeaving(list, id, false)), LEAVE_TIMEOUT_MS);
      // Teléfono: que el gesto de atrás del navegador enseñe la historia.
      if (usesBackGestureCapture()) {
        event.preventDefault();
        const href = link.getAttribute("href");
        navigateWithCleanBackCapture(() => router.push(href));
      }
    },
    [close, router],
  );

  return sessions.map((session) => (
    <StorySession key={session.id} session={session} seen={seen} onClose={close} onLeave={leave} />
  ));
}

function StorySession({ session, seen, onClose, onLeave }) {
  const { id } = session;
  const close = useCallback(() => onClose(id), [onClose, id]);
  const leave = useCallback((event) => onLeave(id, event), [onLeave, id]);
  return (
    <TodayStoryViewer
      groups={session.groups}
      startIndex={session.index}
      suspended={session.away}
      leaving={session.leaving}
      seen={seen}
      onSeen={markSeen}
      onClose={close}
      onLeave={leave}
    />
  );
}
