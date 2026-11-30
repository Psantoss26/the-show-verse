"use client";

import SectionEyebrow from "@/components/ui/SectionEyebrow";
import OnlineOnlyForm from "@/components/OnlineOnlyForm";
import Link from "next/link";
import { useServerOnline } from "@/context/ServerStatusContext";
import OfflineStorageStatus from "@/components/OfflineStorageStatus";
import useFitViewportPage from "@/hooks/useFitViewportPage";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  DownloadCloud,
  Eye,
  Film,
  CalendarDays,
  Bookmark,
  Compass,
  FolderKanban,
  Heart,
  Home,
  LayoutGrid,
  ListVideo,
  Loader2,
  Music2,
  Play,
  PartyPopper,
  RotateCcw,
  Settings,
  Shield,
  Globe2,
  SlidersHorizontal,
  Gauge,
  User,
  Bell,
  Layers,
  Plus,
  ChevronRight,
  Radar,
  Database,
  Link2,
  Chrome,
  Unlink,
  AtSign,
  ImageIcon,
  KeyRound,
  Mail,
  MailCheck,
  X,
  Upload,
  Tv,
  Users,
  Sparkles,
  Smartphone,
} from "lucide-react";
import {
  DEFAULT_MOBILE_BOTTOM_NAV,
  MOBILE_BOTTOM_NAV_ITEMS,
  MOBILE_BOTTOM_NAV_MAX_ITEMS,
  sanitizeMobileBottomNav,
} from "@/lib/ui/mobileBottomNav";
import { useAuth } from "@/context/AuthContext";
import Avatar, { getInitial } from "@/components/ui/Avatar";
import ProfileFavoritesEditor from "@/components/social/ProfileFavoritesEditor";
import AndroidSyncPanel from "@/components/settings/AndroidSyncPanel";
import LetterboxdImportPanel from "@/components/settings/LetterboxdImportPanel";
import ImdbImportPanel from "@/components/settings/ImdbImportPanel";
import DataExportPanel from "@/components/settings/DataExportPanel";
import SubscriptionPanel from "@/components/settings/SubscriptionPanel";
import useEntitlements from "@/hooks/useEntitlements";
import { planName } from "@/lib/billing/plans";
import LetterboxdConnectionCard from "@/components/settings/LetterboxdConnectionCard";
import { pairDevice, pairSyncApp, readSyncStatus, useAndroidStatusBarMode, useSyncStatus } from "@/lib/android/appBridge";
import { buildSyncPairLinks } from "@/lib/android/syncPairLink";
import { useTranslation } from "@/lib/i18n";
import {
  getPlexConnection,
  clearPlexConnectionCache,
  connectPlexInteractive,
  syncPlexHistory,
} from "@/lib/plex/client";
import DetailOpenSettings from "@/components/settings/DetailOpenSettings";
import { isSoundtrackAutoplayOn, withSoundtrackAutoplay } from "@/lib/soundtrack/autoplayPreference";
import {
  PHONE_SCORES_MAX,
  getPhoneScores,
  withPhoneScores,
} from "@/lib/ui/phoneScoreboardScores";
import PhoneScoresEditor from "@/components/settings/PhoneScoresEditor";
import SettingsGlassModal from "@/components/settings/SettingsGlassModal";

const GLASS_SURFACE =
  "relative overflow-hidden border border-white/[0.08] bg-black/40 shadow-2xl shadow-black/40 backdrop-blur-xl before:absolute before:inset-0 before:-z-10 before:bg-gradient-to-br before:from-white/[0.08] before:via-white/[0.02] before:to-transparent";
const GLASS_PANEL = `${GLASS_SURFACE} transition-all duration-300 hover:border-white/15`;
const NETFLIX_EXTENSION_ID = process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID || "";
const NETFLIX_EXTENSION_INSTALL_URL =
  process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_URL ||
  (NETFLIX_EXTENSION_ID
    ? `https://chromewebstore.google.com/detail/${NETFLIX_EXTENSION_ID}`
    : "");

// Plataformas de streaming que la extensión sincroniza en tiempo real. El `id`
// coincide con el que envía la extensión (metadata.lastPlatform).
const STREAMING_PLATFORMS = [
  { id: "netflix", name: "Netflix", icon: "/netflix.png" },
  { id: "prime", name: "Prime Video", icon: "/amazonprimevideo.png" },
  { id: "max", name: "Max", icon: "/hbomax.png" },
  { id: "disney", name: "Disney+", icon: "/disney.png" },
  { id: "plex", name: "Plex", icon: "/plex.png" },
];

const MOBILE_BOTTOM_NAV_PREVIEW_ICONS = {
  home: Home,
  movies: Film,
  series: Tv,
  discover: Compass,
  library: FolderKanban,
  social: Users,
  lists: ListVideo,
  "in-progress": Play,
  history: Eye,
  favorites: Heart,
  watchlist: Bookmark,
  calendar: CalendarDays,
  recap: PartyPopper,
};

const MOBILE_BOTTOM_NAV_PREVIEW_TONES = {
  pink: "text-pink-300",
  purple: "text-fuchsia-300",
  green: "text-emerald-300",
  red: "text-red-300",
  blue: "text-sky-300",
  gold: "text-amber-300",
  indigo: "text-indigo-300",
  lime: "text-lime-300",
};

function PlatformBadges({ activeId = null, className = "" }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-5 gap-y-3 ${className}`}>
      {STREAMING_PLATFORMS.map((platform) => {
        const active = activeId === platform.id;
        return (
          <div
            key={platform.id}
            title={active ? `${platform.name} · último visionado` : platform.name}
            className="flex items-center gap-2"
          >
            <img
              src={platform.icon}
              alt={platform.name}
              className={`h-7 w-7 object-contain ${active ? "" : "opacity-90"}`}
            />
            <span className="hidden sm:inline text-xs sm:text-sm font-bold text-zinc-300">
              {platform.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function sendNetflixExtensionMessage(message) {
  return new Promise((resolve) => {
    if (
      !NETFLIX_EXTENSION_ID ||
      typeof window === "undefined" ||
      !window.chrome?.runtime?.sendMessage
    ) {
      resolve(null);
      return;
    }

    try {
      window.chrome.runtime.sendMessage(NETFLIX_EXTENSION_ID, message, (response) => {
        if (window.chrome?.runtime?.lastError) {
          resolve(null);
          return;
        }
        resolve(response || null);
      });
    } catch {
      resolve(null);
    }
  });
}

// Detección de presencia de la extensión por petición/respuesta vía el content
// script (no muta el DOM, así no rompe la hidratación de React).
function pingExtensionBridge(timeout = 700) {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(false);
      return;
    }
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      document.removeEventListener("response-tsv-ext-ping", onResponse);
      resolve(value);
    };
    const onResponse = (event) => finish(event?.detail || { installed: true });
    document.addEventListener("response-tsv-ext-ping", onResponse);
    document.dispatchEvent(new CustomEvent("request-tsv-ext-ping"));
    window.setTimeout(() => finish(null), timeout);
  });
}

// Comprueba si la extensión está instalada y con qué versión. La mensajería
// externa (por ID) funciona incluso en pestañas ya abiertas justo tras instalarla
// desde la Store; el puente del content script es la señal secundaria.
//
// Devuelve `{ installed, version }`. `version` puede venir vacía con una extensión
// anterior a la 3.0, que aún no la publicaba en el ping.
async function detectNetflixExtension() {
  const ping = await sendNetflixExtensionMessage({ action: "ping" });
  if (ping?.installed || ping?.success) {
    return { installed: true, version: String(ping.version || "") };
  }
  const bridge = await pingExtensionBridge(700);
  if (!bridge) return { installed: false, version: "" };
  return { installed: true, version: String(bridge.version || "") };
}

function TSVSyncAndroidIcon({ className = "h-10 w-10" }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={`drop-shadow-[0_2px_10px_rgba(234,179,8,0.35)] transition-transform duration-300 group-hover:scale-110 ${className}`}
    >
      {/* Órbita "verse" oficial en ámbar (#EAB308) */}
      <circle
        cx="24"
        cy="24"
        r="19"
        stroke="#EAB308"
        strokeWidth="3.8"
        fill="none"
        strokeLinecap="round"
      />
      {/* Triángulo de reproducción (Play) nítido y audaz */}
      <path d="M19.5 15 L19.5 33 L33.5 24 Z" fill="#EAB308" />
    </svg>
  );
}

function SettingsBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden bg-black z-0">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_12%,rgba(16,185,129,0.14),transparent_38%),radial-gradient(circle_at_86%_18%,rgba(56,189,248,0.14),transparent_35%),radial-gradient(circle_at_50%_92%,rgba(168,85,247,0.12),transparent_40%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.2),rgba(0,0,0,0.85))]" />
    </div>
  );
}

function ToggleRow({ icon: Icon, title, description, checked, disabled: disabledProp, onChange }) {
  const online = useServerOnline();
  const disabled = disabledProp || !online;
  return (
    <div className={`${GLASS_PANEL} rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-4 group`}>
      <div className="flex min-w-0 items-start gap-4">
        <div className="rounded-xl bg-white/5 p-2.5 text-emerald-400 group-hover:scale-105 group-hover:bg-white/10 transition-all duration-300">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white tracking-wide">{title}</h3>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">{description}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 mt-1 ${
          checked
            ? "bg-emerald-500/80 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
            : "bg-white/10"
        }`}
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-md transition-all duration-300 ${
            checked ? "left-7" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

// `wrapDescription`: la descripción baja a varias líneas en vez de cortarse
// con «…» cuando no cabe junto al botón (filas con texto explicativo).
function SettingActionRow({ icon: Icon, avatarSrc, avatarName, title, description, buttonLabel = "Cambiar", disabled: disabledProp, onClick, wrapDescription = false }) {
  const online = useServerOnline();
  const disabled = disabledProp || !online;
  return (
    <div className={`${GLASS_PANEL} rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 group`}>
      <div className="flex min-w-0 items-center gap-4">
        {/* La fila de la foto de perfil (la que recibe `avatarName`) enseña el
            avatar real, y sin imagen la inicial: el icono genérico no dejaba
            ver lo que se está a punto de cambiar. Las demás filas siguen con
            su icono. */}
        <div className={`h-10 w-10 shrink-0 rounded-xl bg-white/5 text-emerald-400 group-hover:scale-105 group-hover:bg-white/10 transition-all duration-300 flex items-center justify-center overflow-hidden ${avatarName ? "" : "p-2.5"}`}>
          {avatarName ? (
            <Avatar
              src={avatarSrc}
              name={avatarName}
              className="h-full w-full rounded-xl object-cover"
              fallbackClassName="text-lg font-black text-emerald-300"
            />
          ) : Icon ? (
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : null}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white tracking-wide">{title}</h3>
          <p className={`mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed ${wrapDescription ? "text-pretty" : "truncate max-w-md sm:max-w-xl"}`}>{description}</p>
        </div>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="min-h-9 px-4 shrink-0 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-xs sm:text-sm font-bold text-emerald-300 transition-all duration-200 flex items-center justify-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
      >
        <span>{buttonLabel}</span>
      </button>
    </div>
  );
}

function ProfileNamesModal({
  isOpen,
  onClose,
  currentUsername,
  currentDisplayName,
  onSave,
  loading,
}) {
  const [username, setUsername] = useState(currentUsername || "");
  const [displayName, setDisplayName] = useState(
    currentDisplayName || currentUsername || "",
  );
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setUsername(currentUsername || "");
      setDisplayName(currentDisplayName || currentUsername || "");
      setError("");
    }
  }, [isOpen, currentDisplayName, currentUsername]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = username.trim().toLowerCase();
    if (cleaned.length < 3 || cleaned.length > 30) {
      setError("El nombre de usuario debe tener entre 3 y 30 caracteres.");
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(cleaned)) {
      setError("Solo se permiten letras, números, guiones (-) y guiones bajos (_).");
      return;
    }
    const cleanedDisplayName = displayName.trim();
    if (!cleanedDisplayName) {
      setError("El nombre visible no puede estar vacío.");
      return;
    }
    if (cleanedDisplayName.length > 50) {
      setError("El nombre visible no puede superar los 50 caracteres.");
      return;
    }
    setError("");
    try {
      await onSave({
        username: cleaned,
        displayName: cleanedDisplayName,
      });
      onClose();
    } catch (err) {
      setError(err?.message || "No se pudieron actualizar los nombres del perfil.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-names-modal-title"
        className={`${GLASS_SURFACE} relative z-10 w-full max-w-md rounded-3xl p-6 border border-white/10 shadow-2xl`}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-400 ">
              <AtSign className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="profile-names-modal-title"
                className="text-lg font-black text-white"
              >
                Editar nombres del perfil
              </h3>
              <p className="text-xs text-zinc-400">Configura cómo te identificas y cómo te ven los demás.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <OnlineOnlyForm onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-300"
            >
              {error}
            </div>
          )}
          <div>
            <label
              htmlFor="profile-username"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2"
            >
              Nombre de usuario
            </label>
            <div className="relative">
              <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="profile-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={3}
                maxLength={30}
                pattern="[a-zA-Z0-9_-]+"
                required
                autoComplete="username"
                aria-describedby="profile-username-help"
                placeholder="nuevo_usuario"
                disabled={loading}
                className="h-11 w-full rounded-xl border border-white/10 bg-black/40 pl-10 pr-4 text-sm font-semibold text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60"
              />
            </div>
            <p
              id="profile-username-help"
              className="mt-1.5 text-[11px] text-zinc-500"
            >
              Entre 3 y 30 caracteres. Solo letras, números, guiones y guiones bajos.
            </p>
          </div>

          <div>
            <label
              htmlFor="profile-display-name"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2"
            >
              Nombre visible
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                minLength={1}
                maxLength={50}
                required
                autoComplete="nickname"
                aria-describedby="profile-display-name-help"
                placeholder="Tu nombre visible"
                disabled={loading}
                className="h-11 w-full rounded-xl border border-white/10 bg-black/40 pl-10 pr-4 text-sm font-semibold text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60"
              />
            </div>
            <p
              id="profile-display-name-help"
              className="mt-1.5 text-[11px] text-zinc-500"
            >
              Es el nombre que se muestra en tu perfil, comentarios y resultados de búsqueda.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/5">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-10 px-4 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition hover:bg-white/5"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !username.trim() || !displayName.trim()}
              className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black text-black transition flex items-center gap-2 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Guardar cambios
            </button>
          </div>
        </OnlineOnlyForm>
      </motion.div>
    </div>
  );
}

