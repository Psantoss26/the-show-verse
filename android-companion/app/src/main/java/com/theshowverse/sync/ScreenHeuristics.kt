package com.theshowverse.sync

/**
 * Heurísticas PURAS (sin dependencias de Android) para decidir, a partir de los
 * textos del árbol de accesibilidad, si una pantalla de una app de streaming es una
 * FICHA (detalle de un título) y cuáles son los candidatos a título. Se extrae aquí
 * para poder testearlo con JUnit sin instrumentación.
 *
 * Motivación: antes solo se consideraba "ficha" si aparecía un botón "Reproducir"
 * reconocido; Prime Video y Max no siempre exponen ese botón con un texto que
 * casáramos (o lo exponen como icono), así que su ficha no se detectaba hasta
 * reproducir. Ahora una pantalla también es ficha si muestra VARIAS señales típicas
 * de detalle (añadir a lista, descargar, tráiler, episodios, temporada, duración…),
 * lo que funciona en todas las plataformas.
 */
object ScreenHeuristics {
    private val WHITESPACE = Regex("\\s+")
    private val RUNTIME_RE =
        Regex("\\b\\d{1,2}\\s*h(?:\\s*\\d{1,2}\\s*m(?:in)?)?\\b|\\b\\d{1,3}\\s*mins?\\b")
    private val RATING_RE =
        Regex("^(?:\\+?\\d{1,2}\\+?|tv-?(?:ma|14|pg|g|y7?)|nr|ur|apta|todos los p[uú]blicos)$")
    // Señales adicionales típicas de la ficha de Prime Video, que las expone de
    // forma fiable aunque el resto de etiquetas cambien o estén en otro idioma:
    // la nota de IMDb ("IMDb 8,1"), y el AÑO de estreno como texto suelto.
    private val IMDB_RE = Regex("^imdb\\s*\\d", RegexOption.IGNORE_CASE)
    private val YEAR_RE = Regex("^(?:19|20)\\d{2}$")
    // Episodio con su número delante: «T1 E3 - Nombre», «E3 - Nombre», «S1:E3 …».
    // Son las filas de la lista de episodios de la ficha (Crunchyroll, Prime) y NO
    // son el título: antes entraban como candidatos y desplazaban al nombre de la
    // serie fuera de los cuatro que se envían. No cuentan como señal de ficha
    // porque las tarjetas de "Seguir viendo" de la portada los muestran igual.
    private val EPISODE_ROW_RE = Regex(
        "^(?:(?:t|s)\\s*\\d{1,3}\\s*[:·|,-]?\\s*)?e(?:p\\.?)?\\s*\\d{1,4}\\s*[-–—·:.|]|" +
            "^(?:t|s)\\s*\\d{1,3}\\s*[:·|,-]?\\s*e(?:p\\.?)?\\s*\\d{1,4}\\b",
    )

    private const val EPISODE_MARKER =
        "(?:(?:temporada|temp|season|saison|staffel|stagione|t|s)\\s*\\.?\\s*\\d{1,3}" +
            "|(?:episodio|epis[óo]dio|[ée]pisode|cap[ií]tulo|cap|chapter|folge|ep|e)\\s*\\.?\\s*\\d{1,4}" +
            "|\\d{1,2}\\s*\\.?\\s*[ªº]\\s*temporada" +
            "|\\d{1,2}x\\d{2,3})"
    private val EPISODE_MARKER_ONLY_RE = Regex(
        "^[\\s(\\[]*(?:$EPISODE_MARKER[\\s:·•/.,|)\\]\\-–—]*)+$",
        RegexOption.IGNORE_CASE,
    )

    /** ¿Solo marcadores de temporada/episodio («T4», «T4 · E1»), sin ningún nombre? */
    fun isEpisodeMarkerOnly(text: String?): Boolean =
        text != null && EPISODE_MARKER_ONLY_RE.matches(text.trim())

    /** Normaliza para comparar: minúsculas, sin puntos/puntos suspensivos finales
     *  ("Cargando…" → "cargando") ni espacios de más. */
    private fun norm(text: String): String =
        text.trim().trimEnd('.', '…', '·', ' ').replace(WHITESPACE, " ").lowercase().trim()

    // Controles del REPRODUCTOR (Netflix los expone como texto al tocar la
    // pantalla). Dos o más a la vista = es el reproductor, no una ficha: «Brillo»
    // y «Adelantar 10 segundos» se resolvían como títulos y esa «ficha» pisaba la
    // serie recordada, con lo que el episodio sonando se quedaba sin serie.
    private val PLAYER_CONTROLS = setOf(
        "adelantar 10 segundos", "retrasar 10 segundos", "avanzar 10 segundos",
        "retroceder 10 segundos", "forward 10 seconds", "rewind 10 seconds",
        "skip forward 10 seconds", "skip back 10 seconds", "brillo", "brightness",
        "bloquear", "bloquear pantalla", "lock screen", "desbloquear",
        "velocidad", "playback speed", "salir de la pantalla completa",
    )
    // Del vídeo, pero también en la vista previa de la ficha (el tráiler que se
    // reproduce solo lleva «Mostrar controles» y «Sin sonido»): no son títulos,
    // pero tampoco prueban que la pantalla sea el reproductor.
    private val VIDEO_CONTROLS = setOf(
        "pausar", "reanudar reproducción", "mostrar controles", "show controls",
        "ocultar controles", "hide controls", "sin sonido", "con sonido", "silenciar",
        "activar sonido", "mute", "unmute", "volumen", "volume", "pantalla completa", "full screen",
        "reproducir/pausar", "play/pause", "imagen en imagen", "picture in picture", "picture-in-picture",
        "x-ray", "subtítulos", "subtitulos", "subtitles", "audio y subtítulos", "audio and subtitles",
    )

