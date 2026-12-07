"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Fundido entre fondos de escritorio. Cualquier cambio de imagen (la
// selección definitiva que sustituye a la provisional, una elegida en
// «Portadas y fondos») cambiaba el `background-image` en el sitio, de golpe.
// Devuelve la capa anterior, que se desvanece encima en cuanto la nueva está
// decodificada. Pasar de w1280 a original es la misma imagen: no funde.
export const BACKDROP_CROSSFADE_MS = 450;
export default function useBackdropCrossfade(path, url) {
  const [fade, setFade] = useState(null);
  const shown = useRef({ path, url });
  const latestUrl = useRef(url);
  useEffect(() => {
    latestUrl.current = url;
    if (shown.current.path === path) shown.current = { path, url };
  }, [path, url]);
  useEffect(() => {
    const before = shown.current;
    shown.current = { path, url: latestUrl.current };
    if (!before.path || !path || before.path === path || !before.url) return undefined;
    setFade({ key: path, url: before.url, started: false });
    let cancelled = false;
    const start = () => {
      if (!cancelled) setFade((current) => (current?.key === path ? { ...current, started: true } : current));
    };
    const image = new Image();
    image.src = latestUrl.current;
    image.decode().then(start, start);
    return () => { cancelled = true; };
  }, [path]);
  const clear = useCallback(() => setFade(null), []);
  return [fade, clear];
}
