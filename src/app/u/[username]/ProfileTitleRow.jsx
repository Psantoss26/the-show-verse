"use client";

// Fila del NOMBRE de la cabecera del perfil con sus botones de acción:
// Configuración, Compartir, Sincronizar y Cerrar sesión en el propio (y, dentro
// de la app de Android, Sincronización de streaming junto a Configuración, con
// un punto de estado: abre el panel nativo); Compartir
// y Seguir en el de otro. En el de otro, Seguir es un botón redondo de solo
// icono como Compartir, y los dos se quedan siempre a la vista: no se recogen
// en el menú.
//
// Si los botones no dejan sitio al nombre (se recortaría con «…»),
// se recogen en un botón de tres puntos que despliega el resto como un menú.
// En el perfil propio, Configuración se queda a la vista junto a los tres
// puntos si así cabe el nombre; si tampoco, va también al menú. Se mide con el
// nombre ENTERO frente al hueco que le dejaría cada nivel (su ancho se guarda
// mientras se ve), así que al recoger no se vuelve a desplegar solo porque
// ahora el nombre sí cabe. Pasa a cualquier ancho (tablet con el panel lateral
// abierto); si con todo recogido sigue sin caber y las tarjetas de información
// van en la misma fila, el Perfil las achica (`onDenseStatsChange`).
//
// La hoja de compartir, el aviso de cerrar sesión y el estado de Seguir viven
// aquí, fuera de los botones: siguen abiertos (y al día) aunque los botones se
// recojan o se desplieguen por debajo.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { LogOut, MonitorPlay, MoreHorizontal, RotateCcw, Settings, Share2, UserCheck, UserPlus } from "lucide-react";

import LogoutConfirmModal from "@/components/auth/LogoutConfirmModal";
import { useShareAction } from "@/components/details/DetailHeaderBits";
import LiquidButton from "@/components/ui/LiquidButton";
import { openSyncPanel, useSyncStatus } from "@/lib/android/appBridge";
import { useFollowToggle } from "@/components/social/FollowButton";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { buildProfileShareCard } from "@/lib/profile/shareProfile";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";

const HEADER_BUTTON_CLASS =
  "!h-11 !w-11 @[640px]/detail-page:!h-12 @[640px]/detail-page:!w-12";
const HEADER_ICON_CLASS = "h-[1.375rem] w-[1.375rem] @[640px]/detail-page:h-5 @[640px]/detail-page:w-5";
const MENU_GAP = 8;

