"use client";

// Lista de títulos de las vistas laterales con las filas de «Títulos vistos»
// de la ficha de una persona (ActorSectionSheets): póster de las páginas de
// usuario, notas de TMDb e IMDb (estas por tramos) y el papel. La comparten
// las vistas de la persona y el panel «Tu progreso» (TitleProgressSheet).

import { useEffect, useMemo, useRef, useState } from "react";
import { TitleRow } from "./SectionSheetRows";
import useCardPoster from "@/lib/hooks/useCardPoster";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import useStagedCount from "@/hooks/useStagedCount";
import { getScoreItemKey, readScoreCache } from "@/lib/userLists/listScoreCache";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

export function plural(count, one, many) {
  return `${Number(count).toLocaleString(activeLocale())} ${count === 1 ? one : many}`;
}

export function matches(query, ...values) {
  if (!query) return true;
  const needle = query.toLocaleLowerCase(activeLocale());
  return values.some((value) => String(value || "").toLocaleLowerCase(activeLocale()).includes(needle));
}

// Papel de la persona en el título: «como Walter White» o su trabajo.
export function creditRole(item) {
  if (item?.subtitle) return item.subtitle;
  if (item?.character) return tr("como {value}", { value: item.character });
  return item?.job || null;
}

// Notas de IMDb de los títulos del panel, POR TRAMOS según se ven: Películas
// y Series pueden pasar del centenar y pedirlas todas al abrir era una ráfaga
// de peticiones para filas que quizá nunca se ven. Se piden las de las
// primeras IMDB_SHEET_STEP filas de lo que se muestra (con la búsqueda y la
// pestaña aplicadas) y, al acercarse al final de lo pedido con el scroll, las
// siguientes. Solo se amplía con la carga anterior terminada: cambiar la
// lista a mitad cancela la carga del cargador y la empezaba de nuevo. Las ya
// conocidas salen al momento de la caché compartida de notas.
const IMDB_SHEET_STEP = 12;
// Fila (contando desde el final de lo pedido) cuya llegada a la vista pide el
// siguiente tramo.
const IMDB_SHEET_LOOKAHEAD = 4;

export function useSheetImdbScores(shownItems) {
  const [limit, setLimit] = useState(IMDB_SHEET_STEP);
  const requested = useMemo(() => shownItems.slice(0, limit), [shownItems, limit]);
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  const [imdbLoading, setImdbLoading] = useState(true);
  useImdbScoreLoader({
    items: requested,
    enabled: requested.length > 0,
    frozen: false,
    setImdbScores,
    setLoading: setImdbLoading,
    batchSize: IMDB_SHEET_STEP,
    parallelBatches: 1,
  });
  // La fila del aviso, visible o no (la marca TitleList).
  const [triggerVisible, setTriggerVisible] = useState(false);
  const more = limit < shownItems.length;
  useEffect(() => {
    if (triggerVisible && more && !imdbLoading) {
      setLimit((current) => current + IMDB_SHEET_STEP);
    }
  }, [triggerVisible, more, imdbLoading]);
  return {
    imdbScores,
    imdbLoading,
    requestedCount: Math.min(limit, shownItems.length),
    triggerIndex: more ? Math.max(0, limit - IMDB_SHEET_LOOKAHEAD) : -1,
    onTriggerVisible: setTriggerVisible,
  };
}

export function TitleList({
  items,
  onClose,
  imdbScores,
  imdbLoading,
  requestedCount,
  triggerIndex,
  onTriggerVisible,
}) {
  useLanguage();
  const shownCount = useStagedCount(items.length);
  // La fila del aviso puede no estar montada aún: al llegar, se observa.
  const triggerMounted = triggerIndex < shownCount;
  const triggerRef = useRef(null);
  useEffect(() => {
    const el = triggerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      onTriggerVisible(false);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => onTriggerVisible(entry.isIntersecting),
      // El panel se desplaza por dentro (`.details-sheet-scroll`).
      { root: el.closest(".details-sheet-scroll"), rootMargin: "0px 0px 200px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [triggerIndex, triggerMounted, onTriggerVisible]);

  return (
    <ul className="space-y-2">
      {items.slice(0, shownCount).map((item, index) => {
        const scoreKey = getScoreItemKey(item);
        // Aún sin pedir: «…», no «—» (sin nota).
        const pending = index >= requestedCount || imdbLoading;
        return (
          <li
            key={`${item.media_type || "movie"}-${item.id}-${item.credit_id || index}`}
            ref={index === triggerIndex ? triggerRef : undefined}
          >
            <SheetTitleRow
              item={item}
              mediaType={item.media_type}
              detail={creditRole(item)}
              showImdb
              imdbRating={imdbScores.get(scoreKey)}
              imdbLoading={pending && !imdbScores.has(scoreKey)}
              showTitleMeta
            />
          </li>
        );
      })}
    </ul>
  );
}

// Fila con el póster de las páginas de usuario: `TitleRow` ya pone la portada
// propia o la más votada; sin ninguna, aquí va la de la escalera de idioma en
// vez de la que trae TMDb.
export function SheetTitleRow({ item, mediaType, ...props }) {
  const { path, pending } = useCardPoster(item, mediaType);
  return <TitleRow item={item} mediaType={mediaType} posterPath={path} posterLoading={pending} {...props} />;
}