    // Cromo de navegación/sistema que el árbol de accesibilidad expone como texto o
    // contentDescription y que NO es un título: botones de barra, estados de carga,
    // el reproductor… Prime Video, sobre todo, los emitía como candidatos ("Back",
    // "Cargando…", "Reproductor de vídeo") y acababan resolviéndose por error.
    private val UI_CHROME = setOf(
        "back", "atrás", "atras", "volver", "cerrar", "close", "cancelar", "cancel",
        "aceptar", "ok", "listo", "done", "buscar", "search", "inicio", "home",
        "menú", "menu", "más opciones", "mas opciones", "opciones", "options",
        "siguiente", "next", "anterior", "previous", "saltar", "skip",
        "saltar intro", "saltar introducción", "skip intro", "saltar créditos",
        "skip credits", "reproducir/pausa", "pausa", "pause", "reproducir siguiente",
        "cargando", "loading", "cargando contenido", "buffering",
        "reproductor de vídeo", "reproductor de video", "video player",
        "reproduciendo vídeo", "reproduciendo video", "reproduciendo",
        "now playing", "en directo", "en vivo", "live", "directo",
        "perfil", "profile", "mi cuenta", "cuenta", "account", "ajustes",
        "settings", "configuración", "configuracion", "descargas", "downloads",
        "novedades", "explorar", "browse", "categorías", "categorias", "canales",
        "guía", "guia", "tienda", "store", "ver todo", "ver todos", "see all",
        // Botones de icono que Crunchyroll y Prime exponen con descripción.
        "transmitir", "enviar", "enviar a dispositivo", "cast", "chromecast",
        "google cast", "notificaciones", "notifications", "más", "mas", "more",
        "filtrar", "filter", "ordenar", "sort", "mostrar más", "mostrar mas",
        "show more", "leer más", "leer mas", "read more", "ver menos", "show less",
        "premium", "hazte premium", "prueba gratis", "prueba gratuita",
        "free trial", "suscribirse", "subscribe", "mi perfil", "my profile",
        // Netflix: valoraciones y avisos de la portada y la ficha.
        "calificación", "calificacion", "me encanta", "no es para mí", "no es para mi",
        "desplazarse hacia arriba", "desplazarse hacia abajo", "scroll up",
        "love this", "not for me", "rating",
        // Pestañas de Prime Video y Disney+ que se leían como el título de la ficha.
        "mi espacio", "my stuff", "para ti", "for you", "búsqueda", "busqueda",
        "comparte", "audiencia juvenil", "audiencia general", "originals", "originales",
        // Carruseles y etiquetas de las fichas de Prime Video.
        "otros clientes también vieron", "otros clientes tambien vieron",
        "customers also watched", "relacionado", "relacionados", "related",
        "estreno", "nueva serie", "nueva temporada", "nuevo episodio", "nuevos episodios",
        "se incluye con prime", "se aplican términos", "se aplican terminos",
        "todos", "todo", "all", "lanzamientos", "top 10", "tendencias", "trending",
        "nueva película", "nueva pelicula", "mejor valorado", "mejor valorada", "el mejor anime",
        "más opciones para disfrutar", "mas opciones para disfrutar", "títulos europeos populares",
        "titulos europeos populares", "tv en directo", "amazon originals y exclusivos",
        // Textos fijos de la ficha de Crunchyroll.
        "menú de opciones", "menu de opciones", "options menu", "favoritos", "favorites",
        "añadir a favoritos", "quitar de favoritos", "add to favorites", "remove from favorites",
        "detalles de la serie", "series details", "show details",
        "música destacada", "musica destacada", "featured music",
        "descargar todo", "download all",
    ) + PLAYER_CONTROLS + VIDEO_CONTROLS

    // Los mismos controles con otra cifra o forma («Retroceder 10 s», «Velocidad,
    // 1x» de Prime Video, «Skip back 15 seconds»).
    private val PLAYER_CONTROL_RE = Regex(
        "^(?:(?:adelantar|avanzar|retroceder|retrasar|saltar)(?: hacia (?:atr[aá]s|adelante))? \\d{1,3} ?(?:segundos|seg|s)\\b" +
            "|(?:skip |jump )?(?:forward|back|backward|rewind|ahead)s? \\d{1,3} ?(?:seconds|sec|s)\\b" +
            "|(?:velocidad|speed|velocidad de reproducci[oó]n)\\b)",
    )

    // Textos que SOLO salen en el reproductor: la velocidad con su valor
    // («Velocidad, 1x») y las notas de X-Ray de Prime Video («Rick Hoffman
    // portrays Louis Litt»). Uno basta para saber que es el reproductor.
    private val CONCLUSIVE_PLAYER_RE = Regex(
        "^(?:velocidad|speed)(?: de reproducci[oó]n)?,?\\s*\\d+(?:[.,]\\d+)?\\s*x$" +
            "|\\s(?:portrays|interpreta a|da vida a)\\s",
    )

    // Anuncios del reproductor (Prime Video los pone antes del título). También
    // prueban que es el reproductor, pero su tiempo es el del anuncio.
    private val AD_RE = Regex(
        // Sin «AD» a secas: en la ficha es la insignia de audiodescripción.
        "^(?:anuncio|anuncios|publicidad|patrocinado|sponsored)\\b|^ads?\\s*\\d+\\s*(?:de|of)\\s*\\d+" +
            "|\\b(?:saltar|omitir) (?:el )?anuncio|\\bskip ads?\\b" +
            "|\\b(?:el|tu) (?:v[ií]deo|contenido|t[ií]tulo) (?:comenzar[aá]|empezar[aá]|se reanudar[aá])" +
            "|\\byour (?:video|title) will (?:begin|start|resume)",
    )

    /** ¿El texto delata un anuncio en el reproductor? */
    fun isAdText(text: String?): Boolean = text != null && AD_RE.containsMatchIn(norm(text))

    /**
     * Peso de [text] como prueba de que la pantalla es el reproductor: 0 nada, 1 un
     * control, [MIN_PLAYER_CONTROLS] si por sí solo lo demuestra (velocidad con su
     * valor, X-Ray, un anuncio).
     */
    fun playerWeight(text: String?): Int {
        val n = text?.let { norm(it) } ?: return 0
        if (CONCLUSIVE_PLAYER_RE.containsMatchIn(n) || AD_RE.containsMatchIn(n)) return MIN_PLAYER_CONTROLS
        return if (isPlayerControl(text)) 1 else 0
    }

    /** ¿Los textos de la pantalla demuestran que es el reproductor? */
    fun isPlayerScreen(texts: List<String>): Boolean =
        texts.sumOf { playerWeight(it) } >= MIN_PLAYER_CONTROLS

    /** ¿El texto es un control del reproductor? (ver [PLAYER_CONTROLS]). */
    fun isPlayerControl(text: String?): Boolean {
        val n = text?.let { norm(it) } ?: return false
        return PLAYER_CONTROLS.contains(n) || PLAYER_CONTROL_RE.containsMatchIn(n)
    }