function AccountSecurityModal({
  isOpen,
  onClose,
  currentEmail,
  emailVerified,
  hasPassword,
  onPasswordChanged,
}) {
  const [email, setEmail] = useState(currentEmail || "");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailState, setEmailState] = useState({ loading: false, message: "", error: "" });
  const [passwordState, setPasswordState] = useState({ loading: false, error: "" });

  useEffect(() => {
    if (!isOpen) return;
    setEmail(currentEmail || "");
    setEmailPassword("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setEmailState({ loading: false, message: "", error: "" });
    setPasswordState({ loading: false, error: "" });
  }, [currentEmail, isOpen]);

  if (!isOpen) return null;

  const requestEmailChange = async (event) => {
    event.preventDefault();
    setEmailState({ loading: true, message: "", error: "" });
    try {
      const response = await fetch("/api/auth/account/email/change-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          ...(hasPassword ? { currentPassword: emailPassword } : {}),
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || "No se pudo solicitar el cambio de correo.");
      setEmailState({
        loading: false,
        error: "",
        message: json?.alreadyVerified
          ? "Este correo ya está verificado."
          : "Te hemos enviado un enlace. El correo no se actualizará hasta que lo confirmes.",
      });
      setEmailPassword("");
    } catch (error) {
      setEmailState({ loading: false, message: "", error: error?.message || "No se pudo solicitar el cambio de correo." });
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      setPasswordState({ loading: false, error: "La nueva contraseña debe tener al menos 8 caracteres." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordState({ loading: false, error: "Las contraseñas no coinciden." });
      return;
    }

    setPasswordState({ loading: true, error: "" });
    try {
      const response = await fetch("/api/auth/account/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...(hasPassword ? { currentPassword } : {}),
          newPassword,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json?.error || "No se pudo cambiar la contraseña.");
      await onPasswordChanged();
    } catch (error) {
      setPasswordState({ loading: false, error: error?.message || "No se pudo cambiar la contraseña." });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-security-modal-title"
        className={`${GLASS_SURFACE} relative z-10 my-auto w-full max-w-lg rounded-3xl p-5 sm:p-6`}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h3 id="account-security-modal-title" className="text-lg font-black text-white">Seguridad de la cuenta</h3>
              <p className="mt-0.5 text-xs text-zinc-400">Actualiza tus credenciales de acceso de forma segura.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          <OnlineOnlyForm onSubmit={requestEmailChange} className="rounded-2xl border border-white/[0.08] bg-black/25 p-4">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Mail className="h-4.5 w-4.5 text-emerald-400" />
                <div>
                  <h4 className="text-sm font-bold text-white">Correo electrónico</h4>
                  <p className="mt-0.5 text-xs text-zinc-400">{emailVerified ? "Correo verificado" : "Correo pendiente de verificar"}</p>
                </div>
              </div>
              {emailVerified ? <MailCheck className="h-4.5 w-4.5 text-emerald-400" aria-label="Correo verificado" /> : null}
            </div>
            <label htmlFor="account-email" className="mb-2 block text-xs font-bold uppercase tracking-wider text-zinc-400">Nuevo correo</label>
            <input
              id="account-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => { setEmail(event.target.value); setEmailState((state) => ({ ...state, error: "", message: "" })); }}
              required
              disabled={emailState.loading}
              className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-base font-medium text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60"
            />
            {hasPassword && (
              <>
                <label htmlFor="account-email-password" className="mb-2 mt-3 block text-xs font-bold uppercase tracking-wider text-zinc-400">Contraseña actual</label>
                <input
                  id="account-email-password"
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  value={emailPassword}
                  onChange={(event) => setEmailPassword(event.target.value)}
                  required
                  disabled={emailState.loading}
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-base font-medium text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60"
                />
              </>
            )}
            {emailState.error ? <p role="alert" className="mt-3 text-xs text-red-300">{emailState.error}</p> : null}
            {emailState.message ? <p role="status" className="mt-3 text-xs text-emerald-300">{emailState.message}</p> : null}
            <button type="submit" disabled={emailState.loading} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-500/10 px-4 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60">
              {emailState.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              Enviar verificación
            </button>
          </OnlineOnlyForm>

          <OnlineOnlyForm onSubmit={changePassword} className="rounded-2xl border border-white/[0.08] bg-black/25 p-4">
            <div className="mb-4 flex items-center gap-2.5">
              <KeyRound className="h-4.5 w-4.5 text-emerald-400" />
              <div>
                <h4 className="text-sm font-bold text-white">{hasPassword ? "Cambiar contraseña" : "Crear contraseña"}</h4>
                <p className="mt-0.5 text-xs text-zinc-400">{hasPassword ? "Cerrarás sesión en todos tus dispositivos." : "Añade una contraseña para iniciar sesión también con tu correo o usuario."}</p>
              </div>
            </div>
            {hasPassword && (
              <>
                <label htmlFor="account-current-password" className="mb-2 block text-xs font-bold uppercase tracking-wider text-zinc-400">Contraseña actual</label>
                <input id="account-current-password" name="currentPassword" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required disabled={passwordState.loading} className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-base font-medium text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60" />
              </>
            )}
            <label htmlFor="account-new-password" className="mb-2 mt-3 block text-xs font-bold uppercase tracking-wider text-zinc-400">Nueva contraseña</label>
            <input id="account-new-password" name="newPassword" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => { setNewPassword(event.target.value); setPasswordState((state) => ({ ...state, error: "" })); }} required disabled={passwordState.loading} className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-base font-medium text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60" />
            <label htmlFor="account-confirm-password" className="mb-2 mt-3 block text-xs font-bold uppercase tracking-wider text-zinc-400">Repite la nueva contraseña</label>
            <input id="account-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setPasswordState((state) => ({ ...state, error: "" })); }} required disabled={passwordState.loading} className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-base font-medium text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60" />
            {passwordState.error ? <p role="alert" className="mt-3 text-xs text-red-300">{passwordState.error}</p> : null}
            <button type="submit" disabled={passwordState.loading} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-black text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60">
              {passwordState.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {hasPassword ? "Cambiar contraseña" : "Crear contraseña"}
            </button>
          </OnlineOnlyForm>
        </div>
      </motion.div>
    </div>
  );
}

const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_DATA_URL_BYTES = 320 * 1024;
const AVATAR_EXPORT_SIZES = [512, 384, 256];
const AVATAR_EXPORT_QUALITIES = [0.82, 0.7, 0.58];

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo optimizar la imagen."))),
      "image/webp",
      quality,
    );
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo preparar la imagen."));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(blob);
  });
}

