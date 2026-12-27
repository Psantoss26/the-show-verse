"use client";

import { useEffect, useMemo, useState } from "react";
import SectionSheet, { SectionSheetEmpty, SectionSheetPresence, useSheetPresence } from "./SectionSheet";
import { TitleList, matches, plural, useSheetImdbScores } from "./TitleSheetList";
import { creditRole } from "@/lib/actor/creditRole";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Panel lateral «Tu progreso».
// Qué parte has visto de una filmografía (lib/actor/filmographyProgress) o de
// una lista o colección (lib/lists/listProgress): un anillo con el %, el resumen de vistos (total, películas y series) y
// las filas de «Títulos vistos» en dos pestañas: lo que te falta y lo visto.

const RING_RADIUS = 24;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function ProgressRing({ percent }) {
  const { t } = useLanguage();
  const value = Math.min(100, Math.max(0, Number(percent) || 0));
  // Se llena al abrir: arranca vacío y la transición CSS lo lleva a su valor.
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span className="relative grid h-14 w-14 place-items-center" role="img" aria-label={t("{value}% visto", { value })}>
      <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="28" cy="28" r={RING_RADIUS} fill="none" strokeWidth="4.5" className="stroke-white/10" />
        <circle
          cx="28"
          cy="28"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - shown / 100)}
          className="stroke-emerald-400 transition-[stroke-dashoffset] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        />
      </svg>
      <span className="relative text-sm font-bold tabular-nums text-white">{value}%</span>
    </span>
  );
}

function ProgressStat({ label, bucket }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.04] px-3 py-2">
      <p className="truncate text-[11px] font-bold uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums text-white">
        {bucket.watched}
        <span className="text-zinc-500">/{bucket.total}</span>
      </p>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <span className="block h-full rounded-full bg-emerald-400" style={{ width: `${bucket.percent || 0}%` }} />
      </span>
    </div>
  );
}

export default function TitleProgressSheet({
  title = tr("Tu progreso"),
  progress: rawProgress,
  onClose,
  tab,
  setTab,
  query,
  setQuery,
  accent = "emerald",
  searchPlaceholder = tr("Buscar título o papel…"),
  emptyWatched = tr("Aún no has visto nada suyo."),
}) {
  const { t } = useLanguage();
  const progress = rawProgress || {};
  const pending = useMemo(() => progress.pending || [], [progress.pending]);
  const watched = useMemo(() => progress.watchedItems || [], [progress.watchedItems]);
  // Empieza por lo que falta, salvo que ya esté todo visto.
  const activeTab = tab || (pending.length ? "pending" : "watched");
  const items = activeTab === "pending" ? pending : watched;
  const filtered = useMemo(
    () => items.filter((item) => matches(query, item.title, item.name, creditRole(item))),
    [items, query, t],
  );
  const scores = useSheetImdbScores(filtered);
  // Películas y series solo si hay de los dos: con un único tipo repetirían
  // el total.
  const byType = [
    { label: t("Películas"), bucket: progress.movies },
    { label: t("Series"), bucket: progress.tv },
  ].filter((stat) => stat.bucket?.total > 0);
  const stats = [
    ...(progress.total > 0 ? [{ label: "Total", bucket: progress }] : []),
    ...(byType.length > 1 ? byType : []),
  ];
  return (
    <SectionSheet
      open
      accent={accent}
      onClose={onClose}
      title={title}
      leading={<ProgressRing percent={progress.percent} />}
      centerHeading
      subtitle={t("{n} de {total}", { n: progress.watched || 0, total: plural(progress.total || 0, t("título"), t("títulos")) })}
      summary={
        stats.length ? (
          <div className={`mt-4 grid gap-2 ${stats.length === 3 ? "grid-cols-3" : "grid-cols-1"}`}>
            {stats.map((stat) => (
              <ProgressStat key={stat.label} {...stat} />
            ))}
          </div>
        ) : null
      }
      tabs={[
        { id: "pending", label: t("Te faltan"), count: pending.length },
        { id: "watched", label: t("Vistos"), count: watched.length },
      ]}
      activeTab={activeTab}
      onTabChange={setTab}
      search={items.length > 8 ? { value: query, onChange: setQuery, placeholder: searchPlaceholder } : null}
    >
      {filtered.length ? (
        <TitleList key={activeTab} items={filtered} onClose={onClose} {...scores} />
      ) : (
        <SectionSheetEmpty>
          {query
            ? t("Ningún título coincide.")
            : activeTab === "pending"
              ? t("No te falta nada.")
              : emptyWatched}
        </SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// Vista lateral «Tu progreso» como pieza suelta, con su salida animada: la
// usan los detalles de listas y colecciones (ListProgressAction). La pestaña
// y la búsqueda viven mientras el panel está montado: cada apertura (tras
// cerrarse del todo) empieza limpia.
export function TitleProgressSheetHost({ open, onClose, ...sheetProps }) {
  const { shownId, presence } = useSheetPresence(open ? "progress" : null);
  if (!shownId) return null;
  return (
    <SectionSheetPresence.Provider value={presence}>
      <HostedProgressSheet {...sheetProps} onClose={onClose} />
    </SectionSheetPresence.Provider>
  );
}

function HostedProgressSheet(props) {
  const [tab, setTab] = useState(null);
  const [query, setQuery] = useState("");
  return <TitleProgressSheet {...props} tab={tab} setTab={setTab} query={query} setQuery={setQuery} />;
}