    private val PLAY_BUTTON = setOf("reproducir", "play", "reanudar", "resume", "reanudar reproducción")
    private val PAUSE_BUTTON = setOf("pausa", "pausar", "pause")

    /**
     * ¿El reproductor está en PAUSA? Su botón principal dice «Reproducir» y no hay
     * ninguno de pausa. Sin esto, una pausa larga con la app abierta seguía
     * contando como reproducción (ScreenPlayback).
     */
    fun playerPaused(texts: List<String>): Boolean {
        val n = texts.map { norm(it) }
        return n.any { it in PLAY_BUTTON } && n.none { it in PAUSE_BUTTON }
    }

    /** Nº de controles del reproductor a partir del cual la pantalla ES el reproductor. */
    const val MIN_PLAYER_CONTROLS = 2

    // Filas de recomendaciones y avisos que no son títulos: «Porque has visto X»,
    // «1 notificación nueva…», premios («2 Emmy · 86 premios»).
    private val NOT_TITLE_RE = Regex(
        "^(?:porque has visto|because you watched|porque viste|ya que viste)\\b" +
            "|\\bnotificaci[oó]n|\\bnotification" +
            "|\\d+\\s*(?:premios?|nominaci[oó]n(?:es)?|awards?|nominations?)\\b" +
            // Estado del envío a otro dispositivo («Enviar; desconectado»).
            "|^(?:enviar|transmitir|cast)\\b.*\\b(?:desconectado|conectado|disconnected|connected)\\b" +
            "|\\bdispositivo de env[ií]o\\b" +
            // Estado de los subtítulos en el reproductor: «Subtítulos. Desactivado».
            "|^(?:subt[ií]tulos|subtitles)\\b.*(?:\\b(?:des)?activad[oa]s?|\\bon|\\boff)$" +
            // X-Ray de Prime Video: «Rick Hoffman portrays Louis Litt».
            "|\\s(?:portrays|interpreta a|da vida a)\\s" +
            // «#1 en España», «Calificada 16+», «Volver a ver episodio 9»,
            // «Descargar T1», «Películas dramáticas» (carrusel por género).
            "|^#\\d" +
            "|^calificad[ao]\\b|^rated\\b" +
            "|^(?:volver a ver|descargar|download|ver de nuevo|rewatch)\\s+(?:episodio|episode|t\\d|s\\d|temporada|season)" +
            "|^(?:pel[ií]culas|series|documentales)\\s+[\\p{L}]+(?:\\s+[\\p{L}]+)?$" +
            // Tarjetas de carrusel de Prime Video («Carrie (2013). Prime Video»),
            // «Descargar 2. Nombre a tu dispositivo», «Estuvo 8 semanas en el Top 10»,
            // «N.º 4 en películas de anime», «Ganadora de 6 OSCAR®», fechas
            // («17 agosto a. m.») y «Amazon Originals…».
            "|\\.\\s*prime video$" +
            "|^descargar\\b.*\\ba tu dispositivo$" +
            "|\\btop\\s*10\\b" +
            "|^n\\s*\\.?\\s*[ºo°]\\s*\\d" +
            "|^ganador[ao]?s? de\\b|^winner of\\b" +
            "|\\b[ap]\\.\\s?m\\.$" +
            "|^amazon originals\\b",
    )

    // Fila de la lista de episodios de Netflix: el número y un punto delante
    // («5. Pastorcito alpino»). Es un episodio, y delata que la ficha es de serie.
    private val NUMBERED_ROW_RE = Regex("^\\d{1,3}\\.\\s+\\S")

    // Géneros y etiquetas de idioma que las fichas pintan como texto suelto o en
    // lista («Acción, Aventura, Fantasía», «Sub | Dob»). Buscarlos en TMDb devuelve
    // un título real sin relación con la ficha. No son señal de ficha: las tarjetas
    // de la portada de Crunchyroll también los llevan.
    private val GENRES = setOf(
        "acción", "accion", "aventura", "animación", "animacion", "anime", "comedia",
        "drama", "fantasía", "fantasia", "ciencia ficción", "ciencia ficcion",
        "romance", "terror", "suspense", "suspenso", "thriller", "misterio",
        "documental", "crimen", "familia", "música", "musica", "musical",
        "deportes", "sobrenatural", "histórico", "historico", "bélico", "belico",
        "western", "infantil", "shonen", "shōnen", "seinen", "shojo", "shōjo",
        "josei", "isekai", "mecha", "slice of life", "recuentos de la vida",
        "action", "adventure", "animation", "comedy", "fantasy", "sci-fi",
        "science fiction", "horror", "mystery", "crime", "family", "music",
        "sports", "supernatural", "historical", "kids", "psicológico", "psicologico",
        "sub", "dob", "dub", "subtitulado", "doblado", "subbed", "dubbed",
    )
    private val LIST_SEPARATORS = Regex("\\s*[,·•|/]\\s*")

    /** ¿Es un género o una lista de géneros/idiomas? («Acción, Aventura», «Sub | Dob»). */
    private fun isGenreList(text: String): Boolean {
        val parts = text.lowercase().split(LIST_SEPARATORS).map { it.trim() }.filter { it.isNotEmpty() }
        return parts.isNotEmpty() && parts.all { it in GENRES }
    }

    // Nombres de plataforma "a secas": nunca son un título de contenido (buscarlos
    // en TMDb devolvería basura tipo "Netflix Tudum"). Mismo criterio que el backend
    // (queryVariants.isBarePlatformName), replicado aquí para descartarlos antes.
    private val PLATFORM_NAMES = setOf(
        "netflix", "prime video", "amazon prime video", "amazon", "max", "hbo max",
        "hbo", "disney+", "disney plus", "disney", "star+", "star plus", "star",
        "paramount+", "paramount plus", "paramount", "apple tv+", "apple tv",
        "movistar+", "movistar plus", "movistar", "filmin", "skyshowtime",
        "pluto tv", "pluto", "rakuten tv", "rakuten", "atresplayer", "rtve",
        "rtve play", "crunchyroll", "plex", "hulu",
    )

