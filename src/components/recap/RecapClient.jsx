"use client";

// Página de "Tu año en The Show Verse": pide el resumen al backend y monta el
// reproductor a pantalla completa. Sin año en la URL, el backend elige (el
// actual si ya tiene actividad, si no el último con datos) y la URL se fija
// después sin volver a cargar.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { LogIn, RefreshCw, Sparkles, X } from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { fetchRecap, getCachedRecap } from "@/lib/recap/recapCache";
import useBodyScrollLock from "@/hooks/useBodyScrollLock";
import useEntitlements from "@/hooks/useEntitlements";
import RecapStory from "./RecapStory";
import { ANTON } from "./recapUi";
import { useLanguage } from "@/lib/language/LanguageProvider";

const LOADING_LINES = [
  "Contando minutos…",
  "Rebobinando tu año…",
  "Buscando tu serie del año…",
  "Afinando la banda sonora…",
  "Eligiendo tu película favorita…",
];

// Relevo entre vistas (cargando → resumen, mensaje…): la nueva entra encima
// con opacidad y la anterior se queda opaca debajo hasta que acaba, para que
// no asome la página de detrás a mitad del fundido. Solo opacidad (WAAPI).
const VIEW_FADE = { duration: 0.35, ease: [0.22, 1, 0.36, 1] };
const viewVariants = {
  enter: { opacity: 0, zIndex: 2 },
  shown: { opacity: 1, zIndex: 2, transition: { ...VIEW_FADE, zIndex: { duration: 0 } } },
  leave: { opacity: 1, zIndex: 1, transition: { ...VIEW_FADE, zIndex: { duration: 0 } } },
};

function ViewSwap({ viewKey, children }) {
  return (
    <AnimatePresence initial={false}>
      <motion.div
        key={viewKey}
        variants={viewVariants}
        initial="enter"
        animate="shown"
        exit="leave"
        className="fixed inset-0 z-[2147483000]"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

function FullScreen({ children, label }) {
  useBodyScrollLock(true);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-[2147483000] flex items-center justify-center overflow-hidden bg-[#08080c] px-6 text-center text-white"
    >
      {children}
    </div>
  );
}

function CloseButton({ onClose }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={t("Cerrar")}
      className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <X aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}

function Loading({ year, onClose }) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const [line, setLine] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setLine((value) => (value + 1) % LOADING_LINES.length), 1400);
    return () => clearInterval(timer);
  }, []);
  return (
    <FullScreen label={t("Preparando tu resumen anual")}>
      <CloseButton onClose={onClose} />
      <div aria-busy="true">
        <motion.p
          className="text-[clamp(64px,22vw,180px)] uppercase leading-[0.85] text-[#c6f432]"
          style={ANTON}
          animate={reduce ? undefined : { scale: [1, 1.05, 1], rotate: [-2, 2, -2] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        >
          {year || t("Tu año")}
        </motion.p>
        <p className="relative mt-6 h-7 text-lg font-bold" aria-live="polite">
          {/* Las frases se relevan con un fundido corto en vez de saltar. */}
          <AnimatePresence initial={false}>
            <motion.span
              key={line}
              className="absolute inset-x-0"
              initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(8px)" }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(-8px)" }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              {t(LOADING_LINES[line])}
            </motion.span>
          </AnimatePresence>
        </p>
      </div>
    </FullScreen>
  );
}

function Message({ title, children, onClose }) {
  return (
    <FullScreen label={title}>
      <CloseButton onClose={onClose} />
      <div className="max-w-md">
        <h1 className="text-[clamp(40px,12vw,72px)] uppercase leading-[0.9]" style={ANTON}>{title}</h1>
        <div className="mt-5 space-y-5 text-lg text-white/75">{children}</div>
      </div>
    </FullScreen>
  );
}

