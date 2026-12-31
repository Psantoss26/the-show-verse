"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Eye, Heart, UsersRound, X } from "lucide-react";
import { isAndroidApp } from "@/lib/android/appBridge";
import { scheduleGlassWarmup } from "@/lib/android/glassWarmup";
import { playSurfaces, readSurfaces, recordSurfaces } from "@/lib/android/surfaceWarmup";
import {
  LIQUID_GLASS_MODAL_HEADER,
  LIQUID_GLASS_PANEL,
} from "@/lib/ui/liquidGlass";
import { useLanguage } from "@/lib/language/LanguageProvider";

// PRECALENTADO DEL CRISTAL de la app de Android.
//
// El primer modal que se abría tras arrancar la app entraba a tirones (un
// fotograma de 170-430 ms): la GPU compila en ese momento los programas con los
// que pinta el cristal, las sombras, los degradados y los iconos. Después los
// reutiliza, por eso solo pasaba la primera vez.
//
// Aquí se pinta una vez, en reposo y casi transparente, una muestra de modal
// que hace compilar esos programas antes de que hagan falta. Es una copia del
// de «Actividad de amigos» con cuatro filas: medido en el móvil, con menos
// filas o con piezas sueltas no se compilaban los mismos.
//
// Después se repintan las superficies que se abrieron en sesiones anteriores
// (surfaceWarmup.js), que cubren el menú, el buscador, las páginas y el resto de
// modales. En la primera sesión tras instalar la app solo hay esta muestra.

const ROWS = [0, 1, 2, 3];

let warmed = false;

export default function AndroidGlassWarmup() {
  const { t } = useLanguage();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!isAndroidApp()) return undefined;
    const stopRecording = recordSurfaces(window);
    if (warmed) return stopRecording;
    let stopPlaying = null;
    let cancelled = false;
    const cancel = scheduleGlassWarmup(window, (next) => {
      setShown(next);
      if (next) return;
      warmed = true;
      void readSurfaces(window.caches).then((surfaces) => {
        if (!cancelled) stopPlaying = playSurfaces(window, surfaces);
      });
    });
    return () => {
      cancelled = true;
      stopRecording();
      cancel();
      stopPlaying?.();
    };
  }, []);

  if (!shown) return null;

  return (
    <div
      inert
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[10000] flex items-center justify-center p-4 opacity-[0.01]"
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-lg" />
      <div
        className={`relative flex sv-modal-max-h w-full max-w-[440px] flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
      >
        <div
          className={`flex w-full shrink-0 items-center justify-between p-6 ${LIQUID_GLASS_MODAL_HEADER}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">
              <UsersRound className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-xl font-black text-transparent">
                {t("Actividad de amigos")}
              </p>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-zinc-500">
                {t("4 usuarios con actividad")}
              </p>
            </div>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm">
            <X className="h-4 w-4" />
          </span>
        </div>
        <div className="sv-modal-scroll-fade no-scrollbar flex-1 overflow-y-auto px-6 pt-2 pb-8">
          <ul className="space-y-2">
            {ROWS.map((row) => (
              <li key={row} className="rounded-card bg-white/[0.03] p-4">
                <div className="flex w-full items-center gap-3 rounded-xl text-left">
                  <span className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-700 text-xs font-bold text-white" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <span className="min-w-0 max-w-full shrink-0 truncate text-sm font-black leading-tight text-white">
                        {t("theshowverse")}
                      </span>
                      <span className="min-w-0 truncate text-xs font-semibold text-zinc-500">
                        {t("@theshowverse")}
                      </span>
                    </span>
                    <span className="mt-1.5 flex h-6 min-w-0 items-center gap-2 overflow-hidden">
                      <span className="flex shrink-0 items-center gap-2 [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))]">
                        <span className="text-lg font-black leading-none tabular-nums text-amber-400">
                          9
                        </span>
                        <Eye
                          className="h-[18px] w-[18px] shrink-0 text-emerald-400"
                          strokeWidth={2.5}
                        />
                        <Heart
                          className="h-[18px] w-[18px] shrink-0 fill-current text-red-500"
                          strokeWidth={2.5}
                        />
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