    private val PLAY_EXACT = setOf(
        "reproducir", "play", "ver ahora", "reproducir ahora", "play now",
        "reanudar", "resume", "continuar", "continuar viendo", "continue watching",
        "seguir viendo", "keep watching", "ver de nuevo", "watch now", "mira ahora",
        "empezar", "reproducir desde el principio", "start over", "restart",
        "empezar de nuevo", "reproduzir", "assistir", "assistir agora",
        "comenzar a ver", "empezar a ver", "start watching", "ver desde el principio",
        "watch from the beginning",
        // Prime Video: «Volver a empezar» (existe una serie con ese nombre en TMDb).
        "volver a empezar", "empezar desde el principio", "ver desde el inicio",
        "start from beginning", "watch from start",
    )
    private val PLAY_PREFIXES = setOf(
        "reproducir", "reanudar", "ver t", "ver s", "ver ep", "ver ahora",
        "play s", "play e", "play t", "watch ", "continuar", "resume ",
        "seguir viendo", "reproduzir",
        // Crunchyroll: «Empezar a ver T1 E1», «Comenzar a ver…», «Continue watching S1 E3».
        "empezar a ver", "comenzar a ver", "start watching", "continue watching",
        "keep watching", "ver episodio", "ver película", "ver pelicula",
    )

    /** ¿El texto es la etiqueta de un botón de reproducir? (multi-idioma/plataforma). */
    fun isPlayLabel(text: String?): Boolean {
        val l = text?.trim()?.lowercase() ?: return false
        if (l.isEmpty()) return false
        if (PLAY_EXACT.contains(l)) return true
        return PLAY_PREFIXES.any { l.startsWith(it) }
    }

    private val DETAIL_EXACT = setOf(
        "añadir a mi lista", "agregar a mi lista", "add to watchlist", "add to my list",
        "mi lista", "my list", "descargar", "download", "tráiler", "trailer",
        "ver tráiler", "watch trailer", "episodios", "episodes", "temporadas",
        // Sin «Más información»: es el botón del DESTACADO de la portada (ver
        // isBrowseSignal), no de la ficha.
        "seasons", "detalles",
        "details", "sinopsis", "synopsis", "reparto", "reparto y equipo", "cast",
        "títulos similares", "titulos similares", "more like this", "también te puede gustar",
        "compartir", "share", "valorar", "rate", "me gusta", "no me gusta",
        "quitar de mi lista", "remove from my list", "extras", "ver tráileres",
        "audio y subtítulos", "audio and subtitles", "próximos episodios",
        // Señales típicas de la FICHA de Prime Video (usa etiquetas propias que no
        // casaban con las de Netflix/Max, por eso su ficha daba señales=0).
        "watchlist", "añadir a la watchlist", "agregar a la watchlist",
        "quitar de la watchlist", "incluido con prime", "incluido en prime",
        "ver con prime", "incluido", "comprar", "alquilar", "comprar o alquilar",
        "buy", "rent", "rent or buy", "x-ray", "rayos x", "descripción",
        "descripcion", "description", "idiomas", "audio e idiomas",
        "más como esto", "mas como esto", "más títulos como este",
        // Badges de calidad/audio que Prime pinta en la ficha como textos sueltos.
        "uhd", "4k", "4k uhd", "hd", "hdr", "hdr10", "hdr10+", "dolby vision",
        "dolby atmos", "5.1", "subtítulos", "subtitulos", "subtitles", "cc",
        "audio descriptivo", "audio description", "ad",
        // Otros idiomas (FR/DE/IT/PT) para dispositivos no configurados en ES/EN.
        "bande-annonce", "télécharger", "épisodes", "saisons",
        "herunterladen", "episoden", "staffeln",
        "episodi", "stagioni", "guarda il trailer",
        "baixar", "episódios", "temporadas",
        // Señales de la FICHA de Crunchyroll.
        "crunchylista", "crunchylist", "añadir a crunchylista", "agregar a crunchylista",
        "add to crunchylist", "lista de seguimiento", "añadir a la lista de seguimiento",
        "agregar a la lista de seguimiento", "quitar de la lista de seguimiento",
        "más detalles", "mas detalles", "more details",
        "versiones", "versions", "más episodios", "mas episodios",
        // Pestañas de Prime Video que se leían como el título de la ficha.
        "prime", "suscripciones", "subscriptions", "mis suscripciones", "canales prime",
        // Ficha de Letterboxd: «2024 · DIRECTED BY» sobre el director.
        "directed by", "dirigida por", "dirigido por",
    )
    private val DETAIL_PREFIXES = setOf(
        "temporada", "season", "episodio", "episode", "capítulo", "capitulo",
        "año ", "duración", "duracion", "género", "genero", "clasificación",
    )

    // También entre paréntesis, como lo pinta Prime Video: «( 16 episodios)».
    private val SERIES_COUNT_RE = Regex("^\\(?\\s*\\d{1,3}\\s+(?:episodios|episodes|temporadas|seasons|cap[ií]tulos)\\b")
    private val SEASON_LABEL_RE = Regex("^(?:temporada|season|staffel|saison|stagione)\\s*\\d{1,3}\\b")
    // «Season 1. Prime Video»: descripción de una tarjeta del carrusel «Otros
    // clientes también vieron», no la etiqueta de la ficha. En la ficha de la
    // película «Orgullo y prejuicio» (2006) mandaba el título como serie y caía en
    // la serie homónima de 2026.
    private val SEASON_CARD_RE = Regex("^(?:temporada|season|staffel|saison|stagione)\\s*\\d{1,3}\\s*\\.\\s*\\S")
    private val SERIES_EXACT = setOf(
        "episodios", "episodes", "temporadas", "seasons", "todos los episodios",
        "all episodes", "más episodios", "mas episodios", "siguiente episodio", "next episode",
    )

    /**
     * ¿El texto delata que la ficha es de una SERIE? Selector o etiqueta de
     * temporada («Temporada 6»), pestaña de episodios, recuento («8 episodios») o
     * una fila de la lista de episodios («T1 E3 …»). Sin esto, la ficha se enviaba
     * siempre como película y un título parcial —Prime Video muestra «La clave del
     * éxito» para «Suits: la clave del éxito»— resolvía la película de ese nombre.
     */
    fun isSeriesSignal(text: String?): Boolean {
        val l = text?.trim()?.lowercase() ?: return false
        if (l.isEmpty()) return false
        return SERIES_EXACT.contains(norm(l)) ||
            (SEASON_LABEL_RE.containsMatchIn(l) && !SEASON_CARD_RE.containsMatchIn(l)) ||
            SERIES_COUNT_RE.containsMatchIn(l) ||
            EPISODE_ROW_RE.containsMatchIn(l) ||
            NUMBERED_ROW_RE.containsMatchIn(l)
    }