// Compartir el PERFIL: la hoja de compartir de fichas y listas con la imagen
// del perfil —foto, nombre, nivel, cifras y favoritos, ver
// lib/profile/shareProfile— y el enlace a /u/<usuario> (aunque se esté en una
// sección como /u/<usuario>/stats).
function useProfileShare(profile) {
  const { user } = profile;
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/u/${encodeURIComponent(user.username)}`
      : undefined;
  const card = useMemo(() => buildProfileShareCard(profile), [profile]);
  return useShareAction({
    title: `${user.displayName} (@${user.username})`,
    text: `Mira el perfil de ${user.displayName} en The Show Verse`,
    url,
    card,
    kind: "profile",
  });
}

// Cuánto se recogen los botones: todos a la vista, Configuración + tres
// puntos (solo en el perfil propio) o solo los tres puntos. El último nivel
// deja Configuración + tres puntos y además achica las tarjetas de
// información; solo sirve cuando van en la fila del nombre (contenedor ≥ 1024,
// p. ej. tablet o escritorio estrecho con el panel lateral abierto), y entonces
// sustituye a «solo tres puntos»: Configuración se queda siempre a la vista.
const ACTIONS_EXPANDED = 0;
const ACTIONS_SETTINGS = 1;
const ACTIONS_MENU = 2;
const ACTIONS_DENSE_STATS = 3;
// Solo en la app de Android: tras Configuración + Sincronización + tres
// puntos, Configuración pasa al menú y Sincronización de streaming sigue a la
// vista (es la razón de ese botón) antes de recogerlo todo.
const ACTIONS_SYNC_PANEL = 4;
const SELF_LEVELS = [ACTIONS_EXPANDED, ACTIONS_SETTINGS, ACTIONS_MENU, ACTIONS_DENSE_STATS];
const SELF_APP_LEVELS = [ACTIONS_EXPANDED, ACTIONS_SETTINGS, ACTIONS_SYNC_PANEL, ACTIONS_MENU, ACTIONS_DENSE_STATS];
// En el perfil ajeno solo hay dos botones redondos: no se recogen, pero las
// tarjetas sí pueden achicarse.
const OTHER_LEVELS = [ACTIONS_EXPANDED, ACTIONS_DENSE_STATS];

/**
 * ¿Cuánto hay que recoger? A cualquier ancho: se recoge un nivel cada vez que
 * el nombre no cabe entero, y se despliega uno cuando, con los botones y las
 * tarjetas de ese nivel, cabría. El ancho de los botones y de las tarjetas de
 * cada nivel se guarda mientras se ve; el de los botones del intermedio, si
 * aún no se ha visto, son dos botones redondos y su hueco. `actionsRef` es el
 * contenedor de los botones que haya en cada momento; `statsRef`, la rejilla
 * de tarjetas, con `data-dense` según su tamaño.
 */
function useCollapsedActions({ rowRef, nameRef, actionsRef, statsRef, levels, watch, pinned = 1 }) {
  const [level, setLevel] = useState(ACTIONS_EXPANDED);
  const widths = useRef({});
  const statsWidths = useRef({});
  // Un botón más o menos a la vista (Sincronización de streaming aparece al
  // detectar la app tras montar): los anchos guardados de cada nivel ya no
  // valen.
  const pinnedRef = useRef(pinned);

  useLayoutEffect(() => {
    if (pinnedRef.current !== pinned) {
      pinnedRef.current = pinned;
      widths.current = {};
    }
    const row = rowRef.current;
    const name = nameRef.current;
    const actions = actionsRef.current;
    if (!row || !name || !actions) return undefined;
    // Ancho del nombre ENTERO, con decimales: `scrollWidth` redondea y un
    // nombre que se pasa 1,7 px (ya con «…») no se detectaba.
    const range = document.createRange();
    const nameWidth = () => {
      range.selectNodeContents(name);
      return range.getBoundingClientRect().width;
    };
    // La rejilla de tarjetas va DESPUÉS en el árbol: su ref aún no está puesta
    // cuando corre este efecto. Se busca en cada medida y se observa al verla.
    let observedStats = null;
    const statsNode = () => {
      const stats = statsRef?.current || null;
      if (stats && stats !== observedStats) {
        if (observedStats) observer.unobserve(observedStats);
        observer.observe(stats);
        observedStats = stats;
      }
      return stats;
    };
    // Las tarjetas solo quitan sitio al nombre si van a su derecha; debajo
    // (móvil, tablet sin espacio) achicarlas no le da nada.
    const statsInline = (stats) =>
      Boolean(stats) && stats.getBoundingClientRect().left >= row.getBoundingClientRect().right - 1;
    // El tamaño de las tarjetas lo pinta el Perfil al recibir el nivel: hasta
    // entonces `data-dense` dice el anterior y su ancho no es de este nivel.
    const statsMatch = (stats, target) => stats?.dataset.dense === String(target === ACTIONS_DENSE_STATS);

    // Ancho de los botones de un nivel: el guardado al verlo o, si aún no se
    // ha visto, una estimación en botones redondos (Configuración + tres
    // puntos = dos; solo tres puntos = uno). `pinned` son los que se quedan a la
    // vista con los tres puntos en el nivel intermedio (Configuración y, en la
    // app de Android, Sincronización de streaming). `null` = no se sabe.
    const actionsWidthOf = (target) => {
      if (widths.current[target]) return widths.current[target];
      const button = actions.querySelector("button");
      if (!button) return null;
      const size = button.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(actions).columnGap) || 0;
      if (target === ACTIONS_MENU) return size;
      if (target === ACTIONS_SETTINGS) return size * (pinned + 1) + gap * pinned;
      if (target === ACTIONS_SYNC_PANEL) return size * 2 + gap;
      // Tarjetas compactas: los botones del nivel anterior.
      if (target === ACTIONS_DENSE_STATS) {
        return levels.includes(ACTIONS_SETTINGS)
          ? widths.current[ACTIONS_SETTINGS] || size * (pinned + 1) + gap * pinned
          : widths.current[ACTIONS_EXPANDED] || null;
      }
      return null;
    };

    // Una medida que llega tarde (la tipografía) con el nivel anterior leería
    // los botones del nuevo y guardaría un ancho falso: entonces se desplegaba
    // y recogía sin fin.
    let active = true;
    // Decide el nivel FINAL de una vez, no un paso por pasada: al acoplar o
    // retirar el panel lateral la página cambia de ancho de golpe y, paso a
    // paso, se veían varios fotogramas intermedios (tarjetas grandes con el
    // nombre cortado, tarjetas compactas debajo del nombre…). Con `sync` (el
    // aviso del ResizeObserver, que llega tras el reflujo y ANTES de pintar)
    // el nuevo nivel se aplica con `flushSync` en ese mismo fotograma.
    const check = (sync = false) => {
      if (!active) return;
      // Oculta (pantalla guardada al navegar): nada que medir.
      if (!row.getBoundingClientRect().width) return;
      const stats = statsNode();
      const inline = statsInline(stats);
      // Con las tarjetas en la fila del nombre, Configuración no se recoge:
      // tras Configuración + tres puntos se achican las tarjetas. Con ellas
      // debajo achicarlas no sirve y se recoge todo en el menú, como en móvil.
      const usable = levels.filter((value) =>
        inline ? value !== ACTIONS_MENU && value !== ACTIONS_SYNC_PANEL : value !== ACTIONS_DENSE_STATS);
      const index = usable.indexOf(level);
      if (index >= 0) widths.current[level] = actions.getBoundingClientRect().width;
      // Con las tarjetas compactas los botones son los del nivel anterior.
      if (index >= 0 && level === ACTIONS_DENSE_STATS) {
        widths.current[levels.includes(ACTIONS_SETTINGS) ? ACTIONS_SETTINGS : ACTIONS_EXPANDED] = widths.current[level];
      }
      // Las tarjetas solo tienen dos tamaños: se guarda el ancho de cada uno.
      if (inline && statsMatch(stats, level)) {
        statsWidths.current[level === ACTIONS_DENSE_STATS] = stats.getBoundingClientRect().width;
      }

      const full = nameWidth();
      const rowWidth = row.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
      const currentActions = actions.getBoundingClientRect().width;
      // ¿Cabría el nombre con los botones y las tarjetas de `target`? `null`
      // si falta alguna medida. La fila crece o encoge lo que encojan o crezcan
      // las tarjetas (la columna del nombre ocupa el resto).
      const fits = (target) => {
        const needed = target === level ? currentActions : actionsWidthOf(target);
        if (!needed) return null;
        let statsGrowth = 0;
        if (inline && (level === ACTIONS_DENSE_STATS) !== (target === ACTIONS_DENSE_STATS)) {
          const from = statsWidths.current[level === ACTIONS_DENSE_STATS];
          const to = statsWidths.current[target === ACTIONS_DENSE_STATS];
          if (!from || !to) return null;
          statsGrowth = to - from;
        }
        return full <= rowWidth - statsGrowth - needed - gap - 0.5;
      };

      let next = level;
      const truncated = full > name.getBoundingClientRect().width + 0.5;
      if (index < 0 || truncated) {
        // Recoger: el primer nivel (más allá del actual) que no se sabe que
        // no quepa; si ninguno, el último.
        const from = index < 0 ? 0 : index + 1;
        next = usable[usable.length - 1];
        for (let i = from; i < usable.length; i += 1) {
          if (fits(usable[i]) !== false) {
            next = usable[i];
            break;
          }
        }
      } else {
        // Desplegar: el nivel más desplegado en el que SEGURO cabe (con
        // medidas, nunca con estimaciones: así no oscila).
        for (let i = 0; i < index; i += 1) {
          if (widths.current[usable[i]] && fits(usable[i]) === true) {
            next = usable[i];
            break;
          }
        }
      }
      if (next === level) return;
      if (sync) flushSync(() => setLevel(next));
      else setLevel(next);
    };

    const observer = new ResizeObserver(() => check(true));
    check();
    observer.observe(row);
    observer.observe(name);
    observer.observe(actions);
    // La tipografía puede llegar después del primer pintado y cambia el ancho.
    document.fonts?.ready.then(() => check()).catch(() => {});
    return () => {
      active = false;
      observer.disconnect();
    };
    // `watch`: lo que cambia el ancho del nombre o de los botones.
  }, [rowRef, nameRef, actionsRef, statsRef, level, levels, watch, pinned]);

  return levels.includes(level) ? level : ACTIONS_EXPANDED;
}

function MenuItem({ icon: Icon, tone, label, onClick, disabled = false }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-zinc-300 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50"
    >
      <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

// Botón de tres puntos y su menú. El menú va en un portal a <body>, como los
// desplegables del navbar: dentro de la cabecera (que se anima) el cristal se
// quedaría sin nada que difuminar.
function ActionsMenu({ children, open, onOpenChange, buttonProps }) {
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const [position, setPosition] = useState(null);
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);

  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      top: Math.round(rect.bottom + MENU_GAP),
      right: Math.max(8, Math.round(window.innerWidth - rect.right)),
      minWidth: 220,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => onOpenChange(false);
    const onPointerDown = (event) => {
      if (panelRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      close();
    };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      close();
      buttonRef.current?.querySelector("button")?.focus?.({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [open, onOpenChange]);

  return (
    <>
      <span ref={buttonRef} className="flex shrink-0">
        <LiquidButton
          onClick={() => onOpenChange(!open)}
          activeColor="blue"
          groupId="profile-header-actions"
          title="Más acciones"
          aria-label="Más acciones"
          aria-haspopup="menu"
          aria-expanded={open}
          active={open}
          liquidGlass
          className={HEADER_BUTTON_CLASS}
          {...buttonProps}
        >
          <MoreHorizontal className={HEADER_ICON_CLASS} />
        </LiquidButton>
      </span>
      {portalReady &&
        createPortal(
          <AnimatePresence>
            {open && position ? (
              <motion.div
                ref={panelRef}
                role="menu"
                aria-label="Acciones de perfil"
                style={position}
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className={`fixed z-[99999] origin-top-right overflow-hidden rounded-2xl p-2 text-white ${LIQUID_GLASS_PANEL}`}
              >
                {children}
              </motion.div>
            ) : null}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

export default function ProfileTitleRow({ profile, isSelf, syncing, onSync, statsRef, onDenseStatsChange, subtitle = null }) {
  const { user } = profile;
  const rowRef = useRef(null);
  const nameRef = useRef(null);
  const actionsRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  // Estado de Seguir: el botón redondo lo cambia con `useFollowToggle`.
  const [following, setFollowing] = useState(Boolean(profile.isFollowing));
  useEffect(() => setFollowing(Boolean(profile.isFollowing)), [profile.isFollowing]);
  const follow = useFollowToggle({ username: user.username, following, setFollowing });

  const share = useProfileShare(profile);
  // Dentro de la app de Android, acceso directo al panel de sincronización de
  // streaming (antes solo desde Ajustes → Plataformas de streaming).
  const androidSync = useSyncStatus();
  const showSyncPanel = isSelf && androidSync.inApp;
  const levels = isSelf ? (showSyncPanel ? SELF_APP_LEVELS : SELF_LEVELS) : OTHER_LEVELS;
  const level = useCollapsedActions({
    rowRef,
    nameRef,
    actionsRef,
    statsRef,
    levels,
    watch: `${user.displayName}|${isSelf}|${following}`,
    pinned: showSyncPanel ? 2 : 1,
  });
  const collapsed =
    level === ACTIONS_SETTINGS ||
    level === ACTIONS_SYNC_PANEL ||
    level === ACTIONS_MENU ||
    (isSelf && level === ACTIONS_DENSE_STATS);
  useEffect(() => {
    if (!collapsed) setMenuOpen(false);
  }, [collapsed]);
  // Antes de pintar, para que las tarjetas no se vean un fotograma del otro
  // tamaño.
  const denseStats = level === ACTIONS_DENSE_STATS;
  useLayoutEffect(() => {
    onDenseStatsChange?.(denseStats);
  }, [denseStats, onDenseStatsChange]);

  // Cada acción del menú lo cierra antes de hacer lo suyo.
  const fromMenu = (action) => () => {
    setMenuOpen(false);
    action();
  };
  const router = useRouter();
  // Navegación del cliente, no recarga: una carga completa enseña la barra de
  // progreso del navegador mientras llega la página.
  const openSettings = () => router.push("/profile/settings");

  const settingsButton = (
    <LiquidButton
      onClick={openSettings}
      disabled={syncing}
      activeColor="teal"
      groupId="profile-header-actions"
      title="Configuración"
      liquidGlass
      className={HEADER_BUTTON_CLASS}
    >
      <Settings className={HEADER_ICON_CLASS} />
    </LiquidButton>
  );

  // Estado en un punto: verde si sincroniza, ámbar si está pausada o le falta
  // vincular o el acceso a notificaciones. Con The Show Verse Sync instalada la
  // sincronización es de ella y aquí no se sabe su estado: sin punto (el
  // panel lleva a Sync).
  const syncState = androidSync.status;
  const syncTone = !syncState || syncState.delegatedToSyncApp
    ? null
    : syncState.paired && syncState.notificationAccess && !syncState.paused
      ? "bg-emerald-400"
      : "bg-amber-400";
  const syncLabel = syncTone === "bg-amber-400"
    ? "Sincronización de streaming (requiere atención)"
    : "Sincronización de streaming";
  const syncPanelButton = showSyncPanel ? (
    <LiquidButton
      onClick={openSyncPanel}
      disabled={syncing}
      activeColor="green"
      groupId="profile-header-actions"
      title={syncLabel}
      aria-label={syncLabel}
      liquidGlass
      className={HEADER_BUTTON_CLASS}
    >
      <MonitorPlay className={HEADER_ICON_CLASS} />
      {syncTone ? (
        <span
          aria-hidden="true"
          className={`absolute right-[22%] top-[22%] h-2 w-2 rounded-full ring-2 ring-black/60 ${syncTone}`}
        />
      ) : null}
    </LiquidButton>
  ) : null;

  // Rejilla: nombre arriba y `subtitle` (@usuario y plan) debajo, en la
  // primera columna. Por debajo de 1024 los botones van en la segunda columna
  // ocupando las dos filas, centrados respecto al nombre y al @usuario. Desde
  // 1024 van pegados al nombre, centrados en su fila, y el @usuario ocupa toda
  // la fila de abajo. Sin hueco entre columnas: la separación es el `padding`
  // de los botones, que entra en su ancho medido (así la cuenta de
  // `useCollapsedActions` —fila − botones— sigue siendo exacta).
  return (
    <div
      ref={rowRef}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-0 @[1024px]/detail-page:grid-cols-[minmax(0,max-content)_auto_minmax(0,1fr)]"
    >
      <h1
        data-header-morph="name"
        ref={nameRef}
        className="col-start-1 row-start-1 min-w-0 truncate text-[clamp(1.35rem,6vw,2rem)] font-black leading-[0.95] tracking-[-0.06em] pb-1 -mb-1 @[640px]/detail-page:text-[clamp(2.25rem,4.1vw,3.5rem)] bg-gradient-to-r from-white from-5% via-emerald-300 via-30% to-emerald-500 to-75% bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(16,185,129,0.35)]"
      >
        {/* Mismo degradado y halo que el título de las demás páginas de
            usuario (UserPageHeading). */}
        {user.displayName}<span className="text-emerald-500">.</span>
      </h1>

      {subtitle ? (
        <div className="col-start-1 row-start-2 min-w-0 @[1024px]/detail-page:col-span-3">{subtitle}</div>
      ) : null}

      {/* Desde 1024, margen vertical negativo: los botones (48 px) son más
          altos que el nombre y, sin él, alargan la fila y separan el @usuario
          de debajo. */}
      <div
        ref={actionsRef}
        className={`sv-upage-actions col-start-2 row-start-1 flex shrink-0 items-center gap-1 pl-3 @[640px]/detail-page:gap-2 @[640px]/detail-page:pl-5 @[1024px]/detail-page:-my-2 @[1024px]/detail-page:row-span-1 @[1024px]/detail-page:pl-6${
          subtitle ? " row-span-2" : ""
        }`}
        aria-label="Acciones de perfil"
      >
        {collapsed ? (
          <>
            {/* Configuración se queda a la vista mientras quepa (nivel
                intermedio); el resto va al menú. */}
            {level === ACTIONS_SETTINGS || level === ACTIONS_DENSE_STATS ? (
              <>
                {settingsButton}
                {syncPanelButton}
              </>
            ) : null}
            {level === ACTIONS_SYNC_PANEL ? syncPanelButton : null}
            <ActionsMenu open={menuOpen} onOpenChange={setMenuOpen} buttonProps={share.warmProps}>
              {level === ACTIONS_MENU || level === ACTIONS_SYNC_PANEL ? (
                <MenuItem icon={Settings} tone="text-teal-300" label="Configuración" onClick={fromMenu(openSettings)} disabled={syncing} />
              ) : null}
              {level === ACTIONS_MENU && showSyncPanel ? (
                <MenuItem icon={MonitorPlay} tone="text-emerald-300" label={syncLabel} onClick={fromMenu(openSyncPanel)} disabled={syncing} />
              ) : null}
              <MenuItem icon={RotateCcw} tone="text-emerald-300" label="Sincronizar" onClick={fromMenu(onSync)} disabled={syncing} />
              <MenuItem icon={Share2} tone="text-sky-300" label="Compartir perfil" onClick={fromMenu(share.handleShare)} disabled={syncing} />
              <MenuItem icon={LogOut} tone="text-red-400" label="Cerrar sesión" onClick={fromMenu(() => setShowLogoutModal(true))} disabled={syncing} />
            </ActionsMenu>
          </>
        ) : isSelf ? (
          <>
            {settingsButton}
            {syncPanelButton}
            <LiquidButton
              onClick={share.handleShare}
              {...share.warmProps}
              disabled={syncing}
              activeColor="blue"
              groupId="profile-header-actions"
              title="Compartir perfil"
              aria-label="Compartir perfil"
              aria-haspopup="dialog"
              liquidGlass
              className={HEADER_BUTTON_CLASS}
            >
              <Share2 className={HEADER_ICON_CLASS} />
            </LiquidButton>
            <LiquidButton
              onClick={onSync}
              disabled={syncing}
              loading={syncing}
              activeColor="green"
              groupId="profile-header-actions"
              title="Sincronizar"
              liquidGlass
              className={HEADER_BUTTON_CLASS}
            >
              <RotateCcw className={`${HEADER_ICON_CLASS} ${syncing ? "animate-spin" : ""}`} />
            </LiquidButton>
            <LiquidButton
              onClick={() => setShowLogoutModal(true)}
              disabled={syncing}
              activeColor="red"
              groupId="profile-header-actions"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              liquidGlass
              className={`${HEADER_BUTTON_CLASS} !text-red-400 hover:!text-red-300`}
            >
              <LogOut className={HEADER_ICON_CLASS} />
            </LiquidButton>
          </>
        ) : (
          <>
            <LiquidButton
              onClick={share.handleShare}
              {...share.warmProps}
              activeColor="blue"
              groupId="profile-header-actions"
              title="Compartir perfil"
              aria-label="Compartir perfil"
              aria-haspopup="dialog"
              liquidGlass
              className={HEADER_BUTTON_CLASS}
            >
              <Share2 className={HEADER_ICON_CLASS} />
            </LiquidButton>
            {/* Seguir como botón de acción redondo, solo icono. */}
            <LiquidButton
              onClick={follow.toggle}
              disabled={follow.disabled}
              loading={follow.busy}
              active={following}
              activeColor="green"
              groupId="profile-header-actions"
              title={following ? "Siguiendo" : "Seguir"}
              aria-label={following ? "Dejar de seguir" : "Seguir"}
              aria-pressed={following}
              liquidGlass
              className={`${HEADER_BUTTON_CLASS} ${following ? "!text-emerald-300" : ""}`}
            >
              {following ? <UserCheck className={HEADER_ICON_CLASS} /> : <UserPlus className={HEADER_ICON_CLASS} />}
            </LiquidButton>
          </>
        )}
      </div>

      {share.sheet}
      {isSelf ? (
        <LogoutConfirmModal open={showLogoutModal} onClose={() => setShowLogoutModal(false)} />
      ) : null}
    </div>
  );
}
