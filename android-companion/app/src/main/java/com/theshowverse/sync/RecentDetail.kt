package com.theshowverse.sync

import android.os.SystemClock

/**
 * Puente entre la detección de FICHA (AccessibilityStreamingService) y la
 * sincronización por MediaSession (MediaListenerService), que viven en servicios
 * distintos del MISMO proceso.
 *
 * Motivación: algunas apps —Netflix sobre todo, y en especial el anime— NO exponen
 * el nombre de la SERIE en la MediaSession: `title` es el episodio y el subtítulo es
 * "T1:E1 - <episodio>". Sin el nombre de la serie, la resolución contra TMDb da un
 * título sin relación. La FICHA que el usuario abrió justo antes de reproducir SÍ
 * resuelve la serie, así que la recordamos aquí y la reutilizamos como nombre de
 * serie durante la reproducción inmediata (misma app, ventana corta).
 *
 * CUÁNDO VALE LA PISTA. Es un dato prestado de otra pantalla, y una pista vieja
 * es peor que ninguna: con la regla anterior (cualquier ficha de los últimos 30
 * minutos) bastaba con abrir la ficha de una serie —o que se detectara un banner
 * de la portada— y reproducir OTRA después para que esta se registrara con el
 * nombre de aquella (Crunchyroll). Ahora ([HintFreshness]):
 *   - una ficha solo vale si se vio poco antes de EMPEZAR esta sesión de
 *     reproducción (una pausa corta, el cargando entre episodios o el salto al
 *     siguiente NO empiezan otra: ver MediaListenerService.sessionStart);
 *   - lo confirmado por la propia reproducción (para encadenar el siguiente
 *     episodio que se reproduce solo) solo vale dentro de la MISMA sesión;
 *   - el MISMO episodio cuya serie ya se confirmó vale al reanudarlo aunque la
 *     pausa haya sido larga: es el mismo contenido, no una pista prestada.
 */
object RecentDetail {

    enum class Source { DETAIL, PLAYBACK }

    @Volatile private var pkg: String? = null
    @Volatile private var synced: SyncedInfo? = null
    @Volatile private var atMs: Long = 0L
    @Volatile private var source: Source = Source.DETAIL

    // Último episodio cuya serie confirmó el servidor (ver confirmEpisode).
    @Volatile private var confirmedPkg: String? = null
    @Volatile private var confirmedEpisode: String? = null
    @Volatile private var confirmedTitle: String? = null
    @Volatile private var confirmedAtMs: Long = 0L

    // Episodio pulsado en la ficha (ver EpisodeChoice) y cuándo.
    @Volatile private var choicePkg: String? = null
    @Volatile private var choice: EpisodeChoice.Choice? = null
    @Volatile private var choiceAtMs: Long = 0L

    // Última pulsación en la PORTADA de la app (ver rememberBrowseClick).
    @Volatile private var browsePkg: String? = null
    @Volatile private var browseTitle: String? = null
    @Volatile private var browseChoice: EpisodeChoice.Choice? = null
    @Volatile private var browseAtMs: Long = 0L

    // Título de la última ficha que el servidor no ha resuelto (ver rememberSeen).
    @Volatile private var seenPkg: String? = null
    @Volatile private var seen: SeenTitle? = null
    @Volatile private var seenFirm: Boolean = false
    @Volatile private var seenAtMs: Long = 0L
    // Texto de ficha ya resuelto o descartado: releerlo no es ver otra ficha.
    @Volatile private var settledPkg: String? = null
    @Volatile private var settledText: String? = null

    /**
     * Se ve la ficha [title] de [pkg], aún sin respuesta del servidor. Si se
     * reproduce antes de que llegue (o no llega), es lo único que dice qué suena.
     * [firm] false: el título aún no es seguro; sirve de último recurso, pero no
     * deja sin valor la ficha resuelta antes.
     */
    @Synchronized
    fun rememberSeen(pkg: String, title: SeenTitle, firm: Boolean) {
        if (pkg == settledPkg && title.title.equals(settledText, ignoreCase = true)) {
            if (pkg == seenPkg) clearSeen()
            return
        }
        seenFirm = firm || (seenFirm && pkg == seenPkg && title.title.equals(seen?.title, ignoreCase = true))
        seenPkg = pkg
        seen = title
        seenAtMs = SystemClock.elapsedRealtime()
    }