    /** ¿El texto es una señal típica de una pantalla de FICHA (no home/grid)? */
    fun isDetailSignal(text: String?): Boolean {
        val l = text?.trim()?.lowercase() ?: return false
        if (l.isEmpty()) return false
        if (DETAIL_EXACT.contains(l)) return true
        if (DETAIL_PREFIXES.any { l.startsWith(it) }) return true
        if (RUNTIME_RE.containsMatchIn(l)) return true
        if (RATING_RE.matches(l)) return true
        if (IMDB_RE.containsMatchIn(l)) return true
        if (YEAR_RE.matches(l)) return true
        return false
    }

    private val PLAY_VIEW_ID_HINTS = listOf(
        "play_button", "playbutton", "btn_play", "play_icon", "resume_button",
    )

    /**
     * ¿El viewId del nodo delata un botón de reproducir? Cubre el caso Prime/Max
     * donde el botón es SOLO un icono sin texto ni contentDescription casable: el
     * id de recurso ("…:id/play_button") sigue identificándolo.
     */
    fun isPlayViewId(viewId: String?): Boolean {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return false
        if (id.isEmpty()) return false
        return PLAY_VIEW_ID_HINTS.any { id.contains(it) } || id == "play"
    }

    /**
     * ¿El viewId del nodo es el TÍTULO de la ficha («…:id/detailLogoImage» de
     * Disney+, que lo pinta como logo con el nombre en su descripción)? Su texto va
     * el primero entre los candidatos: Disney+ deja la portada colgada en el árbol
     * detrás de la ficha, y al recorrerlo por niveles salían antes el nombre del
     * perfil, «Recomendadas para ti» o «Hulu», que llenaban los candidatos y el
     * título se quedaba fuera.
     */
    fun isDetailTitleViewId(viewId: String?): Boolean {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return false
        // Sin las filas de episodios («detailEpisodeTitle»): son de un episodio.
        if (id.contains("episode") || id.contains("season")) return false
        // Letterboxd: «…:id/title_view_main» es el título de la película.
        if (id == "title_view_main") return true
        return id.contains("detail") && (id.contains("logo") || id.contains("title"))
    }

    /**
     * Año de estreno por el viewId de su etiqueta (Letterboxd pinta el año solo,
     * «2024», en «…:id/release_year_label», sin la línea de metadatos que lee
     * releaseYearFrom). Sin él, el título seguro esperaba al año en vano.
     */
    fun releaseYearFromViewId(viewId: String?, text: String?): Int? {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return null
        if (!id.contains("release_year") || id.contains("separator")) return null
        val t = text?.trim() ?: return null
        return if (YEAR_RE.matches(t)) t.toIntOrNull() else null
    }

    /**
     * ¿El viewId es del PERFIL de la cuenta («…:id/profileName»,
     * «…:id/sideMenuProfile» en Disney+)? Su texto es el nombre del perfil, que
     * resolvía una película de ese nombre como si fuera la ficha.
     */
    fun isProfileViewId(viewId: String?): Boolean {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return false
        return id.contains("profile") || id.contains("avatar")
    }

    // «Selecciona esta opción para añadir The Punisher a tu lista.» (Disney+): el
    // botón de la lista nombra el título aunque el logotipo aún no haya cargado.
    private val WATCHLIST_LABEL = Regex(
        "^selecciona esta opci[oó]n para (?:a[ñn]adir|eliminar|quitar) (.+?) (?:a|de) tu lista\\.?$",
        RegexOption.IGNORE_CASE,
    )

    /** Título que nombra la etiqueta del botón de la lista de Disney+, o null. */
    fun titleFromWatchlistLabel(text: String?): String? {
        val t = text?.trim() ?: return null
        val title = WATCHLIST_LABEL.find(t)?.groupValues?.get(1)?.trim() ?: return null
        return title.takeIf { it.length in 2..80 }
    }

    // Línea de metadatos de la ficha que empieza por el año («2017 – 2019 • 2
    // temporadas • …», «2023 • 1 h 52 min»). El punto separador la distingue de un
    // título que empiece por un número («1917», «2001: Una odisea…»).
    private val YEAR_LINE = Regex("^((?:19|20)\\d{2})(?:\\s*[–—-]\\s*(?:(?:19|20)\\d{2})?)?\\s*[•·|]")

    /** Año de estreno de la línea de metadatos de la ficha, o null. */
    fun releaseYearFrom(text: String?): Int? {
        val t = text?.trim() ?: return null
        return (YEAR_LINE.find(t) ?: YEAR_IN_LINE.find(t))
            ?.groupValues?.get(1)?.toIntOrNull()
    }

    // El año en mitad de la línea («Comedia • 1995 • 1 h 43 min», «Película • 1995 •
    // 12+»): Disney+ no siempre empieza la línea por él, y sin año «Mientras
    // dormías» (1995) resolvía la serie homónima de 2017. Exige separador delante
    // y detrás (o fin de línea) para no tomar un año de un título.
    private val YEAR_IN_LINE = Regex(
        "[•·|]\\s*((?:19|20)\\d{2})(?:\\s*[–—-]\\s*(?:(?:19|20)\\d{2})?)?\\s*(?:[•·|]|$)",
    )

    // Prime Video también lo rotula «Lanzamientos» (ficha de la miniserie de 1995):
    // sin reconocerlo no se mandaba año y ganaba la serie homónima de 2026.
    private val RELEASE_LABEL = Regex(
        "^(?:estreno|lanzamientos?|fecha de (?:estreno|lanzamiento)|released?|release date|sortie|ver[öo]ffentlicht|uscita)\\s*:?$",
        RegexOption.IGNORE_CASE,
    )

    /**
     * Año de la ficha de Prime Video: «Estreno» y «2016» son TextViews hermanos
     * sueltos, sin viñetas. `previous` es el texto inmediatamente anterior.
     */
    fun releaseYearAfterLabel(previous: String?, text: String?): Int? {
        val p = previous?.trim() ?: return null
        val t = text?.trim() ?: return null
        if (!RELEASE_LABEL.matches(p) || !YEAR_RE.matches(t)) return null
        return t.toIntOrNull()
    }

