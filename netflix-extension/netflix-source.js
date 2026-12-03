/* eslint @typescript-eslint/no-require-imports: "off" -- Buildless extension modules also run in CommonJS tests. */
// netflix-source.js — Netflix desde su reproductor y sus metadatos, no desde el DOM.
//
// El título del reproductor de Netflix es texto que Netflix retira del DOM
// mientras se reproduce, y la temporada sale de un badge «T4:E5» que hay que
// separar del nombre de la serie. El propio reproductor sabe qué vídeo suena
// (`playerApp.getState()`), y con ese id la API de metadatos de Netflix devuelve
// la serie, la temporada y el episodio ya numerados (`seq`), o la película con
// su año. Este módulo (puro, patrón UMD como detection-core.js) contiene:
//   - lo que lee el script de la página (netflix-page.js, mundo MAIN);
//   - la validación de su mensaje en el content script;
//   - las URLs y el análisis de los metadatos;
//   - la fusión con la señal: los metadatos mandan sobre el DOM, y sin ellos la
//     señal del DOM queda intacta.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TSVNetflix = api;
})(typeof self !== "undefined" ? self : this, function () {
  const PLAYER_MESSAGE = "tsv-netflix-player";
  const HOST_RE = /(^|\.)netflix\.com$/i;
  const WATCH_PATH_RE = /^\/watch\/(\d+)/;
  const ID_RE = /^\d{1,15}$/;

  const idString = (value) => {
    const id = value == null ? "" : String(value);
    return ID_RE.test(id) ? id : null;
  };

  /**
   * Estado del reproductor a partir de `window.netflix` (lo ejecuta la página).
   * Prefiere la sesión que suena, luego la no pausada; ignora las que no tienen
   * duración (todavía cargando).
   */
  function readPlayerState(netflix) {
    let sessions = null;
    try {
      const state = netflix?.appContext?.state?.playerApp?.getState?.();
      sessions = state?.videoPlayer?.playbackStateBySessionId || null;
    } catch {
      return null;
    }
    if (!sessions || typeof sessions !== "object") return null;
    const all = Object.keys(sessions).map((k) => sessions[k]).filter((s) => s && Number(s.duration) > 0);
    const session = all.find((s) => s.playing) || all.find((s) => !s.paused) || all[0];
    const videoId = idString(session?.videoId);
    if (!videoId) return null;
    let buildId = null;
    try {
      const value = netflix?.reactContext?.models?.serverDefs?.data?.BUILD_IDENTIFIER;
      if (typeof value === "string" && /^[\w.-]{1,80}$/.test(value)) buildId = value;
    } catch {
      /* sin BUILD_IDENTIFIER: se usan las URLs que no lo necesitan */
    }
    return { videoId, paused: Boolean(session.paused), buildId };
  }

  /** Mensaje del script de la página validado, o null. */
  function parsePlayerMessage(data) {
    if (!data || data.source !== PLAYER_MESSAGE) return null;
    const videoId = idString(data.videoId);
    if (!videoId) return null;
    const buildId = typeof data.buildId === "string" && /^[\w.-]{1,80}$/.test(data.buildId) ? data.buildId : null;
    return { videoId, paused: Boolean(data.paused), buildId };
  }

  /**
   * Id del título de una FICHA de Netflix: la ventana de detalle del catálogo
   * (`?jbv=<id>`) o la página pública (`/title/<id>`). Null fuera de una ficha.
   */
  function detailIdFromUrl(href) {
    let url;
    try {
      url = new URL(String(href || ""));
    } catch {
      return null;
    }
    const jbv = idString(url.searchParams.get("jbv"));
    if (jbv) return jbv;
    return idString((url.pathname.match(/\/title\/(\d+)/) || [])[1]);
  }

  /** Id del vídeo de la URL del reproductor (`/watch/<id>`), o null. */
  function watchIdFromPath(pathname) {
    return (String(pathname || "").match(WATCH_PATH_RE) || [])[1] || null;
  }

  /**
   * URLs de metadatos a probar, en orden. `release` y `mre` no necesitan el
   * BUILD_IDENTIFIER; con él se prueban también las versionadas.
   */
  function metadataUrls(videoId, buildId) {
    const id = idString(videoId);
    if (!id) return [];
    const bases = ["https://www.netflix.com/nq/website/memberapi/release"];
    if (buildId) {
      bases.push(`https://www.netflix.com/nq/website/memberapi/${buildId}`);
      bases.push(`https://www.netflix.com/api/shakti/${buildId}`);
    }
    bases.push("https://www.netflix.com/api/shakti/mre");
    return bases.map((base) => `${base}/metadata?languages=en-US&movieid=${id}`);
  }

  const cleanText = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 300) : "");
  const positiveInt = (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  /**
   * Metadatos de un vídeo, o null si la respuesta no sirve.
   * Serie: { type:'show', videoId, showTitle, year, season, episode, absoluteEpisode,
   *   seasonEpisodeIndex, episodeTitle, hiddenEpisodeNumbers }
   * Película: { type:'movie', videoId, title, year }
   * En las colecciones (`hiddenEpisodeNumbers`) la numeración de Netflix no es la
   * de TMDb: temporada y episodio quedan null y vale el nombre del episodio.
   *
   * `absoluteEpisode` es la posición del episodio contando todas las temporadas
   * de Netflix en orden. Netflix parte temporadas que TMDb junta («Jujutsu
   * Kaisen»: su T2:E32 es el S1E32 de TMDb, que tiene una sola temporada) y a
   * veces numera de forma absoluta y a veces no; la posición vale en los dos
   * casos y el servidor la reparte por las temporadas de TMDb.
   *
   * `seasonEpisodeIndex` es la posición dentro de SU temporada de Netflix. Cuando
   * las temporadas de Netflix y de TMDb coinciden pero Netflix cuenta episodios
   * de más antes (especiales: el «93» de «My Hero Academia» es el T5·E1), es la
   * única que acierta.
   */
  // Año del vídeo. En las series Netflix no lo pone en `video.year` sino en cada
  // temporada (`seasons[].year`): vale el de la primera, que es el que se
  // compara con el estreno en TMDb («Orgullo y prejuicio» de 2026 → 2026).
  function videoYear(video) {
    const own = positiveInt(video?.year);
    if (own) return own;
    const years = (Array.isArray(video?.seasons) ? video.seasons : [])
      .map((season) => positiveInt(season?.year))
      .filter(Boolean);
    return years.length ? Math.min(...years) : null;
  }

  function parseMetadata(json, videoId) {
    const video = json?.video;
    if (!video || typeof video !== "object") return null;
    const year = videoYear(video);
    if (video.type === "movie") {
      const title = cleanText(video.title);
      return title ? { type: "movie", videoId: idString(videoId) || idString(video.id), title, year } : null;
    }
    if (video.type !== "show") return null;
    const showTitle = cleanText(video.title);
    if (!showTitle) return null;
    const wanted = idString(video.currentEpisode) || idString(videoId);
    let before = 0;
    for (const season of Array.isArray(video.seasons) ? video.seasons : []) {
      const episodes = Array.isArray(season?.episodes) ? season.episodes : [];
      const index = episodes.findIndex((episode) => idString(episode?.id) === wanted);
      if (index < 0) {
        before += episodes.length;
        continue;
      }
      const episode = episodes[index];
      const hidden = Boolean(video.hiddenEpisodeNumbers);
      return {
        type: "show",
        videoId: wanted,
        showTitle,
        year,
        season: hidden ? null : positiveInt(season.seq),
        episode: hidden ? null : positiveInt(episode.seq),
        absoluteEpisode: hidden ? null : before + index + 1,
        seasonEpisodeIndex: hidden ? null : index + 1,
        episodeTitle: cleanText(episode.title) || null,
        hiddenEpisodeNumbers: hidden,
      };
    }
    return null;
  }

  /**
   * La señal con la identidad de los metadatos. Posición, duración, Media Session
   * y demás campos del reproductor se conservan.
   */
  function applyMetadata(signal, meta) {
    if (!signal || !meta) return signal;
    const out = {
      ...signal,
      contentId: meta.videoId || signal.contentId,
      identitySource: "netflix_metadata",
      mediaTypeHint: meta.type === "movie" ? "movie" : "tv",
    };
    if (meta.year) out.releaseYear = meta.year;
    if (meta.type === "movie") {
      out.movieTitle = meta.title;
      delete out.showName;
      delete out.episodeName;
      delete out.seasonEpisodeText;
      out.season = null;
      out.episode = null;
      return out;
    }
    delete out.movieTitle;
    out.showName = meta.showTitle;
    if (meta.episodeTitle) out.episodeName = meta.episodeTitle;
    out.season = meta.season;
    out.episode = meta.episode;
    if (meta.absoluteEpisode) out.absoluteEpisode = meta.absoluteEpisode;
    else delete out.absoluteEpisode;
    if (meta.seasonEpisodeIndex) out.seasonEpisodeIndex = meta.seasonEpisodeIndex;
    else delete out.seasonEpisodeIndex;
    // El badge del DOM no puede contradecir los números de los metadatos (ni
    // aportar los de Netflix en una colección, que no son los de TMDb).
    if (meta.season && meta.episode) out.seasonEpisodeText = `T${meta.season}:E${meta.episode}`;
    else delete out.seasonEpisodeText;
    return out;
  }

  /**
   * Metadatos para una FICHA: como `parseMetadata`, pero una serie vale aunque
   * no se sepa qué episodio toca (la ficha es de la serie entera).
   */
  function parseDetailMetadata(json, videoId) {
    const meta = parseMetadata(json, videoId);
    if (meta) return meta;
    const video = json?.video;
    const showTitle = video?.type === "show" ? cleanText(video.title) : "";
    return showTitle ? { type: "show", videoId: idString(videoId), showTitle, year: videoYear(video) } : null;
  }

  /**
   * La señal de una FICHA completada con los metadatos de Netflix: año, tipo
   * seguro y el título de los metadatos (se piden en inglés: suele ser el
   * ORIGINAL, «The Holiday» donde la ficha dice «Vacaciones»). El título de la
   * ficha se queda; el de los metadatos va aparte (`originalTitle`) para que el
   * servidor confirme con él cuál de los títulos homónimos es.
   */
  function applyDetailMetadata(signal, meta) {
    if (!signal || !meta) return signal;
    const out = { ...signal };
    // Año también en series: puede ser el de la última temporada, pero el
    // servidor solo lo usa para descartar series que no se emitían ese año
    // («Orgullo y prejuicio» de 2026 no es la miniserie de 1995).
    if (meta.year) out.releaseYear = meta.year;
    const metaTitle = meta.type === "movie" ? meta.title : meta.showTitle;
    if (meta.type === "movie" && !out.showName) {
      out.mediaTypeHint = "movie";
      out.movieTitle = out.movieTitle || out.mainTitle;
    } else if (meta.type === "show") {
      out.mediaTypeHint = "tv";
      delete out.movieTitle;
      out.showName = out.showName || out.mainTitle;
    }
    const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (metaTitle && norm(metaTitle) !== norm(out.mainTitle)) out.originalTitle = metaTitle;
    return out;
  }

  return {
    PLAYER_MESSAGE,
    HOST_RE,
    readPlayerState,
    parsePlayerMessage,
    watchIdFromPath,
    detailIdFromUrl,
    parseDetailMetadata,
    applyDetailMetadata,
    metadataUrls,
    parseMetadata,
    applyMetadata,
  };
});