    /** TMDb devolvió algo ajeno a la ficha [title]: ese texto no identifica nada. */
    @Synchronized
    fun discardSeen(pkg: String, title: String) {
        settledPkg = pkg
        settledText = title
        if (pkg == seenPkg && title.equals(seen?.title, ignoreCase = true)) clearSeen()
    }

    private fun clearSeen() {
        seenPkg = null
        seen = null
        seenFirm = false
        seenAtMs = 0L
    }

    /** ¿Se vio después otra ficha que no se resolvió? Entonces la recordada ya no vale. */
    private fun replaced(pkg: String): Boolean =
        pkg == seenPkg && seenFirm && HintFreshness.replacedByUnresolved(seen?.title, seenAtMs, synced, atMs)

    /**
     * El título sin resolver que vale para la sesión que empezó en
     * [playbackStartedAt]: el de la tarjeta pulsada en la portada o el de la
     * última ficha vista.
     */
    @Synchronized
    fun seenFor(pkg: String, playbackStartedAt: Long): SeenTitle? {
        val now = SystemClock.elapsedRealtime()
        if (browseWins(pkg, playbackStartedAt, now)) {
            return browseTitle?.let { SeenTitle(it, isTv = browseChoice != null, choice = browseChoice) }
        }
        val s = seen
        if (pkg != seenPkg || s == null) return null
        if (!HintFreshness.usable(Source.DETAIL, seenAtMs, playbackStartedAt, now)) return null
        val picked = choice?.takeIf {
            s.isTv && pkg == choicePkg && choiceAtMs >= seenAtMs - CHOICE_BEFORE_DETAIL_MS &&
                HintFreshness.usable(Source.DETAIL, choiceAtMs, playbackStartedAt, now)
        }
        return s.copy(choice = picked)
    }

    /**
     * El usuario pulsó algo en la PORTADA de [pkg] (una tarjeta de «Seguir
     * viendo», el destacado…), con el título [title] de la tarjeta si se pudo leer
     * y el episodio [choice] si su descripción lo traía. Netflix reproduce así sin
     * abrir ninguna ficha, y la última ficha vista ya no es de lo que va a sonar:
     * desde ahora no se presta (ver [HintFreshness.browseClickWins]).
     */
    @Synchronized
    fun rememberBrowseClick(pkg: String, title: String?, choice: EpisodeChoice.Choice?) {
        browsePkg = pkg
        browseTitle = title?.trim()?.takeIf { it.isNotEmpty() }
        browseChoice = choice
        browseAtMs = SystemClock.elapsedRealtime()
    }

    /** ¿Una pulsación en la portada de [pkg] dejó sin valor la ficha recordada? */
    private fun browseWins(pkg: String, playbackStartedAt: Long, now: Long): Boolean {
        if (pkg != browsePkg) return false
        val detailAt = maxOf(if (pkg == this.pkg) atMs else 0L, if (pkg == seenPkg) seenAtMs else 0L)
        return HintFreshness.browseClickWins(browseAtMs, detailAt, playbackStartedAt, now)
    }

    /** El usuario pulsó en la ficha de [pkg] algo que reproduce [choice]. */
    @Synchronized
    fun rememberEpisode(pkg: String, choice: EpisodeChoice.Choice) {
        choicePkg = pkg
        this.choice = choice
        choiceAtMs = SystemClock.elapsedRealtime()
    }

    /**
     * El episodio pulsado en la ficha de la serie recordada, si vale para la sesión
     * que empezó en [playbackStartedAt]: pulsado en esa ficha (no antes de abrirla;
     * con margen, porque la ficha se resuelve en segundo plano y se puede pulsar
     * antes) y poco antes de empezar a reproducir, como la propia ficha.
     */
    @Synchronized
    fun episodeFor(pkg: String, playbackStartedAt: Long): EpisodeChoice.Choice? {
        val now = SystemClock.elapsedRealtime()
        if (browseWins(pkg, playbackStartedAt, now)) return browseChoice
        if (pkg != choicePkg || pkg != this.pkg || replaced(pkg)) return null
        if (choiceAtMs < atMs - CHOICE_BEFORE_DETAIL_MS) return null
        if (!HintFreshness.usable(Source.DETAIL, choiceAtMs, playbackStartedAt, now)) return null
        return choice
    }

    private const val CHOICE_BEFORE_DETAIL_MS = 30_000L