    // Disney+ expone la línea de la ficha como descripción del contenedor
    // (`detailPageMetadataRoot`: «9+, HD, 5.1, …, 1995, 1 h 43 min, Drama»), sin el
    // TextView con «1995 • …». El año es un elemento suelto entre comas.
    private val YEAR_IN_COMMAS = Regex("(?:^|,)\\s*((?:19|20)\\d{2})\\s*(?:,|$)")

    /** Año de una descripción de metadatos separada por comas, o null. */
    fun releaseYearFromDescription(text: String?): Int? {
        val t = text?.trim() ?: return null
        return YEAR_IN_COMMAS.find(t)?.groupValues?.get(1)?.toIntOrNull()
    }

    /**
     * La línea de metadatos de la ficha por su id de vista (Disney+:
     * `detailPageMetadataTextView`). Las tarjetas que quedan en el árbol detrás de la
     * ficha también traen año, y este id distingue el de la ficha abierta.
     */
    fun isDetailMetadataViewId(viewId: String?): Boolean {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return false
        return id.contains("metadata") && id.contains("detail")
    }

    private val STOP_WORDS = setOf(
        "reproducir", "play", "descargar", "download", "mi lista", "buscar",
        "inicio", "novedades", "series", "películas", "peliculas", "más",
        "mas", "episodios", "episodes", "reparto", "tráiler", "trailer",
        "detalles", "resumen", "similares", "similar", "compartir",
        "continuar viendo", "añadir a mi lista", "quitar de mi lista",
        "ver más", "ver mas", "valorar", "me gusta", "no me gusta", "atrás",
        "reanudar", "resume", "seguir viendo", "temporadas", "seasons",
        "en mi lista", "in my list", "in watchlist",
    )
    // Insignias de clasificación de la ficha de Prime Video, en MAYÚSCULAS («EL MEJOR
    // SUSPENSE», «LO MEJOR DE 2025»). En minúsculas pueden ser títulos («El mejor
    // verano de mi vida»), por eso solo cuentan escritas así.
    private val PRIME_BADGE_RE = Regex("^(?:el|lo|la) mejor\\b")

    private val STOP_PREFIXES = setOf(
        "temporada", "season", "episodio", "episode", "capítulo", "capitulo",
        "año ", "duración", "duracion", "clasificación",
    )

    /**
     * ¿El nodo es el LOGOTIPO del título de la ficha? Prime Video lo pinta como
     * una imagen con el título en su descripción: ancha y apaisada, en la mitad
     * de arriba. Las insignias son pequeñas, los pósters casi cuadrados y los
     * carruseles quedan abajo.
     */
    fun isTitleLogo(className: String?, left: Int, top: Int, right: Int, bottom: Int, screenHeight: Int): Boolean {
        if (className?.endsWith("ImageView") != true || screenHeight <= 0) return false
        val width = right - left
        val height = bottom - top
        if (height <= 0 || width < screenHeight * LOGO_MIN_WIDTH_RATIO) return false
        if (width < height * LOGO_MIN_ASPECT) return false
        return bottom <= screenHeight / 2
    }

    private const val LOGO_MIN_WIDTH_RATIO = 0.1
    private const val LOGO_MIN_ASPECT = 1.6

    // Textos de la ficha de Crunchyroll que llevan un estado: «Enviar; desconectado»,
    // «El botón de sincronización está NotStarted» y el idioma («Dob | Sub»).
    // Sin `\b` tras la «á»: en la JVM solo entiende ASCII y ahí no ve límite.
    private val STATEFUL_LABEL_RE = Regex(
        "^(?:enviar|cast);|^el bot[oó]n de sincronizaci[oó]n est[aá](?:\\s|$)|^sync button is(?:\\s|$)" +
            "|^(?:dob|dub|sub)(?: \\| (?:dob|dub|sub))*$",
    )

    /** ¿El texto PARECE un título (no ruido de UI, ni botón, ni señal de ficha)? */
    fun isLikelyTitle(text: String?): Boolean {
        val t = text?.trim() ?: return false
        if (t.length < 2 || t.length > 80) return false
        val l = t.lowercase()
        val n = norm(t)
        if (STOP_WORDS.contains(l)) return false
        if (UI_CHROME.contains(n)) return false        // "Back", "Cargando…", "Reproductor de vídeo"
        if (PLATFORM_NAMES.contains(n)) return false   // "Amazon Prime Video", "Max"…
        if (STOP_PREFIXES.any { l.startsWith(it) }) return false
        // Parece sinopsis. Solo cuentan las palabras: el guion de «… de la Muerte -
        // Parte 1» sumaba una y el logotipo de Prime Video se descartaba entero.
        if (t.split(WHITESPACE).count { w -> w.any { it.isLetterOrDigit() } } > 10) return false
        if (t == t.uppercase() && PRIME_BADGE_RE.containsMatchIn(l)) return false // «EL MEJOR SUSPENSE»
        if (!t.any { it.isLetter() }) return false
        if (isEpisodeMarkerOnly(t)) return false               // «T4», «T4 · E1»
        if (isPlayLabel(t) || isDetailSignal(t)) return false
        if (EPISODE_ROW_RE.containsMatchIn(l)) return false // fila de episodio
        if (STATEFUL_LABEL_RE.containsMatchIn(l)) return false
        if (t.endsWith(":")) return false                     // «Media:», la etiqueta de un dato
        if (NUMBERED_ROW_RE.containsMatchIn(l)) return false // «5. Pastorcito alpino»
        if (SERIES_COUNT_RE.containsMatchIn(l)) return false // «( 16 episodios)»
        if (NOT_TITLE_RE.containsMatchIn(l)) return false    // «Porque has visto X»
        if (isPlayerControl(t)) return false                  // «Velocidad, 1x»
        if (isGenreList(t)) return false                     // «Acción, Aventura»
        return true
    }

    /** Nº mínimo de señales de ficha para considerar una pantalla como detalle
     *  cuando NO se reconoce el botón de reproducir. */
    const val MIN_DETAIL_SIGNALS = 2

    /**
     * Decide si la pantalla es una ficha: hay botón de reproducir reconocido, o
     * suficientes señales de detalle (cubre Prime/Max cuando el botón no casa).
     */
    fun looksLikeDetail(sawPlay: Boolean, detailSignals: Int): Boolean {
        return sawPlay || detailSignals >= MIN_DETAIL_SIGNALS
    }

