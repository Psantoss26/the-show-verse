"use client";

// /src/components/settings/AccountDangerZone.jsx
// Ajustes → Cuenta → «Zona de peligro»: borrar datos por categorías (la cuenta
// sigue) y eliminar la cuenta. Las dos acciones piden escribir el nombre de
// usuario; el backend lo vuelve a comprobar (lib/accountDeletion.js), así que
// la confirmación no se salta llamando a la API.
//
// Tras borrar datos se tira la copia offline del service worker y se recarga
// la página: las páginas de usuario guardan copias locales que, sin recargar,
// enseñarían lo borrado hasta revalidar. Tras eliminar la cuenta, `logout`
// limpia el resto y lleva al inicio.

import { useEffect, useId, useState } from "react";
import { AlertTriangle, Check, Eraser, Loader2, Trash2, UserX } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useServerOnline } from "@/context/ServerStatusContext";
import { clearOfflineAccount } from "@/lib/offline/client";
import SettingsGlassModal from "@/components/settings/SettingsGlassModal";

// Mismas claves que DATA_CATEGORIES en backend/src/lib/accountDeletion.js.
export const DATA_CATEGORY_OPTIONS = [
  { value: "history", label: "Historial y progreso", description: "Todo lo que has visto y por dónde vas en cada serie o película." },
  { value: "ratings", label: "Puntuaciones", description: "Tus notas de películas, series, temporadas y episodios." },
  { value: "favorites", label: "Favoritos", description: "Tus favoritos y los destacados de tu perfil." },
  { value: "watchlist", label: "Pendientes", description: "Lo que tenías guardado para ver." },
  { value: "lists", label: "Listas", description: "Tus listas, con sus títulos, y su versión publicada en Comunidad." },
  { value: "social", label: "Actividad social", description: "Comentarios, me gusta, votos de portadas, a quién sigues y quién te sigue." },
  { value: "streaming", label: "Detecciones de streaming", description: "Lo que la extensión y la app detectaron en Netflix y otras plataformas." },
  { value: "achievements", label: "Logros", description: "Los logros desbloqueados. El nivel se recalcula con lo que quede." },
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
      return "El nombre de usuario no coincide.";
    case "NO_CATEGORIES":
      return "Elige al menos una categoría.";
    case "SUBSCRIPTION_CANCEL_FAILED":
      return "No se pudo cancelar tu suscripción, así que la cuenta sigue intacta. Inténtalo más tarde o cancélala desde Suscripción.";
    default:
      return fallback;
  }
}

function DangerRow({ icon: Icon, title, description, buttonLabel, disabled, onClick }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-white/[0.03] p-4">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/10 p-2.5 text-red-300">
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h4 className="text-sm font-bold tracking-wide text-white">{title}</h4>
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
  return (
    <label htmlFor={id} className="block">
      <span className="text-xs text-zinc-400 sm:text-sm">
        Para confirmar, escribe tu nombre de usuario: <strong className="font-bold text-white">{username}</strong>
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
      if (!response.ok) throw new Error(errorMessage(json, json?.error || "No se pudieron borrar los datos."));
      setState({ loading: false, error: "", done: true });
      await clearOfflineAccount().catch(() => {});
      try {
        window.sessionStorage.clear();
      } catch {}
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setState({ loading: false, error: error?.message || "No se pudieron borrar los datos.", done: false });
    }
  };

  return (
    <SettingsGlassModal
      open={open}
      onClose={state.loading ? () => {} : onClose}
      titleId={`${fieldId}-title`}
      title="Borrar datos"
      subtitle="Tu cuenta sigue activa"
      icon={Eraser}
      tone="red"
      hideClose={state.loading}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="flex items-start gap-3 rounded-2xl bg-red-500/10 p-4 text-xs leading-relaxed text-red-100 sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
          <p className="text-pretty">
            Lo que marques se borra para siempre y <strong className="font-bold">no se puede deshacer</strong>. Si quieres una copia, usa antes «Exportar» en Importar y exportar.
          </p>
        </div>

        <fieldset className="space-y-2" disabled={state.loading || state.done}>
          <div className="flex items-center justify-between gap-3">
            <legend className="text-xs font-bold uppercase tracking-wide text-zinc-500">Qué borrar</legend>
            <button type="button" onClick={toggleAll} className="text-xs font-bold text-zinc-300 hover:text-white">
              {allSelected ? "Quitar todo" : "Marcar todo"}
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
                  <span className="block text-sm font-bold text-white">{option.label}</span>
                  <span className="mt-0.5 block text-pretty text-xs leading-relaxed text-zinc-400">{option.description}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <p className="text-pretty text-xs leading-relaxed text-zinc-500">
          No se tocan tu perfil, tus ajustes ni las cuentas conectadas.
        </p>

        <UsernameConfirmField
          id={fieldId}
          username={username}
          value={typed}
          onChange={setTyped}
          disabled={state.loading || state.done}
        />

        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm">{state.error}</p>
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
              ? "Borrado. Recargando…"
              : selected.size > 0
                ? `Borrar ${selected.size} ${selected.size === 1 ? "categoría" : "categorías"}`
                : "Borrar"}
          </span>
        </button>
      </form>
    </SettingsGlassModal>
  );
}

