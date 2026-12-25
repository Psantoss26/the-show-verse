"use client";

// /src/components/settings/AccountDangerZone.jsx
// Ajustes → Usuario, últimas filas: borrar datos por categorías (la cuenta
// sigue) y eliminar la cuenta. Las dos acciones piden escribir el nombre de
// usuario; el backend lo vuelve a comprobar (lib/accountDeletion.js), así que
// la confirmación no se salta llamando a la API.
//
// Tras borrar datos se tira la copia offline del service worker y se recarga
// la página: las páginas de usuario guardan copias locales que, sin recargar,
// enseñarían lo borrado hasta revalidar. Tras eliminar la cuenta, `logout`
// limpia el resto y lleva al inicio.

import { useLanguage } from "@/lib/language/LanguageProvider";
import { msg } from "@/lib/language/translate";
import { useEffect, useId, useState } from "react";
import { AlertTriangle, Check, Eraser, Loader2, Trash2, UserX } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useServerOnline } from "@/context/ServerStatusContext";
import { clearOfflineAccount } from "@/lib/offline/client";
import SettingsGlassModal from "@/components/settings/SettingsGlassModal";

// Mismas claves que DATA_CATEGORIES en backend/src/lib/accountDeletion.js.
export const DATA_CATEGORY_OPTIONS = [
  { value: "history", label: msg("Historial y progreso"), description: msg("Todo lo que has visto y por dónde vas en cada serie o película.") },
  { value: "ratings", label: msg("Puntuaciones"), description: msg("Tus notas de películas, series, temporadas y episodios.") },
  { value: "favorites", label: msg("Favoritos"), description: msg("Tus favoritos y los destacados de tu perfil.") },
  { value: "watchlist", label: msg("Pendientes"), description: msg("Lo que tenías guardado para ver.") },
  { value: "lists", label: msg("Listas"), description: msg("Tus listas, con sus títulos, y su versión publicada en Comunidad.") },
  { value: "social", label: msg("Actividad social"), description: msg("Comentarios, me gusta, votos de portadas, a quién sigues y quién te sigue.") },
  { value: "streaming", label: msg("Detecciones de streaming"), description: msg("Lo que la extensión y la app detectaron en Netflix y otras plataformas.") },
  { value: "achievements", label: msg("Logros"), description: msg("Los logros desbloqueados. El nivel se recalcula con lo que quede.") },
];

const DANGER_BUTTON =
  "min-h-9 px-4 shrink-0 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-xs sm:text-sm font-bold text-red-300 transition-all duration-200 flex items-center justify-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-400 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]";

const CONFIRM_BUTTON =
  "flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-red-500 px-4 text-sm font-bold text-white transition hover:bg-red-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:cursor-not-allowed disabled:bg-red-500/30 disabled:text-white/50 active:scale-[0.99]";

function normalizeTyped(value) {
  return String(value || "").trim().replace(/^@/, "").toLowerCase();
}

function errorMessage(json, fallback) {
  switch (json?.code) {
    case "CONFIRMATION_MISMATCH":
      return msg("El nombre de usuario no coincide.");
    case "NO_CATEGORIES":
      return msg("Elige al menos una categoría.");
    case "SUBSCRIPTION_CANCEL_FAILED":
      return msg("No se pudo cancelar tu suscripción, así que la cuenta sigue intacta. Inténtalo más tarde o cancélala desde Suscripción.");
    default:
      return fallback;
  }
}

// Misma forma que SettingActionRow de Ajustes (una tarjeta por fila); solo
// el icono y el botón van en rojo.
function DangerRow({ panelClassName, icon: Icon, title, description, buttonLabel, disabled, onClick }) {
  return (
    <div className={`${panelClassName} rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 group`}>
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 p-2.5 text-red-300 transition-all duration-300 group-hover:scale-105 group-hover:bg-white/10">
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold tracking-wide text-white">{title}</h3>
          <p className="mt-1 text-pretty text-xs leading-relaxed text-zinc-400 sm:text-sm">{description}</p>
        </div>
      </div>
      <button type="button" disabled={disabled} onClick={onClick} className={DANGER_BUTTON}>
        {buttonLabel}
      </button>
    </div>
  );
}

