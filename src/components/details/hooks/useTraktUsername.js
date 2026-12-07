"use client";

// Nombre de usuario de Trakt de la cuenta conectada (para marcar los
// comentarios propios en la comunidad). Sin Trakt conectado, null. Se conserva
// en la instantánea de vuelta atrás (`traktUsername`).

import { useEffect, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";

export function useTraktUsername(backSnapshot, connected) {
  const [traktUsername, setTraktUsername] = useState(() =>
    restoredValue(backSnapshot, "traktUsername", null),
  );

  useEffect(() => {
    if (!connected) {
      setTraktUsername(null);
      return;
    }
    let ignore = false;
    fetch("/api/trakt/profile?userOnly=1")
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data?.user?.username) {
          setTraktUsername(data.user.username);
        }
      })
      .catch((err) => console.error("Error fetching Trakt username:", err));

    return () => {
      ignore = true;
    };
  }, [connected]);

  return traktUsername;
}