    // Señales que una ficha trae UNA vez y una lista repite en cada fila: el año
    // suelto, la clasificación o un número suelto (el día del Diario de
    // Letterboxd, «30», casaba con la edad «+30») y la duración.
    enum class RepeatableKind { YEAR, RATING, RUNTIME }

    /** Tipo de señal repetible de [text], o null (ver [RepeatableKind]). */
    fun repeatableKind(text: String?): RepeatableKind? {
        val l = text?.trim()?.lowercase() ?: return null
        if (l.isEmpty()) return null
        return when {
            YEAR_RE.matches(l) -> RepeatableKind.YEAR
            RATING_RE.matches(l) -> RepeatableKind.RATING
            RUNTIME_RE.containsMatchIn(l) -> RepeatableKind.RUNTIME
            else -> null
        }
    }

    // Valores DISTINTOS de un mismo tipo repetible a partir de los cuales la
    // pantalla es una lista (diario, actividad, filmografía…) y no una ficha.
    const val MIN_LIST_REPEATS = 3

    /**
     * Una LISTA de títulos: sin botón de reproducir, sin lo que solo tiene una
     * ficha abierta (tráiler, reparto, temporadas…) y con un mismo tipo de señal
     * repetida con valores distintos ([maxRepeats]). Sus años, días y duraciones
     * sumaban señales de ficha y la pantalla pasaba por una (Letterboxd:
     * «Popular» en Diario y Actividad).
     */
    fun isListScreen(sawPlay: Boolean, maxRepeats: Int, strongDetailSignals: Int, seriesSignals: Int): Boolean =
        !sawPlay && strongDetailSignals < 2 && seriesSignals == 0 && maxRepeats >= MIN_LIST_REPEATS

    /**
     * Botón de la barra de navegación de la app («…:id/nav_popular», pestañas):
     * su etiqueta («Popular») no es nunca el título de una ficha.
     */
    fun isNavigationViewId(viewId: String?): Boolean {
        val id = viewId?.substringAfterLast('/')?.lowercase() ?: return false
        return id.startsWith("nav_") || id.startsWith("navigation") ||
            id.contains("bottom_nav") || id.contains("bottomnav") ||
            id.contains("navigation_bar") || id.contains("tab_bar") || id.contains("tabbar")
    }

    /**
     * Si la pantalla cuenta como ficha. Una app que ya ha dado un título SEGURO
     * (por el id de su vista, ver isDetailTitleViewId) queda anclada: desde
     * entonces sus fichas se reconocen por ese título y una pantalla sin él no es
     * una ficha aunque lo parezca. Si el título aún no ha cargado, la siguiente
     * lectura de la pantalla ya lo trae.
     */
    fun acceptsDetail(looksLikeDetail: Boolean, sureTitle: Boolean, anchoredApp: Boolean): Boolean =
        looksLikeDetail && (sureTitle || !anchoredApp)

    // PORTADA (inicio, Series, Películas…). Su destacado lleva «Reproducir», «Mi
    // lista», «7 temporadas», el año y la edad: pasaba por la ficha de ese título
    // sin haberla abierto, y esa serie se prestaba después al episodio que se
    // reprodujera desde «Seguir viendo» (Netflix registraba One Piece en vez de
    // Breaking Bad). Estos textos solo salen en la portada.
    private val BROWSE_EXACT = setOf(
        "más información", "mas informacion", "más info", "mas info", "more info",
        "more information", "información", "informacion", "info",
        "nuevo y popular", "new & hot", "new and hot", "novedades más vistas",
        "novedades mas vistas", "explorar por idiomas", "browse by languages",
        "mi netflix", "my netflix", "juegos", "games",
        "episodios e información", "episodios e informacion", "episodes & info",
        "episodes and info", "categorías", "categorias", "categories",
    )
    private val BROWSE_PREFIXES = listOf(
        "seguir viendo para ", "continuar viendo para ", "continue watching for ",
        "keep watching for ", "seguir viendo contenido de ", "continuar viendo contenido de ",
        "tendencias", "trending now", "populares en ",
        "popular on ", "top 10 ", "porque has visto", "because you watched",
        "los millennials ", "mi lista de ", "solo en netflix", "only on netflix",
    )

    /** ¿El texto solo sale en la PORTADA (destacado, filas, pestañas)? */
    fun isBrowseSignal(text: String?): Boolean {
        val n = text?.let { norm(it) } ?: return false
        if (n.isEmpty()) return false
        return n in BROWSE_EXACT || BROWSE_PREFIXES.any { n.startsWith(it) }
    }

    // Lo que SOLO tiene la ficha abierta, nunca el destacado de la portada: la
    // pestaña de episodios, el selector de temporada, similares, tráileres,
    // descargar, compartir, valorar, el reparto.
    private val STRONG_DETAIL_EXACT = setOf(
        "episodios", "episodes", "más títulos similares", "mas titulos similares",
        "títulos similares", "titulos similares", "more like this", "más como esto",
        "mas como esto", "tráiler y más", "trailer y mas", "tráileres y más",
        "trailers & more", "trailers and more", "descargar", "download", "compartir",
        "share", "valorar", "calificar", "rate", "reparto", "reparto y equipo", "cast",
        "sinopsis", "synopsis", "x-ray", "rayos x", "más detalles", "mas detalles",
        "tráiler", "trailer", "ver tráiler", "ver trailer", "watch trailer",
    )

    /** ¿El texto solo sale en una ficha abierta? (ver [isBrowseScreen]). */
    fun isStrongDetailSignal(text: String?): Boolean {
        val n = text?.let { norm(it) } ?: return false
        if (n.isEmpty()) return false
        return n in STRONG_DETAIL_EXACT || SEASON_LABEL_RE.containsMatchIn(n) ||
            n.startsWith("descargar t") || n.startsWith("download s")
    }

    /**
     * ¿Es la PORTADA y no una ficha? Hay algo que solo sale en la portada y menos
     * de dos cosas que solo tiene la ficha: si la ficha deja a la vista la barra de
     * pestañas de la app, sus propias señales la siguen reconociendo.
     */
    fun isBrowseScreen(browseSignals: Int, strongDetailSignals: Int): Boolean =
        (browseSignals >= 1 && strongDetailSignals < 2) ||
            // Varias filas y pestañas de portada: las tarjetas de «Seguir viendo»
            // traen su propio «Episodios e información» o «Compartir».
            (browseSignals >= 2 && strongDetailSignals < 3)

