import "./globals.css";
import "@fontsource-variable/inter/wght.css";
import Navbar from "@/components/navigation/Navbar";
import PinnedBarsShield from "@/components/navigation/PinnedBarsShield";
import { AuthProvider } from "@/context/AuthContext";
import TodayStoryHost from "@/components/today/TodayStoryHost";
import { EARLY_NAV_TAP_SCRIPT } from "@/lib/navigation/earlyNavTap";
import { LIGHT_GLASS_BOOT_SCRIPT } from "@/lib/android/lightGlass";
import { ServerStatusProvider } from "@/context/ServerStatusContext";
import { SITE_TITLE_SHORT } from "@/lib/pageTitle";
import PwaManager from "@/components/pwa/PwaManager";
import UmamiAnalytics from "@/components/integrations/UmamiAnalytics";
import InAppNotifications from "@/components/notifications/InAppNotifications";
import AndroidSessionClaim from "@/components/android/AndroidSessionClaim";
import AndroidWidgetsLink from "@/components/android/AndroidWidgetsLink";
import AndroidBackPaintSignal from "@/components/android/AndroidBackPaintSignal";
import AndroidGlassWarmup from "@/components/android/AndroidGlassWarmup";
import OfflineManager from "@/components/pwa/OfflineManager";
import LetterboxdAutoSync from "@/components/settings/LetterboxdAutoSync";
import OfflineBanner from "@/components/pwa/OfflineBanner";
import { ClientLanguageProvider } from "@/lib/language/ClientLanguageProvider";
import { PAGE_TITLE_SCRIPT } from "@/lib/language/pageTitles";
import ScrollRestoration from "@/components/navigation/ScrollRestoration";
import OverlayRouteHost from "@/components/navigation/OverlayRouteHost";
import OutsideEmbed from "@/components/navigation/OutsideEmbed";
import PageScrollbar from "@/components/navigation/PageScrollbar";
import DesktopSideNavInset from "@/components/navigation/DesktopSideNavInset";
import MobileUserPageSwipeNavigation from "@/components/navigation/MobileUserPageSwipeNavigation";
import MobileTitlePeek from "@/components/preview/MobileTitlePeek";
import RatingScoresPrefetch from "@/components/details/RatingScoresPrefetch";
import ListDetailsPrefetch from "@/components/lists/ListDetailsPrefetch";
import { EARLY_ENGINE_ROWS_SCRIPT } from "@/lib/dashboard/earlyEngineRows";
import { AVATAR_BOOT_SCRIPT } from "@/components/auth/AvatarBootScript";
import { anton, ptSans } from "./fonts";

