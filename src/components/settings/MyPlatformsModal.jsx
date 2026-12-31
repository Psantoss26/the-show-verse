"use client";

// Selector de «Mis plataformas», en Ajustes. La elección se guarda en la cuenta y
// solo influye en las recomendaciones. Elegir ninguna también vale: todo vuelve a
// verse como si no hubiera elección.

import { useCallback, useState } from "react";
import { Check, MonitorPlay } from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import SettingsGlassModal from "@/components/settings/SettingsGlassModal";
import { useAuth } from "@/context/AuthContext";
import { useServerOnline } from "@/context/ServerStatusContext";
import useMyPlatforms from "@/hooks/useMyPlatforms";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { STREAMING_PLATFORMS } from "@/lib/streaming/myPlatforms";
import { bumpMyPlatformsRevision } from "@/lib/streaming/myPlatformsRevision";
import { LIQUID_GLASS_MODAL_BUTTON } from "@/lib/ui/liquidGlass";

// Se monta al abrir y se desmonta al cerrar: el borrador parte siempre de lo
// guardado.
function PlatformPicker({ onSaved }) {
  const { t } = useLanguage();
  const { saveUiSettings } = useAuth();
  const online = useServerOnline();
  const saved = useMyPlatforms();
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const toggle = (key) =>
    setDraft((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await saveUiSettings({ streamingPlatforms: draft });
      bumpMyPlatformsRevision();
      onSaved();
    } catch {
      setError("No se pudieron guardar los cambios. Inténtalo de nuevo.");
      setSaving(false);
    }
  };

  return (
    <>
      <p className="text-sm leading-relaxed text-zinc-300">
        {t("Lo que esté en ellas subirá un poco en tus recomendaciones. No se esconde nada.")}
      </p>
      <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {STREAMING_PLATFORMS.map(({ key, name, logo }) => {
          const selected = draft.includes(key);
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selected}
                disabled={saving}
                onClick={() => toggle(key)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
                  selected ? "bg-white/[0.14] text-white" : "bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                }`}
              >
                <OptimizedImage src={logo} alt="" draggable="false" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{name}</span>
                <span
                  aria-hidden="true"
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                    selected ? "bg-yellow-400 text-black" : "bg-white/[0.06] text-transparent"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error || !online ? (
        <p role="alert" className="mt-4 text-sm font-medium text-red-300">
          {error ? t(error) : t("Sin conexión con el servidor: ahora no se puede guardar.")}
        </p>
      ) : null}
      <button
        type="button"
        onClick={save}
        disabled={saving || !online}
        className={`mt-5 flex min-h-11 w-full items-center justify-center px-5 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 disabled:cursor-not-allowed disabled:opacity-50 ${LIQUID_GLASS_MODAL_BUTTON}`}
      >
        {saving ? t("Guardando…") : t("Guardar")}
      </button>
    </>
  );
}

export default function MyPlatformsModal({ open, onClose }) {
  const { t } = useLanguage();
  const close = useCallback(() => onClose?.(), [onClose]);

  return (
    <SettingsGlassModal
      open={open}
      onClose={close}
      titleId="my-platforms-title"
      title={t("Mis plataformas")}
      subtitle={t("Las que tienes contratadas")}
      icon={MonitorPlay}
    >
      <PlatformPicker onSaved={close} />
    </SettingsGlassModal>
  );
}