function UsernameConfirmField({ id, username, value, onChange, disabled }) {
  const { t } = useLanguage();
  return (
    <label htmlFor={id} className="block">
      <span className="text-xs text-zinc-400 sm:text-sm">
        {t("Para confirmar, escribe tu nombre de usuario:")} <strong className="font-bold text-white">{username}</strong>
      </span>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={username}
        className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/30 disabled:opacity-60"
      />
    </label>
  );
}

function ClearDataModal({ open, onClose, username }) {
  const { t } = useLanguage();
  const fieldId = useId();
  const [selected, setSelected] = useState(() => new Set());
  const [typed, setTyped] = useState("");
  const [state, setState] = useState({ loading: false, error: "", done: false });

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setTyped("");
    setState({ loading: false, error: "", done: false });
  }, [open]);

  const toggle = (value) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };
  const allSelected = selected.size === DATA_CATEGORY_OPTIONS.length;
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(DATA_CATEGORY_OPTIONS.map((option) => option.value)));

  const confirmed = normalizeTyped(typed) === normalizeTyped(username);
  const canSubmit = selected.size > 0 && confirmed && !state.loading && !state.done;

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setState({ loading: true, error: "", done: false });
    try {
      const response = await fetch("/api/auth/account/data/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ categories: [...selected], confirm: typed }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(errorMessage(json, json?.error || msg("No se pudieron borrar los datos."))));
      setState({ loading: false, error: "", done: true });
      await clearOfflineAccount().catch(() => {});
      try {
        window.sessionStorage.clear();
      } catch {}
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setState({ loading: false, error: error?.message || t("No se pudieron borrar los datos."), done: false });
    }
  };

  return (
    <SettingsGlassModal
      open={open}
      onClose={state.loading ? () => {} : onClose}
      titleId={`${fieldId}-title`}
      title={t("Borrar datos")}
      subtitle={t("Tu cuenta sigue activa")}
      icon={Eraser}
      tone="red"
      hideClose={state.loading}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="flex items-start gap-3 rounded-2xl bg-red-500/10 p-4 text-xs leading-relaxed text-red-100 sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
          <p className="text-pretty">
            {t("Lo que marques se borra para siempre y")} <strong className="font-bold">{t("no se puede deshacer")}</strong>{t(". Si quieres una copia, usa antes «Exportar» en Importar y exportar.")}
          </p>
        </div>

        <fieldset className="space-y-2" disabled={state.loading || state.done}>
          <div className="flex items-center justify-between gap-3">
            <legend className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t("Qué borrar")}</legend>
            <button type="button" onClick={toggleAll} className="text-xs font-bold text-zinc-300 hover:text-white">
              {allSelected ? t("Quitar todo") : t("Marcar todo")}
            </button>
          </div>
          {DATA_CATEGORY_OPTIONS.map((option) => {
            const checked = selected.has(option.value);
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 transition ${checked ? "bg-red-500/10" : "bg-white/[0.03] hover:bg-white/[0.06]"}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(option.value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-red-400 ${checked ? "border-red-400 bg-red-500 text-white" : "border-white/20 bg-black/20"}`}
                >
                  {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">{t(option.label)}</span>
                  <span className="mt-0.5 block text-pretty text-xs leading-relaxed text-zinc-400">{t(option.description)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <p className="text-pretty text-xs leading-relaxed text-zinc-500">
          {t("No se tocan tu perfil, tus ajustes ni las cuentas conectadas.")}
        </p>

        <UsernameConfirmField
          id={fieldId}
          username={username}
          value={typed}
          onChange={setTyped}
          disabled={state.loading || state.done}
        />

        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm">{t(state.error)}</p>
        ) : null}

        <button type="submit" disabled={!canSubmit} className={CONFIRM_BUTTON}>
          {state.loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : state.done ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {state.done
              ? t("Borrado. Recargando…")
              : selected.size > 0
                ? selected.size === 1 ? t("Borrar 1 categoría") : t("Borrar {n} categorías", { n: selected.size })
                : t("Borrar")}
          </span>
        </button>
      </form>
    </SettingsGlassModal>
  );
}

function DeleteAccountModal({ open, onClose, username, onDeleted }) {
  const { t } = useLanguage();
  const fieldId = useId();
  const [typed, setTyped] = useState("");
  const [state, setState] = useState({ loading: false, error: "" });

  useEffect(() => {
    if (!open) return;
    setTyped("");
    setState({ loading: false, error: "" });
  }, [open]);

  const confirmed = normalizeTyped(typed) === normalizeTyped(username);
  const canSubmit = confirmed && !state.loading;

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setState({ loading: true, error: "" });
    try {
      const response = await fetch("/api/auth/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ confirm: typed }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(errorMessage(json, json?.error || msg("No se pudo eliminar la cuenta."))));
      await onDeleted();
    } catch (error) {
      setState({ loading: false, error: error?.message || t("No se pudo eliminar la cuenta.") });
    }
  };

  return (
    <SettingsGlassModal
      open={open}
      onClose={state.loading ? () => {} : onClose}
      titleId={`${fieldId}-title`}
      title={t("Eliminar cuenta")}
      subtitle={t("Para siempre")}
      icon={UserX}
      tone="red"
      hideClose={state.loading}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-3 rounded-2xl bg-red-500/10 p-4 text-xs leading-relaxed text-red-100 sm:text-sm">
          <p className="flex items-start gap-3 text-pretty">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>
              {t("Se borran tu cuenta y todo lo que hay en ella, y")} <strong className="font-bold">{t("no se puede deshacer")}</strong>:
            </span>
          </p>
          <ul className="list-disc space-y-1 pl-11 text-red-100/90">
            <li>{t("Historial, progreso, puntuaciones, favoritos, pendientes y listas.")}</li>
            <li>{t("Comentarios, me gusta, seguidores y logros.")}</li>
            <li>{t("Ajustes, cuentas conectadas (Trakt, Plex, Netflix, Letterboxd…) y sesiones en todos tus dispositivos.")}</li>
            <li>{t("Si tienes una suscripción, se cancela al momento y sin reembolso.")}</li>
          </ul>
        </div>

        <p className="text-pretty text-xs leading-relaxed text-zinc-500">
          {t("Si quieres una copia, usa antes «Exportar» en Importar y exportar. Podrás volver a registrarte con el mismo correo, pero empezarás de cero.")}
        </p>

        <UsernameConfirmField
          id={fieldId}
          username={username}
          value={typed}
          onChange={setTyped}
          disabled={state.loading}
        />

        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm">{t(state.error)}</p>
        ) : null}

        <button type="submit" disabled={!canSubmit} className={CONFIRM_BUTTON}>
          {state.loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserX className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{t("Eliminar mi cuenta")}</span>
        </button>
      </form>
    </SettingsGlassModal>
  );
}

// Dos filas más de Ajustes → Usuario, a continuación de las demás.
export default function AccountDangerZone({ panelClassName = "" }) {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const online = useServerOnline();
  const [openModal, setOpenModal] = useState(null);
  const username = user?.username || "";
  const disabled = !online || !username;

  return (
    <>
      <DangerRow
        panelClassName={panelClassName}
        icon={Eraser}
        title={t("Borrar datos")}
        description={t("Elige qué borrar (historial, puntuaciones, listas…) y conserva la cuenta")}
        buttonLabel={t("Borrar")}
        disabled={disabled}
        onClick={() => setOpenModal("clear")}
      />
      <DangerRow
        panelClassName={panelClassName}
        icon={UserX}
        title={t("Eliminar cuenta")}
        description={t("Borra la cuenta y todos sus datos, y cierra la sesión en todos tus dispositivos")}
        buttonLabel={t("Eliminar")}
        disabled={disabled}
        onClick={() => setOpenModal("delete")}
      />

      {/* Montados siempre: SettingsGlassModal anima la salida con `open`. */}
      <ClearDataModal open={openModal === "clear"} onClose={() => setOpenModal(null)} username={username} />
      <DeleteAccountModal
        open={openModal === "delete"}
        onClose={() => setOpenModal(null)}
        username={username}
        onDeleted={() => logout({ redirectTo: "/" })}
      />
    </>
  );
}