export const metadata = {
  applicationName: "The Show Verse",
  title: {
    default: SITE_TITLE_SHORT,
    template: `%s • ${SITE_TITLE_SHORT}`,
  },
  description: "Tu plataforma de películas y series",
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ShowVerse",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    shortcut: [{ url: "/favicon.ico?v=2", type: "image/x-icon" }],
    icon: [
      { url: "/favicon.ico?v=2", sizes: "any", type: "image/x-icon" },
      { url: "/browser-icon.png?v=2", sizes: "1280x1280", type: "image/png" },
    ],
    apple: [{ url: "/pwa-apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // La página se dibuja bajo las barras del sistema y la cámara (la PWA de
  // Android va inmersiva, ver site.webmanifest; en iOS, bajo la barra de
  // estado) y `env(safe-area-inset-*)` da su alto. Las barras de la app
  // lo suman (`--sv-safe-top`, `--sv-safe-bottom` en globals.css).
  viewportFit: "cover",
};

// El antiguo modo ligero (`sv-perf-mode`, `sv-perf-probe-v1`) ya no existe:
// todos los dispositivos van con la calidad completa.
const LEGACY_PERF_CLEANUP_SCRIPT =
  'try{localStorage.removeItem("sv-perf-mode");localStorage.removeItem("sv-perf-probe-v1")}catch(e){}';

// Con `cameraCenterY` en el puente, la app puede ocultar la barra de estado
// (`data-android-immersive`): la barra superior ocupa su franja, centrada en
// la cámara y apartada de las esquinas redondeadas. Si se muestra
// (`statusBarVisible()`, por defecto; se cambia en Ajustes), queda transparente sobre la web
// (`data-android-statusbar`): la barra superior baja lo que mide y las
// portadas empiezan justo debajo, con su difuminado en la franja. Las
// versiones anteriores de la app la mostraban siempre (sin ninguno de los dos
// atributos) y la web bajaba su barra lo que medía.
const ANDROID_APP_BOOT_SCRIPT =
  'if(navigator.userAgent.indexOf("TheShowVerseApp/")!==-1){var d=document.documentElement,s=d.style;d.setAttribute("data-android-app","");try{var b=window.TSVAndroidBridge,n=b&&b.navigationBarHeight&&b.navigationBarHeight();if(n>0)s.setProperty("--sv-android-bottom",n+"px");if(b&&b.cameraCenterY&&!(b.statusBarVisible&&b.statusBarVisible())){d.setAttribute("data-android-immersive","");s.setProperty("--sv-android-top","0px");var c=b.cameraCenterY(),r=b.screenCornerRadius();if(c>0)s.setProperty("--sv-android-camera-y",c+"px");if(r>0)s.setProperty("--sv-android-corner",r+"px")}else{if(b&&b.cameraCenterY)d.setAttribute("data-android-statusbar","");var h=b&&b.statusBarHeight&&b.statusBarHeight();if(h>0)s.setProperty("--sv-android-top",h+"px")}}catch(e){}}';

// En inglés (también sin idioma elegido), los textos (el HTML llega en español) no se ven hasta
// tener su traducción: ver `.sv-lang-pending` en globals.css.
const LANGUAGE_BOOT_SCRIPT =
  'if(!/(?:^|; )showverse_lang=es(?:;|$)/.test(document.cookie)){document.documentElement.setAttribute("data-sv-lang","en");document.documentElement.lang="en"}';

export default function RootLayout({ children, overlay }) {
  return (
    // `suppressHydrationWarning`: AvatarBootScript y el script de la app nativa
    // marcan <html> antes de hidratar, y React no debe leer esos atributos
    // como una discrepancia.
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
      {/* <script> PLANO en el <head> del layout raíz (componente de servidor),
          no `next/script` con `beforeInteractive`.

          Va en el HTML inicial y el navegador lo ejecuta al leerlo, antes de
          hidratar: es lo que necesita el avatar. Con `next/script` dentro del
          <body>, en Next 16 + React 19 el nodo que emitía el servidor no
          coincidía con lo que renderizaba el cliente: la hidratación fallaba,
          React regeneraba el árbol y, al crear el <script> en el cliente,
          avisaba de que un script dentro de un componente nunca se ejecuta. */}
      <head>
        <script
          id="avatar-boot"
          dangerouslySetInnerHTML={{ __html: AVATAR_BOOT_SCRIPT }}
        />
        {/* Inicio con sesión: pide ya las filas del dashboard, sin esperar a
            hidratar (ver earlyEngineRows.js). */}
        <script
          id="early-engine-rows"
          dangerouslySetInnerHTML={{ __html: EARLY_ENGINE_ROWS_SCRIPT }}
        />
        {/* App nativa de Android (su WebView añade `TheShowVerseApp/` al user
            agent): `data-android-app` en <html> y el alto de la barra de
            estado y de la de navegación, que pasan por el puente, ANTES del
            primer pintado. Así las barras de la app nacen ya en su sitio, sin
            saltar al cargar (ver `--sv-safe-top` en globals.css). */}
        <script
          id="android-app-boot"
          dangerouslySetInnerHTML={{ __html: ANDROID_APP_BOOT_SCRIPT }}
        />
        {/* Cristal ligero de la ficha si la GPU del móvil es modesta
            (`data-sv-glass-light`, solo en la app; ver lightGlass.js). */}
        <script
          id="android-light-glass"
          dangerouslySetInnerHTML={{ __html: LIGHT_GLASS_BOOT_SCRIPT }}
        />
        {/* Toques en la barra superior antes de hidratar: se apuntan aquí y
            Navbar los repite al estar lista (ver earlyNavTap.js). */}
        <script
          id="early-nav-tap"
          dangerouslySetInnerHTML={{ __html: EARLY_NAV_TAP_SCRIPT }}
        />
        {/* Limpieza del antiguo modo ligero (retirado en noviembre de 2026):
            borra lo que guardó en este dispositivo. Se puede quitar cuando
            ya no queden navegadores con esas claves. */}
        <script
          id="perf-mode-cleanup"
          dangerouslySetInnerHTML={{ __html: LEGACY_PERF_CLEANUP_SCRIPT }}
        />
        <script
          id="language-boot"
          dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOT_SCRIPT }}
        />
        <script
          id="page-title-language"
          dangerouslySetInnerHTML={{ __html: PAGE_TITLE_SCRIPT }}
        />
      </head>
      <body
        className={`${ptSans.className} ${ptSans.variable} ${anton.variable} bg-black text-white antialiased`}
      >
        {/* Adelanta la conexión a TMDb (arte) y a YouTube (trailers de las
            vistas previas) para que el iframe del trailer cargue lo antes
            posible y se reproduzca de forma casi instantánea al hacer hover. */}
        <link rel="preconnect" href="https://api.themoviedb.org" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://image.tmdb.org" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://www.youtube.com" />
        <link rel="preconnect" href="https://www.youtube-nocookie.com" />
        <link rel="preconnect" href="https://s.ytimg.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />
        <link rel="preconnect" href="https://player.vimeo.com" />
        <link rel="preconnect" href="https://i.vimeocdn.com" />
        <link rel="dns-prefetch" href="https://www.youtube.com" />
        <link rel="dns-prefetch" href="https://www.youtube-nocookie.com" />
        <link rel="dns-prefetch" href="https://player.vimeo.com" />
        {/* APP NATIVA DE ANDROID (versiones que aún muestran la barra de
            estado; las actuales la ocultan, `data-android-immersive`): velo
            bajo la barra de estado, que es
            transparente, para que la hora y los iconos se lean sobre la portada
            o el contenido que pasa por detrás. Un DEGRADADO, no un cristal: un
            `backdrop-filter` fijo encima de toda la página obliga al WebView a
            volver a difuminar lo de debajo en cada fotograma, en todas las
            páginas, y dejaba la app inutilizable al desplazarse. No ocupa
            sitio (mide la barra de estado, `--sv-safe-top`, más 0,5rem en los
            que se funde) y solo se ve con `data-android-app` en <html>. */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-[90] hidden h-[calc(var(--sv-safe-top,0px)+0.5rem)] bg-gradient-to-b from-black/55 via-black/30 to-transparent [html[data-android-app]:not([data-android-immersive]):not([data-android-statusbar])_&]:block"
        />
        <ClientLanguageProvider>
        <AuthProvider>
          <ServerStatusProvider>
            <ScrollRestoration />
            <Navbar />
            {/* Sin hover tras las barras fijadas arriba (también en el panel incrustado). */}
            <PinnedBarsShield />
            <MobileUserPageSwipeNavigation>
              <DesktopSideNavInset
                data-scroll-restoration-root
                className="relative min-h-[100svh] bg-black pb-[calc(5rem+var(--sv-safe-bottom,0px))] desktop:pb-0"
              >
                {/* Fichas abiertas desde la página por encima de ella, que
                    sigue viva debajo (ver OverlayRouteHost). */}
                <OverlayRouteHost overlay={overlay}>{children}</OverlayRouteHost>
              </DesktopSideNavInset>
            </MobileUserPageSwipeNavigation>
            <OutsideEmbed>
              <PwaManager />
              <PageScrollbar />
              {/* Vista previa al mantener pulsada una tarjeta (móvil). */}
              <MobileTitlePeek />
              {/* Historias de «Hoy»: por encima de las páginas, para volver a ellas con atrás. */}
              <TodayStoryHost />
              {/* Notas de RT y Letterboxd pedidas al tocar el enlace de una ficha. */}
              <RatingScoresPrefetch />
              {/* Listas y colecciones, pedidas al tocar su enlace en cualquier página. */}
              <ListDetailsPrefetch />
              <InAppNotifications />
              <OfflineManager />
              <LetterboxdAutoSync />
              <AndroidSessionClaim />
              <AndroidWidgetsLink />
              {/* Transición de atrás de la app de Android: avisa cuando la página anterior ya está pintada. */}
              <AndroidBackPaintSignal />
              {/* App de Android: compila al arrancar lo que pinta los modales. */}
              <AndroidGlassWarmup />
              <OfflineBanner />
              <UmamiAnalytics />
            </OutsideEmbed>
          </ServerStatusProvider>
        </AuthProvider>
        </ClientLanguageProvider>
      </body>
    </html>
  );
}
