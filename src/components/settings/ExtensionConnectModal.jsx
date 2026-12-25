"use client";
// /src/components/settings/ExtensionConnectModal.jsx
// Conexión de la extensión del navegador (The Show Verse Sync) desde Ajustes →
// Conexiones. Mismo armazón que los demás modales de Ajustes
// (SettingsGlassModal: cristal líquido, cabecera con icono y entrada que nace
// del botón «Conectar»), con el logo de The Show Verse en la cabecera.
//
// Tres estados, que decide el padre:
//  - `awaitingInstall`: la extensión no está; se espera a que se instale desde
//    la Chrome Web Store y la conexión sigue sola.
//  - `loading`: pasos de la vinculación (`step` 0–3).
//  - `error`: lo que falló, con «Reintentar».
// Mientras se vincula no se puede cerrar (a medias quedaría la extensión con un
// token y la cuenta sin él).

import { useLanguage } from "@/lib/language/LanguageProvider";
import { msg } from "@/lib/language/translate";
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, Loader2, RotateCw } from "lucide-react";

import SettingsGlassModal from "@/components/settings/SettingsGlassModal";

const LOGO_SRC = "/logo-tsv-sync.png";

// ModalTitleIcon pinta el icono en su círculo; el logo va algo mayor que un
// icono de trazo para que se lea.
function TsvSyncLogo() {
  return <img src={LOGO_SRC} alt="" className="h-7 w-7 object-contain" draggable={false} />;
}

const PRIMARY_BUTTON =
  "inline-flex flex-1 min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-4 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60";
const SECONDARY_BUTTON =
  "inline-flex flex-1 min-h-11 items-center justify-center rounded-xl bg-white/5 px-4 text-sm font-bold text-zinc-200 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400";
const ROW = "flex items-start gap-3 rounded-2xl border border-white/5 bg-white/[0.03] p-3";

function StepRow({ state, title, detail }) {
  return (
    <li className={ROW}>
      {state === "done" ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
      ) : state === "active" ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-emerald-400" aria-hidden="true" />
      ) : (
        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" />
      )}
      <div className="min-w-0">
        <p className={`text-xs font-bold ${state === "pending" ? "text-zinc-500" : "text-white"}`}>{title}</p>
        {detail ? (
          <p className={`mt-0.5 break-words text-[11px] leading-relaxed ${state === "pending" ? "text-zinc-600" : "text-zinc-400"}`}>
            {detail}
          </p>
        ) : null}
      </div>
    </li>
  );
}

const STEPS = [
  { title: msg("Comprobando la extensión"), detail: msg("Buscando The Show Verse Sync en este navegador.") },
  { title: msg("Preparando la vinculación"), detail: null },
  { title: msg("Activando la sincronización"), detail: msg("Guardando la vinculación en la extensión.") },
  { title: msg("Sincronización activada"), detail: msg("Lo que reproduzcas en servicios compatibles llegará a tu historial.") },
];

export default function ExtensionConnectModal({
  open,
  onClose,
  awaitingInstall,
  loading,
  step = 0,
  email = "",
  error = "",
  installUrl = "",
  onOpenInstall,
  onRetry,
}) {
  const { t } = useLanguage();
  const busy = loading && !awaitingInstall;
  const close = busy ? () => {} : onClose;

  const subtitle = awaitingInstall
    ? t("Instala la extensión")
    : busy
      ? step >= 3
        ? t("Conectada")
        : t("Conectando")
      : error
        ? t("No se pudo conectar")
        : t("Extensión del navegador");

  return (
    <SettingsGlassModal
      open={open}
      onClose={close}
      hideClose={busy}
      titleId="tsv-extension-connect-title"
      title="The Show Verse Sync"
      subtitle={subtitle}
      icon={TsvSyncLogo}
      panelClassName="max-w-md"
      bodyClassName="sv-modal-scroll-fade flex-1 overflow-y-auto p-6 sm:px-8 sm:pb-8"
    >
      {awaitingInstall ? (
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-zinc-300">
            {installUrl
              ? t("Te hemos abierto la Chrome Web Store en una pestaña nueva. Pulsa «Añadir a Chrome» y, en cuanto se instale, la conexión seguirá sola.")
              : t("Añade The Show Verse Sync a este navegador y la conexión seguirá sola. Si ya la has añadido y no avanza, recarga esta página.")}
          </p>
          <div className={`${ROW} items-center`} role="status">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-400" aria-hidden="true" />
            <p className="text-xs font-bold text-white">{t("Esperando la instalación…")}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
              {t("Cancelar")}
            </button>
            {installUrl ? (
              <button type="button" onClick={onOpenInstall} className={PRIMARY_BUTTON}>
                {t("Abrir Chrome Web Store")}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" onClick={() => window.location.reload()} className={PRIMARY_BUTTON}>
                {t("Recargar página")}
                <RotateCw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ) : busy ? (
        <ol className="space-y-2" aria-live="polite">
          {STEPS.map((item, index) => (
            <StepRow
              key={item.title}
              state={step > index || (index === 3 && step >= 3) ? "done" : step === index ? "active" : "pending"}
              title={t(item.title)}
              detail={index === 1 ? (email ? t("Cuenta: {email}", { email }) : t("Autorizando tu cuenta.")) : item.detail && t(item.detail)}
            />
          ))}
        </ol>
      ) : error ? (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/5 p-3" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-red-300">{t(error)}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
              {t("Cancelar")}
            </button>
            <button type="button" data-online-only="true" onClick={onRetry} className={PRIMARY_BUTTON}>
              {t("Reintentar")}
            </button>
          </div>
        </div>
      ) : null}
    </SettingsGlassModal>
  );
}
