"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import OptimizedImage from "@/components/ui/OptimizedImage";
import Link from "next/link";
import { Search, Plus, Loader2, ImageOff, Check, Film, Tv, Lock } from "lucide-react";
import CardDeleteButton from "@/components/ui/CardDeleteButton";
import useEntitlements from "@/hooks/useEntitlements";
import { useEnglishPosterItems } from "@/lib/tmdb/useEnglishPosterItems";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import { useLanguage } from "@/lib/language/LanguageProvider";

const MAX_PER_TYPE = 5;
const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const EMPTY_FAVORITES = { movie: [], tv: [] };

function keyOf(item) {
  return `${item.mediaType}:${item.tmdbId}`;
}

function normalizeGroups(payload) {
  const legacyItems = Array.isArray(payload?.favorites) ? payload.favorites : [];
  const movies = Array.isArray(payload?.movies)
    ? payload.movies
    : legacyItems.filter((item) => item?.mediaType === "movie");
  const series = Array.isArray(payload?.series)
    ? payload.series
    : legacyItems.filter((item) => item?.mediaType === "tv");
  return {
    movie: movies.slice(0, MAX_PER_TYPE),
    tv: series.slice(0, MAX_PER_TYPE),
  };
}

function payloadItem(item) {
  return {
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
  };
}

