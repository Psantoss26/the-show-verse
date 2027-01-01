// content.js — Observador de reproducción universal para The Show Verse.
//
// Detección Media-Session-first (detection-core.js) + refinadores opcionales por
// plataforma (platform-enhancers.js). Funciona en cualquier sitio donde se
// inyecte (lista curada del manifest + sitios añadidos por el usuario). La
// resolución a TMDb y la deduplicación ocurren en el servidor.
(function () {
  const POLL_MS = 2000;
  // Umbral para contar como visionado real (añadir al historial). El indicador de
  // acceso rápido ya NO depende de esto: sale en la ficha del título vía resolveOnly.
  const MIN_WATCH_SECONDS = 15;
  const DEBUG_THROTTLE_MS = 15000;
  // Cada cuánto se envía el progreso de reproducción (posición/duración) para
  // "Continuar viendo". Al 90% el servidor lo marca como visto automáticamente.
  const PROGRESS_PING_MS = 30000;
  // Película identificada (ver keepFilmIdentity): duración mínima, margen para dar
  // por igual la del vídeo y tiempo tras el que su identidad ya no se discute.
  const FILM_MIN_SEC = 70 * 60;
  const FILM_DURATION_MARGIN_SEC = 2;
  const FILM_SETTLE_MS = 10 * 60_000;
  // Mismo umbral que aplica el servidor para dar un título por visto.
  const COMPLETE_AT = 0.9;

  const D = self.TSVDetection;
  const E = self.TSVEnhancers;
  const R = self.TSVSyncReliability;
  if (!D || !R) {
    console.warn("[The Show Verse] detection-core.js no está cargado; sync inactivo.");
    return;
  }

  // Nombre legible de la plataforma según el host (para logs/UI). Si no está en
  // la lista, se usa el propio host (sitios añadidos por el usuario).
  const PLATFORM_NAMES = {
    "netflix.com": "Netflix",
    "primevideo.com": "Prime Video",
    amazon: "Prime Video",
    "max.com": "Max",
    "hbomax.com": "HBO Max",
    "disneyplus.com": "Disney+",
    "plex.tv": "Plex",
    "crunchyroll.com": "Crunchyroll",
    "movistarplus.es": "Movistar+",
    "tv.apple.com": "Apple TV+",
    "filmin.es": "Filmin",
    "skyshowtime.com": "SkyShowtime",
    "pluto.tv": "Pluto TV",
    "rakuten.tv": "Rakuten TV",
    "atresplayer.com": "Atresplayer",
    "rtve.es": "RTVE",
  };

  function platformInfo(host) {
    const h = String(host || "").replace(/^www\./, "");
    for (const key in PLATFORM_NAMES) {
      if (h.includes(key)) return { id: key.split(".")[0], name: PLATFORM_NAMES[key] };
    }
    return { id: h, name: h };
  }

  // Nombres de plataforma "a secas" — nunca deben usarse como título: buscar
  // "Netflix" en TMDb devuelve una película basura ("Netflix Tudum 2025"…). La
  // lista viva está en detection-core (una sola fuente, compartida con la señal de
  // reproducción); aquí solo se añaden los nombres que salen de PLATFORM_NAMES.
  const EXTRA_NAME_SET = new Set(
    Object.values(PLATFORM_NAMES).map((s) =>
      s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
    ),
  );
  function isBarePlatformName(t) {
    if (D.isBarePlatformName(t)) return true;
    return EXTRA_NAME_SET.has(
      String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
    );
  }

  // Último título BUENO por vídeo. El overlay de título de Netflix (y otros) se
  // oculta durante la reproducción y el elemento desaparece del DOM; sin esto
  // caeríamos al título de la pestaña (a menudo solo "Netflix"). Se cachea cuando
  // el overlay está visible y se reutiliza mientras se ve el mismo vídeo.
  let lastGood = null;

  // ---- Indicador de acceso rápido a la página de detalles de The Show Verse ----
  // Widget flotante en el lateral que aparece cuando el título se resuelve, con un
  // enlace directo a su página de detalles. Se construye por DOM+estilos JS dentro
  // de un Shadow DOM: aislado del CSS del sitio y sin chocar con su CSP.
  const INDICATOR_HOST_ID = "tsv-quick-access-host";
  let indicatorEnabled = true; // se lee de storage al iniciar
  let indicatorDismissedUrl = null; // URL ocultada por el usuario (no re-mostrar)
  let indicatorCurrentUrl = null; // URL visible ahora (evita reconstruir en bucle)
  let lastBrowseKey = null; // dedup del indicador de FICHA (resolveOnly)
  // Reintentos de la ficha abierta si su petición falla (cada vez más espaciados).
  const BROWSE_MAX_RETRIES = 3;
  let browseRetries = 0;
  let browseRetryAt = null; // null = no hay reintento pendiente
  // Textos marcados como «no había ninguna ficha» (ver background.js).
  let learnedNotATitle = null;

  // Señal de la FICHA que se está viendo (navegando, sin reproducir): título y,
  // si la página lo dice, tipo, serie y temporada/episodio. Ver browse-detection.js.
  const B = self.TSVBrowse;
  // Durante la reproducción se usa cada 2 s para completar la señal: se recalcula
  // como mucho cada 10 s o al cambiar de página (recorre el DOM).
  let browseCache = null;
  function cachedBrowsingSignal() {
    const now = Date.now();
    if (!browseCache || browseCache.href !== location.href || now - browseCache.at > 10000) {
      let value = null;
      try {
        value = detectBrowsingSignal();
      } catch {
        value = null;
      }
      browseCache = { href: location.href, at: now, value };
    }
    return browseCache.value;
  }
  function detectBrowsingSignal() {
    if (!B) return null;
    return B.detectBrowsingSignal({
      doc: document,
      href: location.href,
      platformId,
      platformName,
      isBareName: isBarePlatformName,
      viewportHeight: self.innerHeight || 1080,
    });
  }

  // La petición de la ficha falló: se repite más tarde, unas pocas veces. También
  // un 404, que es lo que responde el servidor si TMDb no contestó. No se repite
  // si el texto no es un título (422) ni sin conectar o en pausa (sin `status`).
  function scheduleBrowseRetry(key, status, transportFailed) {
    if (key !== lastBrowseKey || browseRetries >= BROWSE_MAX_RETRIES) return;
    const retryable = transportFailed || status === 0 || status === 404 || status === 429 || status >= 500;
    if (retryable) browseRetryAt = Date.now() + R.retryDelay(browseRetries++, status || 0);
  }

  // Muestra el indicador de acceso rápido para la FICHA actual, resolviendo el
  // título contra TMDb en modo resolveOnly (NO añade nada al historial).
  function maybeShowBrowsingIndicator() {
    if (!indicatorEnabled || syncPaused) return;
    let sig = detectBrowsingSignal();
    if (!sig || !sig.mainTitle) return;
    if (isNetflix) {
      const titleId = NX.detailIdFromUrl(location.href);
      if (titleId) {
        const entry = netflixDetailEntry(titleId);
        // Unos segundos como mucho: sin metadatos se resuelve con la ficha.
        if (entry.status === "pending" && Date.now() - entry.at < NETFLIX_META_WAIT_MS) return;
        if (entry.meta) sig = NX.applyDetailMetadata(sig, entry.meta);
      }
    }
    const title = sig.mainTitle;
    // El usuario ya corrigió esto como «no había ninguna ficha»: ni se consulta.
    if (D.isLearnedNotATitle(learnedNotATitle, platformId, sig.showName || title)) return;
    // El año, el tipo y el título original van en la clave: si los metadatos de
    // Netflix llegan después de resolver sin ellos (tardan más de la espera), la
    // ficha se resuelve otra vez con ellos. Sin el año, «Orgullo y prejuicio» de
    // 2026 se quedaba como la miniserie de 1995.
    const key = `${platformId}:browse:${sig.showName || title}:${sig.season ?? ""}:${sig.episode ?? ""}`
      + `:${sig.releaseYear || ""}:${sig.mediaTypeHint || ""}:${sig.originalTitle || ""}`;
    if (key === lastBrowseKey) {
      // Ya pedida para esta ficha: solo se repite si falló y ya toca.
      if (browseRetryAt == null || Date.now() < browseRetryAt) return;
    } else {
      browseRetries = 0;
    }
    browseRetryAt = null;
    lastBrowseKey = key;
    try {
      chrome.runtime.sendMessage(
        {
          action: "syncWatch",
          platform: platformId,
          platformName,
          mainTitle: title,
          showName: sig.showName || "",
          // Película según la ficha (JSON-LD o ruta): el servidor no la busca como serie.
          movieTitle: sig.movieTitle || "",
          releaseYear: sig.releaseYear || undefined,
          mediaTypeHint: sig.mediaTypeHint || undefined,
          // Título original (metadatos de la plataforma) para confirmar el resultado.
          originalTitle: sig.originalTitle || undefined,
          episodeName: sig.episodeName || "",
          season: sig.season,
          episode: sig.episode,
          subTitle: "",
          tabTitle: document.title,
          resolveOnly: true,
          detectionKind: "detail",
        },
        (response) => {
          noteResolve("detail", sig, response);
          if (!extensionAlive()) return;
          if (chrome.runtime.lastError) {
            scheduleBrowseRetry(key, 0, true);
            return;
          }
          if (!response?.success) {
            scheduleBrowseRetry(key, response?.status, !response);
            return;
          }
          if (
            response &&
            response.success &&
            response.synced &&
            response.synced.tmdbId &&
            response.origin
          ) {
            const url = D.buildDetailsUrl(response.origin, response.synced);
            if (url) {
              showIndicator({
                url,
                title: response.synced.title || title,
                posterPath: response.synced.cardPosterPath || response.synced.posterPath,
                correctUrl: correctionUrl(response.origin, response.synced.detectionId),
              });
            }
          }
        },
      );
    } catch (e) {
      lastBrowseKey = null;
    }
  }

  function hideIndicator() {
    const host = document.getElementById(INDICATOR_HOST_ID);
    if (host) host.remove();
    indicatorCurrentUrl = null;
  }

  // Página de The Show Verse para corregir una detección (si el servidor la
  // registró: los servidores antiguos no devuelven `detectionId`).
  function correctionUrl(origin, detectionId) {
    if (!origin || !detectionId) return null;
    return `${String(origin).replace(/\/+$/, "")}/detections/${encodeURIComponent(detectionId)}`;
  }

  // Logo oficial de The Show Verse (recurso accesible de la extensión: las
  // plataformas no pueden bloquearlo con su CSP).
  function officialLogoUrl() {
    try {
      return chrome.runtime.getURL("icon-48.png");
    } catch {
      return "";
    }
  }

  // Ficha de detección: póster de TMDb (en inglés, como la ficha de la web:
  // `cardPosterPath` del servidor) como protagonista, sin texto encima, «Ver ficha» y, si el
  // servidor registró la detección, «¿No es correcto?». Aspecto y marcado en
  // indicator-card.js; aquí solo se monta en un Shadow DOM y se le da vida.
  function showIndicator({ url, title, posterPath, correctUrl }) {
    if (!indicatorEnabled || !url) return;
    if (url === indicatorDismissedUrl) return; // el usuario lo ocultó para este título
    if (url === indicatorCurrentUrl && document.getElementById(INDICATOR_HOST_ID)) return;
    const Card = self.TSVIndicatorCard;
    if (!Card) return;

    const prev = document.getElementById(INDICATOR_HOST_ID);
    if (prev) prev.remove();

    // Esquina superior derecha, superpuesto a todo (z-index máximo).
    const host = document.createElement("div");
    host.id = INDICATOR_HOST_ID;
    Object.assign(host.style, {
      position: "fixed",
      top: "18px",
      right: "18px",
      zIndex: "2147483647",
      pointerEvents: "none",
    });

    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = Card.CSS;
    shadow.appendChild(style);

    const wrap = document.createElement("div");
    wrap.className = "tsv-wrap";
    wrap.innerHTML = Card.buildMarkup({
      title,
      // w500: nítido a 2x hasta los 260 px de ancho de la ficha.
      posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : "",
      logoUrl: officialLogoUrl(),
      detailsUrl: url,
      canCorrect: Boolean(correctUrl),
    });

    let closing = false;
    const close = (dismissForPage) => {
      if (closing) return;
      closing = true;
      if (dismissForPage) indicatorDismissedUrl = url;
      wrap.classList.remove("show");
      setTimeout(() => {
        if (host.isConnected) host.remove();
        if (indicatorCurrentUrl === url) indicatorCurrentUrl = null;
      }, 300); // espera a la animación de salida
    };

    // Los enlaces abren la ficha en otra pestaña por sí mismos; aquí solo se cierra.
    wrap.querySelectorAll('[data-action="open"]').forEach((link) => {
      link.addEventListener("click", () => close(false));
    });
    const closeBtn = wrap.querySelector('[data-action="close"]');
    if (closeBtn) closeBtn.addEventListener("click", () => close(true));

    // «¿No es correcto?»: abre la corrección de ESTA detección en The Show Verse
    // («no había ficha» o «el título es otro») y no vuelve a mostrar este título.
    const fix = wrap.querySelector('[data-action="correct"]');
    if (fix && correctUrl) {
      fix.addEventListener("click", (e) => {
        e.stopPropagation();
        try {
          window.open(correctUrl, "_blank", "noopener,noreferrer");
        } catch {
          /* noop */
        }
        close(true);
      });
    }

    // Autocierre: la barra dorada es la cuenta atrás (CSS, se pausa con el ratón
    // o el foco dentro) y su final cierra la ficha.
    const timer = wrap.querySelector(".tsv-timer");
    if (timer) timer.addEventListener("animationend", () => close(false));

    const imgNode = wrap.querySelector(".tsv-poster-img");
    if (imgNode) {
      imgNode.addEventListener("error", () => {
        const posterNode = wrap.querySelector(".tsv-poster");
        if (posterNode) posterNode.classList.add("no-image");
      });
    }

    shadow.appendChild(wrap);
    (document.documentElement || document.body).appendChild(host);
    indicatorCurrentUrl = url;

    // Dispara la animación de entrada en el siguiente frame.
    requestAnimationFrame(() => {
      wrap.classList.add("show");
    });
  }


  // ---- Reproductor en un iframe de otro origen (Crunchyroll) ----
  // En Crunchyroll web el <video> vive en un iframe (static.crunchyroll.com) que
  // no sabe qué se está viendo, y el título (serie, episodio, JSON-LD, /watch/<id>)
  // está en la página principal, que no tiene vídeo. Cada mitad por su cuenta
  // fallaba: la página solo veía una ficha y el iframe un vídeo sin título, así
  // que nunca se enviaba progreso. El iframe pasa a ser un mero "informador" del
  // estado del vídeo y la página principal compone la señal con ambas mitades.
  // Solo se activa en estas plataformas: el resto sigue exactamente igual.
  const FRAME_BRIDGE_PLATFORMS = { crunchyroll: /(^|\.)crunchyroll\.com$/i };
  const FRAME_BRIDGE_SOURCE = "tsv-player-frame";
  // Sin noticias del iframe durante este tiempo = ya no hay reproductor.
  const REMOTE_VIDEO_TTL_MS = 6000;
  const isSubframe = (() => {
    try {
      return window.top != null && window.self !== window.top;
    } catch (e) {
      return true; // acceso a top bloqueado: solo pasa dentro de un iframe
    }
  })();
  let remoteVideo = null; // último estado recibido del iframe del reproductor

  // Estado del vídeo del iframe como si fuera un <video> local (solo lo que se
  // lee de él). La posición se extrapola desde el último aviso.
  function remoteVideoProxy() {
    const r = remoteVideo;
    if (!r || Date.now() - r.at > REMOTE_VIDEO_TTL_MS) return null;
    // Navegación dentro de la SPA (otro episodio, vuelta a la ficha): el estado
    // era del contenido anterior. El nuevo reproductor avisará enseguida.
    if (r.href !== location.href) return null;
    const elapsed = r.paused || r.ended ? 0 : (Date.now() - r.at) / 1000;
    const currentTime = Math.min(r.duration, r.currentTime + Math.max(0, elapsed));
    return {
      remote: true,
      readyState: 4,
      duration: r.duration,
      currentTime,
      clientWidth: r.width,
      clientHeight: r.height,
      mediaSession: r.mediaSession,
      addEventListener() {}, // pausa/fin llegan por mensaje (ver onFrameMessage)
    };
  }

  // Devuelve el <video> principal en reproducción (reproductor real grande).
  // Con all_frames evitamos miniaturas/anuncios de frames laterales exigiendo
  // un tamaño mínimo de reproductor.
  function getMainVideo() {
    const local = getLocalMainVideo();
    if (local || isSubframe || !bridgeEnabled) return local;
    return remoteVideoProxy();
  }

  // Vídeos que nunca son lo que se está viendo: el avance que Prime Video
  // reproduce solo en la ficha (lo excluye igual Universal Trakt Scrobbler).
  const PREVIEW_VIDEO_SELECTOR = ".tst-video-overlay-player-html5";
  function getLocalMainVideo() {
    const videos = Array.from(document.querySelectorAll("video")).filter(
      (v) =>
        !(v.matches && v.matches(PREVIEW_VIDEO_SELECTOR)) &&
        v.readyState > 0 &&
        isFinite(v.duration) &&
        v.duration > 0 &&
        v.clientWidth >= 320 &&
        v.clientHeight >= 180,
    );
    if (!videos.length) return null;
    videos.sort(
      (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
    );
    return videos[0];
  }

  // Metadatos crudos de Media Session (título/artista/álbum/carátulas).
  function mediaSessionRaw() {
    try {
      const m = navigator.mediaSession && navigator.mediaSession.metadata;
      if (!m) return null;
      return {
        title: m.title || "",
        artist: m.artist || "",
        album: m.album || "",
        artwork: Array.isArray(m.artwork)
          ? m.artwork.map((a) => ({ src: a.src, sizes: a.sizes }))
          : [],
      };
    } catch (e) {
      return null;
    }
  }

  const { id: platformId, name: platformName } = platformInfo(location.hostname);
  const bridgeRe = FRAME_BRIDGE_PLATFORMS[platformId];
  const bridgeEnabled = Boolean(
    bridgeRe && bridgeRe.test(String(location.hostname || "").replace(/^www\./, "")),
  );
  // Iframe del reproductor de una plataforma con puente: solo informa del vídeo.
  const reporterOnly = bridgeEnabled && isSubframe;
  console.log(`[The Show Verse] Observador universal activo (${platformName}).`);

  let lastKey = null;
  let generation = 0;
  let resolving = false;
  let resolved = false;
  let attempts = 0;
  let retryAt = 0;
  let lastQueuedObservationAt = 0;
  let lastPlaybackSignal = null;
  let lastDebug = 0;
  let pollTimer = null;
  let syncPaused = false;
  // Progreso: entidad resuelta del contenido en curso (para enviar posición sin
  // volver a resolver) + control de cadencia de los pings.
  let currentSynced = null;
  let currentSyncedKey = null;
  // Película ya identificada en este reproductor: { key, signal, since }. Ver
  // keepFilmIdentity. Sobrevive a que se complete (currentSynced pasa a null).
  let filmLock = null;
  // La última señal se corrigió con filmLock: el <video> puede ser otro.
  let filmHeld = false;
  let lastProgressPingAt = 0;
  // Último punto VISTO del contenido en curso ({key, positionSec, durationSec}).
  // Hace falta para dos cosas: volcar el punto del episodio ANTERIOR cuando
  // encadena el siguiente (para entonces el <video> ya marca el nuevo, así que su
  // currentTime no sirve), y evitar que una lectura peor haga retroceder el
  // progreso al salir.
  let lastSeenProgress = null;
  // Vídeo al que ya hemos enganchado los listeners de pausa/fin (para guardar el
  // punto exacto al salir sin duplicar listeners).
  let listenedVideo = null;

  // ---- Netflix desde su reproductor y sus metadatos (ver netflix-source.js) ----
  // netflix-page.js (mundo de la página) publica qué vídeo suena; con su id se
  // piden los metadatos (serie, temporada y episodio numerados, o película con
  // año), que mandan sobre lo que se lee del DOM. Sin ellos, todo sigue como antes.
  const NX = self.TSVNetflix;
  const isNetflix = Boolean(NX && NX.HOST_RE.test(location.hostname) && !isSubframe);
  const NETFLIX_PLAYER_TTL_MS = 5000;
  // Cuánto se espera a los metadatos antes de resolver con el DOM.
  const NETFLIX_META_WAIT_MS = 6000;
  const NETFLIX_META_RETRY_MS = 60000;
  let netflixPlayer = null;
  // id de vídeo → { status: 'pending' | 'ok' | 'failed', meta, at }
  const netflixMeta = new Map();

  if (isNetflix) {
    try {
      window.addEventListener("message", (event) => {
        if (event.source !== window) return;
        const state = NX.parsePlayerMessage(event.data);
        if (state) netflixPlayer = { ...state, at: Date.now() };
      });
    } catch {
      /* entorno sin window: ignoramos */
    }
  }

  // Vídeo que suena según el reproductor; la URL si el reproductor no ha hablado.
  // Fuera de /watch/ no hay vídeo (los avances del catálogo no cuentan).
  function netflixVideoId() {
    const fromUrl = NX.watchIdFromPath(location.pathname);
    if (!fromUrl) return null;
    const fresh = netflixPlayer && Date.now() - netflixPlayer.at < NETFLIX_PLAYER_TTL_MS;
    return fresh ? netflixPlayer.videoId : fromUrl;
  }

  async function fetchNetflixMetadata(videoId, buildId, parse = NX.parseMetadata) {
    for (const url of NX.metadataUrls(videoId, buildId)) {
      try {
        const res = await fetch(url, { credentials: "include", cache: "no-store" });
        if (!res.ok) continue;
        const meta = parse(await res.json(), videoId);
        if (meta) return meta;
      } catch {
        /* siguiente variante de la URL */
      }
    }
    return null;
  }

  // Entrada de metadatos del vídeo; la primera vez (o tras un fallo antiguo) los pide.
  function netflixMetadataEntry(videoId) {
    const now = Date.now();
    let entry = netflixMeta.get(videoId);
    if (!entry || (entry.status === "failed" && now - entry.at > NETFLIX_META_RETRY_MS)) {
      entry = { status: "pending", meta: null, at: now };
      netflixMeta.set(videoId, entry);
      const pending = entry;
      fetchNetflixMetadata(videoId, netflixPlayer?.buildId || null).then((meta) => {
        pending.status = meta ? "ok" : "failed";
        pending.meta = meta;
        pending.at = Date.now();
        if (!meta) console.log(`[The Show Verse] Netflix: sin metadatos para ${videoId}; se usa el reproductor.`);
      });
    }
    return entry;
  }

  // Metadatos de la FICHA abierta (`?jbv=<id>` o `/title/<id>`): año, tipo y el
  // título en inglés, que suele ser el original («The Holiday» donde la ficha
  // dice «Vacaciones») y con el que el servidor confirma cuál de los homónimos es.
  const netflixDetailMeta = new Map();
  function netflixDetailEntry(titleId) {
    const now = Date.now();
    let entry = netflixDetailMeta.get(titleId);
    if (!entry || (entry.status === "failed" && now - entry.at > NETFLIX_META_RETRY_MS)) {
      entry = { status: "pending", meta: null, at: now };
      netflixDetailMeta.set(titleId, entry);
      const pending = entry;
      fetchNetflixMetadata(titleId, netflixPlayer?.buildId || null, NX.parseDetailMetadata).then((meta) => {
        pending.status = meta ? "ok" : "failed";
        pending.meta = meta;
        pending.at = Date.now();
      });
    }
    return entry;
  }

  // ---- Diagnóstico (ver diagnostic-capture.js) ----
  // La ventana de la extensión ejecuta self.__tsvDiagnostic() en cada marco de la
  // pestaña («Capturar diagnóstico») y descarga el resultado. Aquí se guarda la
  // última respuesta del servidor para que la captura diga qué se resolvió.
  let lastResolve = null;
  function noteResolve(kind, request, response) {
    let transportError = null;
    try {
      transportError = chrome.runtime.lastError?.message || null;
    } catch {
      transportError = null;
    }
    lastResolve = {
      at: new Date().toISOString(),
      kind,
      request: request || null,
      success: Boolean(response?.success),
      status: response?.status ?? null,
      error: response?.error || transportError,
      synced: response?.synced || null,
    };
  }

  self.__tsvDiagnostic = () => {
    const DX = self.TSVDiagnostic;
    if (!DX) return { error: "diagnostic-capture.js no está cargado" };
    const safe = (fn) => {
      try {
        return fn();
      } catch (e) {
        return { error: String(e?.message || e) };
      }
    };
    const video = safe(() => getMainVideo());
    const mediaSession = safe(() => mediaSessionRaw());
    if (mediaSession && Array.isArray(mediaSession.artwork)) {
      mediaSession.artwork = mediaSession.artwork.map((a) => ({ src: DX.sanitizeUrl(a.src), sizes: a.sizes }));
    }
    const netflixEntry = isNetflix && netflixPlayer?.videoId ? netflixMeta.get(netflixPlayer.videoId) : null;
    return {
      captureVersion: DX.CAPTURE_VERSION,
      extensionVersion: safe(() => chrome.runtime.getManifest().version),
      capturedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      frame: { top: !isSubframe, reporterOnly },
      platform: { id: platformId, name: platformName },
      page: {
        host: location.hostname,
        url: DX.sanitizeUrl(location.href),
        tabTitle: document.title,
        mediaSession,
        video: DX.describeVideo(video && !video.error ? video : null),
        videoCount: safe(() => document.querySelectorAll("video").length),
        viewport: { width: self.innerWidth, height: self.innerHeight },
        dom: safe(() => DX.serializeDom(document.documentElement, {
          measure: (node) => {
            const rect = node.getBoundingClientRect();
            return { top: rect.top, width: rect.width, height: rect.height, fontSize: parseFloat(getComputedStyle(node).fontSize) || 0 };
          },
        })),
      },
      detection: {
        // La señal se construye ahora mismo, con el mismo código del sondeo.
        signal: safe(() => buildSignal()),
        lastPlaybackSignal,
        lastGood,
        browse: safe(() => detectBrowsingSignal()),
        lastResolve,
        currentSynced,
        resolved,
        attempts,
        syncPaused,
      },
      netflix: isNetflix
        ? { player: netflixPlayer, metadataStatus: netflixEntry?.status || null, metadata: netflixEntry?.meta || null }
        : null,
    };
  };

  // Comprueba que el contexto de la extensión siga vivo. Tras recargar/actualizar
  // la extensión, el content script antiguo queda huérfano y `chrome.runtime`
  // pasa a ser undefined: acceder a él lanza y rompería cada tick.
  function extensionAlive() {
    try {
      return Boolean(
        typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id,
      );
    } catch (e) {
      return false;
    }
  }

  function stop() {
    if (pollTimer != null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function start() {
    if (pollTimer == null && !syncPaused) {
      pollTimer = setInterval(tick, POLL_MS);
    }
  }

  // Construye el PlaybackSignal a partir de las señales de la página, o null si
  // no hay reproducción real (sin vídeo grande o por debajo del umbral).
  function buildSignal() {
    const video = getMainVideo();
    if (!video || video.currentTime < MIN_WATCH_SECONDS) return null;

    let signal = D.composePlaybackSignal({
      host: location.hostname,
      url: location.href,
      contentId: null,
      // El iframe del reproductor puede ser quien publique la Media Session.
      mediaSession: mediaSessionRaw() || (video.remote ? video.mediaSession : null),
      tabTitle: document.title,
      durationSec: isFinite(video.duration) ? Math.round(video.duration) : undefined,
      positionSec: Math.round(video.currentTime),
      doc: document,
      enhance: E ? E.enhance : null,
    });

    if (isNetflix) {
      const videoId = netflixVideoId();
      if (videoId) {
        signal.contentId = videoId;
        const entry = netflixMetadataEntry(videoId);
        if (entry.meta) signal = NX.applyMetadata(signal, entry.meta);
      }
    }

    // Cache del último título bueno para ESTE vídeo: si ahora tenemos serie/peli
    // (overlay visible) lo guardamos; si no (overlay oculto, elemento fuera del
    // DOM) lo recuperamos, evitando caer al título de la pestaña ("Netflix").
    const cid = signal.contentId;
    if (cid && (signal.showName || signal.movieTitle)) {
      lastGood = {
        contentId: cid,
        showName: signal.showName,
        movieTitle: signal.movieTitle,
        episodeName: signal.episodeName,
        season: signal.season,
        episode: signal.episode,
      };
    } else if (cid && lastGood && lastGood.contentId === cid) {
      signal.showName = signal.showName || lastGood.showName;
      signal.movieTitle = signal.movieTitle || lastGood.movieTitle;
      signal.episodeName = signal.episodeName || lastGood.episodeName;
      if (signal.season == null) signal.season = lastGood.season;
      if (signal.episode == null) signal.episode = lastGood.episode;
    }

    // Completa por JSON-LD y, en último recurso, por el título de la pestaña.
    const filled = D.fillMissingTitles(signal, {
      doc: document,
      tabTitle: document.title,
      platformName,
    });
    // Y con la ficha de la misma página (tipo, año, serie y números), si la hay.
    return keepFilmIdentity(B ? B.enrichPlaybackSignal(filled, cachedBrowsingSignal()) : filled);
  }

  // Una película no se convierte en otra cosa mientras suena. Al acabar, las
  // plataformas pintan el «T1:E1» o el título de lo siguiente encima del mismo
  // vídeo, y «Little Women» (2019) pasaba a ser el episodio 1 de «Tales of Little
  // Women». Con la película ya resuelta, manda el vídeo: si dura lo mismo es el
  // mismo, diga lo que diga la pantalla, y se sigue guardando su posición.
  // Los metadatos de Netflix sí mandan: identifican el vídeo que suena.
  function keepFilmIdentity(signal) {
    filmHeld = false;
    if (!filmLock || signal.identitySource === "netflix_metadata") return signal;
    const film = filmLock.signal;
    if (R.contentKey(platformId, signal) === filmLock.key) {
      film.positionSec = signal.positionSec;
      return signal;
    }
    const titleOf = (s) => String(s.showName || s.movieTitle || s.tabTitle || "").trim().toLowerCase();
    const sameTitle = titleOf(signal) === titleOf(film);
    const sameId = Boolean(film.contentId) && signal.contentId === film.contentId;
    const seriesEvidence = Boolean(signal.showName || signal.episodeName)
      || signal.season != null || signal.episode != null;
    const duration = Number(signal.durationSec) || 0;
    const sameVideo = duration > 0
      ? Math.abs(duration - film.durationSec) <= FILM_DURATION_MARGIN_SEC
      : sameId;

    let held;
    if (sameVideo) {
      // Un episodio largo puede leerse al principio como película: durante los
      // primeros minutos, la serie o el nombre del episodio aún corrigen.
      const settled = Date.now() - filmLock.since >= FILM_SETTLE_MS;
      held = settled
        ? seriesEvidence || !sameTitle
        : sameTitle && seriesEvidence && !signal.episodeName;
      if (held) film.positionSec = signal.positionSec;
    } else {
      // Otro vídeo (avance, adelanto de lo siguiente) en la misma página y con el
      // mismo título: ni se identifica ni su posición es la de la película.
      held = sameId && sameTitle && seriesEvidence;
    }
    if (!held) return signal;
    filmHeld = true;
    if (lastGood && lastGood.contentId === film.contentId) {
      lastGood = { contentId: film.contentId, showName: film.showName, movieTitle: film.movieTitle,
        episodeName: film.episodeName, season: film.season, episode: film.episode };
    }
    return { ...film };
  }

  // Envía el progreso (posición/duración) del contenido ya resuelto, como mucho
  // una vez cada PROGRESS_PING_MS. El servidor hace upsert de "Continuar viendo"
  // y, al 90%, lo marca como visto y responde completed:true (dejamos de sondear).
  function maybeSendProgress(signal, key) {
    if (!currentSynced || currentSyncedKey !== key) return;
    const dur = Number(signal.durationSec);
    const pos = Number(signal.positionSec);
    if (!isFinite(dur) || dur <= 0 || !isFinite(pos) || pos < 0) return;
    // Se recuerda SIEMPRE, aunque el ping se corte por cadencia: es el punto que
    // se volcará si el contenido cambia antes del siguiente envío.
    lastSeenProgress = { key, positionSec: pos, durationSec: dur };
    const now = Date.now();
    if (now - lastProgressPingAt < PROGRESS_PING_MS) return;
    lastProgressPingAt = now;
    const synced = currentSynced;
    // El servidor marca como visto al 90% y saca el título de "Continuar viendo".
    // Este ping es el que cruza el umbral, así que después ya no hay nada que
    // enviar de este contenido. Hace falta decidirlo AQUÍ: el service worker
    // encola el envío y responde "guardado en cola" sin esperar al servidor, por
    // lo que su respuesta nunca trae `completed` y sin esto se seguía sondeando
    // un episodio ya terminado hasta cambiar de contenido.
    const crossesCompletion = pos / dur >= COMPLETE_AT;
    try {
      chrome.runtime.sendMessage(
        {
          action: "syncProgress",
          tmdbId: synced.tmdbId,
          mediaType: synced.mediaType,
          season: synced.season,
          episode: synced.episode,
          title: synced.title,
          posterPath: synced.posterPath,
          platform: platformId,
          positionSeconds: Math.round(pos),
          runtimeSeconds: Math.round(dur),
          confidence: synced.confidence,
          // Enlaza el progreso con su detección: si el usuario la corrige, el
          // servidor mueve o borra lo guardado y redirige los pings siguientes.
          detectionId: synced.detectionId,
        },
        (resp) => {
          if (!extensionAlive() || currentSynced !== synced) return;
          if (chrome.runtime.lastError || !resp?.success) {
            // Service worker no respondió: reintentamos en el próximo ciclo.
            lastProgressPingAt = 0;
            return;
          }
          if (resp.completed || crossesCompletion) {
            // Ya marcado como visto (≥90%): dejamos de sondear este contenido.
            currentSynced = null;
            currentSyncedKey = null;
          }
        },
      );
    } catch (e) {
      lastProgressPingAt = 0;
    }
  }

  function queueObservation(signal, force = false) {
    if (!signal || syncPaused || !extensionAlive()) return;
    if (!force && Date.now() - lastQueuedObservationAt < PROGRESS_PING_MS) return;
    lastQueuedObservationAt = Date.now();
    try {
      chrome.runtime.sendMessage({ action: "queuePlayback", ...signal, platform: platformId,
        mainTitle: signal.showName || signal.movieTitle || signal.tabTitle }, response => {
        if (extensionAlive() && (chrome.runtime.lastError || !response?.success)) lastQueuedObservationAt = 0;
      });
    } catch { lastQueuedObservationAt = 0; }
  }

  // Envío INMEDIATO del progreso (ignora la cadencia): al pausar, terminar,
  // cambiar de pestaña o cerrar. Así se guarda el punto EXACTO de reproducción
  // al salir, sin esperar al siguiente ciclo de 30 s.
  function flushProgress() {
    if (syncPaused) return;
    if (reporterOnly) {
      reportFrameVideo("pause");
      return;
    }
    const liveSignal = buildSignal();
    if (liveSignal && R.contentKey(platformId, liveSignal) !== lastKey) {
      flushPreviousProgress();
      return;
    }
    if (!currentSynced || !currentSyncedKey) {
      queueObservation(liveSignal || lastPlaybackSignal, true);
      return;
    }
    const video = filmHeld ? null : getMainVideo();
    if (filmHeld) {
      lastSeenProgress = { key: currentSyncedKey, positionSec: liveSignal.positionSec, durationSec: liveSignal.durationSec };
    }
    const cache =
      lastSeenProgress && lastSeenProgress.key === currentSyncedKey
        ? lastSeenProgress
        : null;
    const point = D.pickProgressPoint(
      video
        ? {
            positionSec: video.currentTime,
            durationSec: isFinite(video.duration) ? video.duration : 0,
          }
        : null,
      cache,
    );
    if (!point) return;
    lastProgressPingAt = 0; // salta el throttle
    maybeSendProgress(point, currentSyncedKey);
  }

  // Vuelca el punto del contenido que se DEJA de ver al encadenar el siguiente.
  // Sin esto, el episodio anterior se quedaba congelado en el último ping (hasta
  // 30 s antes de terminarlo): nunca cruzaba el 90%, así que ni se marcaba como
  // visto ni salía de "Continuar viendo". No sirve mirar el <video>: cuando
  // detectamos el cambio ya está reproduciendo el episodio nuevo.
  function flushPreviousProgress() {
    if (!currentSynced || !currentSyncedKey) {
      queueObservation(lastPlaybackSignal, true);
      return;
    }
    const cache = lastSeenProgress;
    if (!cache || cache.key !== currentSyncedKey) return;
    const point = D.pickProgressPoint(null, cache);
    if (!point) return;
    lastProgressPingAt = 0; // salta el throttle
    maybeSendProgress(point, currentSyncedKey);
  }

  // Engancha (una sola vez por elemento) los listeners de pausa/fin del vídeo
  // para volcar la posición justo al pausar o terminar.
  function ensureVideoListeners(video) {
    if (!video || video === listenedVideo) return;
    listenedVideo = video;
    try {
      video.addEventListener("pause", flushProgress);
      video.addEventListener("ended", flushProgress);
    } catch (e) {
      /* elemento no válido: se reintentará con el siguiente vídeo */
    }
  }

  function tick() {
    if (!extensionAlive()) {
      // Extensión recargada/actualizada: paramos este script huérfano. La
      // pestaña recuperará la sincronización al recargarse.
      stop();
      return;
    }
    if (syncPaused) {
      stop();
      return;
    }
    if (reporterOnly) {
      reportFrameVideo();
      return;
    }

    const signal = buildSignal();
    if (!signal) {
      // No hay reproducción real (estamos navegando por la FICHA del título):
      // mostramos el indicador de acceso rápido resolviendo el título en modo
      // resolveOnly, SIN añadir nada al historial.
      maybeShowBrowsingIndicator();
      return;
    }
    // Netflix: mientras llegan los metadatos del vídeo (unos segundos como mucho)
    // no se resuelve con el DOM, para que la detección no cambie de identidad a
    // mitad. Si no llegan, se sigue con lo que da el reproductor.
    if (isNetflix && signal.contentId && signal.identitySource !== "netflix_metadata") {
      const entry = netflixMeta.get(signal.contentId);
      if (entry?.status === "pending" && Date.now() - entry.at < NETFLIX_META_WAIT_MS) return;
    }
    const rawMain =
      signal && (signal.showName || signal.movieTitle || signal.tabTitle);
    // Nunca sincronizar un nombre de plataforma suelto ("Netflix"): es señal de
    // que no se ha capturado un título real; mejor esperar al siguiente ciclo.
    const mainTitle = rawMain && !isBarePlatformName(rawMain) ? rawMain : null;

    if (!mainTitle) {
      const now = Date.now();
      if (now - lastDebug > DEBUG_THROTTLE_MS) {
        lastDebug = now;
        console.log(
          `[The Show Verse] ${platformName}: reproducción detectada pero sin título legible.`,
        );
      }
      // Aun sin título de reproducción legible, probamos el indicador de ficha.
      maybeShowBrowsingIndicator();
      return;
    }

    const key = R.contentKey(platformId, signal);

    // Ya resolvimos este contenido: enviamos progreso (Continuar viendo + visto
    // al 90%). Va ANTES del corte por dedup para que siga latiendo cada ciclo.
    maybeSendProgress(signal, key);
    // Engancha pausa/fin del vídeo para volcar el punto exacto al salir.
    ensureVideoListeners(getMainVideo());

    if (key !== lastKey) {
      flushPreviousProgress();
      lastKey = key;
      generation++;
      resolving = false;
      resolved = false;
      attempts = 0;
      retryAt = 0;
      lastQueuedObservationAt = 0;
      currentSynced = null;
      currentSyncedKey = null;
      lastProgressPingAt = 0;
    }
    lastSeenProgress = { key, positionSec: signal.positionSec, durationSec: signal.durationSec };
    lastPlaybackSignal = signal;
    // También conserva puntos aún sin resolver: si se cierra la pestaña sin
    // red, la cola puede identificarlos y registrarlos al recuperar conexión.
    if (!resolved && attempts > 0) queueObservation(signal);
    if (resolved || resolving || Date.now() < retryAt) return;
    resolving = true;
    const requestGeneration = generation;

    try {
      chrome.runtime.sendMessage(
        {
          action: "syncWatch",
          platform: platformId,
          platformName,
          ...signal,
          // Retrocompat con el backend/route: mainTitle/subTitle.
          mainTitle,
          subTitle: signal.episodeName || "",
          // Reproducción real: solo RESOLVEMOS el título (para "Continuar viendo"
          // y el indicador). El "visto" ya no se marca al detectar, sino al 90%
          // mediante los pings de progreso.
          resolveOnly: true,
          detectionKind: "playback",
        },
        (response) => {
          noteResolve("playback", signal, response);
          if (!extensionAlive() || syncPaused || requestGeneration !== generation || key !== lastKey) return;
          resolving = false;
          if (chrome.runtime.lastError || !response?.success || !response?.synced?.tmdbId) {
            retryAt = Date.now() + R.retryDelay(attempts++, response?.status || 0);
            return;
          }
          resolved = true;
          if (response && response.success) {
            // Acceso rápido: si el título se resolvió, mostramos el indicador con
            // enlace directo a su página de detalles en The Show Verse y
            // empezamos a enviar el progreso de reproducción.
            const synced = response.synced;
            if (synced && synced.tmdbId) {
              currentSynced = synced;
              currentSyncedKey = key;
              filmLock = synced.mediaType === "movie" && Number(signal.durationSec) >= FILM_MIN_SEC
                ? { key, signal: { ...signal }, since: Date.now() }
                : null;
              lastProgressPingAt = 0;
              if (lastSeenProgress?.key === key) maybeSendProgress(lastSeenProgress, key);
              if (response.origin) {
                const url = D.buildDetailsUrl(response.origin, synced);
                if (url) {
                  showIndicator({
                    url,
                    title: synced.title || mainTitle,
                    posterPath: synced.cardPosterPath || synced.posterPath,
                    correctUrl: correctionUrl(response.origin, synced.detectionId),
                  });
                }
              }
            }
          }
        },
      );
    } catch (e) {
      // Contexto invalidado justo al enviar: permitimos reintento y paramos.
      lastKey = null;
      stop();
    }
  }

  // Iframe del reproductor: manda a la página principal el estado del vídeo (y la
  // Media Session, si la publica aquí). No resuelve ni envía nada por su cuenta.
  let reportedVideo = null;
  function reportFrameVideo(eventName) {
    const video = getLocalMainVideo();
    if (!video) return;
    if (video !== reportedVideo) {
      reportedVideo = video;
      try {
        video.addEventListener("pause", () => reportFrameVideo("pause"));
        video.addEventListener("ended", () => reportFrameVideo("ended"));
      } catch (e) {
        /* elemento no válido: se reintentará con el siguiente vídeo */
      }
    }
    try {
      window.top.postMessage(
        {
          source: FRAME_BRIDGE_SOURCE,
          event: eventName || "tick",
          currentTime: video.currentTime,
          duration: video.duration,
          paused: Boolean(video.paused),
          ended: Boolean(video.ended),
          width: video.clientWidth,
          height: video.clientHeight,
          mediaSession: mediaSessionRaw(),
        },
        "*",
      );
    } catch (e) {
      /* sin acceso a la página principal: nada que hacer */
    }
  }

  // Página principal: recibe el estado del vídeo del iframe del reproductor. Solo
  // se aceptan mensajes de un iframe de la misma plataforma (mismo dominio base).
  function onFrameMessage(event) {
    const data = event && event.data;
    if (!data || data.source !== FRAME_BRIDGE_SOURCE) return;
    if (event.source === window) return;
    let originHost = "";
    try {
      originHost = new URL(event.origin).hostname;
    } catch (e) {
      return;
    }
    if (!bridgeRe.test(originHost)) return;
    const duration = Number(data.duration);
    const currentTime = Number(data.currentTime);
    if (!isFinite(duration) || duration <= 0 || !isFinite(currentTime) || currentTime < 0) return;
    remoteVideo = {
      at: Date.now(),
      href: location.href,
      currentTime,
      duration,
      paused: Boolean(data.paused),
      ended: Boolean(data.ended),
      width: Number(data.width) || 0,
      height: Number(data.height) || 0,
      mediaSession: data.mediaSession && typeof data.mediaSession === "object"
        ? data.mediaSession
        : null,
    };
    // Pausa/fin: guardar el punto exacto al momento, como con un <video> local.
    if (data.event === "pause" || data.event === "ended") flushProgress();
  }

  if (bridgeEnabled && !isSubframe) {
    try {
      window.addEventListener("message", onFrameMessage);
    } catch (e) {
      /* entorno sin window: ignoramos */
    }
  }

  function applyPausedState(paused) {
    syncPaused = Boolean(paused);
    generation++;
    resolving = false;
    if (syncPaused) {
      stop();
    } else {
      lastKey = null;
      start();
    }
  }

  try {
    chrome.storage.local.get(
      ["streamingSyncPaused", "indicatorEnabled", "tsvNotATitle"],
      (result) => {
        indicatorEnabled = result.indicatorEnabled !== false; // por defecto true
        learnedNotATitle = result.tsvNotATitle || null;
        applyPausedState(result.streamingSyncPaused);
      },
    );

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes.streamingSyncPaused) {
        applyPausedState(changes.streamingSyncPaused.newValue);
      }
      if (changes.netflixSyncToken) {
        generation++;
        lastKey = null;
        currentSynced = null;
        filmLock = null;
        lastPlaybackSignal = null;
        resolving = false;
        lastBrowseKey = null; // la ficha abierta se pide ya con la conexión nueva
      }
      if (changes.indicatorEnabled) {
        indicatorEnabled = changes.indicatorEnabled.newValue !== false;
        if (!indicatorEnabled) hideIndicator();
      }
      if (changes.tsvNotATitle) {
        learnedNotATitle = changes.tsvNotATitle.newValue || null;
        // Una ficha ya resuelta puede haber pasado a «no es un título».
        lastBrowseKey = null;
      }
    });
  } catch (e) {
    start();
  }

  // Guardado del punto de reproducción al SALIR: al ocultar la pestaña
  // (cambiar de pestaña/minimizar) y al descargar la página (cerrar/navegar).
  // visibilitychange es fiable; pagehide es el último recurso (best-effort).
  try {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushProgress();
    });
    window.addEventListener("pagehide", flushProgress);
  } catch (e) {
    /* entorno sin document/window: ignoramos */
  }
})();
