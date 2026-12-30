"use client";

import { useEffect } from "react";

import { useAuth } from "@/context/AuthContext";
import { linkAndroidWidgets } from "@/lib/android/widgets";

/** Mantiene los widgets de la app Android en la cuenta que ha iniciado sesión. */
export default function AndroidWidgetsLink() {
  const { user, hydrated } = useAuth();
  const userId = hydrated ? user?.id : null;

  useEffect(() => {
    if (!userId) return undefined;
    let current = true;
    void linkAndroidWidgets(userId, () => current);
    return () => {
      current = false;
    };
  }, [userId]);

  return null;
}