async function createOptimizedAvatar(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const source = new Image();
      source.decoding = "async";
      source.onload = () => resolve(source);
      source.onerror = () => reject(new Error("No se pudo leer esta imagen."));
      source.src = objectUrl;
    });

    const sourceSide = Math.min(image.naturalWidth, image.naturalHeight);
    if (!sourceSide) throw new Error("La imagen no tiene dimensiones válidas.");

    const sourceX = (image.naturalWidth - sourceSide) / 2;
    const sourceY = (image.naturalHeight - sourceSide) / 2;

    for (const size of AVATAR_EXPORT_SIZES) {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Tu navegador no puede preparar esta imagen.");

      context.drawImage(image, sourceX, sourceY, sourceSide, sourceSide, 0, 0, size, size);

      for (const quality of AVATAR_EXPORT_QUALITIES) {
        const optimized = await canvasToBlob(canvas, quality);
        if (optimized.size <= MAX_AVATAR_DATA_URL_BYTES) {
          return blobToDataUrl(optimized);
        }
      }
    }

    throw new Error("No se pudo reducir la imagen lo suficiente. Prueba con otra foto.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function AvatarModal({ isOpen, onClose, currentAvatarUrl, userName, onSave, loading }) {
  const [mode, setMode] = useState("file");
  const [urlInput, setUrlInput] = useState(currentAvatarUrl || "");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(currentAvatarUrl || "");
  const [error, setError] = useState("");
  const [optimizing, setOptimizing] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(currentAvatarUrl || "");
      setSelectedFile(null);
      setPreviewUrl(currentAvatarUrl || "");
      setMode("file");
      setError("");
      setOptimizing(false);
    }
  }, [isOpen, currentAvatarUrl]);

  if (!isOpen) return null;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Por favor, selecciona un archivo de imagen válido.");
      return;
    }
    if (file.size > MAX_AVATAR_FILE_BYTES) {
      setError("La imagen no debe superar los 5MB.");
      return;
    }

    setError("");
    setSelectedFile(file);
    setOptimizing(true);
    try {
      setPreviewUrl(await createOptimizedAvatar(file));
    } catch (err) {
      setError(err?.message || "No se pudo optimizar esta imagen.");
    } finally {
      setOptimizing(false);
    }
  };

  const handleUrlChange = (val) => {
    setUrlInput(val);
    setPreviewUrl(val);
    setError("");
  };

  const handleRemove = () => {
    setPreviewUrl("");
    setUrlInput("");
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const finalAvatar = previewUrl.trim() || null;
      await onSave(finalAvatar);
      onClose();
    } catch (err) {
      setError(err?.message || "No se pudo actualizar la foto de perfil.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className={`${GLASS_SURFACE} relative z-10 w-full max-w-md rounded-3xl p-6 border border-white/10 shadow-2xl`}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-400 ">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white">Cambiar foto de perfil</h3>
              <p className="text-xs text-zinc-400">Selecciona un archivo local o pega una URL.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Preview circle */}
        <div className="flex flex-col items-center justify-center mb-6">
          <div className="relative h-24 w-24 rounded-full border-2 border-white/20 bg-white/5 overflow-hidden flex items-center justify-center shadow-xl group">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Vista previa"
                className="h-full w-full object-cover"
                onError={() => setError("No se pudo cargar la imagen desde la URL especificada.")}
              />
            ) : (
              // Sin foto la vista previa enseña la inicial, que es exactamente
              // lo que verá el resto de la aplicación si se guarda así.
              <span aria-hidden="true" className="text-4xl font-black text-white">
                {getInitial(userName)}
              </span>
            )}
          </div>
          {previewUrl && (
            <button data-online-only="true"
              type="button"
              onClick={handleRemove}
              className="mt-2.5 text-xs font-semibold text-red-400 hover:text-red-300 transition flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              Eliminar foto
            </button>
          )}
        </div>

        {/* Option switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-black/40 mb-4">
          <button
            type="button"
            onClick={() => setMode("file")}
            className={`py-2 text-xs font-bold rounded-lg transition ${
              mode === "file" ? "bg-white/15 text-white shadow-sm" : "text-zinc-400 hover:text-white"
            }`}
          >
            Archivo local
          </button>
          <button
            type="button"
            onClick={() => setMode("url")}
            className={`py-2 text-xs font-bold rounded-lg transition ${
              mode === "url" ? "bg-white/15 text-white shadow-sm" : "text-zinc-400 hover:text-white"
            }`}
          >
            URL de imagen
          </button>
        </div>

        <OnlineOnlyForm onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </div>
          )}

          {mode === "file" ? (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                Seleccionar imagen local
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                disabled={loading || optimizing}
                className="hidden"
                id="avatar-file-upload"
              />
              <label
                htmlFor="avatar-file-upload"
                className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-white/20 bg-black/30 hover:bg-white/5 cursor-pointer transition text-center"
              >
                <Upload className="h-7 w-7 text-emerald-400 mb-1" />
                <span className="text-xs font-bold text-white">
                  {optimizing ? "Optimizando imagen…" : selectedFile ? selectedFile.name : "Haz clic para buscar o seleccionar una imagen"}
                </span>
                <span className="text-[10px] text-zinc-500 mt-1">PNG, JPG, GIF o WEBP (máx 5MB, se optimiza automáticamente)</span>
              </label>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                URL de la imagen (HTTPS)
              </label>
              <div className="relative">
                <ImageIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  placeholder="https://ejemplo.com/mi-foto.jpg"
                  disabled={loading || optimizing}
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/40 pl-10 pr-4 text-sm font-semibold text-white outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20 disabled:opacity-60"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/5">
            <button
              type="button"
              onClick={onClose}
              disabled={loading || optimizing}
              className="h-10 px-4 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition hover:bg-white/5"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || optimizing}
              className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black text-black transition flex items-center gap-2 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading || optimizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {optimizing ? "Optimizando" : "Guardar foto"}
            </button>
          </div>
        </OnlineOnlyForm>
      </motion.div>
    </div>
  );
}

function SegmentedField({ id, label, value, options, disabled: disabledProp, onChange }) {
  const online = useServerOnline();
  const disabled = disabledProp || !online;
  const colsClass = options.length === 3 ? "grid-cols-3" : "grid-cols-2";
  return (
    <div className={`${GLASS_PANEL} rounded-2xl p-4 sm:p-5`}>
      <span className="mb-3.5 block text-xs font-black uppercase tracking-widest text-emerald-400/80">
        {label}
      </span>
      <div className={`grid gap-2 ${colsClass}`}>
        {options.map((option) => {
          const active = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={`relative min-h-11 rounded-xl px-2 sm:px-4 text-xs sm:text-sm font-bold transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 overflow-hidden ${
                active
                  ? "bg-white text-black shadow-lg shadow-white/10"
                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              {active && (
                <motion.div
                  layoutId={`active-seg-${id || label}`}
                  className="absolute inset-0 bg-white -z-10"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                />
              )}
              <span className="relative z-10">{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MobileBottomNavEditor({ isOpen, onClose, value, onSave, saving }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => sanitizeMobileBottomNav(value));
  const [draggedKey, setDraggedKey] = useState(null);
  const [draggedFromPalette, setDraggedFromPalette] = useState(false);
  const [dropTargetKey, setDropTargetKey] = useState(null);
  const [dragPoint, setDragPoint] = useState(null);
  const [addSlotIndex, setAddSlotIndex] = useState(null);
  const dragSessionRef = useRef({ key: null, fromPalette: false, targetKey: null });
  const suppressPaletteClickRef = useRef(false);
  const navRef = useRef(null);
  // Arrastre desde los accesos sueltos: geometría de la barra al empezar (sin
  // hueco «+»). El destino se decide con ella y no con lo que hay bajo el
  // puntero: el hueco recoloca los botones, y decidir sobre la barra ya movida
  // haría saltar entre «añadir» y «sustituir» sin mover el puntero. Mismo
  // criterio que el editor de «Puntuaciones en el móvil».
  const paletteSnapRef = useRef(null);
  // FLIP de los botones de la barra: posición en pantalla antes del cambio.
  const flipFromRef = useRef(null);

  // Bloqueo del scroll de fondo, Escape y atrás: SettingsGlassModal.
  useEffect(() => {
    if (isOpen) setDraft(sanitizeMobileBottomNav(value));
  }, [isOpen, value]);

  const selected = draft.map((key) => MOBILE_BOTTOM_NAV_ITEMS.find((item) => item.key === key));
  const previewSlots = Array.from(
    { length: MOBILE_BOTTOM_NAV_MAX_ITEMS },
    (_, index) => selected[index] || null,
  );
  const available = MOBILE_BOTTOM_NAV_ITEMS.filter((item) => !draft.includes(item.key));
  // Con el hueco «+» (añadir arrastrando), los de detrás se corren un puesto.
  const previewCells = addSlotIndex === null
    ? previewSlots
    : [...selected.slice(0, addSlotIndex), "+", ...selected.slice(addSlotIndex)]
      .concat(Array(MOBILE_BOTTOM_NAV_MAX_ITEMS).fill(null))
      .slice(0, MOBILE_BOTTOM_NAV_MAX_ITEMS);

  const navItems = () =>
    navRef.current ? [...navRef.current.querySelectorAll("[data-mobile-nav-preview-key],[data-mobile-nav-add-slot]")] : [];

  // Antes de un cambio que recoloca la barra: dónde se ve cada botón ahora
  // (con la animación en curso, si la hay).
  const captureNavFlip = () => {
    const from = new Map();
    for (const el of navItems()) from.set(el.dataset.mobileNavPreviewKey || "+", el.getBoundingClientRect().left);
    flipFromRef.current = from;
  };

  // Tras el cambio: cada botón se desliza desde donde estaba; el hueco «+»
  // nuevo crece en su sitio.
  useLayoutEffect(() => {
    const from = flipFromRef.current;
    flipFromRef.current = null;
    if (!from || !navRef.current) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const el of navItems()) {
      for (const animation of el.getAnimations()) if (animation.id === "nav-flip") animation.cancel();
      if (reduce) continue;
      const key = el.dataset.mobileNavPreviewKey || "+";
      const options = { id: "nav-flip", duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
      if (!from.has(key)) {
        el.animate([{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "none" }], options);
        continue;
      }
      const dx = from.get(key) - el.getBoundingClientRect().left;
      if (Math.abs(dx) > 0.5) el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], options);
    }
  });

  const snapshotNav = () => {
    const nav = navRef.current;
    if (!nav) return null;
    const items = [...nav.querySelectorAll("[data-mobile-nav-preview-key]")]
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return { key: el.dataset.mobileNavPreviewKey, left: rect.left, right: rect.right, width: rect.width, center: rect.left + rect.width / 2 };
      })
      .sort((a, b) => a.center - b.center);
    return { nav: nav.getBoundingClientRect(), items, full: draft.length >= MOBILE_BOTTOM_NAV_MAX_ITEMS };
  };

  // Destino de un acceso suelto que se arrastra, con la geometría del inicio:
  // en el 60 % central de un botón lo sustituye; en un borde o en los huecos
  // vacíos se añade ahí. Con la barra llena, sustituye el más cercano.
  const paletteTargetAt = (x, y) => {
    const snap = paletteSnapRef.current;
    const none = { key: null, index: null };
    if (!snap) return none;
    const { nav, items } = snap;
    const padX = 16;
    const padY = Math.max(24, nav.height);
    if (x < nav.left - padX || x > nav.right + padX || y < nav.top - padY || y > nav.bottom + padY) return none;
    if (!items.length) return { key: null, index: 0 };
    if (snap.full) {
      const nearest = items.reduce((best, item) =>
        Math.abs(item.center - x) < Math.abs(best.center - x) ? item : best);
      return { key: nearest.key, index: null };
    }
    const hit = items.find((item) => x >= item.left + item.width * 0.2 && x <= item.right - item.width * 0.2);
    if (hit) return { key: hit.key, index: null };
    return { key: null, index: items.filter((item) => item.center < x).length };
  };
  const getPreviewDropTarget = (event) => {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-mobile-nav-preview-slot]");
    if (!target) return { key: null, index: null };
    const index = Number(target.dataset.mobileNavPreviewSlot);
    return {
      key: target.dataset.mobileNavPreviewKey || null,
      index: Number.isInteger(index) ? index : null,
    };
  };
  const reorder = (sourceKey, targetKey) => {
    if (!sourceKey || sourceKey === targetKey) return;
    setDraft((current) => {
      const from = current.indexOf(sourceKey);
      const to = current.indexOf(targetKey);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      next.splice(from, 1);
      next.splice(to, 0, sourceKey);
      return next;
    });
  };
  const startPreviewDrag = (event, key) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragSessionRef.current = {
      key,
      fromPalette: false,
      targetKey: null,
      startX: event.clientX,
      startY: event.clientY,
      didMove: false,
    };
    setDraggedFromPalette(false);
    setDropTargetKey(null);
    setDragPoint({ x: event.clientX, y: event.clientY });
    setDraggedKey(key);
  };
  const startPaletteDrag = (event, key) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    paletteSnapRef.current = snapshotNav();
    dragSessionRef.current = {
      key,
      fromPalette: true,
      addIndex: null,
      targetKey: null,
      startX: event.clientX,
      startY: event.clientY,
      didMove: false,
    };
    setDraggedFromPalette(true);
    setDropTargetKey(null);
    setDragPoint({ x: event.clientX, y: event.clientY });
    setDraggedKey(key);
  };
  const continuePreviewDrag = (event) => {
    const session = dragSessionRef.current;
    if (!session.key) return;
    setDragPoint({ x: event.clientX, y: event.clientY });
    const { key: targetKey, index: targetIndex } = getPreviewDropTarget(event);
    if (Math.hypot(event.clientX - session.startX, event.clientY - session.startY) > 8) {
      session.didMove = true;
    }
    if (session.fromPalette) {
      const target = paletteTargetAt(event.clientX, event.clientY);
      session.targetKey = target.key;
      const addIndex = target.key ? null : target.index;
      // El hueco «+» aparece, se mueve o se va: la barra se recoloca animada.
      if (addIndex !== session.addIndex) {
        session.addIndex = addIndex;
        captureNavFlip();
        setAddSlotIndex(addIndex);
      }
      setDropTargetKey(target.key);
    } else {
      session.targetKey = targetKey || null;
      session.targetIndex = targetIndex;
      if (targetKey) reorder(session.key, targetKey);
    }
  };
  const endPreviewDrag = (event, shouldCommit = true) => {
    const session = dragSessionRef.current;
    const { key: targetKey, index: targetIndex } = session.fromPalette
      ? paletteTargetAt(event.clientX, event.clientY)
      : getPreviewDropTarget(event);
    // Al soltar en el hueco «+», el nuevo ocupa su sitio sin saltar: parte de
    // donde estaba el hueco. Si no se suelta ahí, el hueco se va animado.
    if (session.fromPalette && session.addIndex != null) {
      captureNavFlip();
      const from = flipFromRef.current;
      if (shouldCommit && session.didMove && from.has("+")) from.set(session.key, from.get("+"));
    }
    if (shouldCommit && session.fromPalette && session.key && session.didMove && targetKey) {
      setDraft((current) => current.map((key) => (key === targetKey ? session.key : key)));
    } else if (shouldCommit && session.fromPalette && session.key && session.didMove && targetIndex !== null) {
      setDraft((current) => {
        if (current.length >= MOBILE_BOTTOM_NAV_MAX_ITEMS) return current;
        const next = [...current];
        next.splice(Math.min(targetIndex, next.length), 0, session.key);
        return next;
      });
    } else if (shouldCommit && !session.fromPalette && session.key && session.didMove && targetIndex !== null && !targetKey) {
      setDraft((current) => {
        const next = current.filter((key) => key !== session.key);
        next.splice(Math.min(targetIndex, next.length), 0, session.key);
        return next;
      });
    } else if (shouldCommit && !session.fromPalette && session.key && session.didMove && !targetKey) {
      setDraft((current) => current.filter((key) => key !== session.key));
    }
    suppressPaletteClickRef.current = session.fromPalette && session.didMove;
    dragSessionRef.current = { key: null, fromPalette: false, targetKey: null };
    paletteSnapRef.current = null;
    setDraggedKey(null);
    setDraggedFromPalette(false);
    setDropTargetKey(null);
    setAddSlotIndex(null);
    setDragPoint(null);
  };

  const draggedItem = draggedKey
    ? MOBILE_BOTTOM_NAV_ITEMS.find((item) => item.key === draggedKey)
    : null;

  return (
    <SettingsGlassModal
      open={isOpen}
      onClose={onClose}
      titleId="mobile-bottom-nav-editor-title"
      title={t("settings_mobile_nav_title", "Barra inferior móvil")}
      subtitle={`${draft.length}/${MOBILE_BOTTOM_NAV_MAX_ITEMS} ${t("settings_mobile_nav_subtitle", "accesos")}`}
      icon={SlidersHorizontal}
      closeLabel={t("close", "Cerrar")}
      panelClassName="max-w-[42rem] select-none"
      bodyClassName="sv-modal-scroll-fade flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
    >
        <div className="md:flex md:min-h-[24rem] md:flex-col">
          <p className="pointer-events-none mb-3 text-center text-xs leading-4 text-zinc-300">
            {t("settings_mobile_nav_drag_hint", "Mantén pulsado y arrastra. Sácalo de la barra para quitarlo.")}
          </p>

        <div className="rounded-[1.8rem] bg-[radial-gradient(90%_140%_at_50%_0%,rgba(255,255,255,0.12),transparent_55%),rgba(255,255,255,0.04)] p-3 pt-6 shadow-[0_18px_40px_rgba(0,0,0,0.25)] md:flex md:flex-1 md:flex-col md:justify-center">
          <div role="group" className="mb-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-3 px-2 md:mb-16" aria-label={t("settings_mobile_nav_available", "Accesos disponibles")}>
            {available.map((item, index) => {
              const Icon = MOBILE_BOTTOM_NAV_PREVIEW_ICONS[item.key];
              const dragging = draggedFromPalette && draggedKey === item.key;
              const scatter = ["-rotate-2 -translate-y-1", "rotate-2 translate-y-1", "-rotate-1 translate-y-2", "rotate-1 -translate-y-2", "-rotate-2 translate-y-1"][index % 5];
              return (
                <button
                  key={item.key}
                  type="button"
                  onPointerDown={(event) => startPaletteDrag(event, item.key)}
                  onPointerMove={continuePreviewDrag}
                  onPointerUp={endPreviewDrag}
                  onPointerCancel={(event) => endPreviewDrag(event, false)}
                  onClick={() => {
                    if (suppressPaletteClickRef.current) {
                      suppressPaletteClickRef.current = false;
                      return;
                    }
                    if (draft.length < MOBILE_BOTTOM_NAV_MAX_ITEMS) {
                      setDraft((current) => [...current, item.key]);
                    }
                  }}
                  className={`touch-none flex min-h-11 items-center gap-1.5 rounded-full bg-zinc-900/90 px-3 py-2 text-xs font-bold text-zinc-200 shadow-lg shadow-black/20 transition-[transform,background-color,opacity] duration-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${scatter} ${dragging ? "scale-110 bg-emerald-500/20 opacity-70 shadow-[0_0_20px_rgba(110,231,183,0.35)]" : "active:scale-95"}`}
                  aria-label={`${t(item.labelKey, item.fallbackLabel)} · ${t("settings_mobile_nav_drop_hint", "Arrástralo sobre un botón de la barra para sustituirlo")}`}
                >
                  <Icon className={`h-4 w-4 ${MOBILE_BOTTOM_NAV_PREVIEW_TONES[item.tone] || "text-white"}`} strokeWidth={2.2} aria-hidden="true" />
                  <span>{t(item.labelKey, item.fallbackLabel)}</span>
                </button>
              );
            })}
          </div>
          <nav ref={navRef} aria-label={t("settings_mobile_nav_preview", "Vista previa")} className="grid grid-cols-6 gap-1 rounded-[1.35rem] bg-black/35 p-1.5 backdrop-blur-xl">
            {previewCells.map((item, index) => {
              // Hueco «+»: donde caerá el acceso que se arrastra.
              if (item === "+") {
                return (
                  <div
                    key="add-slot"
                    data-mobile-nav-add-slot=""
                    aria-hidden="true"
                    className="flex min-h-[3.75rem] items-center justify-center rounded-2xl bg-white/10 text-white/80"
                  >
                    <Plus className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                );
              }
              if (!item) {
                return (
                  <div
                    key={`empty-slot-${index}`}
                    data-mobile-nav-preview-slot={index}
                    aria-hidden="true"
                    className="min-h-[3.75rem] rounded-2xl bg-white/[0.015]"
                  />
                );
              }
              // El que se va a sustituir solo se sombrea de fondo, sin borde ni
              // brillo de color.
              const isDropTarget = draggedFromPalette && dropTargetKey === item.key;
              const Icon = MOBILE_BOTTOM_NAV_PREVIEW_ICONS[item.key];
              const dragging = !draggedFromPalette && draggedKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-mobile-nav-preview-slot={index}
                  data-mobile-nav-preview-key={item.key}
                  onPointerDown={(event) => startPreviewDrag(event, item.key)}
                  onPointerMove={continuePreviewDrag}
                  onPointerUp={endPreviewDrag}
                  onPointerCancel={(event) => endPreviewDrag(event, false)}
                  className={`touch-none flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[9px] font-bold leading-tight transition-[transform,background-color,opacity,box-shadow] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${dragging ? "scale-110 bg-white/15 opacity-70 shadow-lg shadow-black/40" : isDropTarget ? "bg-white/[0.14]" : "bg-white/[0.035] hover:bg-white/[0.1] active:scale-95"}`}
                  aria-label={`${t(item.labelKey, item.fallbackLabel)} · ${t("settings_mobile_nav_drag_hint", "Mantén pulsado y arrastra. Sácalo de la barra para quitarlo.")}`}
                >
                  <Icon className={`h-5 w-5 ${MOBILE_BOTTOM_NAV_PREVIEW_TONES[item.tone] || "text-white"}`} strokeWidth={2.2} aria-hidden="true" />
                  <span className="w-full truncate text-zinc-200">{t(item.labelKey, item.fallbackLabel)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 px-1 md:mt-6">
          <button type="button" onClick={() => setDraft(DEFAULT_MOBILE_BOTTOM_NAV)} className="text-xs font-bold text-zinc-400 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400">
            {t("settings_reset", "Restablecer")}
          </button>
          <button type="button" disabled={saving} onClick={() => { onSave(draft); onClose(); }} className="min-h-10 rounded-xl bg-emerald-400 px-4 text-sm font-black text-black transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300">
            {t("settings_save", "Guardar cambios")}
          </button>
        </div>
        </div>
      {draggedItem && dragPoint && createPortal(
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.12 }}
          style={{ left: dragPoint.x + 18, top: dragPoint.y + 18 }}
          className="pointer-events-none fixed z-[10010] flex -translate-y-1/2 items-center gap-2 rounded-full bg-zinc-950/95 px-3 py-2 text-xs font-bold text-white shadow-[0_12px_30px_rgba(0,0,0,0.55),0_0_20px_rgba(110,231,183,0.22)] backdrop-blur-xl"
        >
          {(() => {
            const DragIcon = MOBILE_BOTTOM_NAV_PREVIEW_ICONS[draggedItem.key];
            return <DragIcon className={`h-4 w-4 ${MOBILE_BOTTOM_NAV_PREVIEW_TONES[draggedItem.tone] || "text-white"}`} strokeWidth={2.2} />;
          })()}
          <span>{t(draggedItem.labelKey, draggedItem.fallbackLabel)}</span>
        </motion.div>,
        document.body,
      )}
    </SettingsGlassModal>
  );
}

function ImportPanel({
  title,
  description,
  color = "emerald",
  connectHref,
  connectLabel,
  startUrl,
  statusUrl,
  startBody,
  buttonLabel,
  stepsConfig,
  onImported,
  logoSrc,
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pollingRef = useRef(null);
  const startedHereRef = useRef(false);
  const onImportedRef = useRef(onImported);
  const tRef = useRef(t);
  const accent = color === "sky" ? "sky" : "emerald";

  useEffect(() => {
    onImportedRef.current = onImported;
    tRef.current = t;
  }, [onImported, t]);

  const clearPolling = useCallback(() => {
    if (pollingRef.current) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const loadStatus = useCallback(async (options = {}) => {
    const res = await fetch(statusUrl, {
      cache: "no-store",
      priority: "low",
      signal: options.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || "No se pudo consultar el progreso.");
    setStatus(json);
    return json;
  }, [statusUrl]);

  const stopIfFinal = useCallback(
    (nextStatus) => {
      if (nextStatus?.status === "done") {
        clearPolling();
        setLoading(false);
        if (startedHereRef.current) {
          startedHereRef.current = false;
          setNotice(tRef.current("settings_imported", "Importación completada. Tus datos ya están en The Show Verse."));
          onImportedRef.current?.();
        }
      } else if (nextStatus?.status === "error") {
        clearPolling();
        setLoading(false);
        setError(nextStatus?.error || "La importación no pudo completarse.");
        startedHereRef.current = false;
      }
    },
    [clearPolling],
  );

  const startPolling = useCallback(() => {
    clearPolling();
    pollingRef.current = window.setInterval(async () => {
      try {
        const nextStatus = await loadStatus();
        stopIfFinal(nextStatus);
      } catch (err) {
        setError(err?.message || "No se pudo consultar el progreso.");
      }
    }, 2500);
  }, [clearPolling, loadStatus, stopIfFinal]);

  useEffect(() => {
    let ignore = false;
    const controller = new AbortController();
    loadStatus({ signal: controller.signal })
      .then((nextStatus) => {
        if (ignore) return;
        const isRunning = nextStatus?.status === "running";
        setLoading(isRunning);
        if (isRunning) startPolling();
        else stopIfFinal(nextStatus);
      })
      .catch(() => {});
    return () => {
      ignore = true;
      controller.abort();
      clearPolling();
    };
  }, [clearPolling, loadStatus, startPolling, stopIfFinal]);

  const handleImport = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");
    startedHereRef.current = true;

    try {
      const res = await fetch(startUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        ...(startBody ? { body: JSON.stringify(startBody) } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo iniciar la importación.");
      }
      setStatus(json);
      setNotice(t("settings_importing", "Importación iniciada. Puedes dejar esta página abierta para ver el progreso."));
      startPolling();
    } catch (err) {
      setError(err?.message || "No se pudo iniciar la importación.");
      setLoading(false);
    }
  }, [startBody, startPolling, startUrl, t]);

  const steps = status?.steps || {};
  const running = loading || status?.status === "running";

  return (
    <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 group flex flex-col justify-between`}>
      <div>
        <div className="mb-4 flex items-start gap-4">
          <div
            className={`shrink-0 h-12 w-12 flex items-center justify-center ${
              accent === "sky"
                ? "text-sky-400"
                : "text-emerald-400"
            } group-hover:scale-105 group-hover:bg-opacity-20 transition-all duration-300`}
          >
            {logoSrc ? (
              <img src={logoSrc} alt={title} className="h-8 w-8 object-contain" />
            ) : (
              <DownloadCloud className="h-8 w-8" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white tracking-wide">{title}</h3>
            <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">{description}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white/[0.02] border border-white/5 p-4 space-y-3">
          {stepsConfig.map((step) => {
            const stepData = steps[step.key];
            const isStepRunning = stepData?.status === "loading";
            const isStepDone = stepData?.status === "done";
            
            return (
              <div key={step.key} className="flex items-center justify-between gap-4 text-xs">
                <span className="font-bold uppercase tracking-wider text-zinc-500">
                  {step.label}
                </span>
                <div className="flex items-center gap-2">
                  {isStepRunning && <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />}
                  <span className={`font-medium ${isStepDone ? "text-emerald-400" : isStepRunning ? "text-zinc-300" : "text-zinc-500"}`}>
                    {stepData ? (
                      isStepDone ? (
                        <span className="flex items-center gap-1">
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          {t("settings_imported", "Completado")}
                        </span>
                      ) : (
                        stepData.status || "Pendiente"
                      )
                    ) : (
                      "Pendiente"
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {notice && (
          <motion.p
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mt-4 text-xs font-bold ${accent === "sky" ? "text-sky-300" : "text-emerald-300"}`}
          >
            {notice}
          </motion.p>
        )}
        {error && (
          <motion.p
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 text-xs font-bold text-red-400"
            role="alert"
          >
            {error}
          </motion.p>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
        <a
          href={connectHref}
          className={`flex-1 inline-flex min-h-11 items-center justify-center rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
            accent === "sky" ? "focus-visible:outline-sky-400" : "focus-visible:outline-emerald-400"
          }`}
        >
          <Link2 className="mr-2 h-4 w-4" />
          {connectLabel}
        </a>
        <button data-online-only="true"
          type="button"
          onClick={handleImport}
          disabled={running}
          className={`flex-1 inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-4 text-xs sm:text-sm font-bold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
            accent === "sky" ? "focus-visible:outline-sky-400" : "focus-visible:outline-emerald-400"
          }`}
        >
          {running ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t("settings_importing", "Importando...")}
            </>
          ) : (
            <>
              <DownloadCloud className="mr-2 h-4 w-4" />
              {buttonLabel}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// Barra de secciones con el mismo acabado que la del Perfil (`ProfileTabs` en
// u/[username]/ProfileClient.jsx): texto en versalitas, subrayado esmeralda en
// la activa y, en móvil, scroll horizontal con cuatro pestañas visibles.
function SettingsTabs({ tabs, activeTab, onSelect }) {
  const { t } = useTranslation();
  const navRef = useRef(null);

  useEffect(() => {
    const active = navRef.current?.querySelector("[aria-current='page']");
    if (!active) return;
    active.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activeTab]);

  return (
    <nav
      ref={navRef}
      data-mobile-page-swipe-ignore
      aria-label={t("settings_sections", "Secciones de ajustes")}
      className="flex gap-1 overflow-x-auto border-b border-white/10 pb-px snap-x snap-proximity overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelect(tab.id)}
            aria-current={active ? "page" : undefined}
            // Mínimo de un cuarto del ancho como en el Perfil; las etiquetas
            // largas pueden crecer sin solaparse.
            className={`relative flex min-w-[calc((100%_-_0.75rem)_/_4)] shrink-0 snap-start items-center justify-center whitespace-nowrap px-2 py-2.5 text-[clamp(0.625rem,2.7vw,0.6875rem)] font-bold uppercase tracking-normal transition-colors select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 sm:min-w-0 sm:justify-start sm:px-3.5 sm:text-xs sm:tracking-widest ${
              active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {tab.label}
            {active && (
              <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-emerald-400" />
            )}
          </button>
        );
      })}
    </nav>
  );
}

function ProfileSettingsClient() {
  // Si la sección cabe entera sobre el navbar inferior, la página no se desplaza.
  useFitViewportPage();
  const {
    preferences,
    updatePreference,
    updateProfile,
    loadingPreferences,
    preferencesReady,
    authenticated,
    hydrated,
    user,
    logout,
  } = useAuth();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState("user");
  const { has: hasFeature, plan: effectivePlan, billingEnabled } = useEntitlements();
  const plexLocked = !hasFeature("plex");
  const settingsSwipe = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [showProfileNamesModal, setShowProfileNamesModal] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showAccountSecurityModal, setShowAccountSecurityModal] = useState(false);
  const [showMobileBottomNavEditor, setShowMobileBottomNavEditor] = useState(false);
  const [showPhoneScoresEditor, setShowPhoneScoresEditor] = useState(false);
  // Modo de la barra de notificaciones (solo en la app de Android que lo admite).
  const statusBarMode = useAndroidStatusBarMode();

  const saveProfileNames = async ({ username, displayName }) => {
    setProfileSaving(true);
    setError("");
    setSaved(false);
    try {
      await updateProfile({ username, displayName });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err?.message || "No se pudieron actualizar los nombres del perfil.");
      throw err;
    } finally {
      setProfileSaving(false);
    }
  };

  const saveAvatar = async (newAvatarUrl) => {
    setProfileSaving(true);
    setError("");
    setSaved(false);
    try {
      await updateProfile({ avatarUrl: newAvatarUrl });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err?.message || "No se pudo actualizar la foto de perfil.");
      throw err;
    } finally {
      setProfileSaving(false);
    }
  };

  const [connections, setConnections] = useState([]);
  const [loadingConnections, setLoadingConnections] = useState(false);

  // Estado de la conexión OAuth de Spotify (tokens por usuario en cookies).
  const [spotify, setSpotify] = useState({ loading: true, connected: false, profile: null });

  const fetchSpotifyStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/spotify/auth/status", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      setSpotify({
        loading: false,
        connected: Boolean(json?.connected),
        profile: json?.profile || null,
      });
    } catch {
      setSpotify({ loading: false, connected: false, profile: null });
    }
  }, []);

  const handleDisconnectSpotify = useCallback(async () => {
    if (!confirm("¿Seguro que deseas desconectar tu cuenta de Spotify?")) return;
    try {
      await fetch("/api/spotify/auth/disconnect", { method: "POST" });
    } catch {
      // noop
    } finally {
      setSpotify({ loading: false, connected: false, profile: null });
    }
  }, []);

  // Estado de la conexión de Plex (token por usuario en cookie, flujo PIN).
  // `link` indica si el servidor (local/relay) es accesible DESDE EL NAVEGADOR.
  const [plex, setPlex] = useState({
    loading: true,
    connected: false,
    account: null,
    server: null,
    link: undefined,
  });

  const fetchPlexStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/plex/auth/status", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      const connected = Boolean(json?.connected);
      setPlex({
        loading: false,
        connected,
        account: json?.account || null,
        server: json?.server || null,
        link: connected ? undefined : null,
      });
      if (connected) {
        // Probar acceso real al servidor desde el navegador (local → relay).
        const conn = await getPlexConnection({ force: true }).catch(() => null);
        setPlex((prev) => ({
          ...prev,
          link: conn ? { kind: conn.kind, name: conn.serverName } : null,
        }));
      }
    } catch {
      setPlex({ loading: false, connected: false, account: null, server: null, link: null });
    }
  }, []);

  const [plexConnecting, setPlexConnecting] = useState(false);

  const handleConnectPlex = useCallback(async () => {
    setPlexConnecting(true);
    try {
      const result = await connectPlexInteractive();
      if (result?.ok) {
        await fetchPlexStatus();
        setActiveTab("connections");
      } else if (result?.error && result.error !== "cancelled" && result.error !== "popup_blocked") {
        alert("No se pudo conectar con Plex. Inténtalo de nuevo.");
      }
    } finally {
      setPlexConnecting(false);
    }
  }, [fetchPlexStatus]);

  const [plexSync, setPlexSync] = useState({ running: false, result: null });

  const handleSyncPlex = useCallback(async () => {
    setPlexSync({ running: true, result: null });
    try {
      const result = await syncPlexHistory();
      if (!result?.ok) {
        setPlexSync({ running: false, result: { error: true, message: "No se pudo leer el historial de Plex desde tu navegador. Asegúrate de estar en la misma red que el servidor." } });
        return;
      }
      const { added = 0, duplicates = 0, skipped = 0, empty } = result;
      const message = empty
        ? "No se encontró historial reciente en tu servidor de Plex."
        : `Sincronizado: ${added} nuevo${added === 1 ? "" : "s"}, ${duplicates} ya estaba${duplicates === 1 ? "" : "n"}${skipped ? `, ${skipped} sin coincidencia` : ""}.`;
      setPlexSync({ running: false, result: { error: false, message } });
    } catch {
      setPlexSync({ running: false, result: { error: true, message: "Error al sincronizar el historial de Plex." } });
    }
  }, []);

  const handleDisconnectPlex = useCallback(async () => {
    if (!confirm("¿Seguro que deseas desconectar tu servidor de Plex?")) return;
    try {
      await fetch("/api/plex/auth/disconnect", { method: "POST" });
    } catch {
      // noop
    } finally {
      clearPlexConnectionCache();
      setPlex({ loading: false, connected: false, account: null, server: null, link: null });
    }
  }, []);

  // Netflix connection modal states
  const [showNetflixModal, setShowNetflixModal] = useState(false);
  const [connectStep, setConnectStep] = useState(0);
  const [connectLoading, setConnectLoading] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [connectedEmail, setConnectedEmail] = useState("");
  // Esperando a que el usuario instale la extensión desde la Chrome Web Store.
  const [awaitingInstall, setAwaitingInstall] = useState(false);
  // Emparejamiento de la sincronización de streaming. Dos caminos:
  //  - Dentro de la app de Android: se pasa el token al nativo por el puente.
  //  - En el navegador o la PWA: enlace a The Show Verse Sync (ver
  //    lib/android/syncPairLink). `link` abre la app; `copyLink` es el que se copia.
  const [androidPair, setAndroidPair] = useState({
    loading: false,
    link: "",
    copyLink: "",
    error: "",
  });
  const {
    inApp: inAndroidApp,
    status: androidSyncStatus,
    refresh: refreshAndroidSync,
  } = useSyncStatus();

  // Versión de la extensión del navegador, para poder comprobar tras actualizarla
  // a mano que se está ejecutando la que se acaba de cargar. Cadena vacía cuando
  // no está instalada o cuando es anterior a la 3.0 (no publicaba la versión).
  //
  // Se relee cada vez que se entra en «Conexiones» —y no una sola vez al montar—
  // porque recargar la extensión no recarga la página: si no, seguiría enseñando
  // la versión anterior justo cuando se quiere comprobar la nueva.
  const [extensionVersion, setExtensionVersion] = useState("");
  useEffect(() => {
    if (activeTab !== "connections" || inAndroidApp) return undefined;
    let cancelled = false;
    detectNetflixExtension().then((present) => {
      if (!cancelled) setExtensionVersion(present.version);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, inAndroidApp]);

  const handlePairAndroid = useCallback(async () => {
    setAndroidPair({ loading: true, link: "", copyLink: "", error: "" });
    try {
      const res = await fetch("/api/netflix/pair-mobile", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: readSyncStatus()?.deviceId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.syncToken) {
        throw new Error(json?.error || "No se pudo generar el emparejamiento.");
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";

      // Dentro de la app no hay deep link que valga: el token se guarda en el
      // nativo directamente, sin salir de la pantalla. Si la app le cedió la
      // sincronización a The Show Verse Sync, el token es para Sync.
      if (inAndroidApp) {
        const ok = androidSyncStatus?.delegatedToSyncApp
          ? pairSyncApp(json.syncToken, origin)
          : pairDevice(json.syncToken, origin);
        setAndroidPair({
          loading: false,
          link: "",
          copyLink: "",
          error: ok ? "" : "No se pudo guardar el emparejamiento en la app.",
        });
        refreshAndroidSync();
        return;
      }

      const links = buildSyncPairLinks(json.syncToken, origin);
      setAndroidPair({ loading: false, link: links.open, copyLink: links.copy, error: "" });
      // Abre The Show Verse Sync (mismo dispositivo). Si no está instalada, el
      // enlace no hará nada y el usuario puede copiarlo tras instalarla.
      if (typeof window !== "undefined") window.location.href = links.open;
    } catch (err) {
      setAndroidPair({
        loading: false,
        link: "",
        copyLink: "",
        error: err?.message || "Error al emparejar.",
      });
    }
  }, [inAndroidApp, androidSyncStatus?.delegatedToSyncApp, refreshAndroidSync]);

  const fetchConnections = useCallback(async () => {
    if (!authenticated) return;
    setLoadingConnections(true);
    try {
      const res = await fetch("/api/auth/connections", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(json.connections)) {
        setConnections(json.connections);
      }
    } catch (e) {
      console.error("Error loading connections:", e);
    } finally {
      setLoadingConnections(false);
    }
  }, [authenticated]);

  useEffect(() => {
    if (hydrated && authenticated) {
      fetchConnections();
    }
  }, [hydrated, authenticated, fetchConnections]);

  useEffect(() => {
    const onFocus = () => {
      fetchSpotifyStatus();
      fetchPlexStatus();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchSpotifyStatus, fetchPlexStatus]);

  useEffect(() => {
    if (!hydrated) return;
    fetchSpotifyStatus();
    fetchPlexStatus();
    // Tras volver del OAuth de Spotify/Plex: abre la pestaña Conexiones para que
    // se vea el estado actualizado y limpia el parámetro de la URL.
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      // Vuelta del portal de Stripe (?tab=subscription).
      if (params.get("tab") === "subscription") {
        setActiveTab("subscription");
        params.delete("tab");
        const qs = params.toString();
        window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      }
      if (params.has("spotify") || params.has("plex")) {
        setActiveTab("connections");
        params.delete("spotify");
        params.delete("plex");
        const qs = params.toString();
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${qs ? `?${qs}` : ""}`,
        );
      }
    }
  }, [hydrated, fetchSpotifyStatus, fetchPlexStatus]);

  const requestNetflixExtensionDetails = useCallback(() => {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        document.removeEventListener("response-netflix-details", handleResponse);
        resolve(value);
      };
      const handleResponse = (event) => {
        finish(event.detail || null);
      };

      document.addEventListener("response-netflix-details", handleResponse);
      document.dispatchEvent(new CustomEvent("request-netflix-details"));

      sendNetflixExtensionMessage({ action: "getNetflixDetails" }).then((response) => {
        if (response) finish(response);
      });

      // La detección lee dos páginas de Netflix (cuenta + perfil); damos margen.
      window.setTimeout(() => finish(null), 8000);
    });
  }, []);

  const bindNetflixExtension = useCallback((payload) => {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        document.removeEventListener("response-netflix-bind", handleResponse);
        resolve(value);
      };
      const handleResponse = (event) => {
        finish(event.detail || null);
      };

      document.addEventListener("response-netflix-bind", handleResponse);
      document.dispatchEvent(new CustomEvent("request-netflix-bind", { detail: payload }));

      sendNetflixExtensionMessage({
        action: "storeSyncConfig",
        origin: window.location.origin,
        ...payload,
      }).then((response) => {
        if (response) finish(response);
      });

      window.setTimeout(() => finish(null), 6000);
    });
  }, []);

  const openNetflixExtensionInstall = useCallback(() => {
    if (!NETFLIX_EXTENSION_INSTALL_URL) {
      setConnectError(
        "La URL pública de la extensión no está configurada. Define NEXT_PUBLIC_NETFLIX_EXTENSION_URL o NEXT_PUBLIC_NETFLIX_EXTENSION_ID.",
      );
      return;
    }

    window.open(NETFLIX_EXTENSION_INSTALL_URL, "_blank", "noopener,noreferrer");
  }, []);

  // Realiza la conexión propiamente dicha asumiendo que la extensión ya está
  // instalada: genera el token de sincronización del navegador y lo vincula.
  // La detección de Netflix es OPCIONAL: si hay sesión activa, la usamos para
  // mostrar la cuenta y habilitar el backfill de historial de Netflix; si no, la
  // conexión funciona igualmente para el resto de plataformas (Prime, Max,
  // Disney+, Plex) en tiempo real.
  const proceedNetflixConnect = useCallback(async () => {
    setAwaitingInstall(false);
    setConnectLoading(true);
    setConnectError("");
    setConnectStep(0);

    const timers = [];

    try {
      const [detailsResult] = await Promise.all([
        requestNetflixExtensionDetails(),
        new Promise((resolve) => {
          timers.push(window.setTimeout(resolve, 900));
        }),
      ]);

      let hasNetflix = Boolean(detailsResult && detailsResult.success && detailsResult.email);

      // Si la extensión no respondió en absoluto, confirmamos su presencia con un
      // ping. Si tampoco está → todavía no está instalada; si está, seguimos sin
      // sesión de Netflix.
      if (!detailsResult) {
        const present = await detectNetflixExtension();
        setExtensionVersion(present.version);
        if (!present.installed) {
          timers.forEach(clearTimeout);
          setConnectLoading(false);
          setAwaitingInstall(true);
          return;
        }
        hasNetflix = false;
      }

      const selectedEmail = hasNetflix
        ? detailsResult.email
        : user?.email || `tsv-${user?.id || "user"}@users.theshowverse.local`;
      const selectedProfile = hasNetflix ? detailsResult.profileName || "Principal" : "Streaming";

      setConnectedEmail(selectedEmail);

      setConnectStep(1);
      await new Promise((resolve) => {
        timers.push(window.setTimeout(resolve, 700));
      });

      setConnectStep(2);

      let deviceId;
      try {
        deviceId = localStorage.getItem("tsv.streaming.browserDeviceId");
        if (!deviceId) {
          deviceId = crypto.randomUUID();
          localStorage.setItem("tsv.streaming.browserDeviceId", deviceId);
        }
      } catch {
        deviceId = crypto.randomUUID();
      }
      const res = await fetch("/api/netflix/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: selectedEmail,
          deviceId,
          profileName: selectedProfile,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "No se pudo establecer la conexión.");
      if (!json.syncToken) throw new Error("El servidor no devolvió el token de sincronización.");

      const bindResult = await bindNetflixExtension({
        syncToken: json.syncToken,
        email: selectedEmail,
        profileName: selectedProfile,
      });
      if (!bindResult?.success) {
        throw new Error(bindResult?.error || "No se pudo guardar la vinculación en la extensión.");
      }

      setConnectStep(3);
      await new Promise((resolve) => {
        timers.push(window.setTimeout(resolve, 900));
      });

      window.dispatchEvent(
        new CustomEvent("netflix-connection-changed", { detail: { connected: true } }),
      );

      await fetchConnections();
      setShowNetflixModal(false);
      setConnectLoading(false);
    } catch (err) {
      timers.forEach(clearTimeout);
      setConnectError(err?.message || "No se pudo conectar la cuenta. Inténtalo de nuevo.");
      setConnectLoading(false);
    }
  }, [requestNetflixExtensionDetails, bindNetflixExtension, fetchConnections, user]);

  const handleConnectNetflix = useCallback(async () => {
    setShowNetflixModal(true);
    setConnectError("");
    setConnectStep(0);
    setConnectedEmail("");
    setConnectLoading(true);
    setAwaitingInstall(false);

    const present = await detectNetflixExtension();
    setExtensionVersion(present.version);
    if (!present.installed) {
      // No instalada: abrimos la Chrome Web Store para instalación de un clic y
      // pasamos a estado de espera; un poller continuará en cuanto se instale.
      setConnectLoading(false);
      setAwaitingInstall(true);
      if (NETFLIX_EXTENSION_INSTALL_URL) {
        window.open(NETFLIX_EXTENSION_INSTALL_URL, "_blank", "noopener,noreferrer");
      }
      return;
    }

    await proceedNetflixConnect();
  }, [proceedNetflixConnect]);

  // Mientras esperamos la instalación, sondeamos la presencia de la extensión y
  // continuamos automáticamente en cuanto el usuario la añade desde la Store.
  useEffect(() => {
    if (!showNetflixModal || !awaitingInstall) return undefined;

    let cancelled = false;
    const intervalId = window.setInterval(async () => {
      const present = await detectNetflixExtension();
      if (present.installed && !cancelled) {
        setExtensionVersion(present.version);
        window.clearInterval(intervalId);
        setAwaitingInstall(false);
        proceedNetflixConnect();
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [showNetflixModal, awaitingInstall, proceedNetflixConnect]);


  const handleDisconnectNetflix = async () => {
    if (!confirm("¿Quieres desvincular la sincronización de streaming de todos tus dispositivos?")) return;
    setSaving(true);
    try {
      const res = await fetch("/api/netflix/disconnect", { method: "POST" });
      if (res.ok) {
        document.dispatchEvent(new CustomEvent("request-netflix-unbind"));
        void sendNetflixExtensionMessage({ action: "clearSyncConfig" });
        window.dispatchEvent(
          new CustomEvent("netflix-connection-changed", { detail: { connected: false } })
        );
        await fetchConnections();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  };

  // Hook up dynamic saving feedback
  //
  // La PRIMERA carga de preferencias no es un guardado. Antes daba igual porque
  // quedaba tapada por el spinner de pantalla completa; ahora el contenido se ve
  // desde el principio y, sin este corte, al entrar en Configuración aparecería
  // "Guardando → Guardado" sin que el usuario haya tocado nada.
  // `preferencesReady` solo es falso durante esa carga inicial.
  useEffect(() => {
    if (!preferencesReady) return;
    if (loadingPreferences) {
      setSaving(true);
      setSaved(false);
    } else if (saving) {
      setSaving(false);
      setSaved(true);
      const timer = setTimeout(() => setSaved(false), 1800);
      return () => clearTimeout(timer);
    }
  }, [loadingPreferences, preferencesReady]);

  // SIN ESTADO DE CARGA. Dos cambios respecto a la versión con spinner:
  //
  //  - Ya NO se espera a `preferencesReady`. `preferences` toma la instantánea
  //    de localStorage en el mismo efecto de arranque que activa `hydrated`
  //    (AuthContext), así que los ajustes se pintan con el último
  //    valor conocido y se revalidan en segundo plano: el mismo
  //    stale-while-revalidate que ya usa el resto de la app. De paso desaparece
  //    el bloqueo real que tenía esta pantalla: si la sesión entraba en el bucle
  //    de reintentos de AuthContext, la espera podía llegar al minuto.
  //  - Mientras no hay hidratación se deja solo el fondo, sin indicador. Ese
  //    primer render TIENE que coincidir con el HTML del servidor, pero
  //    `hydrated` se activa en un `useLayoutEffect` (antes del paint), así que
  //    con sesión cacheada esta rama no llega a verse.
  if (!hydrated) {
    return (
      <main className="relative min-h-screen bg-black text-zinc-100" aria-busy="true">
        <SettingsBackground />
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="min-h-screen bg-black text-zinc-100 flex items-center justify-center px-4 relative">
        <SettingsBackground />
        <div className="relative z-10 w-full max-w-md">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className={`${GLASS_PANEL} rounded-[2.5rem] p-8 text-center border border-white/10`}
          >
            <Settings className="mx-auto mb-5 h-12 w-12 text-emerald-400 animate-[spin_6s_linear_infinite]" />
            <h1 className="text-2xl font-black tracking-tight text-white">{t("settings_title", "Configuración")}</h1>
            <p className="mt-3 text-zinc-400 text-sm leading-relaxed">
              Inicia sesión para gestionar tus importaciones y preferencias personales de The Show Verse.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent("/profile/settings")}`}
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 text-sm font-bold text-white transition hover:opacity-90 active:scale-[0.98] shadow-lg shadow-indigo-500/10"
            >
              {t("nav_login", "Iniciar sesión")}
            </Link>
          </motion.div>
        </div>
      </main>
    );
  }

  const tabs = [
    { id: "user", label: t("settings_user", "Usuario"), icon: User },
    { id: "favorites", label: t("settings_favorites", "Favoritos"), icon: Heart },
    { id: "preferences", label: t("settings_personal", "Preferencias"), icon: Settings },
    { id: "imports", label: t("settings_imports", "Datos"), icon: DownloadCloud },
    { id: "connections", label: t("settings_connections", "Conexiones"), icon: Link2 },
    { id: "subscription", label: t("settings_subscription", "Suscripción"), icon: Sparkles },
  ];

  // Deslizar en móvil pasa a la sección contigua, como en el Perfil. El gesto
  // cede a lo que ya tiene uno horizontal propio: la barra de secciones y otras
  // filas con scroll lateral, los controles deslizantes y los modales (capas
  // fijas montadas dentro de la página).
  const handleSettingsTouchStart = (event) => {
    settingsSwipe.current = null;
    if (window.matchMedia("(min-width: 640px)").matches || event.touches.length !== 1) return;
    const root = event.currentTarget;
    for (let node = event.target; node instanceof Element && node !== root; node = node.parentElement) {
      if (node.matches("input[type='range']")) return;
      const style = getComputedStyle(node);
      if (style.position === "fixed") return;
      if (/(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth) return;
    }
    settingsSwipe.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };

  const handleSettingsTouchEnd = (event) => {
    const gesture = settingsSwipe.current;
    settingsSwipe.current = null;
    if (!gesture || event.changedTouches.length !== 1) return;

    const deltaX = event.changedTouches[0].clientX - gesture.x;
    const deltaY = event.changedTouches[0].clientY - gesture.y;
    if (Math.abs(deltaX) < 64 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;

    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    const nextIndex = Math.min(tabs.length - 1, Math.max(0, currentIndex + (deltaX < 0 ? 1 : -1)));
    if (nextIndex !== currentIndex) setActiveTab(tabs[nextIndex].id);
  };

  const netflixAccountInfo = connections.find((c) => c.provider === "netflix");
  // Solo la vinculación de la extensión del navegador (las filas de la app
  // Android no la sustituyen). Backend antiguo sin el campo: `connected`.
  const isNetflixConnected = netflixAccountInfo?.browserLinked ?? !!netflixAccountInfo?.connected;

  return (
    // Fuera de escritorio el hueco del navbar inferior ya lo reserva el layout
    // (pb 5rem + safe area, con min-h 100svh): sin otro alto mínimo ni relleno
    // aquí, el tope del scroll deja el final de la sección justo encima del
    // navbar, y si la sección cabe entera la página no se desplaza.
    <main
      className="bg-black text-zinc-100 selection:bg-emerald-500/30 relative overflow-hidden font-sans desktop:min-h-screen desktop:pb-24"
      onTouchStartCapture={handleSettingsTouchStart}
      onTouchEndCapture={handleSettingsTouchEnd}
      onTouchCancelCapture={() => { settingsSwipe.current = null; }}
    >
      <SettingsBackground />

      <div className="relative z-10 mx-auto max-w-6xl px-4 pt-4 pb-1 sm:pt-8 lg:pt-12 desktop:pb-12">
        {/* Misma distancia navbar → título que Favoritos, Pendientes y demás
            páginas de usuario: mismo relleno superior y fila de «Tu cuenta» de
            16 px de alto. */}
        <header className="mb-6 sm:mb-8">
          <SectionEyebrow accent="emerald" className="mb-2 h-4">
            {t("settings_account", "Tu cuenta")}
          </SectionEyebrow>

          <div className="flex items-center justify-between gap-4">
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl truncate">
              {t("settings_title", "Configuración")}
              <span className="text-emerald-500">.</span>
            </h1>

            <div className="flex shrink-0 items-center gap-2 text-xs font-bold text-zinc-400 bg-white/5 rounded-full py-1.5 px-3.5 sm:px-4 h-9 shadow-inner ml-auto">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                  <span>{t("settings_saving", "Guardando")}</span>
                </>
              ) : saved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{t("settings_saved", "Guardado")}</span>
                </>
              ) : (
                <span className="text-emerald-400/80">● {t("settings_saved", "Sincronizado")}</span>
              )}
            </div>
          </div>
        </header>

        {/* Profile Info Summary Card */}
        <div className="mb-5 sm:mb-6 rounded-3xl bg-gradient-to-r from-emerald-950/20 to-indigo-950/20 border border-white/[0.06] p-4 sm:p-6 flex flex-row items-center justify-between gap-4 backdrop-blur-xl relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/[0.04] to-indigo-500/[0.04] pointer-events-none" />
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
            <div className="h-12 w-12 sm:h-14 sm:w-14 overflow-hidden rounded-2xl bg-white/5 flex items-center justify-center shrink-0 shadow-lg text-emerald-400">
              <Avatar
                src={user?.avatarUrl}
                name={user?.displayName || user?.username}
                alt=""
                className="h-full w-full rounded-2xl object-cover"
                fallbackClassName="text-xl sm:text-2xl font-black text-emerald-300"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-black text-white leading-tight truncate">
                {user?.displayName || user?.username || "Usuario"}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5 truncate">
                {user?.email}
              </p>
            </div>
          </div>
          <div className="shrink-0 flex items-center ml-auto">
            <button
              type="button"
              onClick={() => setActiveTab("subscription")}
              className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1 rounded-full shadow-sm whitespace-nowrap transition"
            >
              {billingEnabled ? `Plan ${planName(effectivePlan)}` : "Planes"}
            </button>
          </div>
        </div>

        {/* Primary Settings Workspace */}
        <div>
          <SettingsTabs tabs={tabs} activeTab={activeTab} onSelect={setActiveTab} />

          {/* Main Settings Display */}
          <div className="mt-6 min-w-0">
            <AnimatePresence mode="wait">
              {activeTab === "user" && (
                <motion.div
                  key="user"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  {error && (
                    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-xs sm:text-sm text-red-200" role="alert">
                      {error}
                    </div>
                  )}

                  <div className="space-y-4">
                    <SettingActionRow
                      icon={AtSign}
                      title={t("settings_profile_names", "Nombres del perfil")}
                      description={
                        user?.username
                          ? `${user?.displayName || user.username} · @${user.username}`
                          : "Configura tu nombre visible y tu identificador único"
                      }
                      buttonLabel="Cambiar"
                      disabled={profileSaving}
                      onClick={() => setShowProfileNamesModal(true)}
                    />

                    <SettingActionRow
                      icon={ImageIcon}
                      avatarSrc={user?.avatarUrl}
                      avatarName={user?.displayName || user?.username || "Usuario"}
                      title={t("settings_avatar", "Foto de perfil")}
                      description={user?.avatarUrl ? "Imagen de perfil personalizada activa" : "Personaliza tu imagen con un archivo local o URL"}
                      buttonLabel="Cambiar"
                      disabled={profileSaving}
                      onClick={() => setShowAvatarModal(true)}
                    />

                    <SettingActionRow
                      icon={Shield}
                      title="Correo y contraseña"
                      // En móvil la fila es estrecha: texto corto para que
                      // no se corte con "…".
                      description={
                        user?.emailVerified ? (
                          <>
                            <span className="sm:hidden">Correo verificado</span>
                            <span className="hidden sm:inline">Correo verificado y opciones de acceso seguras</span>
                          </>
                        ) : (
                          <>
                            <span className="sm:hidden">Verifica tu correo</span>
                            <span className="hidden sm:inline">Verifica tu correo y administra la contraseña de acceso</span>
                          </>
                        )
                      }
                      buttonLabel="Gestionar"
                      onClick={() => setShowAccountSecurityModal(true)}
                    />
                    <OfflineStorageStatus panelClassName={GLASS_PANEL} />
                  </div>
                </motion.div>
              )}

              {activeTab === "favorites" && (
                <motion.div
                  key="favorites"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  <ProfileFavoritesEditor panelClassName={GLASS_PANEL} />
                </motion.div>
              )}

              {activeTab === "preferences" && (
                <motion.div
                  key="preferences"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  <div className="flex flex-col gap-4">
                    <SegmentedField
                      label={t("settings_def_view", "Vista por defecto")}
                      value={preferences.defaultView}
                      disabled={saving}
                      options={[
                        { value: "grid", label: t("view_grid", "Grid") },
                        { value: "list", label: t("view_list", "Lista") },
                        { value: "compact", label: t("view_compact", "Compacta") },
                      ]}
                      onChange={(defaultView) => updatePreference({ defaultView })}
                    />
                    <SegmentedField
                      label={t(
                        "settings_mobile_cards_per_row",
                        "Tarjetas por fila (móvil)",
                      )}
                      value={preferences.uiSettings.mobileCardsPerRow ?? 3}
                      disabled={saving}
                      options={[
                        { value: 3, label: "3" },
                        { value: 4, label: "4" },
                      ]}
                      onChange={(mobileCardsPerRow) =>
                        updatePreference({
                          uiSettings: {
                            ...preferences.uiSettings,
                            mobileCardsPerRow,
                          },
                        })
                      }
                    />
                    {/* «Puntuaciones en el móvil»: qué notas enseña el marcador
                        de la ficha en el móvil y el del modal en vista teléfono,
                        por separado en películas y series
                        (lib/ui/phoneScoreboardScores.js). Se editan en
                        PhoneScoresEditor, sobre una ficha de ejemplo. */}
                    <SettingActionRow
                      icon={Gauge}
                      title={t("settings_phone_scores", "Puntuaciones en el móvil")}
                      description={t(
                        "settings_phone_scores_summary",
                        "Elige y ordena hasta {max} puntuaciones del marcador en películas y en series.",
                      ).replaceAll("{max}", String(PHONE_SCORES_MAX))}
                      buttonLabel={t("settings_customize", "Personalizar")}
                      disabled={saving}
                      onClick={() => setShowPhoneScoresEditor(true)}
                      wrapDescription
                    />
                    <SettingActionRow
                      icon={SlidersHorizontal}
                      title={t("settings_mobile_nav_title", "Barra inferior móvil")}
                      description={t("settings_mobile_nav_summary", "Elige y ordena los 6 accesos visibles en la navegación móvil.")}
                      buttonLabel={t("settings_customize", "Personalizar")}
                      disabled={saving}
                      onClick={() => setShowMobileBottomNavEditor(true)}
                      wrapDescription
                    />
                    {/* Solo en la app de Android: se guarda en el dispositivo
                        (no en la cuenta) y se aplica al momento. */}
                    {statusBarMode.available && (
                      <ToggleRow
                        icon={Smartphone}
                        title={t("settings_android_statusbar", "Mostrar la barra de notificaciones")}
                        description={t(
                          "settings_android_statusbar_desc",
                          "La hora y los iconos quedan sobre el fondo de cada página, y las portadas empiezan justo debajo. Desactivada, la barra se oculta y la barra superior ocupa esa zona.",
                        )}
                        checked={statusBarMode.visible}
                        onChange={(value) => statusBarMode.setVisible(value)}
                      />
                    )}
                  </div>
                  {/* Al abrir un título (escritorio). En el móvil se abre
                      siempre la ficha completa. */}
                  <DetailOpenSettings
                    uiSettings={preferences.uiSettings}
                    disabled={saving}
                    panelClassName={GLASS_PANEL}
                    t={t}
                    onChange={(uiSettings) => updatePreference({ uiSettings })}
                  />
                  <div className="space-y-4">
                    <ToggleRow
                      icon={Eye}
                      title={t("settings_adult", "Contenido adulto")}
                      description={t("settings_adult_desc", "Permite incluir contenido adulto en futuras búsquedas y recomendaciones compatibles.")}
                      checked={preferences.adultContent}
                      disabled={saving}
                      onChange={(adultContent) => updatePreference({ adultContent })}
                    />
                    <ToggleRow
                      icon={RotateCcw}
                      title={t("settings_refresh", "Autorefresco del perfil")}
                      description={t("settings_refresh_desc", "Actualiza estadísticas cuando vuelves desde una importación o cambio importante.")}
                      checked={Boolean(preferences.uiSettings.profileAutoRefresh)}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          uiSettings: { ...preferences.uiSettings, profileAutoRefresh: value },
                        })
                      }
                    />
                    <ToggleRow
                      icon={LayoutGrid}
                      title={t("settings_compact", "Tarjetas compactas")}
                      description={t("settings_compact_desc", "Preferencia preparada para vistas de perfil y biblioteca con más densidad visual.")}
                      checked={Boolean(preferences.uiSettings.compactProfileCards)}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          uiSettings: { ...preferences.uiSettings, compactProfileCards: value },
                        })
                      }
                    />
                    <ToggleRow
                      icon={Music2}
                      title={t("settings_soundtrack_autoplay", "Reproducción automática del soundtrack")}
                      description={t("settings_soundtrack_autoplay_desc", "La banda sonora suena al abrir la ficha de una película o serie. Desactivada, solo suena al abrir el reproductor del soundtrack.")}
                      checked={isSoundtrackAutoplayOn(preferences)}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          uiSettings: withSoundtrackAutoplay(preferences.uiSettings, value),
                        })
                      }
                    />
                    {/* Valoraciones del reproductor del soundtrack (👍 / 👎 /
                        ocultar, por título). Un soundtrack oculto quita también
                        su botón de la ficha, así que esta es la forma de
                        recuperarlo. Solo aparece si hay alguna. */}
                    {Object.keys(preferences.uiSettings.soundtrackFeedback || {}).length > 0 && (
                      <SettingActionRow
                        icon={RotateCcw}
                        title={t("settings_soundtrack_feedback", "Soundtracks valorados")}
                        description={t(
                          "settings_soundtrack_feedback_desc",
                          "{count} títulos con el soundtrack confirmado, descartado u oculto. Restablecer vuelve a mostrarlos y a buscar desde el principio.",
                        ).replace("{count}", String(Object.keys(preferences.uiSettings.soundtrackFeedback || {}).length))}
                        buttonLabel={t("settings_reset", "Restablecer")}
                        disabled={saving}
                        onClick={() =>
                          updatePreference({
                            uiSettings: { ...preferences.uiSettings, soundtrackFeedback: {} },
                          })
                        }
                      />
                    )}
                    {/* Página Hoy · Comunidad: la actividad de cada cuenta sale ahí
                        salvo que la quite. Se guarda como exclusión para que las
                        cuentas sin la clave sigan incluidas. */}
                    <ToggleRow
                      icon={Globe2}
                      title={t("settings_today_community", "Mostrar mi actividad en Hoy · Comunidad")}
                      description={t("settings_today_community_desc", "Lo que ves, puntúas y reseñas aparece en la pestaña Comunidad de la página Hoy. Quien te sigue lo sigue viendo en Siguiendo.")}
                      checked={preferences.uiSettings.hideFromCommunityToday !== true}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          uiSettings: { ...preferences.uiSettings, hideFromCommunityToday: !value },
                        })
                      }
                    />
                    <ToggleRow
                      icon={Shield}
                      title={t("settings_sync_trakt", "Sincronizar acciones con Trakt")}
                      description={t("settings_sync_trakt_desc", "Mantiene Trakt como integración opcional para acciones nuevas cuando esté conectado.")}
                      checked={Boolean(preferences.uiSettings.syncTraktActions)}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          uiSettings: { ...preferences.uiSettings, syncTraktActions: value },
                        })
                      }
                    />
                    <ToggleRow
                      icon={Bell}
                      title={t("settings_weekly", "Resumen semanal")}
                      description={t("settings_weekly_desc", "Preferencia de notificaciones para futuros correos o paneles semanales.")}
                      checked={Boolean(preferences.notificationSettings.weeklySummary)}
                      disabled={saving}
                      onChange={(value) =>
                        updatePreference({
                          notificationSettings: {
                            ...preferences.notificationSettings,
                            weeklySummary: value,
                          },
                        })
                      }
                    />
                  </div>
                </motion.div>
              )}

              {activeTab === "imports" && (
                <motion.div
                  key="imports"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="grid gap-6 grid-cols-1"
                >
                  <DataExportPanel className={GLASS_PANEL} />
                  <ImportPanel
                    title={t("settings_import_trakt", "Importar desde Trakt")}
                    description={t("settings_import_trakt_desc", "Trae tu historial de visionado y tus puntuaciones a The Show Verse.")}
                    color="emerald"
                    connectHref={`/api/trakt/auth/start?next=${encodeURIComponent("/profile/settings")}`}
                    connectLabel={t("settings_connect", "Conectar Trakt")}
                    startUrl="/api/trakt/import/start"
                    statusUrl="/api/trakt/import/status"
                    startBody={{ mode: "history_ratings" }}
                    buttonLabel={t("settings_import_now", "Importar ahora")}
                    stepsConfig={[
                      { key: "history", label: t("nav_history", "Historial") },
                      { key: "ratings", label: "Ratings" },
                    ]}
                    logoSrc="/logo-Trakt.png"
                  />
                  <ImportPanel
                    title={t("settings_import_tmdb", "Importar desde TMDb")}
                    description={t("settings_import_tmdb_desc", "Trae tus favoritos, pendientes y puntuaciones antiguas a The Show Verse.")}
                    color="sky"
                    connectHref={`/api/tmdb/auth/start?next=${encodeURIComponent("/profile/settings")}`}
                    connectLabel={t("settings_connect", "Conectar TMDb")}
                    startUrl="/api/tmdb/import/start"
                    statusUrl="/api/tmdb/import/status"
                    buttonLabel={t("settings_import_now", "Importar TMDb")}
                    stepsConfig={[
                      { key: "favorites", label: t("nav_favorites", "Favoritos") },
                      { key: "watchlist", label: t("nav_watchlist", "Pendientes") },
                      { key: "ratings", label: "Ratings" },
                    ]}
                    logoSrc="/logo-TMDb.png"
                  />
                  <LetterboxdImportPanel className={GLASS_PANEL} />
                  <ImdbImportPanel className={GLASS_PANEL} />
                </motion.div>
              )}

              {activeTab === "subscription" && (
                <motion.div
                  key="subscription"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  <SubscriptionPanel panelClassName={GLASS_PANEL} />
                </motion.div>
              )}

              {activeTab === "connections" && (
                <motion.div
                  key="connections"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  {/* Streaming sync Connection (principal) */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-col gap-5`}>
                    <div className="flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="shrink-0 h-12 w-12 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-all duration-300">
                          <Layers className="h-8 w-8" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-extrabold text-white tracking-wide">Plataformas de streaming</h3>
                            {isNetflixConnected ? (
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                Sincronizado
                              </span>
                            ) : (
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
                                Automático
                              </span>
                            )}
                            {extensionVersion && (
                              <span
                                className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-300 font-mono tracking-normal"
                                title="Versión de la extensión instalada en este navegador"
                              >
                                Extensión {extensionVersion}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 hidden sm:block text-xs sm:text-sm text-zinc-400 leading-relaxed">
                            {isNetflixConnected
                              ? `Vinculado como ${netflixAccountInfo.email}. Sincroniza la reproducción de servicios compatibles y recupera los envíos pendientes al volver la conexión.`
                              : "Vincula la extensión para sincronizar lo que reproduces en servicios compatibles de este navegador. No necesitas tener Netflix."}
                          </p>
                        </div>
                      </div>
                      {isNetflixConnected ? (
                        <button data-online-only="true"
                          type="button"
                          onClick={handleDisconnectNetflix}
                          aria-label="Desconectar"
                          title="Desconectar"
                          className="min-h-10 px-3 sm:px-5 rounded-xl bg-red-500/5 hover:bg-red-500/10 text-xs sm:text-sm font-bold text-red-400 transition flex items-center justify-center self-start sm:self-auto shrink-0"
                        >
                          <Unlink className="h-4 w-4 sm:hidden" aria-hidden="true" />
                          <span className="hidden sm:inline">Desconectar</span>
                        </button>
                      ) : (
                        <button data-online-only="true"
                          type="button"
                          onClick={handleConnectNetflix}
                          aria-label="Conectar"
                          title="Conectar"
                          className="min-h-10 px-3 sm:px-5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-xs sm:text-sm font-bold text-emerald-300 transition flex items-center justify-center self-start sm:self-auto shrink-0"
                        >
                          <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                          <span className="hidden sm:inline">Conectar</span>
                        </button>
                      )}
                    </div>

                    <PlatformBadges
                      activeId={isNetflixConnected ? netflixAccountInfo?.metadata?.lastPlatform || null : null}
                      className="pl-16"
                    />

                    {/* Corrección de detecciones de la EXTENSIÓN: para las que ya
                        no tienen notificación a la vista. Las del móvil tienen
                        su registro en la app (The Show Verse Sync). */}
                    <Link
                      href="/detections"
                      className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3 transition hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                    >
                      <Radar className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-white">Detecciones del navegador</span>
                        <span className="block text-xs leading-relaxed text-zinc-400">
                          Revisa los títulos que detectó la extensión y corrige los que no eran correctos.
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                    </Link>
                  </div>

                  {/* App companion de Android: Tarjeta independiente */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-col gap-4`}>
                    <div className="flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
                          <TSVSyncAndroidIcon className="h-8 w-8 sm:h-9 sm:w-9" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-extrabold text-white tracking-wide">
                              The Show Verse Sync
                            </h3>
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400">
                              Android App
                            </span>
                            {/* Versión de la app: solo se puede saber desde dentro
                                de ella (la pregunta el puente nativo). En el
                                navegador no hay forma de conocer el APK instalado,
                                así que ahí no se enseña nada en vez de inventarlo. */}
                            {inAndroidApp && androidSyncStatus?.version && (
                              <span
                                className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-300 font-mono tracking-normal"
                                title="Versión de la app instalada en este dispositivo"
                              >
                                v{androidSyncStatus.version}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                            {inAndroidApp
                              ? "Sincroniza automáticamente lo que ves en las apps oficiales de streaming de este dispositivo. Ya viene incluido en la app: solo hay que vincularlo y conceder los permisos."
                              : "Sincroniza automáticamente lo que ves en las apps oficiales de streaming del móvil, y en ella revisas y corriges lo que detecta. Instala The Show Verse Sync y pulsa Vincular."}
                          </p>
                        </div>
                      </div>
                      {/* Dentro de la app el botón vive en el panel nativo de
                          abajo, junto al resto del estado. */}
                      {!inAndroidApp && (
                        <button
                          type="button"
                          onClick={handlePairAndroid}
                          disabled={androidPair.loading}
                          aria-label="Vincular app Android"
                          title="Vincular app Android"
                          className="min-h-10 px-3 sm:px-5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-xs sm:text-sm font-bold text-emerald-300 transition flex items-center justify-center shrink-0 disabled:opacity-60 self-start sm:self-auto"
                        >
                          {androidPair.loading ? (
                            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                          ) : (
                            <>
                              <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                              <span className="hidden sm:inline">Vincular app Android</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {inAndroidApp && (
                      <AndroidSyncPanel
                        status={androidSyncStatus}
                        onRefresh={refreshAndroidSync}
                        onPair={handlePairAndroid}
                        pairing={androidPair.loading}
                        error={androidPair.error}
                      />
                    )}

                    {!inAndroidApp && androidPair.error && (
                      <p className="text-xs text-red-400 bg-red-500/5 border border-red-500/20 p-2.5 rounded-xl">
                        {androidPair.error}
                      </p>
                    )}

                    {!inAndroidApp && androidPair.link && (
                      <div className="space-y-2 pt-2 border-t border-white/5">
                        <p className="text-xs text-emerald-300 font-semibold">
                          Emparejamiento generado. Si la app no se abrió sola, usa el enlace:
                        </p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <a
                            href={androidPair.link}
                            className="min-h-9 px-3.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-bold text-emerald-200 transition flex items-center"
                          >
                            Abrir app
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              if (navigator?.clipboard) {
                                navigator.clipboard.writeText(androidPair.copyLink || androidPair.link);
                              }
                            }}
                            className="min-h-9 px-3.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-zinc-300 transition"
                          >
                            Copiar enlace
                          </button>
                        </div>
                        <p className="text-[10px] text-zinc-500 leading-relaxed">
                          El enlace contiene un token de sincronización propio del móvil; no afecta a la extensión del navegador.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Plex Connection */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5`}>
                    <div className="flex items-start gap-4">
                      <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
                        <img src="/logo-Plex.png" alt="Plex" className="h-8 w-8 object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-extrabold text-white tracking-wide">Plex</h3>
                          {plex.connected && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              Conectado
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {plex.connected
                            ? `Conectado${plex.account?.username ? ` como ${plex.account.username}` : ""}${plex.server?.name ? "" : " · No se detectó ningún servidor"}.`
                            : plexLocked
                              ? "La sincronización con tu servidor Plex está incluida en Pro."
                              : "Conecta tu cuenta de Plex (inicio de sesión en plex.tv) y detectaremos tu servidor local automáticamente, sin tokens ni configuración manual."}
                        </p>
                        {plex.connected && plex.server && (
                          <p className="mt-1.5 text-xs sm:text-sm font-bold leading-relaxed">
                            {plex.link === undefined ? (
                              <span className="text-zinc-500">Comprobando acceso al servidor…</span>
                            ) : plex.link?.kind === "local" ? (
                              <span className="text-emerald-400">● Servidor local: {plex.server.name}</span>
                            ) : plex.link?.kind === "relay" ? (
                              <span className="text-amber-400">● Accesible vía relay de Plex (no estás en la red local)</span>
                            ) : plex.link?.kind === "remote" ? (
                              <span className="text-emerald-400">● Servidor accesible (conexión remota)</span>
                            ) : (
                              <span className="text-zinc-500">
                                ○ No accesible desde este dispositivo. Conéctate a la misma red que tu servidor para acceso local.
                              </span>
                            )}
                          </p>
                        )}
                        {plexSync.result && (
                          <p className={`mt-2 text-xs sm:text-sm leading-relaxed ${plexSync.result.error ? "text-red-400" : "text-emerald-400"}`}>
                            {plexSync.result.message}
                          </p>
                        )}
                      </div>
                    </div>
                    {plex.connected ? (
                      <div className="flex flex-col gap-2 self-start sm:self-auto shrink-0">
                        {plexLocked ? (
                          <Link
                            href="/planes"
                            aria-label="Plex es una función Pro: ver planes"
                            className="min-h-10 px-3 sm:px-5 rounded-xl bg-emerald-400/10 hover:bg-emerald-400/20 text-xs sm:text-sm font-bold text-emerald-300 transition flex items-center justify-center gap-2 self-start sm:self-auto shrink-0"
                          >
                            <Sparkles className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Pro</span>
                          </Link>
                        ) : (
                        <button data-online-only="true"
                          type="button"
                          onClick={handleSyncPlex}
                          disabled={plexSync.running}
                          aria-label="Sincronizar historial"
                          title="Sincronizar historial de Plex"
                          className="min-h-10 px-3 sm:px-5 rounded-xl bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-white transition flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {plexSync.running ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span className="hidden sm:inline">{plexSync.running ? "Sincronizando…" : "Sincronizar"}</span>
                        </button>
                        )}
                        <button data-online-only="true"
                          type="button"
                          onClick={handleDisconnectPlex}
                          aria-label="Desconectar"
                          title="Desconectar"
                          className="min-h-10 px-3 sm:px-5 rounded-xl bg-red-500/5 hover:bg-red-500/10 text-xs sm:text-sm font-bold text-red-400 transition flex items-center justify-center"
                        >
                          <Unlink className="h-4 w-4 sm:hidden" aria-hidden="true" />
                          <span className="hidden sm:inline">Desconectar</span>
                        </button>
                      </div>
                    ) : plexLocked ? (
                      <Link
                        href="/planes"
                        aria-label="Plex es una función Pro: ver planes"
                        className="min-h-10 px-3 sm:px-5 rounded-xl bg-emerald-400/10 hover:bg-emerald-400/20 text-xs sm:text-sm font-bold text-emerald-300 transition flex items-center justify-center gap-2 self-start sm:self-auto shrink-0"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Pro</span>
                      </Link>
                    ) : (
                      <button data-online-only="true"
                        type="button"
                        onClick={handleConnectPlex}
                        disabled={plexConnecting}
                        aria-label="Conectar"
                        title="Conectar"
                        className="min-h-10 px-3 sm:px-5 rounded-xl bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-white transition flex items-center justify-center self-start sm:self-auto shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {plexConnecting ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <>
                            <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                            <span className="hidden sm:inline">Conectar</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Spotify Connection */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5`}>
                    <div className="flex items-start gap-4">
                      <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
                        <img src="/spotify.png" alt="Spotify" className="h-8 w-8 object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-extrabold text-white tracking-wide">Spotify</h3>
                          {spotify.connected && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              Conectado
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {spotify.connected
                            ? `Vinculado${spotify.profile?.displayName ? ` como ${spotify.profile.displayName}` : ""}. Las bandas sonoras usan tu propia cuenta de Spotify.`
                            : "Vincula tu cuenta de Spotify para acceder a las bandas sonoras originales de tus películas y series directamente desde sus fichas, usando tu propia cuenta."}
                        </p>
                      </div>
                    </div>
                    {spotify.connected ? (
                      <button data-online-only="true"
                        type="button"
                        onClick={handleDisconnectSpotify}
                        aria-label="Desconectar"
                        title="Desconectar"
                        className="min-h-10 px-3 sm:px-5 rounded-xl bg-red-500/5 hover:bg-red-500/10 text-xs sm:text-sm font-bold text-red-400 transition flex items-center justify-center self-start sm:self-auto shrink-0"
                      >
                        <Unlink className="h-4 w-4 sm:hidden" aria-hidden="true" />
                        <span className="hidden sm:inline">Desconectar</span>
                      </button>
                    ) : (
                      <a
                        href="/api/spotify/login?next=/profile/settings"
                        aria-label="Conectar"
                        title="Conectar"
                        className="min-h-10 px-3 sm:px-5 rounded-xl bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-white transition flex items-center justify-center self-start sm:self-auto shrink-0"
                      >
                        <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                        <span className="hidden sm:inline">Conectar</span>
                      </a>
                    )}
                  </div>

                  {/* Trakt Connection */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5`}>
                    <div className="flex items-start gap-4">
                      <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
                        <img src="/logo-Trakt.png" alt="Trakt" className="h-8 w-8 object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-extrabold text-white tracking-wide">Trakt.tv</h3>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          Vincula tu cuenta de Trakt para registrar automáticamente tu historial de visionado, listas y calificaciones en tiempo real.
                        </p>
                      </div>
                    </div>
                    <Link
                      href={`/api/trakt/auth/start?next=${encodeURIComponent("/profile/settings")}`}
                      aria-label="Conectar"
                      title="Conectar"
                      className="min-h-10 px-3 sm:px-5 rounded-xl bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-white transition flex items-center justify-center self-start sm:self-auto shrink-0"
                    >
                      <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                      <span className="hidden sm:inline">Conectar</span>
                    </Link>
                  </div>

                  {/* Letterboxd Connection */}
                  <LetterboxdConnectionCard className={GLASS_PANEL} onOpenImport={() => setActiveTab("imports")} />

                  {/* Filmaffinity Connection */}
                  <div className={`${GLASS_PANEL} rounded-3xl p-5 sm:p-6 flex flex-row items-start justify-between gap-4 sm:items-center sm:gap-5`}>
                    <div className="flex items-start gap-4">
                      <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
                        <img src="/logoFilmaffinity.png" alt="Filmaffinity" className="h-8 w-8 object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-extrabold text-white tracking-wide">Filmaffinity</h3>
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
                            Próximamente
                          </span>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          Sincroniza tus calificaciones e historial de visionado desde Filmaffinity importando tus listas directamente.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled
                      aria-label="Conectar"
                      title="Conectar"
                      className="min-h-10 px-3 sm:px-5 rounded-xl bg-white/5 text-xs sm:text-sm font-bold text-zinc-400 cursor-not-allowed opacity-60 self-start sm:self-auto shrink-0 flex items-center justify-center"
                    >
                      <Link2 className="h-4 w-4 sm:hidden" aria-hidden="true" />
                      <span className="hidden sm:inline">Conectar</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Modal de Conexión a Netflix */}
      <AnimatePresence>
        {showNetflixModal && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !connectLoading && setShowNetflixModal(false)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />

            {/* Modal Content */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative overflow-hidden border border-red-500/20 bg-zinc-950/95 text-white max-w-md w-full rounded-[2rem] p-6 sm:p-8 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] z-10"
            >
              {/* Decorative side bar */}
              <div className="absolute top-0 left-0 w-full h-1 bg-[#E50914]" />

              {awaitingInstall ? (
                <div className="py-6 flex flex-col items-center text-center font-sans">
                  <div className="rounded-2xl h-12 w-12 flex items-center justify-center bg-red-500/10 text-red-400 mb-5">
                    <Chrome className="h-6 w-6" />
                  </div>
                  <h3 className="text-lg font-black text-white leading-tight">
                    Instala la extensión oficial
                  </h3>
                  <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                    {NETFLIX_EXTENSION_INSTALL_URL
                      ? "Te hemos abierto la Chrome Web Store en una pestaña nueva. Pulsa «Añadir a Chrome» y, en cuanto se instale, continuaremos la conexión automáticamente — no tienes que hacer nada más aquí."
                      : "La extensión oficial todavía no está publicada en la Chrome Web Store. Configura NEXT_PUBLIC_NETFLIX_EXTENSION_ID (o NEXT_PUBLIC_NETFLIX_EXTENSION_URL) para habilitar la instalación de un clic."}
                  </p>
                  <div className="mt-5 inline-flex items-center gap-2 text-xs font-bold text-zinc-300">
                    <Loader2 className="h-4 w-4 animate-spin text-red-500" />
                    Esperando la instalación…
                  </div>
                  <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => setShowNetflixModal(false)}
                      className="flex-1 min-h-11 items-center justify-center rounded-xl bg-white/5 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10"
                    >
                      Cancelar
                    </button>
                    {NETFLIX_EXTENSION_INSTALL_URL && (
                      <button
                        type="button"
                        onClick={openNetflixExtensionInstall}
                        className="inline-flex flex-1 min-h-11 items-center justify-center rounded-xl bg-red-600 text-xs sm:text-sm font-bold text-white transition hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                      >
                        Abrir Chrome Web Store
                      </button>
                    )}
                  </div>
                </div>
              ) : connectLoading ? (
                <div className="py-8 flex flex-col items-center text-center">
                  <div className="relative flex items-center justify-center mb-6">
                    <Loader2 className="h-12 w-12 animate-spin text-red-500" />
                    <img src="/netflix.png" alt="" className="absolute h-5 w-5 object-contain" />
                  </div>
                  <h3 className="text-lg font-bold text-white tracking-wide font-sans">
                    Estableciendo integración
                  </h3>
                  
                  <div className="mt-6 w-full space-y-4 text-left bg-white/[0.02] border border-white/5 rounded-2xl p-4 font-sans">
                    <div className="flex items-center gap-3 text-xs">
                      <div className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 border ${
                        connectStep > 0 ? "bg-emerald-500 border-emerald-500 text-black font-bold" : "border-red-500 text-red-500"
                      }`}>
                        {connectStep > 0 ? "✓" : "●"}
                      </div>
                      <span className={connectStep === 0 ? "text-white font-bold" : "text-zinc-400"}>
                        Comprobando la extensión de The Show Verse...
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <div className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 border ${
                        connectStep > 1 ? "bg-emerald-500 border-emerald-500 text-black font-bold" : connectStep === 1 ? "border-red-500 text-red-500" : "border-white/10 text-zinc-600"
                      }`}>
                        {connectStep > 1 ? "✓" : "●"}
                      </div>
                      <span className={connectStep === 1 ? "text-white font-bold" : connectStep < 1 ? "text-zinc-600" : "text-zinc-400"}>
                        Cuenta vinculada: {connectedEmail || "tu cuenta"}. Autorizando sincronización...
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <div className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 border ${
                        connectStep > 2 ? "bg-emerald-500 border-emerald-500 text-black font-bold" : connectStep === 2 ? "border-red-500 text-red-500" : "border-white/10 text-zinc-600"
                      }`}>
                        {connectStep > 2 ? "✓" : "●"}
                      </div>
                      <span className={connectStep === 2 ? "text-white font-bold" : connectStep < 2 ? "text-zinc-600" : "text-zinc-400"}>
                        Activando sincronización automática en la extensión...
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <div className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 border ${
                        connectStep > 3 ? "bg-emerald-500 border-emerald-500 text-black font-bold" : connectStep === 3 ? "border-red-500 text-red-500" : "border-white/10 text-zinc-600"
                      }`}>
                        {connectStep > 3 ? "✓" : "●"}
                      </div>
                      <span className={connectStep === 3 ? "text-white font-bold" : connectStep < 3 ? "text-zinc-600" : "text-zinc-400"}>
                        ¡Sincronización configurada con éxito!
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {connectError && (
                    <div className="space-y-4 text-center font-sans">
                      <div className="rounded-2xl shrink-0 h-12 w-12 flex items-center justify-center bg-red-500/10 text-red-400 ring-red-500/20 mx-auto">
                        <img src="/netflix.png" alt="Netflix" className="h-6 w-6 object-contain" />
                      </div>
                      <h3 className="text-lg font-black text-white leading-tight">
                        Error al conectar Netflix
                      </h3>
                      <p className="text-xs text-red-400 bg-red-500/5 border border-red-500/20 p-3 rounded-xl leading-relaxed">
                        {connectError}
                      </p>
                      <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => setShowNetflixModal(false)}
                          className="flex-1 min-h-11 items-center justify-center rounded-xl bg-white/5 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10"
                        >
                          Cancelar
                        </button>
                        <button data-online-only="true"
                          type="button"
                          onClick={handleConnectNetflix}
                          className="flex-1 min-h-11 items-center justify-center rounded-xl bg-red-600 text-xs sm:text-sm font-bold text-white transition hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                        >
                          Reintentar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProfileNamesModal && (
          <ProfileNamesModal
            isOpen={showProfileNamesModal}
            onClose={() => setShowProfileNamesModal(false)}
            currentUsername={user?.username || ""}
            currentDisplayName={user?.displayName || user?.username || ""}
            onSave={saveProfileNames}
            loading={profileSaving}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAvatarModal && (
          <AvatarModal
            isOpen={showAvatarModal}
            onClose={() => setShowAvatarModal(false)}
            currentAvatarUrl={user?.avatarUrl || ""}
            userName={user?.displayName || user?.username}
            onSave={saveAvatar}
            loading={profileSaving}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAccountSecurityModal && (
          <AccountSecurityModal
            isOpen={showAccountSecurityModal}
            onClose={() => setShowAccountSecurityModal(false)}
            currentEmail={user?.email || ""}
            emailVerified={Boolean(user?.emailVerified)}
            hasPassword={Boolean(user?.hasPassword)}
            onPasswordChanged={() => logout({ redirectTo: "/login" })}
          />
        )}
      </AnimatePresence>

      {/* Montados siempre: SettingsGlassModal anima la salida con `isOpen`. */}
      <PhoneScoresEditor
        isOpen={showPhoneScoresEditor}
        onClose={() => setShowPhoneScoresEditor(false)}
        value={getPhoneScores(preferences)}
        t={t}
        onSave={(scores) =>
          updatePreference({
            uiSettings: withPhoneScores(preferences.uiSettings, scores),
          })
        }
      />
      <MobileBottomNavEditor
        isOpen={showMobileBottomNavEditor}
        onClose={() => setShowMobileBottomNavEditor(false)}
        value={preferences.uiSettings?.mobileBottomNav}
        saving={saving}
        onSave={(mobileBottomNav) =>
          updatePreference({
            uiSettings: { ...preferences.uiSettings, mobileBottomNav },
          })
        }
      />
    </main>
  );
}

export default ProfileSettingsClient;
