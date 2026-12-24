"use client";

// Botón «Tu progreso» de los detalles de una lista (propia o de la comunidad)
// y de una colección: como el de la ficha de una persona, verde, con el % de
// la lista que has visto y el relleno de batería, y abre la vista lateral
// «Tu progreso» (TitleProgressSheet) con el resumen y las pestañas «Te
// faltan» / «Vistos». El cálculo es lib/lists/listProgress.
//
// El porcentaje es EXACTO: si la página solo ha cargado un tramo de la lista
// (las de la comunidad van por páginas), `loadAllItems` trae el resto una vez
// para contar sobre todos sus títulos.

import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ListDetailsActionButton } from "@/components/lists/ListDetailsActionRow";
import { TitleProgressSheetHost } from "@/components/details/sectionSheet/TitleProgressSheet";
import { useReportListActionPending } from "@/components/lists/listActionsReady";
import { useViewerTitleStates } from "@/components/social/useViewerTitleStates";
import { computeListProgress, normalizeProgressItem, progressItemKey } from "@/lib/lists/listProgress";
import { formatProgressPercent } from "@/lib/progress/titleProgress";
import { useLanguage } from "@/lib/language/LanguageProvider";

export default function ListProgressAction({ items, complete = true, loadAllItems = null, noun = "lista" }) {
  const { t } = useLanguage();
  const { authenticated = false, hydrated = true } = useAuth();
  const [open, setOpen] = useState(false);
  const loaded = useMemo(() => (Array.isArray(items) ? items : []), [items]);
  const missing = !complete;

  // El resto de la lista, si la página no lo tiene: una sola vez.
  const [allItems, setAllItems] = useState(null);
  const [fullLoadFailed, setFullLoadFailed] = useState(false);
  useEffect(() => {
    if (!authenticated || !missing || !loadAllItems || allItems || fullLoadFailed) return undefined;
    let cancelled = false;
    loadAllItems()
      .then((list) => {
        if (!cancelled) setAllItems(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setFullLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authenticated, missing, loadAllItems, allItems, fullLoadFailed]);

  const sourceItems = useMemo(() => {
    // La lista entera primero (su orden); lo cargado después no repite.
    if (!allItems) return loaded;
    return [...allItems, ...loaded];
  }, [loaded, allItems]);
  const stateItems = useMemo(
    () =>
      sourceItems
        .map(normalizeProgressItem)
        .filter(Boolean)
        .map((item) => ({ tmdbId: item.id, mediaType: item.media_type })),
    [sourceItems],
  );
  const states = useViewerTitleStates(stateItems, authenticated);
  const progress = useMemo(() => computeListProgress(sourceItems, states), [sourceItems, states]);

  // Listo cuando hay estado para cada título (y la lista entera, si faltaba).
  const statesReady =
    stateItems.length > 0 &&
    stateItems.every((item) => states[progressItemKey({ id: item.tmdbId, media_type: item.mediaType })]);
  const waitingAll = missing && Boolean(loadAllItems) && !allItems && !fullLoadFailed;
  const loading = authenticated && stateItems.length > 0 && (!statesReady || waitingAll);
  // La fila de botones entra con el % ya puesto (y con la sesión resuelta).
  useReportListActionPending(loading || !hydrated);
  const badge = authenticated && !loading && progress.watched > 0 ? formatProgressPercent(progress) : null;

  const label = !authenticated
    ? t("Inicia sesión para ver tu progreso")
    : badge
      ? t("Tu progreso: {badge} de la {noun}", { badge, noun })
      : t("Tu progreso en la {noun}", { noun });

  return (
    <>
      <ListDetailsActionButton
        label={label}
        tone="green"
        active={Boolean(badge)}
        progressPercent={badge}
        fillPercentage={badge ? progress.percent : undefined}
        loading={loading}
        disabled={!authenticated || stateItems.length === 0}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        {badge ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </ListDetailsActionButton>
      <TitleProgressSheetHost
        open={open}
        onClose={() => setOpen(false)}
        progress={progress}
        searchPlaceholder={t("Buscar título…")}
        emptyWatched={t("Aún no has visto nada de esta {noun}.", { noun })}
      />
    </>
  );
}
