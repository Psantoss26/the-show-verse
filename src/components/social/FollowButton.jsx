"use client";

import { useServerOnline } from "@/context/ServerStatusContext";
import { useCallback, useEffect, useState } from "react";
import { UserPlus, UserCheck, Loader2 } from "lucide-react";
import { useLanguage } from "@/lib/language/LanguageProvider";

/**
 * Seguir/dejar de seguir a `username`, optimista con reversión si la petición
 * falla. El estado (`following`, `setFollowing`) lo pone quien lo usa: así la
 * píldora de abajo y el botón redondo de la cabecera del perfil comparten la
 * misma lógica. `onChange` recibe el estado confirmado por el servidor.
 */
export function useFollowToggle({ username, following, setFollowing, onChange }) {
  const serverOnline = useServerOnline();
  const [busy, setBusy] = useState(false);

  const toggle = useCallback(async () => {
    if (busy || !serverOnline) return;
    setBusy(true);
    const next = !following;
    setFollowing(next);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}/follow`, {
        method: next ? "POST" : "DELETE",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json().catch(() => ({}));
      const confirmed = Boolean(data?.following);
      setFollowing(confirmed);
      onChange?.(confirmed);
    } catch {
      setFollowing(!next);
    } finally {
      setBusy(false);
    }
  }, [busy, following, username, onChange, serverOnline, setFollowing]);

  return { toggle, busy, disabled: busy || !serverOnline };
}

// Botón de seguir/dejar de seguir reutilizable. Optimista con reversión si la
// petición falla. `size` "md" (por defecto) o "sm" (para filas de listas).
// `bordered={false}` quita el contorno del estado "Siguiendo". `iconOnly` lo
// deja en un botón redondo de 40 px solo con el icono, como los de cerrar o ver
// perfil de las cabeceras de los paneles laterales.
export default function FollowButton({
  username,
  initialFollowing,
  onChange,
  size = "md",
  bordered = true,
  iconOnly = false,
  className = "",
}) {
  const { t } = useLanguage();
  const [following, setFollowing] = useState(Boolean(initialFollowing));
  const { toggle, busy, disabled } = useFollowToggle({ username, following, setFollowing, onChange });

  useEffect(() => setFollowing(Boolean(initialFollowing)), [initialFollowing]);

  const dims = iconOnly
    ? "sv-optical h-10 w-10 shrink-0"
    : size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-5 text-sm";
  const label = following ? t("Siguiendo") : t("Seguir");
  const iconSize = iconOnly ? "h-5 w-5" : "h-4 w-4";

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-label={iconOnly ? (following ? t("Dejar de seguir") : t("Seguir")) : undefined}
      title={iconOnly ? (following ? t("Siguiendo · pulsa para dejar de seguir") : t("Seguir")) : undefined}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full font-bold transition-all active:scale-[0.98] disabled:opacity-60 ${dims} ${
        following
          ? iconOnly
            ? "bg-white/5 text-white/70 hover:bg-red-500/10 hover:text-red-300"
            : `${bordered ? "border border-white/15 hover:border-red-400/40" : ""} bg-white/5 text-zinc-200 hover:bg-red-500/10 hover:text-red-300`
          : "bg-emerald-500 text-black shadow-[0_10px_30px_-10px_rgba(16,185,129,0.6)] hover:bg-emerald-400"
      } ${className}`}
    >
      {busy ? (
        <Loader2 className={`${iconSize} animate-spin`} />
      ) : following ? (
        <UserCheck className={iconSize} />
      ) : (
        <UserPlus className={iconSize} />
      )}
      {iconOnly ? null : label}
    </button>
  );
}