function DeleteAccountModal({ open, onClose, username, onDeleted }) {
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
      if (!response.ok) throw new Error(errorMessage(json, json?.error || "No se pudo eliminar la cuenta."));
      await onDeleted();
    } catch (error) {
      setState({ loading: false, error: error?.message || "No se pudo eliminar la cuenta." });
    }
  };

  return (
    <SettingsGlassModal
      open={open}
      onClose={state.loading ? () => {} : onClose}
      titleId={`${fieldId}-title`}
      title="Eliminar cuenta"
      subtitle="Para siempre"
      icon={UserX}
      tone="red"
      hideClose={state.loading}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-3 rounded-2xl bg-red-500/10 p-4 text-xs leading-relaxed text-red-100 sm:text-sm">
          <p className="flex items-start gap-3 text-pretty">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>
              Se borran tu cuenta y todo lo que hay en ella, y <strong className="font-bold">no se puede deshacer</strong>:
            </span>
          </p>
          <ul className="list-disc space-y-1 pl-11 text-red-100/90">
            <li>Historial, progreso, puntuaciones, favoritos, pendientes y listas.</li>
            <li>Comentarios, me gusta, seguidores y logros.</li>
            <li>Ajustes, cuentas conectadas (Trakt, Plex, Netflix, Letterboxd…) y sesiones en todos tus dispositivos.</li>
            <li>Si tienes una suscripción, se cancela al momento y sin reembolso.</li>
          </ul>
        </div>

        <p className="text-pretty text-xs leading-relaxed text-zinc-500">
          Si quieres una copia, usa antes «Exportar» en Importar y exportar. Podrás volver a registrarte con el mismo correo, pero empezarás de cero.
        </p>

        <UsernameConfirmField
          id={fieldId}
          username={username}
          value={typed}
          onChange={setTyped}
          disabled={state.loading}
        />

        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm">{state.error}</p>
        ) : null}

        <button type="submit" disabled={!canSubmit} className={CONFIRM_BUTTON}>
          {state.loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserX className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Eliminar mi cuenta</span>
        </button>
      </form>
    </SettingsGlassModal>
  );
}

export default function AccountDangerZone({ className = "" }) {
  const { user, logout } = useAuth();
  const online = useServerOnline();
  const [openModal, setOpenModal] = useState(null);
  const username = user?.username || "";
  const disabled = !online || !username;

  return (
    <section className={`${className} rounded-2xl p-4 sm:p-5`} aria-labelledby="account-danger-zone-title">
      <h3 id="account-danger-zone-title" className="text-sm font-bold tracking-wide text-red-300">
        Zona de peligro
      </h3>
      <p className="mt-1 text-xs text-zinc-400 sm:text-sm">Acciones que no se pueden deshacer.</p>
      <div className="mt-4 space-y-3">
        <DangerRow
          icon={Eraser}
          title="Borrar datos"
          description="Elige qué borrar (historial, puntuaciones, listas…) y conserva la cuenta."
          buttonLabel="Borrar"
          disabled={disabled}
          onClick={() => setOpenModal("clear")}
        />
        <DangerRow
          icon={UserX}
          title="Eliminar cuenta"
          description="Borra la cuenta y todos sus datos, y cierra la sesión en todos tus dispositivos."
          buttonLabel="Eliminar"
          disabled={disabled}
          onClick={() => setOpenModal("delete")}
        />
      </div>

      {/* Montados siempre: SettingsGlassModal anima la salida con `open`. */}
      <ClearDataModal open={openModal === "clear"} onClose={() => setOpenModal(null)} username={username} />
      <DeleteAccountModal
        open={openModal === "delete"}
        onClose={() => setOpenModal(null)}
        username={username}
        onDeleted={() => logout({ redirectTo: "/" })}
      />
    </section>
  );
}