export default function RecapClient({ year = null }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { authenticated, hydrated, account, user } = useAuth();
  const { has, ready: entitlementsReady } = useEntitlements();
  // Si la vista previa del Perfil ya lo pidió, se abre al instante.
  const [state, setState] = useState(() => {
    const cached = getCachedRecap(year);
    return cached ? { status: cached.empty ? "empty" : "ready", data: cached } : { status: "loading", data: null };
  });
  const [attempt, setAttempt] = useState(0);

  const close = useCallback(() => {
    const cameFromApp =
      typeof document !== "undefined" &&
      document.referrer &&
      new URL(document.referrer).origin === window.location.origin &&
      window.history.length > 1;
    if (cameFromApp) router.back();
    else router.push("/");
  }, [router]);

  useEffect(() => {
    if (!hydrated) return undefined;
    if (!authenticated) {
      setState({ status: "unauthenticated", data: null });
      return undefined;
    }
    const controller = new AbortController();
    if (!getCachedRecap(year)) setState({ status: "loading", data: null });
    fetchRecap(year, { signal: controller.signal })
      .then(({ status, data: json }) => {
        if (status === 401) return setState({ status: "unauthenticated", data: null });
        if (status !== 200 || !json) return setState({ status: "error", data: null });
        setState({ status: json.empty ? "empty" : "ready", data: json });
        // Fija el año elegido en la URL sin recargar.
        if (!year && json.year) window.history.replaceState(window.history.state, "", `/recap/${json.year}`);
      })
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ status: "error", data: null });
      });
    return () => controller.abort();
  }, [hydrated, authenticated, year, attempt]);

  const recapUser = state.data?.user || {
    username: account?.username || user?.username || "",
    name: account?.displayName || user?.name || "",
  };

  // Recap es de Pro. Se decide con los derechos ya cargados: mientras tanto
  // sigue su curso normal (nunca un bloqueo por un instante).
  const locked = authenticated && entitlementsReady && !has("recap");
  const viewKey = locked ? "locked" : state.status === "ready" ? `ready-${state.data.year}` : state.status;
  return <ViewSwap viewKey={viewKey}>{renderView()}</ViewSwap>;

  function renderView() {
    if (locked) {
      return (
        <Message title={t("Tu año es Pro")} onClose={close}>
          <p>{t("El resumen anual forma parte de Pro: tu serie y película del año, tu banda sonora y tu perfil de espectador, listos para compartir.")}</p>
          <Link
            href="/planes"
            className="inline-flex items-center gap-2 rounded-full bg-[#c6f432] px-6 py-3 font-bold text-black transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
          >
            <Sparkles aria-hidden="true" className="h-5 w-5" /> {t("Ver planes")}
          </Link>
        </Message>
      );
    }

    if (state.status === "ready") {
      return <RecapStory key={state.data.year} recap={state.data} user={recapUser} onClose={close} />;
    }

    if (state.status === "unauthenticated") {
      return (
        <Message title={t("Tu año te espera")} onClose={close}>
          <p>{t("Inicia sesión para ver tu resumen anual: lo que viste, tus favoritos y tu perfil de espectador.")}</p>
          <Link
            href={`/login?next=${encodeURIComponent(year ? `/recap/${year}` : "/recap")}`}
            className="inline-flex items-center gap-2 rounded-full bg-[#c6f432] px-6 py-3 font-bold text-black transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
          >
            <LogIn aria-hidden="true" className="h-5 w-5" /> {t("Iniciar sesión")}
          </Link>
        </Message>
      );
    }

    if (state.status === "error") {
      return (
        <Message title={t("Algo se ha cortado")} onClose={close}>
          <p>{t("No hemos podido preparar tu resumen. Vuelve a intentarlo en un momento.")}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-black focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
          >
            <RefreshCw aria-hidden="true" className="h-5 w-5" /> {t("Reintentar")}
          </button>
        </Message>
      );
    }

    if (state.status === "empty") {
      const years = (state.data?.availableYears || []).filter((item) => item.plays >= 5);
      return (
        <Message title={t("{year} está en blanco", { year: state.data.year })} onClose={close}>
          <p>{t("Aún no hay nada registrado en {year}. Marca lo que veas y aquí tendrás tu resumen.", { year: state.data.year })}</p>
          {years.length ? (
            <nav aria-label={t("Años con resumen")} className="flex flex-wrap justify-center gap-2">
              {years.slice(0, 8).map((item) => (
                <Link
                  key={item.year}
                  href={`/recap/${item.year}`}
                  className="rounded-full bg-white/12 px-4 py-2 font-bold text-white transition-colors hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {item.year}
                </Link>
              ))}
            </nav>
          ) : null}
        </Message>
      );
    }

    return <Loading year={year} onClose={close} />;
  }
}