    /**
     * Registra la última ficha resuelta (o la serie confirmada al reproducir).
     * [text] es el título de la pantalla con el que se resolvió la ficha y
     * [askedAtMs], cuándo se preguntó al servidor: si mientras respondía se abrió
     * otra ficha, esa es la última vista y esta respuesta no la borra ni la adelanta.
     */
    @Synchronized
    fun remember(pkg: String, synced: SyncedInfo, source: Source = Source.DETAIL, text: String? = null, askedAtMs: Long = 0L) {
        settledPkg = pkg
        settledText = text
        val late = source == Source.DETAIL && pkg == seenPkg &&
            HintFreshness.answeredLate(text, askedAtMs, seen?.title, seenAtMs)
        if (source == Source.DETAIL && pkg == seenPkg && !late) clearSeen()
        this.pkg = pkg
        this.synced = synced
        this.atMs = if (late) askedAtMs else SystemClock.elapsedRealtime()
        this.source = source
    }

    /**
     * El usuario corrigió una detección. La ficha recordada pudo ser justo la
     * equivocada, y prestarla como serie a la próxima reproducción repetiría el
     * error; se olvida todo lo recordado (la ficha y el episodio confirmado). Lo
     * correcto se volverá a aprender de lo siguiente que se vea.
     */
    @Synchronized
    fun forgetAfterCorrection() {
        pkg = null
        synced = null
        atMs = 0L
        confirmedPkg = null
        confirmedEpisode = null
        confirmedTitle = null
        confirmedAtMs = 0L
        choicePkg = null
        choice = null
        choiceAtMs = 0L
        browsePkg = null
        browseTitle = null
        browseChoice = null
        browseAtMs = 0L
        clearSeen()
        settledPkg = null
        settledText = null
    }

    /**
     * El servidor dio por buena la serie [synced] para el episodio [episodeKey]
     * (ver [HintFreshness.episodeKey]). Si ese mismo episodio se reanuda después
     * de una pausa larga, se vuelve a usar esa serie.
     */
    @Synchronized
    fun confirmEpisode(pkg: String, episodeKey: String?, synced: SyncedInfo) {
        val title = synced.title?.trim()
        if (episodeKey == null || title.isNullOrEmpty() || synced.mediaType != "tv") return
        confirmedPkg = pkg
        confirmedEpisode = episodeKey
        confirmedTitle = title
        confirmedAtMs = SystemClock.elapsedRealtime()
    }

    /**
     * La última ficha de [pkg] (serie o película) si sigue valiendo para la sesión
     * que empezó en [playbackStartedAt]. Es lo único que identifica lo que suena en
     * las apps sin MediaSession cuyo reproductor no pinta el título (ScreenSignal).
     */
    @Synchronized
    fun detailFor(pkg: String, playbackStartedAt: Long): SyncedInfo? {
        if (pkg != this.pkg) return null
        val now = SystemClock.elapsedRealtime()
        if (browseWins(pkg, playbackStartedAt, now) || replaced(pkg)) return null
        if (!HintFreshness.usable(source, atMs, playbackStartedAt, now)) return null
        return synced
    }

    /**
     * Nombre de la serie para lo que suena en [pkg]: la del mismo episodio ya
     * confirmado ([episodeKey]) o la de la última ficha, si sigue siendo válida
     * para la sesión que empezó en [playbackStartedAt] (elapsedRealtime) y es una
     * SERIE (no película). Null en cualquier otro caso.
     */
    @Synchronized
    fun showNameFor(pkg: String, playbackStartedAt: Long, episodeKey: String? = null): String? {
        val now = SystemClock.elapsedRealtime()
        if (episodeKey != null && pkg == confirmedPkg && episodeKey == confirmedEpisode &&
            HintFreshness.resumeUsable(confirmedAtMs, now)
        ) {
            confirmedTitle?.let { return it }
        }
        // Reproducido desde la portada: la serie es la de la tarjeta pulsada, no
        // la de la última ficha (que suele ser la del destacado o una anterior).
        if (browseWins(pkg, playbackStartedAt, now)) return browseTitle
        // Última ficha vista sin resolver: la serie es esa, no la de la anterior.
        if (pkg != this.pkg || replaced(pkg)) {
            return seenFor(pkg, playbackStartedAt)?.takeIf { it.isTv }?.title
        }
        if (!HintFreshness.usable(source, atMs, playbackStartedAt, now)) {
            return null
        }
        val s = synced ?: return null
        // Solo pistas de serie: una ficha de película no debe convertir una
        // reproducción en episodio.
        if (s.mediaType != null && s.mediaType != "tv") return null
        val title = s.title?.trim()
        return if (title.isNullOrEmpty()) null else title
    }
}