    private val CLICK_SEPARATORS = Regex("\\s*(?:[,·•|\\n]|\\s-\\s)\\s*")
    private val CLICK_PREFIX = Regex(
        "^(?:reproducir|reanudar|seguir viendo|continuar viendo|continuar|ver|play|resume|watch|continue watching)\\s+",
        RegexOption.IGNORE_CASE,
    )

    /**
     * El título de la tarjeta pulsada FUERA de una ficha (la portada, «Seguir
     * viendo», la búsqueda): Netflix reproduce el episodio al tocar la tarjeta, sin
     * pasar por la ficha, y esto es lo único que dice de qué serie es. [texts]:
     * primero el de lo pulsado, luego los de sus hijos. La descripción puede venir
     * entera («Breaking Bad, T5:E3, Reanudar»), así que se trocea. Null si nada
     * parece un título.
     */
    fun clickedTitle(texts: List<String>): String? {
        for (text in texts) {
            for (part in text.split(CLICK_SEPARATORS)) {
                val clean = withoutEpisodeTail(part.trim().replace(CLICK_PREFIX, "").trim())
                if (isLikelyTitle(clean) && !isBrowseSignal(clean)) return clean
            }
        }
        return null
    }

    // Donde empieza el episodio o el progreso dentro de la descripción de una
    // tarjeta: «Outlander T2:E7 La batalla», «Outlander: Temporada 2 Episodio 7»,
    // «Dark Quedan 34 min».
    private val EPISODE_TAIL = Regex(
        "(?:^|[\\s:,(\\-–—])(?:(?:t|s)\\s*\\d{1,3}\\s*[:·.]?\\s*e(?:p\\.?)?\\s*\\d{1,4}\\b|" +
            "(?:temporada|season|episodio|episode|cap[ií]tulo|chapter|ep\\.?)\\s*\\d{1,4}\\b|" +
            "quedan\\s+\\d|\\d{1,3}\\s*(?:h\\s*\\d{1,2}\\s*)?min\\b|\\d{1,3}\\s*%)",
        RegexOption.IGNORE_CASE,
    )

    /**
     * Lo que va ANTES del episodio o el progreso en la descripción de una tarjeta:
     * su título. Sin esto, «Outlander T2:E7 La batalla» no pasaba por título (y la
     * tarjeta quedaba sin serie). Si el texto empieza ya por el episodio, se deja
     * entero (es una fila de episodio, no un título).
     */
    fun withoutEpisodeTail(text: String): String {
        val m = EPISODE_TAIL.find(text) ?: return text
        val head = text.substring(0, m.range.first).trimEnd(' ', ':', ',', '-', '–', '—', '(', '·')
        return if (head.length >= 2) head else text
    }

    /**
     * El único título entre [texts] (los de todo lo que ocupa la tarjeta pulsada en
     * pantalla), o null si no hay ninguno o hay varios: varios es que la zona es
     * más que una tarjeta, y entonces cualquiera podría ser de otra.
     */
    fun singleTitle(texts: List<String>): String? {
        val titles = texts.mapNotNull { clickedTitle(listOf(it)) }.distinctBy { it.lowercase() }
        return titles.singleOrNull()
    }

    /**
     * Un nivel de lo pulsado: el propio elemento (el primero) o uno de sus
     * antecesores, con los textos de su subárbol. [isList]: es una lista que se
     * desplaza (una fila de tarjetas, la portada entera); [isRow]: y es una FILA
     * horizontal de tarjetas, no la lista vertical de la portada.
     */
    data class ClickLevel(val texts: List<String>, val isList: Boolean = false, val isRow: Boolean = false)

    /** [title] de la tarjeta pulsada; [insideRow]: la pulsación fue dentro de una fila. */
    data class ClickedCard(val title: String?, val insideRow: Boolean, val reachedList: Boolean = false)

    // Más títulos distintos que esto en un antecesor que no se declara lista: lo es.
    private const val MAX_TITLES_IN_CARD = 2

    /**
     * El título de la TARJETA pulsada, subiendo desde lo pulsado hasta la tarjeta
     * y nunca más allá. El botón de reproducir de una tarjeta de «Seguir viendo»
     * solo dice «Reproducir»: el título está en otro hijo de la tarjeta. Pero por
     * encima de la tarjeta está la fila, con los títulos de TODAS sus tarjetas, y
     * el primero de la fila (Breaking Bad) no es el pulsado (Outlander, la 4.ª).
     * Así que la subida se detiene en la primera lista; si hasta ahí no hay
     * título, no hay título (mejor ninguno que el de otra tarjeta).
     */
    fun clickedCard(levels: List<ClickLevel>): ClickedCard {
        for ((i, level) in levels.withIndex()) {
            if (i > 0 && level.isList) return ClickedCard(null, insideRow = level.isRow, reachedList = true)
            val titles = level.texts.mapNotNull { clickedTitle(listOf(it)) }
                .distinctBy { it.lowercase() }
            // Un antecesor con muchos títulos es una lista aunque no lo diga.
            if (i > 0 && titles.size > MAX_TITLES_IN_CARD) return ClickedCard(null, insideRow = true, reachedList = true)
            titles.firstOrNull()?.let { return ClickedCard(it, insideRow = false) }
        }
        return ClickedCard(null, insideRow = false)
    }

    /**
     * Compara dos pantallas (normalmente de VENTANAS distintas) y decide si A es "más
     * ficha" que B, para elegir entre varias ventanas la que de verdad muestra la
     * ficha. Prioridad: (1) la que parece ficha; (2) a igualdad, la que tiene más
     * señales de detalle; (3) a igualdad, la que tiene más candidatos de título.
     *
     * Con esto, overlays/recientes/controladores de ventana (0 señales, 0/1 candidato)
     * NUNCA ganan a la ficha real de Prime, que tiene varias señales de detalle.
     * Puro (sin Android) para poder testearlo.
     */
    fun isBetterDetail(
        aLooksDetail: Boolean,
        aSignals: Int,
        aCandidates: Int,
        bLooksDetail: Boolean,
        bSignals: Int,
        bCandidates: Int,
    ): Boolean {
        if (aLooksDetail != bLooksDetail) return aLooksDetail
        if (aSignals != bSignals) return aSignals > bSignals
        return aCandidates > bCandidates
    }
}