function FavoriteRow({ type, items, loaded, maxAllowed, onRemove, onReorder, onAddRequest }) {
  const { t } = useLanguage();
  const label = type === "movie" ? t("Películas favoritas") : t("Series favoritas");
  const RowIcon = type === "movie" ? Film : Tv;
  const posterItems = useEnglishPosterItems(items);
  const dragRef = useRef(null);
  const dragPreviewRef = useRef(null);
  const [draggingKey, setDraggingKey] = useState(null);
  const [dropTargetKey, setDropTargetKey] = useState(null);
  const [deleteArmedKey, setDeleteArmedKey] = useState(null);
  const [dragPreview, setDragPreview] = useState(null);

  const clearDrag = () => {
    dragRef.current = null;
    setDraggingKey(null);
    setDropTargetKey(null);
    setDragPreview(null);
  };

  const moveDragPreview = (x, y) => {
    if (dragPreviewRef.current) {
      dragPreviewRef.current.style.translate = `${x + 14}px ${y + 14}px`;
    }
  };

  const onPointerDown = (event, item) => {
    if (event.button !== 0 || !item) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const { width, height } = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      key: keyOf(item),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width,
      height,
      item,
      didDrag: false,
      targetKey: null,
    };
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (!drag.didDrag && distance < 8) return;
    if (!drag.didDrag) {
      drag.didDrag = true;
      setDragPreview({
        item: drag.item,
        width: drag.width,
        height: drag.height,
        x: event.clientX + 14,
        y: event.clientY + 14,
      });
    }
    moveDragPreview(event.clientX, event.clientY);

    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest("[data-profile-favorite-card]");
    const targetKey = target?.dataset.profileFavoriteCard || null;
    drag.targetKey = targetKey && targetKey !== drag.key ? targetKey : null;
    setDraggingKey(drag.key);
    setDropTargetKey(drag.targetKey);
  };

  const onPointerEnd = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);

    if (drag.didDrag) {
      if (drag.targetKey) onReorder(type, drag.key, drag.targetKey);
      setDeleteArmedKey(null);
    } else if (event.pointerType !== "mouse") {
      setDeleteArmedKey((current) => (current === drag.key ? null : drag.key));
    }
    clearDrag();
  };

  return (
    <section aria-labelledby={`profile-favorites-${type}`}>
      <div className="mb-3 flex items-center justify-between">
        <h4
          id={`profile-favorites-${type}`}
          className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400"
        >
          <RowIcon className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
          {label}
        </h4>
        <span className="text-xs tabular-nums text-zinc-500">{items.length}/{maxAllowed}</span>
      </div>
      <div className="grid grid-cols-5 gap-2.5 sm:gap-4">
        {Array.from({ length: MAX_PER_TYPE }).map((_, index) => {
          const item = posterItems[index];
          if (!loaded) {
            return <div key={index} className="aspect-[2/3] animate-pulse rounded-md bg-white/[0.04]" />;
          }
          if (item) {
            const itemKey = keyOf(item);
            const deleteArmed = deleteArmedKey === itemKey;
            return (
              <div
                key={itemKey}
                data-profile-favorite-card={itemKey}
                onPointerDown={(event) => onPointerDown(event, item)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={clearDrag}
                onDragStart={(event) => event.preventDefault()}
                // Mismo hover que las filas de películas y series favoritas
                // del Perfil (PosterTile con `sheen`): sin borde, solo el
                // brillo diagonal `.sv-card-sheen` al señalarla. El borde
                // interior queda solo para marcar el destino al arrastrar.
                className={`sv-card-sheen group relative aspect-[2/3] touch-none overflow-hidden rounded-md bg-zinc-900 shadow-md transition-[transform,opacity] duration-150 select-none ${
                  draggingKey === itemKey
                    ? "z-10 scale-[0.96] cursor-grabbing opacity-45"
                    : dropTargetKey === itemKey
                      ? "scale-[1.035] cursor-grab"
                      : "cursor-grab"
                }`}
              >
                {item.posterPath ? (
                  <OptimizedImage
                    src={`https://image.tmdb.org/t/p/w342${item.posterPath}`}
                    alt={item.title || ""}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-700">
                    <ImageOff className="h-6 w-6" />
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 z-10 rounded-[inherit] transition-shadow duration-300 ${
                    dropTargetKey === itemKey || draggingKey === itemKey
                      ? "shadow-[inset_0_0_0_2.5px_rgba(239,68,68,0.95)]"
                      : ""
                  }`}
                />
                {/* Indicador común de eliminar (`CardDeleteButton`, el de
                    Continuar viendo e Historial). Aparece al señalar la
                    tarjeta o, en táctil, al tocarla (en móvil las portadas son
                    pequeñas y siempre visible tapaba media portada). */}
                <CardDeleteButton
                  size="sm"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemove(item);
                  }}
                  label={t("Quitar {value}", { value: item.title || label })}
                  className={`absolute right-1.5 top-1.5 z-20 origin-center transform-gpu focus-visible:scale-100 focus-visible:opacity-100 ${
                    deleteArmed
                      ? "scale-100 opacity-100"
                      : "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100"
                  }`}
                />
              </div>
            );
          }
          // Hueco por encima del límite del plan: lleva a /planes.
          if (index >= maxAllowed) {
            return (
              <Link
                key={`locked-${type}-${index}`}
                href="/planes"
                aria-label={t("Más favoritos destacados con Pro")}
                className="flex aspect-[2/3] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-emerald-400/20 bg-emerald-500/[0.03] text-emerald-400/60 transition-colors hover:bg-emerald-500/[0.08] hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span className="text-[10px] font-bold uppercase tracking-wider">{t("Pro")}</span>
              </Link>
            );
          }
          // Hueco libre: lleva al buscador, que es donde se añade.
          return (
            <button
              key={`empty-${type}-${index}`}
              type="button"
              onClick={onAddRequest}
              aria-label={t("Añadir {value} favorita", { value: type === "movie" ? t("película") : t("serie") })}
              className="flex aspect-[2/3] items-center justify-center rounded-md bg-white/[0.03] text-zinc-600 transition-colors hover:bg-white/[0.06] hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </button>
          );
        })}
      </div>
      {/* En un portal: dentro del recuadro (con desenfoque de fondo y
          overflow-hidden) un `fixed` se posiciona respecto a él y se recorta. */}
      {dragPreview && typeof document !== "undefined" ? createPortal(
        <div
          ref={dragPreviewRef}
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-50 overflow-hidden rounded-md bg-zinc-900 shadow-[0_20px_42px_rgba(0,0,0,0.5)] will-change-transform"
          style={{
            width: dragPreview.width,
            height: dragPreview.height,
            translate: `${dragPreview.x}px ${dragPreview.y}px`,
          }}
        >
          {dragPreview.item.posterPath ? (
            <OptimizedImage
              src={`https://image.tmdb.org/t/p/w342${dragPreview.item.posterPath}`}
              alt=""
              className="h-full w-full object-cover"
              priority
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-700">
              <ImageOff className="h-6 w-6" />
            </div>
          )}
          <div className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_2.5px_rgba(239,68,68,0.95)]" />
        </div>,
        document.body,
      ) : null}
    </section>
  );
}

// Editor de favoritos destacados: cinco películas y cinco series, guardadas
// por separado para que una categoría nunca desplace a la otra.
export default function ProfileFavoritesEditor({ panelClassName = "" }) {
  const { t } = useLanguage();
  // El plan limita cuántos se pueden AÑADIR (gratis: 3 por tipo); los que ya
  // estaban guardados por encima del límite se conservan.
  const { limits } = useEntitlements();
  const maxPerType = Math.min(MAX_PER_TYPE, limits?.profileFavoritesPerType ?? MAX_PER_TYPE);
  const [itemsByType, setItemsByType] = useState(EMPTY_FAVORITES);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedTick, setSavedTick] = useState(false);
  const savedTickTimer = useRef(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const reqIdRef = useRef(0);
  const persistRequestRef = useRef(0);
  const searchInputRef = useRef(null);

  useEffect(() => () => {
    if (savedTickTimer.current) clearTimeout(savedTickTimer.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/users/me/profile-favorites", { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!cancelled) setItemsByType(normalizeGroups(data));
      } catch {
        // Se mantiene el estado vacío si la conexión falla.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (normalizedQuery.length < 2 || !TMDB_KEY) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const requestId = ++reqIdRef.current;
    const timeout = setTimeout(async () => {
      try {
        const url = `https://api.themoviedb.org/3/search/multi?api_key=${TMDB_KEY}&language=${readClientLanguage().tmdb}&include_adult=false&page=1&query=${encodeURIComponent(normalizedQuery)}`;
        const response = await fetch(url);
        const data = await response.json().catch(() => ({}));
        if (requestId !== reqIdRef.current) return;
        setResults((data.results || [])
          .filter((result) => (result.media_type === "movie" || result.media_type === "tv") && result.poster_path)
          .slice(0, 8)
          .map((result) => ({
            tmdbId: result.id,
            mediaType: result.media_type,
            title: result.title || result.name || "",
            posterPath: result.poster_path,
            year: (result.release_date || result.first_air_date || "").slice(0, 4),
          })));
      } catch {
        if (requestId === reqIdRef.current) setResults([]);
      } finally {
        if (requestId === reqIdRef.current) setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timeout);
  }, [query]);

  const persist = async (next) => {
    const requestId = ++persistRequestRef.current;
    setSaving(true);
    setSavedTick(false);
    try {
      const response = await fetch("/api/users/me/profile-favorites", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movies: next.movie.map(payloadItem),
          series: next.tv.map(payloadItem),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && requestId === persistRequestRef.current) {
        setItemsByType(normalizeGroups(data));
      }
      if (response.ok) {
        setSavedTick(true);
        if (savedTickTimer.current) clearTimeout(savedTickTimer.current);
        savedTickTimer.current = setTimeout(() => setSavedTick(false), 1500);
      }
    } catch {
      // Conservamos la elección local para no borrar una interacción del usuario.
    } finally {
      setSaving(false);
    }
  };

  const add = (candidate) => {
    const type = candidate?.mediaType;
    if (type !== "movie" && type !== "tv") return;
    const currentItems = itemsByType[type];
    if (currentItems.length >= maxPerType || currentItems.some((item) => keyOf(item) === keyOf(candidate))) return;
    const next = {
      ...itemsByType,
      [type]: [...currentItems, payloadItem(candidate)],
    };
    setItemsByType(next);
    setQuery("");
    setResults([]);
    persist(next);
  };

  const remove = (item) => {
    const type = item?.mediaType;
    if (type !== "movie" && type !== "tv") return;
    const next = {
      ...itemsByType,
      [type]: itemsByType[type].filter((current) => keyOf(current) !== keyOf(item)),
    };
    setItemsByType(next);
    persist(next);
  };

  const reorder = (type, sourceKey, targetKey) => {
    if (type !== "movie" && type !== "tv" || sourceKey === targetKey) return;
    const currentItems = itemsByType[type];
    const sourceIndex = currentItems.findIndex((item) => keyOf(item) === sourceKey);
    const targetIndex = currentItems.findIndex((item) => keyOf(item) === targetKey);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const reordered = [...currentItems];
    [reordered[sourceIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[sourceIndex]];
    const next = { ...itemsByType, [type]: reordered };
    setItemsByType(next);
    persist(next);
  };

  const completelyFull = itemsByType.movie.length >= maxPerType && itemsByType.tv.length >= maxPerType;

  const focusSearch = () => {
    searchInputRef.current?.focus();
    searchInputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // El título y el subtítulo van en el mismo panel que los demás grupos de
  // Preferencias (SegmentedField: "Vista por defecto"…). El buscador y las dos
  // filas quedan fuera, con todo el ancho de la columna para los pósters.
  // Todo dentro del MISMO recuadro: cabecera, buscador y las filas de películas
  // y series. Antes el recuadro solo envolvía la cabecera y las filas quedaban
  // sueltas debajo.
  return (
    <section aria-labelledby="profile-favorites-title" className={`${panelClassName} space-y-5 rounded-2xl p-4 sm:p-5`}>
      <div>
        <div className="flex items-center justify-between gap-3">
          <h3 id="profile-favorites-title" className="block text-xs font-black uppercase tracking-widest text-emerald-400/80">
            {t("Favoritos del perfil")}
          </h3>
          <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-zinc-500" aria-live="polite">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label={t("Guardando")} /> : null}
            {!saving && savedTick ? <Check className="h-3.5 w-3.5 text-emerald-400" aria-label={t("Guardado")} /> : null}
            {itemsByType.movie.length + itemsByType.tv.length}/{maxPerType * 2}
          </span>
        </div>
        <p className="mt-2 text-xs sm:text-sm text-zinc-400 leading-relaxed">{t("Hasta {MAX_PER_TYPE} películas y {MAX_PER_TYPE2} series en tu perfil. Arrastra para ordenarlas.", { MAX_PER_TYPE, MAX_PER_TYPE2: MAX_PER_TYPE })}</p>
      </div>

      {!completelyFull && (
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Añadir película o serie…")}
            aria-label={t("Buscar película o serie para añadir")}
            className="h-10 w-full rounded-full bg-white/[0.06] pl-10 pr-9 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors focus:bg-white/[0.09] focus-visible:ring-2 focus-visible:ring-emerald-400/40"
          />
          {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-400" />}

          {/* En el flujo, no flotando: el recuadro recorta lo que se sale
              (overflow-hidden), así que los resultados empujan las filas. */}
          {results.length > 0 && (
            <div className="mt-2 max-h-80 w-full overflow-y-auto overscroll-contain rounded-2xl bg-black/40">
              {results.map((result) => {
                const typeItems = itemsByType[result.mediaType] || [];
                const alreadyAdded = typeItems.some((item) => keyOf(item) === keyOf(result));
                const typeFull = typeItems.length >= MAX_PER_TYPE;
                const disabled = alreadyAdded || typeFull;
                return (
                  <button data-online-only="true"
                    key={keyOf(result)}
                    type="button"
                    onClick={() => add(result)}
                    disabled={disabled}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-zinc-800">
                      <OptimizedImage
                        src={`https://image.tmdb.org/t/p/w92${result.posterPath}`}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{result.title}</p>
                      <p className="text-xs text-zinc-500">
                        {result.mediaType === "tv" ? t("Serie") : t("Película")}
                        {result.year ? ` · ${result.year}` : ""}
                        {typeFull && !alreadyAdded ? (" " + t("· fila completa")) : ""}
                      </p>
                    </div>
                    {alreadyAdded ? <Check className="h-4 w-4 text-emerald-400" /> : <Plus className="h-4 w-4 text-zinc-400" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="space-y-7">
        <FavoriteRow type="movie" items={itemsByType.movie} loaded={loaded} maxAllowed={maxPerType} onRemove={remove} onReorder={reorder} onAddRequest={focusSearch} />
        <FavoriteRow type="tv" items={itemsByType.tv} loaded={loaded} maxAllowed={maxPerType} onRemove={remove} onReorder={reorder} onAddRequest={focusSearch} />
      </div>
    </section>
  );
}
