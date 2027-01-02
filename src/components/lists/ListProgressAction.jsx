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
import { loadWithRetry } from "@/lib/ui/viewerActionState";

const FULL_LOAD_RETRIES = 3;

export default function ListProgressAction({ items, complete = true, loadAllItems = null, noun = null }) {
  const { t } = useLanguage();
  const nounLabel = noun ?? t("lista");
  const { authenticated = false, hydrated = true } = useAuth();
  const [open, setOpen] = useState(false);
  const loaded = useMemo(() => (Array.isArray(items) ? items : []), [items]);
  const missing = !complete;

  // El resto de la lista, si la página no lo tiene: una sola vez por lista (lo
  // leído va con su cargador, que cambia con ella). Agotados los reintentos se
  // cuenta sobre lo cargado.
  const [full, setFull] = useState({ loader: null, items: null });
  const fullSettled = Boolean(loadAllItems) && full.loader === loadAllItems;
  const allItems = fullSettled ? full.items : null;
  useEffect(() => {
    if (!authenticated || !missing || !loadAllItems || fullSettled) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    loadWithRetry(loadAllItems, { signal, retries: FULL_LOAD_RETRIES }).then(
      (list) => setFull({ loader: loadAllItems, items: Array.isArray(list) ? list : [] }),
      () => {
        if (!signal.aborted) setFull({ loader: loadAllItems, items: null });
      },
    );
    return () => controller.abort();
  }, [authenticated, missing, loadAllItems, fullSettled]);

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
  // Sin cargador, lo que falta es la propia página, que aún está cargando.
  const waitingAll = missing && !fullSettled;
  const loading = authenticated && (waitingAll || (stateItems.length > 0 && !statesReady));
  // Sin la sesión resuelta tampoco se sabe: espera, no «inicia sesión».
  const reading = loading || !hydrated;
  // La fila de botones entra con el % ya puesto (y con la sesión resuelta).
  useReportListActionPending(reading);
  const badge = authenticated && !loading && progress.watched > 0 ? formatProgressPercent(progress) : null;

  const label = hydrated && !authenticated
    ? t("Inicia sesión para ver tu progreso")
    : badge
      ? t("Tu progreso: {badge} de la {noun}", { badge, noun: nounLabel })
      : t("Tu progreso en la {noun}", { noun: nounLabel });

  return (
    <>
      <ListDetailsActionButton
        label={label}
        tone="green"
        active={Boolean(badge)}
        progressPercent={badge}
        fillPercentage={badge ? progress.percent : undefined}
        pending={reading}
        loading={reading}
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
        emptyWatched={t("Aún no has visto nada de esta {noun}.", { noun: nounLabel })}
      />
    </>
  );
}
