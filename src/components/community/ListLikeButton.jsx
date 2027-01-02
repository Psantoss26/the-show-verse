"use client";

// src/components/community/ListLikeButton.jsx
// Me gusta en una lista de la comunidad (o, con `endpoint`, en una colección
// o una persona de TMDb).
//
// Mismo trato que el de las reseñas: optimista, reversible y idempotente en el
// servidor. Sin sesión enseña el recuento pero no invita a pulsar.

import { useServerOnline } from "@/context/ServerStatusContext";
import { useState } from "react";
import { Heart, Loader2 } from "lucide-react";
import LiquidButton from "@/components/ui/LiquidButton";
import ListToggleConfirmModal from "@/components/details/ListToggleConfirmModal";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

export default function ListLikeButton({
  listId,
  likes = 0,
  liked = false,
  // «pending» (se lee el estado), «signed-out» o «ready»: lib/ui/viewerActionState.
  likeState = "signed-out",
  className = "",
  liquidGlass = false,
  // Ruta del me gusta: por defecto, la de la lista `listId`.
  endpoint = null,
  // Avisa del estado confirmado por el servidor ({ liked, likes }).
  onChange = null,
  // Grupo de cristal de la fila de botones donde va (la de un actor usa el suyo).
  groupId = "list-details-actions",
  // Modal de confirmación del botón de la ficha (`liquidGlass`): qué se marca
  // («esta lista», «esta colección»…) y su nombre.
  confirmSubject = tr("esta lista"),
  confirmTitle = "",
}) {
  const { t } = useLanguage();
  const online = useServerOnline();
  const reading = likeState === "pending";
  const canLike = likeState === "ready";
  const [state, setState] = useState({ liked: Boolean(liked), likes: Number(likes) || 0 });
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Si quien lo usa recibe un estado nuevo (p. ej. el del servidor tras pintar
  // la caché), el botón lo sigue; antes solo leía `liked`/`likes` al montarse y
  // se quedaba con el viejo. Durante un clic manda el estado optimista.
  const [received, setReceived] = useState({ liked: Boolean(liked), likes: Number(likes) || 0 });
  if (!pending && (received.liked !== Boolean(liked) || received.likes !== (Number(likes) || 0))) {
    const next = { liked: Boolean(liked), likes: Number(likes) || 0 };
    setReceived(next);
    setState(next);
  }

  const toggle = async () => {
    const url = endpoint || (listId ? `/api/community/lists/${encodeURIComponent(listId)}/like` : null);
    if (!online || !canLike || pending || !url) return;
    const next = !state.liked;
    const previous = state;

    setPending(true);
    setState({ liked: next, likes: Math.max(0, previous.likes + (next ? 1 : -1)) });

    try {
      const res = await fetch(url, { method: next ? "POST" : "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const confirmed = { liked: Boolean(data.liked), likes: Number(data.likes) || 0 };
      setState(confirmed);
      onChange?.(confirmed);
    } catch {
      setState(previous);
    } finally {
      setPending(false);
    }
  };

  const active = state.liked;
  const shared = "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold transition-colors";

  if (liquidGlass) {
    const label = likeState === "signed-out"
      ? t("Inicia sesión para marcar como favorito")
      : active ? t("Quitar de favoritos") : t("Marcar como favorito");
    return (
      <>
      <LiquidButton
        type="button"
        liquidGlass
        groupId={groupId}
        title={label}
        aria-label={label}
        aria-pressed={active}
        active={active}
        activeColor="red"
        // Mientras se lee, como en la ficha: el toque se guarda y abre el modal al llegar.
        pending={reading}
        loading={reading}
        disabled={!canLike || pending}
        readOnly={!online}
        // En la ficha, el favorito se confirma antes de cambiarlo.
        onClick={() => setConfirmOpen(true)}
        className={`!h-auto !w-full aspect-square ${className}`}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Heart className={active ? "fill-current" : ""} />}
      </LiquidButton>
      <ListToggleConfirmModal
        open={confirmOpen}
        kind="favorite"
        active={active}
        subject={confirmSubject}
        itemTitle={confirmTitle}
        onConfirm={() => {
          setConfirmOpen(false);
          toggle();
        }}
        onClose={() => setConfirmOpen(false)}
      />
      </>
    );
  }

  if (!canLike) {
    return (
      <span className={`${shared} bg-white/[0.06] text-zinc-300 ${className}`}>
        <Heart className="h-4 w-4" aria-hidden="true" />
        <span className="tabular-nums">{state.likes}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending || !online}
      aria-pressed={active}
      className={`${shared} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70 disabled:opacity-60 ${
        active
          ? "bg-pink-500/20 text-pink-300"
          : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-pink-300"
      } ${className}`}
    >
      <Heart
        className={`h-4 w-4 transition-transform duration-200 ${active ? "scale-110 fill-current" : ""}`}
        aria-hidden="true"
      />
      <span className="tabular-nums">{state.likes}</span>
      <span className="sr-only">{active ? t("Quitar me gusta de la lista") : t("Me gusta a la lista")}</span>
    </button>
  );
}
