"use client";

import { useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { readMyPlatforms } from "@/lib/streaming/myPlatforms";

// Claves de «Mis plataformas» de la cuenta. `[]` sin sesión o sin elección: en
// ese caso la web se comporta igual que siempre.
export default function useMyPlatforms() {
  const { account, preferences } = useAuth();
  const saved = preferences?.uiSettings?.streamingPlatforms;
  return useMemo(
    () => (account ? readMyPlatforms({ streamingPlatforms: saved }) : []),
    [account, saved],
  );
}