/** La regla de validez de la pista, sin Android para poder probarla. */
object HintFreshness {
    /** Una ficha vale si se vio como mucho esto ANTES de empezar a reproducir. */
    const val DETAIL_BEFORE_PLAYBACK_MS = 10 * 60 * 1000L
    /** Y nunca más allá de esto sin renovarse, pase lo que pase. */
    const val MAX_AGE_MS = 30 * 60 * 1000L
    /** El mismo episodio ya confirmado se reconoce al reanudarlo hasta este tiempo. */
    const val RESUME_MAX_MS = 6 * 60 * 60 * 1000L

    // Nombres de episodio que no identifican nada ("Episodio 3", "Capítulo 1"):
    // el mismo nombre y números pueden ser de cualquier serie.
    private val GENERIC_EPISODE = Regex(
        "^(?:episodio|episode|ep|cap[ií]tulo|chapter|folge|parte|part)?\\s*\\.?\\s*\\d*$",
        RegexOption.IGNORE_CASE,
    )

    /**
     * Identidad de un episodio para reconocerlo al reanudarlo: su nombre y sus
     * números. Null si el nombre es genérico o falta (no identificaría nada).
     */
    fun episodeKey(episodeName: String?, season: Int?, episode: Int?): String? {
        val name = TitleMatch.normalize(episodeName)
        if (name.length < 4 || GENERIC_EPISODE.matches(name)) return null
        return "$name|${season ?: ""}|${episode ?: ""}"
    }

    /** Una pulsación en la portada vale si fue como mucho esto antes de reproducir. */
    const val BROWSE_CLICK_BEFORE_PLAYBACK_MS = 2 * 60 * 1000L

    /**
     * ¿La pulsación en la portada ([clickAtMs]) manda sobre la ficha vista en
     * [detailAtMs] (0 si no hay) para la sesión que empezó en [playbackStartedAt]?
     * Sí si es POSTERIOR a la ficha (se salió de ella y se eligió otra cosa) y
     * cercana al arranque de la reproducción.
     */
    fun browseClickWins(clickAtMs: Long, detailAtMs: Long, playbackStartedAt: Long, nowMs: Long): Boolean {
        if (clickAtMs <= 0L || nowMs - clickAtMs > MAX_AGE_MS) return false
        if (clickAtMs <= detailAtMs) return false
        return clickAtMs >= playbackStartedAt - BROWSE_CLICK_BEFORE_PLAYBACK_MS
    }

    /**
     * ¿La ficha [title], vista en [seenAtMs] y sin resolver, deja sin valor la
     * resuelta [synced] de [syncedAtMs]? Sí si es posterior y de otro título.
     */
    fun replacedByUnresolved(title: String?, seenAtMs: Long, synced: SyncedInfo?, syncedAtMs: Long): Boolean {
        if (title.isNullOrBlank() || synced == null || seenAtMs <= syncedAtMs) return false
        return !TitleMatch.corroboratesAny(listOf(synced.title) + synced.alternativeTitles, listOf(title))
    }

    /**
     * ¿La respuesta de la ficha [text], pedida en [askedAtMs], llega cuando ya se
     * está viendo otra ([seenTitle], leída en [seenAtMs])?
     */
    fun answeredLate(text: String?, askedAtMs: Long, seenTitle: String?, seenAtMs: Long): Boolean =
        text != null && seenTitle != null && askedAtMs > 0L && seenAtMs > askedAtMs &&
            !seenTitle.equals(text, ignoreCase = true)

    fun resumeUsable(confirmedAtMs: Long, nowMs: Long): Boolean =
        confirmedAtMs > 0L && nowMs - confirmedAtMs <= RESUME_MAX_MS

    fun usable(
        source: RecentDetail.Source,
        atMs: Long,
        playbackStartedAt: Long,
        nowMs: Long,
    ): Boolean {
        if (atMs <= 0L || nowMs - atMs > MAX_AGE_MS) return false
        return when (source) {
            RecentDetail.Source.DETAIL -> atMs >= playbackStartedAt - DETAIL_BEFORE_PLAYBACK_MS
            RecentDetail.Source.PLAYBACK -> atMs >= playbackStartedAt
        }
    }
}
