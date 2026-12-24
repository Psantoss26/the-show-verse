"use client";

import { useServerOnline } from "@/context/ServerStatusContext";
import LiquidButton from "@/components/ui/LiquidButton";
import {
  DETAIL_ACTION_DESKTOP_SIZE_CLASS,
  DETAIL_ACTION_ITEM_SIZING_CLASS,
  MOBILE_ACTION_BUTTON_CLASS,
} from "@/components/details/DetailActionsRow";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import { useShareAction } from "@/components/details/DetailHeaderBits";
import { LIQUID_GLASS_ELEVATION, LIQUID_GLASS_SURFACE_CARD } from "@/lib/ui/liquidGlass";
import { Check, Eraser, ExternalLink, Loader2, Pencil, Plus, Share2, Trash2, Users, UsersRound } from "lucide-react";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

export const LIST_DETAILS_ACTION_ROW_CLASS = `flex w-full flex-nowrap items-center justify-center gap-1 sm:justify-start sm:gap-3
  ${DETAIL_ACTION_ITEM_SIZING_CLASS}
  ${MOBILE_ACTION_BUTTON_CLASS}
  ${DETAIL_ACTION_DESKTOP_SIZE_CLASS}`;

// Las acciones van NEUTRAS por defecto (cristal sin color): `tone` solo se
// enciende cuando quien la usa pasa `active` (un estado real, p. ej. el me
// gusta, que va por ListLikeButton y se colorea al marcarlo).
export function ListDetailsActionButton({ label, children, disabled, onClick, tone = "blue", mutation = false, groupId = "list-details-actions", active = false, ...buttonProps }) {
  const online = useServerOnline();
  return (
    <LiquidButton
      {...buttonProps}
      type="button"
      liquidGlass
      groupId={groupId}
      title={label}
      aria-label={label}
      active={active}
      activeColor={tone}
      disabled={disabled}
      readOnly={mutation && !online}
      onClick={onClick}
      className="!w-full !h-auto aspect-square"
    >
      {children}
    </LiquidButton>
  );
}

const ActionButton = ListDetailsActionButton;

// El enlace externo es un <a> (no un LiquidButton): lleva a mano el aspecto
// de un botón inactivo (cristal neutro, icono zinc-200 que se aclara al pasar).

function ActionLink({ href, label }) {
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={label}
      data-liquid-button="true"
      className={`relative isolate flex !h-auto !w-full aspect-square items-center justify-center overflow-hidden rounded-full text-zinc-200 transition hover:scale-105 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400 ${LIQUID_GLASS_SURFACE_CARD} ${LIQUID_GLASS_ELEVATION}`}
    >
      <LiquidGlassOpticalLayers />
      <ExternalLink className="relative z-10" />
    </a>
  );
}

// Share2 de Lucide: la masa (dos círculos a la derecha, uno a la izquierda) cae
// 1,66/24 a la derecha del centro de la caja; 1/24 a la izquierda (entero a 24 px,
// nítido) deja el centro óptico en el del botón.
export const SHARE_ICON_OPTICAL_CLASS = "-translate-x-[4.1667%]";

// Compartir como una acción más de la fila: abre la hoja de compartir con la
// imagen y el vídeo de la lista (lib/lists/shareList) o, sin ellos, manda el
// enlace. `share`: { title, text?, card?, story? }.
function ShareActionButton({ share }) {
  const { t } = useLanguage();
  const title = share.title || t("Lista");
  const text = share.text || t("Echa un vistazo a {title} en The Show Verse", { title });
  const { handleShare, sheet, copied, warmProps } = useShareAction({
    title,
    text,
    url: share.url,
    card: share.card || null,
    story: share.story || null,
    kind: share.card ? "list" : "details",
  });
  const label = copied ? t("¡Enlace copiado!") : t("Compartir");
  return (
    <>
      <LiquidButton
        type="button"
        liquidGlass
        groupId="list-details-actions"
        title={label}
        aria-label={label}
        aria-haspopup={share.card ? "dialog" : undefined}
        activeColor="blue"
        onClick={handleShare}
        {...warmProps}
        className="!w-full !h-auto aspect-square"
      >
        {copied ? <Check /> : <Share2 className={SHARE_ICON_OPTICAL_CLASS} />}
      </LiquidButton>
      {sheet}
    </>
  );
}

/** Fila de gestión de una lista personal, visualmente alineada con DetailsClient. */
export default function ListDetailsActionRow({
  onAdd,
  onEdit,
  editLabel = tr("Editar lista"),
  onClear,
  onDelete,
  clearDisabled = false,
  clearing = false,
  deleting = false,
  favoriteAction = null,
  // Botón «Tu progreso» (ListProgressAction), tras el me gusta como en la
  // ficha de una persona.
  progressAction = null,
  externalHref = null,
  externalLabel = tr("Ver en fuente externa"),
  onCast = null,
  castLabel = tr("Reparto destacado"),
  share = null,
  // Listas colaborativas: abre el modal de colaboradores. Sin etiqueta no sale.
  onCollaborators = null,
  collaboratorsLabel = null,
}) {
  const { t } = useLanguage();
  return (
    <div className={LIST_DETAILS_ACTION_ROW_CLASS}>
      {favoriteAction}
      {progressAction}
      <ActionLink href={externalHref} label={externalLabel} />
      {onCast ? <ActionButton label={castLabel} onClick={onCast} tone="orange"><Users /></ActionButton> : null}
      {share ? <ShareActionButton share={share} /> : null}
      {onAdd ? <ActionButton mutation label={t("Añadir títulos")} onClick={onAdd} tone="purple"><Plus /></ActionButton> : null}
      {onCollaborators && collaboratorsLabel ? <ActionButton label={collaboratorsLabel} onClick={onCollaborators} aria-haspopup="dialog"><UsersRound /></ActionButton> : null}
      {onEdit ? <ActionButton mutation label={editLabel} onClick={onEdit} tone="yellow"><Pencil /></ActionButton> : null}
      {onClear ? <ActionButton mutation label={t("Vaciar lista")} onClick={onClear} disabled={clearDisabled || clearing} tone="yellow">{clearing ? <Loader2 className="animate-spin" /> : <Eraser />}</ActionButton> : null}
      {onDelete ? <ActionButton mutation label={t("Borrar lista")} onClick={onDelete} disabled={deleting} tone="red">{deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}</ActionButton> : null}
    </div>
  );
}
