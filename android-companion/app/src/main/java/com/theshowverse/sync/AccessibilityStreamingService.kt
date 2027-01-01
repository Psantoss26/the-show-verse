package com.theshowverse.sync

import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo

/**
 * Detecta el título que se muestra en la FICHA de una app de streaming SIN
 * reproducir, leyendo el árbol de accesibilidad de la pantalla. Como MediaSession
 * solo existe al reproducir, esta es la única vía en Android para el caso "navegar
 * por la ficha". Extrae candidatos de título, los resuelve contra TMDb en modo
 * resolveOnly (NO toca historial ni progreso) y muestra la notificación de acceso
 * rápido. Heurístico y best-effort: TMDb filtra los textos que no son títulos.
 */
class AccessibilityStreamingService : AccessibilityService() {

    private var prefs: Prefs? = null
    private val handler = Handler(Looper.getMainLooper())
    private var lastText: String? = null
    private var lastAt = 0L
    // Lecturas de una ficha con título seguro que se han esperado a su año.
    private var yearWaits = 0
    private var sureWaits = 0
    private var sureWaitAt = 0L
    private var yearWaitTitle: String? = null
    private var lastDiagText: String? = null
    private var pendingPkg: String? = null
    // Desde cuándo hay un procesado pendiente (ver MAX_WAIT_MS).
    private var pendingSince = 0L
    private var lastPlayerLog: String? = null
    private val resolveRunnable = Runnable {
        pendingSince = 0L
        spacedPending = false
        processCurrent()
    }

    // ESPACIADO EN EL REPRODUCTOR. Leer el árbol de accesibilidad de otra app es
    // una llamada a SU hilo principal por cada nodo. Mientras arranca el vídeo, el
    // reproductor de Prime Video cambia sin parar (la rueda de carga, el anuncio) y
    // se releía entero cada 2,5 s en todas sus ventanas, miles de llamadas que
    // competían con el propio reproductor: se quedaba en negro cargando. En el
    // reproductor (o en una pantalla sin nada que leer, como la de carga) las
    // lecturas por cambios de contenido se espacian; un cambio de pantalla se lee
    // al momento, como siempre.
    private val lastReadAt = HashMap<String, Long>()
    private val spacedUntil = HashMap<String, Long>()
    private var spacedPending = false

    override fun onServiceConnected() {
        prefs = Prefs(this)
        prefs?.addLog(Idioma.t("Accesibilidad conectada (detección de ficha)", "Accessibility connected (details page detection)"))
        prefs?.let { NotATitleList.refreshIfStale(it) }
        // Para ScreenPlayback: si otra app pasa a primer plano, el reproductor ya
        // no se está viendo.
        ScreenPlayback.foreground = { rootInActiveWindow?.packageName?.toString() }
    }

    override fun onDestroy() {
        ScreenPlayback.foreground = null
        super.onDestroy()
    }

    override fun onInterrupt() { /* noop */ }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val p = prefs ?: return
        val e = event ?: return
        val type = e.eventType
        if (type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
            type != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
            type != AccessibilityEvent.TYPE_VIEW_CLICKED
        ) return
        val pkg = e.packageName?.toString() ?: return
        if (!Platforms.KNOWN.containsKey(pkg)) return
        if (p.paused || !p.a11yEnabled || !p.isPaired()) return
        // Con The Show Verse Sync instalada, detecta ella (ver Delegacion).
        if (Delegacion.cedida(this)) return
        // En Prime Video y Crunchyroll la lectura de la pantalla también alimenta la
        // sincronización (serie, episodio y tiempo del reproductor), no solo el
        // acceso rápido: no depende del indicador, que QuickAccessNotifier ya
        // comprueba antes de notificar nada.
        if (!p.indicatorEnabled && !Platforms.readsPlayerScreen(pkg)) return
        if (!p.isEnabled(pkg)) return
        if (type == AccessibilityEvent.TYPE_VIEW_CLICKED) {
            onClick(p, pkg, e)
            return
        }

        // Debounce: procesa la pantalla ESTABLE tras un breve silencio (evita
        // resolver en cada micro-cambio mientras se compone la ficha). Con tope: el
        // reproductor cambia sin parar (el tiempo, la barra de avance) y, sin él, el
        // silencio no llegaba nunca y su pantalla no se leía.
        val now = SystemClock.elapsedRealtime()
        if (type == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED && (spacedUntil[pkg] ?: 0L) > now) {
            if (spacedPending && pendingPkg == pkg) return
            handler.removeCallbacks(resolveRunnable)
            pendingPkg = pkg
            pendingSince = 0L
            spacedPending = true
            val wait = maxOf(DEBOUNCE_MS, (lastReadAt[pkg] ?: 0L) + SPACED_READ_MS - now)
            handler.postDelayed(resolveRunnable, wait)
            return
        }
        spacedPending = false
        if (pendingPkg != pkg) pendingSince = 0L
        pendingPkg = pkg
        if (pendingSince == 0L) pendingSince = now
        handler.removeCallbacks(resolveRunnable)
        if (now - pendingSince >= MAX_WAIT_MS) {
            handler.post(resolveRunnable)
        } else {
            handler.postDelayed(resolveRunnable, DEBOUNCE_MS)
        }
    }

    // Temporada que muestra la ficha de cada app (su selector), para el episodio
    // que se pulse en ella. Ver EpisodeChoice.
    private val fichaSeason = HashMap<String, Int>()

    // Qué pantalla de cada app se leyó la última vez: lo pulsado en la PORTADA
    // (una tarjeta de «Seguir viendo») reproduce sin pasar por ninguna ficha, y la
    // ficha vista antes no es de lo que va a sonar. Ver RecentDetail.rememberBrowseClick.
    private enum class ScreenKind { DETAIL, BROWSE, PLAYER, OTHER }
    private val screenKind = HashMap<String, ScreenKind>()
    // Título del destacado de la portada (su primer candidato): «Reproducir» en el
    // destacado no trae el título, que antes daba la ficha falsa del destacado.
    private val billboardTitle = HashMap<String, String>()

    /**
     * Lo pulsado en la app: si es un episodio («Reanudar episodio 9», la fila
     * «9. Nombre», «T6 E9»), se recuerda para la reproducción que empieza. Prime
     * Video no deja leer el episodio en su reproductor y sin esto a Continuar
     * viendo llegaba la serie entera.
     */
    private fun onClick(p: Prefs, pkg: String, e: AccessibilityEvent) {
        val texts = ArrayList<String>()
        e.contentDescription?.toString()?.let { texts.add(it) }
        e.text?.forEach { t -> t?.toString()?.let { texts.add(it) } }
        val levels = ArrayList<ScreenHeuristics.ClickLevel>()
        // La tarjeta pulsada (lo más alto antes de la fila) y su ventana, por si su
        // título no cuelga de ella (ver titleInsideCard); y su forma, para el registro.
        var cardNode: AccessibilityNodeInfo? = null
        var cardRoot: AccessibilityNodeInfo? = null
        val shape = StringBuilder()
        try {
            val source = e.source
            if (source != null) {
                cardNode = source
                cardRoot = source.window?.root
                shape.append(shortClass(source))
                subtreeTexts(source, texts)
                levels.add(ScreenHeuristics.ClickLevel(texts.toList()))
                // Subiendo hasta la tarjeta (ver ScreenHeuristics.clickedCard): el
                // título puede estar en otro hijo de la tarjeta, no en lo pulsado.
                if (ScreenHeuristics.clickedTitle(texts) == null) {
                    val screenHeight = resources.displayMetrics.heightPixels
                    var parent = source.parent
                    var depth = 0
                    while (parent != null && depth < MAX_CLICK_PARENTS) {
                        val list = isListNode(parent)
                        val parentTexts = if (list) emptyList() else subtreeTexts(parent, ArrayList())
                        levels.add(
                            ScreenHeuristics.ClickLevel(
                                parentTexts,
                                isList = list,
                                isRow = list && isRowNode(parent, screenHeight),
                            ),
                        )
                        shape.append(" > ").append(shortClass(parent))
                            .append(if (list) (if (levels.last().isRow) "[fila]" else "[lista]") else "")
                            .append(if (parentTexts.isEmpty()) "" else "(${parentTexts.size})")
                        if (list) break
                        cardNode = parent
                        parent = parent.parent
                        depth++
                    }
                }
            } else {
                levels.add(ScreenHeuristics.ClickLevel(texts.toList()))
            }
        } catch (_: Exception) {
            /* el nodo puede desaparecer con la pulsación */
            if (levels.isEmpty()) levels.add(ScreenHeuristics.ClickLevel(texts.toList()))
        }
        val card = ScreenHeuristics.clickedCard(levels)
        // Sin título en la tarjeta subiendo por ella: lo que hay DENTRO de su
        // recuadro en pantalla (hay apps que pintan el título en una capa aparte).
        val boundsTitle = if (card.title == null && card.insideRow) {
            try { titleInsideCard(cardNode, cardRoot) } catch (_: Exception) { null }
        } else null
        // Lo pulsado y lo que hay en su tarjeta, para el episodio («T2:E7») de la
        // portada. En la ficha solo vale lo pulsado: subir podría coger otro episodio.
        val cardTexts = ArrayList(texts).apply {
            levels.drop(1).forEach { l -> l.texts.forEach { if (it !in this) add(it) } }
        }
        // La pantalla se mira AHORA, no en la última lectura: se puede pulsar una
        // tarjeta antes de que la lectura con retardo de la portada llegue, y la
        // última lectura sería todavía la del reproductor o la de la ficha anterior.
        val kind = classifyNow(pkg) ?: screenKind[pkg]
        if (kind == ScreenKind.PLAYER) return
        if (kind != ScreenKind.DETAIL) {
            // En la portada no hay ficha de la que fiarse: el título sale de la
            // tarjeta pulsada (y el episodio, si su descripción lo trae).
            // «Reproducir» del DESTACADO no trae el título: el suyo. Nunca dentro de
            // una fila de tarjetas: el «primer título de la portada» sería entonces
            // el de la primera tarjeta de la fila, no el de la pulsada.
            // Solo si la subida llegó a la lista VERTICAL de la portada: sin llegar a
            // ninguna lista no se sabe si era una fila, y el destacado sería otra serie.
            val fromBillboard = card.title == null && boundsTitle == null &&
                card.reachedList && !card.insideRow &&
                levels.firstOrNull()?.texts.orEmpty().any { ScreenHeuristics.isPlayLabel(it) }
            val title = card.title ?: boundsTitle ?: billboardTitle[pkg]?.takeIf { fromBillboard }
            val browseChoice = EpisodeChoice.parse(cardTexts, null)
            RecentDetail.rememberBrowseClick(pkg, title, browseChoice)
            // Lo leído en la portada (el destacado, las filas) no es de lo que va a
            // sonar: fuera de los candidatos que viajan con el episodio.
            ScreenTexts.forget(pkg)
            p.addLog(
                Idioma.t("Pulsado fuera de una ficha en ${Platforms.nameFor(pkg)}: ", "Tapped outside a details page on ${Platforms.nameFor(pkg)}: ") +
                    (title?.let { "«$it»" + if (fromBillboard) Idioma.t(" (destacado)", " (featured)") else "" } ?: Idioma.t("sin título", "no title")) +
                    (browseChoice?.let { " " + Idioma.episodio(it.season, it.episode) } ?: "") +
                    // Sin título, cómo era lo pulsado: para saber qué no se lee.
                    (if (title == null) {
                        " · $shape · " + cardTexts.take(6).joinToString(" | ") { "\"${it.take(40)}\"" }
                    } else ""),
            )
            return
        }
        val choice = EpisodeChoice.parse(texts, fichaSeason[pkg]) ?: return
        RecentDetail.rememberEpisode(pkg, choice)
        p.addLog(
            Idioma.t("Episodio elegido en ${Platforms.nameFor(pkg)}: ", "Episode chosen on ${Platforms.nameFor(pkg)}: ") +
                Idioma.episodio(choice.season, choice.episode) +
                (choice.name?.let { " «$it»" } ?: ""),
        )
    }

    /** Añade a [out] los textos del subárbol de [root] (acotado) y lo devuelve. */
    private fun subtreeTexts(root: AccessibilityNodeInfo, out: ArrayList<String>): ArrayList<String> {
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var visited = 0
        while (queue.isNotEmpty() && visited < MAX_CLICK_NODES) {
            val node = queue.removeFirst()
            visited++
            (node.text ?: node.contentDescription)?.toString()?.trim()
                ?.takeIf { it.isNotEmpty() && it !in out }?.let { out.add(it) }
            for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
        }
        return out
    }

    private fun shortClass(node: AccessibilityNodeInfo): String =
        node.className?.toString()?.substringAfterLast('.')?.take(24) ?: "?"

    /**
     * El título de la tarjeta [card] buscándolo por SITIO en su ventana [root]:
     * los textos de los nodos que caen dentro de su recuadro, cuelguen o no de ella.
     * Solo vale si hay uno: más de uno es que el recuadro abarca otras tarjetas.
     */
    private fun titleInsideCard(card: AccessibilityNodeInfo?, root: AccessibilityNodeInfo?): String? {
        if (card == null || root == null) return null
        val box = android.graphics.Rect()
        card.getBoundsInScreen(box)
        if (box.isEmpty) return null
        val texts = ArrayList<String>()
        val r = android.graphics.Rect()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var visited = 0
        while (queue.isNotEmpty() && visited < MAX_BOUNDS_NODES) {
            val node = queue.removeFirst()
            visited++
            node.getBoundsInScreen(r)
            if (!android.graphics.Rect.intersects(r, box)) continue
            if (box.contains(r)) {
                (node.text ?: node.contentDescription)?.toString()?.trim()
                    ?.takeIf { it.isNotEmpty() && it !in texts }?.let { texts.add(it) }
            }
            for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
        }
        return ScreenHeuristics.singleTitle(texts)
    }

    /** ¿Es una lista que se desplaza (fila de tarjetas o la portada)? */
    private fun isListNode(node: AccessibilityNodeInfo): Boolean {
        if (node.isScrollable || node.collectionInfo != null) return true
        val cls = node.className?.toString() ?: return false
        return cls.endsWith("RecyclerView") || cls.endsWith("ListView") ||
            cls.endsWith("ScrollView") || cls.endsWith("ViewPager") || cls.endsWith("GridView")
    }

    /** ¿Es una FILA horizontal de tarjetas y no la lista vertical de la portada? */
    private fun isRowNode(node: AccessibilityNodeInfo, screenHeight: Int): Boolean {
        node.collectionInfo?.let { info ->
            if (info.rowCount > 1 && info.columnCount <= 1) return false
            if (info.columnCount > 1 && info.rowCount <= 1) return true
        }
        if ((node.className?.toString() ?: "").endsWith("HorizontalScrollView")) return true
        val r = android.graphics.Rect()
        node.getBoundsInScreen(r)
        // Una fila es baja (una tarjeta de alto); la portada ocupa casi la pantalla.
        return r.height() in 1 until screenHeight / 2
    }

    // Copia en memoria de Prefs.anchoredApps (las preferencias van cifradas).
    private var anchoredApps: MutableSet<String>? = null

    /**
     * Aplica a [a] el ancla de [pkg] (ver ScreenHeuristics.acceptsDetail): una
     * ficha con título por id ancla la app, y en una app anclada lo que parece
     * una ficha sin ese título no lo es (Letterboxd: Diario y Actividad daban
     * «Popular»).
     */
    private fun withAnchor(pkg: String, a: ScreenAnalysis): ScreenAnalysis {
        val p = prefs ?: return a
        val set = anchoredApps ?: p.anchoredApps().toMutableSet().also { anchoredApps = it }
        if (a.looksLikeDetail && a.titledById && set.add(pkg)) {
            p.addAnchoredApp(pkg)
            p.addLog("${Platforms.nameFor(pkg)}: " + Idioma.t("sus fichas se reconocen ya por su título", "its details pages are now recognized by their title"))
        }
        if (ScreenHeuristics.acceptsDetail(a.looksLikeDetail, a.sureTitle, pkg in set)) return a
        return if (a.looksLikeDetail) a.copy(looksLikeDetail = false, unanchored = true) else a
    }

    /** Qué pantalla de [pkg] hay ahora mismo (null si no se puede leer). */
    private fun classifyNow(pkg: String): ScreenKind? {
        return try {
            val roots = candidateRoots(pkg)
            if (roots.isEmpty()) return null
            // Misma elección de ventana que processCurrent: en Prime puede haber
            // detrás el inicio y no debe mandar sobre la ficha de delante.
            var best: ScreenAnalysis? = null
            for (r in roots) {
                val a = analyzeScreen(r)
                val prev = best
                if (prev == null || ScreenHeuristics.isBetterDetail(
                        a.looksLikeDetail, a.detailSignals, a.candidates.size,
                        prev.looksLikeDetail, prev.detailSignals, prev.candidates.size,
                    )
                ) best = a
            }
            val a = withAnchor(pkg, best ?: return null)
            when {
                a.playerControls >= ScreenHeuristics.MIN_PLAYER_CONTROLS -> ScreenKind.PLAYER
                a.browse -> {
                    a.candidates.firstOrNull()?.let { billboardTitle[pkg] = it }
                    ScreenKind.BROWSE
                }
                a.looksLikeDetail -> ScreenKind.DETAIL
                else -> ScreenKind.OTHER
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun processCurrent() {
        val p = prefs ?: return
        val pkg = pendingPkg ?: return

        // Ventanas candidatas (ver candidateRoots). En Prime pueden ser varias: la
        // ficha, el inicio de fondo, overlays del sistema… Analizamos cada una y nos
        // quedamos con la que MÁS parece una ficha (más señales de detalle). Antes se
        // elegía por capa (layer) y en Prime salían overlays vacíos ("Controlador de
        // ventana") o la pantalla de recientes → 0 señales → no reconocía nada.
        val roots = candidateRoots(pkg)
        if (roots.isEmpty()) return

        // Prime Video y Crunchyroll: si la pantalla es su REPRODUCTOR, se lee (serie,
        // episodio, tiempo) para la sincronización y no se trata como una ficha: el
        // botón de reproducir de los controles en pausa la hacía pasar por una.
        val readAt = SystemClock.elapsedRealtime()
        lastReadAt[pkg] = readAt
        if (Platforms.readsPlayerScreen(pkg) && readPlayerScreen(p, pkg, roots)) {
            screenKind[pkg] = ScreenKind.PLAYER
            spacedUntil[pkg] = readAt + SPACED_WINDOW_MS
            return
        }

        var best: ScreenAnalysis? = null
        val scan = if (isPrime(pkg)) StringBuilder() else null
        roots.forEachIndexed { idx, r ->
            val a = analyzeScreen(r)
            scan?.append(
                "[w$idx s=${a.detailSignals}${if (a.sawPlay) "+play" else ""}" +
                    (a.candidates.firstOrNull()?.let { " «$it»" } ?: " —") + "]",
            )
            val prev = best
            if (prev == null ||
                ScreenHeuristics.isBetterDetail(
                    a.looksLikeDetail, a.detailSignals, a.candidates.size,
                    prev.looksLikeDetail, prev.detailSignals, prev.candidates.size,
                )
            ) {
                best = a
            }
        }
        val analysis = withAnchor(pkg, best ?: return)
        val winScan = scan?.toString().orEmpty()

        // Textos de ESTA pantalla, sea o no una ficha: durante la reproducción es
        // la barra del reproductor, que suele nombrar la serie. Ver ScreenTexts.
        // La portada no: su destacado se colaba como serie del episodio que se
        // reproducía desde «Seguir viendo».
        if (!analysis.browse) ScreenTexts.record(pkg, analysis.candidates)

        // El reproductor no es una ficha (Netflix): lo que resolviera —«Brillo»
        // era una película— se recordaría como la serie que se está viendo y el
        // episodio que suena se quedaría sin la suya.
        if (analysis.playerControls >= ScreenHeuristics.MIN_PLAYER_CONTROLS) {
            screenKind[pkg] = ScreenKind.PLAYER
            ScreenPlayback.playerSeen(pkg, SystemClock.elapsedRealtime(), ScreenHeuristics.playerPaused(analysis.uiLabels))
            return
        }

        // Solo actuamos si la pantalla PARECE una ficha (botón de reproducir
        // reconocido O suficientes señales de detalle) y hay algún candidato.
        // Ni ficha ni nada que leer (la pantalla de carga del vídeo, el reproductor
        // sin controles): mientras siga así, lecturas espaciadas. Una ficha las
        // vuelve a hacer inmediatas.
        if (analysis.playerControls >= ScreenHeuristics.MIN_PLAYER_CONTROLS ||
            (!analysis.looksLikeDetail && analysis.candidates.isEmpty())
        ) {
            spacedUntil[pkg] = readAt + SPACED_WINDOW_MS
        } else if (analysis.looksLikeDetail) {
            spacedUntil.remove(pkg)
            analysis.season?.let { fichaSeason[pkg] = it }
        }
        screenKind[pkg] = when {
            analysis.browse -> {
                val top = analysis.candidates.firstOrNull()
                if (top != null) billboardTitle[pkg] = top else billboardTitle.remove(pkg)
                ScreenKind.BROWSE
            }
            analysis.looksLikeDetail -> ScreenKind.DETAIL
            else -> ScreenKind.OTHER
        }
        if (!analysis.looksLikeDetail || analysis.candidates.isEmpty()) {
            // Diagnóstico (una vez por texto): candidatos, etiquetas de UI y, en Prime,
            // el barrido de ventanas, para afinar si no se reconoce una ficha.
            val top = analysis.candidates.firstOrNull()
            if (top != null && !top.equals(lastDiagText, ignoreCase = true)) {
                lastDiagText = top
                val titles = analysis.candidates.take(3).joinToString(" · ") { "\"$it\"" }
                val labels = if (analysis.uiLabels.isNotEmpty())
                    " · ui=[" + analysis.uiLabels.joinToString(", ") + "]" else ""
                val scanTxt = if (winScan.isNotEmpty()) " · win=$winScan" else ""
                p.addLog(
                    when {
                        analysis.browse -> Idioma.t("Portada, no es ficha", "Home screen, not a details page")
                        analysis.list -> Idioma.t("Lista, no es ficha", "List, not a details page")
                        analysis.unanchored -> Idioma.t("Ficha sin título anclado", "Details page without an anchored title")
                        else -> Idioma.t("Ficha no reconocida", "Details page not recognized")
                    } +
                        " (${Platforms.nameFor(pkg)}): play=${analysis.sawPlay} " +
                        Idioma.t("señales", "signals") + "=${analysis.detailSignals} · $titles$labels$scanTxt",
                )
            }
            return
        }

        // Una ficha de esta app: ya no está en su reproductor (salvo que asome algún
        // control suyo, como el X-Ray de Prime Video sobre el vídeo).
        if (analysis.playerControls == 0) ScreenPlayback.playerLeft(pkg)

        // Textos que el usuario corrigió como «no había ninguna ficha»: fuera, para
        // que el siguiente candidato (el título de verdad, si lo hay) sea el
        // principal. La lista se refresca sola cuando caduca.
        NotATitleList.refreshIfStale(p)
        val candidates = NotATitleList.filter(p, Platforms.idFor(pkg), analysis.candidates)
        if (candidates.isEmpty()) {
            val top = analysis.candidates.first()
            if (!top.equals(lastDiagText, ignoreCase = true)) {
                lastDiagText = top
                p.addLog(
                    Idioma.t(
                        "Ficha ignorada (${Platforms.nameFor(pkg)}): «$top» no es un título (corregido)",
                        "Details page ignored (${Platforms.nameFor(pkg)}): “$top” isn’t a title (corrected)",
                    ),
                )
            }
            return
        }

        val primary = candidates.first()
        // Se recuerda ya, antes de las esperas y de la respuesta del servidor: si se
        // pulsa reproducir enseguida o la ficha no se resuelve, es lo que identifica
        // lo que suena. Con controles del reproductor a la vista no es otra ficha.
        val seen = SeenTitle(primary, isTv = analysis.seriesSignals > 0, releaseYear = analysis.releaseYear)
        val unsure = !analysis.sureTitle && Platforms.waitsForSureTitle(pkg)
        if (analysis.playerControls == 0) RecentDetail.rememberSeen(pkg, seen, firm = !unsure)
        // Prime Video pinta el logotipo del título después del resto: sin título
        // seguro se espera unas lecturas antes de mandar el primer texto, que
        // podía ser una tarjeta relacionada («Animales fantásticos: Una historia
        // natural» en la ficha de «Los secretos de Dumbledore»).
        if (unsure) {
            val nowWait = SystemClock.elapsedRealtime()
            if (nowWait - sureWaitAt > SURE_WAIT_RESET_MS) sureWaits = 0
            sureWaitAt = nowWait
            if (sureWaits < MAX_SURE_WAITS) {
                sureWaits++
                pendingPkg = pkg
                handler.removeCallbacks(resolveRunnable)
                handler.postDelayed(resolveRunnable, DEBOUNCE_MS)
                return
            }
        }
        sureWaits = 0
        if (unsure && analysis.playerControls == 0) RecentDetail.rememberSeen(pkg, seen, firm = true)
        // Disney+ pinta el logotipo antes que la línea del año: si el título es
        // seguro y el año aún no está, se espera unas lecturas. Sin el año, «The
        // Punisher» resolvía una serie desconocida del mismo nombre en vez de la de
        // Marvel (2017), y luego la repetición quedaba bloqueada DEDUP_MS.
        if (analysis.sureTitle && analysis.releaseYear == null) {
            if (!primary.equals(yearWaitTitle, ignoreCase = true)) {
                yearWaitTitle = primary
                yearWaits = 0
            }
            if (yearWaits < MAX_YEAR_WAITS) {
                yearWaits++
                pendingPkg = pkg
                handler.removeCallbacks(resolveRunnable)
                handler.postDelayed(resolveRunnable, DEBOUNCE_MS)
                return
            }
        }
        // La clave lleva el año: si llega después de mandar el título sin él, se
        // vuelve a resolver en vez de quedarse con lo resuelto sin año.
        val dedupKey = primary + (analysis.releaseYear?.let { " ($it)" } ?: "")
        val now = SystemClock.elapsedRealtime()
        if (dedupKey.equals(lastText, ignoreCase = true) && now - lastAt < DEDUP_MS) return
        lastText = dedupKey
        lastAt = now

        // Diagnóstico (solo Prime): barrido de ventanas y candidato elegido.
        if (winScan.isNotEmpty()) {
            p.addLog("Prime dbg: win=$winScan → «$primary»")
        }

        val token = p.token ?: return
        val origin = p.origin ?: return
        // Enviamos varios candidatos: el servidor prueba todas las variantes contra
        // TMDb y descarta lo que no sea un título real.
        //
        // El TIPO solo se dice cuando la pantalla lo demuestra: con temporadas o
        // episodios a la vista es una serie (el servidor la busca solo entre
        // series). Si no, va sin tipo y decide el servidor: antes se mandaba siempre
        // como película, y un título parcial («La clave del éxito», que en TMDb es
        // «Suits: la clave del éxito») resolvía la película de ese nombre.
        val esSerie = analysis.seriesSignals > 0
        val signal = PlaybackSignal(
            host = pkg,
            platformId = Platforms.idFor(pkg),
            platformName = Platforms.nameFor(pkg),
            showName = if (esSerie) primary else null,
            tabTitle = if (esSerie) null else primary,
            mediaTypeHint = if (esSerie) "tv" else null,
            releaseYear = analysis.releaseYear,
            notifTitle = candidates.getOrNull(1),
            notifText = candidates.getOrNull(2),
            notifSubText = candidates.getOrNull(3),
        )
        val textosDePantalla = candidates
        SyncClient.send(origin, token, signal, resolveOnly = true, detectionKind = "detail") { ok, _, synced, _ ->
            handler.post {
                if (p.paused || p.token != token || p.origin != origin || pendingPkg != pkg || lastText != dedupKey) return@post
                if (!ok || synced == null) {
                    // Sin esto, una ficha que no resolvía no dejaba rastro en el registro.
                    p.addLog(Idioma.t("Ficha sin resolver (${Platforms.nameFor(pkg)}): «$primary»", "Details page not resolved (${Platforms.nameFor(pkg)}): “$primary”"))
                    return@post
                }

                // CORROBORACIÓN. Resolver contra TMDb es BUSCAR, y una búsqueda casi
                // siempre devuelve algo: el nombre de un carrusel o una etiqueta de la
                // interfaz acababan resolviendo un título real que no estaba en
                // pantalla. Ese título se notificaba (Prime Video) y, peor, se
                // recordaba como "la serie que estoy viendo", con lo que el episodio
                // que se reprodujera después se atribuía a esa serie ajena y entraba
                // en el Historial (Netflix).
                //
                // Solo se acepta si lo que ha devuelto TMDb se PARECE a algo que de
                // verdad se leyó en la pantalla, en CUALQUIERA de sus nombres: la
                // plataforma puede pintar el original o el inglés («The Mentalist»)
                // y TMDb devolver el español («El mentalista»).
                if (!TitleMatch.corroboratesAny(listOf(synced.title) + synced.alternativeTitles, textosDePantalla)) {
                    p.addLog(
                        Idioma.t(
                            "Ficha descartada (${Platforms.nameFor(pkg)}): TMDb devolvió " +
                                "«${synced.title}» y en pantalla ponía «$primary»",
                            "Details page dismissed (${Platforms.nameFor(pkg)}): TMDb returned " +
                                "“${synced.title}” and the screen said “$primary”",
                        ),
                    )
                    // Se olvida el texto para poder reintentar cuando la pantalla
                    // cambie: si no, este título quedaría bloqueado DEDUP_MS.
                    lastText = null
                    RecentDetail.discardSeen(pkg, primary)
                    return@post
                }

                // Recuerda la serie de esta ficha: si el usuario reproduce a
                // continuación y la app no expone la serie en la MediaSession
                // (Netflix), MediaListenerService la usará como nombre de serie.
                RecentDetail.remember(pkg, synced, text = primary, askedAtMs = now)
                QuickAccessNotifier.show(this, p, synced, R.string.notif_browsing)
                p.addLog("${Idioma.t("Ficha detectada", "Details page detected")}: ${synced.title ?: primary}")
            }
        }
    }

    private data class ScreenAnalysis(
        val candidates: List<String>,
        val looksLikeDetail: Boolean,
        val sawPlay: Boolean,
        val detailSignals: Int,
        // Nº de candidatos que provienen de encabezados (van primero en `candidates`).
        // Solo para el diagnóstico de Prime (distinguir H de T).
        val headingCount: Int = 0,
        // Etiquetas de UI cortas (no-título) de la pantalla: solo para diagnóstico,
        // para descubrir qué botones/estados expone cada plataforma en su ficha.
        val uiLabels: List<String> = emptyList(),
        // Textos que delatan una SERIE (temporada, episodios…; ver
        // ScreenHeuristics.isSeriesSignal).
        val seriesSignals: Int = 0,
        // Controles del reproductor a la vista (ver ScreenHeuristics.isPlayerControl).
        val playerControls: Int = 0,
        // Temporada que muestra el selector de la ficha (ver EpisodeChoice.seasonFrom).
        val season: Int? = null,
        // La PORTADA y no una ficha (ver ScreenHeuristics.isBrowseScreen).
        val browse: Boolean = false,
        // Año de estreno de la línea de metadatos (ver ScreenHeuristics.releaseYearFrom).
        val releaseYear: Int? = null,
        // El título salió del id de la ficha o del botón de la lista (Disney+).
        val sureTitle: Boolean = false,
        // El título salió del id de su vista (no del botón de la lista): ancla la
        // app (ver ScreenHeuristics.acceptsDetail).
        val titledById: Boolean = false,
        // Una lista de títulos y no una ficha (ver ScreenHeuristics.isListScreen).
        val list: Boolean = false,
        // Parecía una ficha, pero la app está anclada y faltaba su título seguro.
        val unanchored: Boolean = false,
    )

    // Recorre el árbol (acotado): recoge candidatos de título (encabezados primero,
    // luego textos prominentes), detecta el botón de reproducir y CUENTA señales de
    // ficha (añadir a lista, descargar, tráiler, temporada, duración…). Con eso
    // decide si es una ficha aunque el botón no se reconozca (clave en Prime/Max).
    private fun analyzeScreen(root: AccessibilityNodeInfo): ScreenAnalysis {
        val found = TitleCandidates()
        val rootBounds = android.graphics.Rect().also { root.getBoundsInScreen(it) }
        val nodeBounds = android.graphics.Rect()
        var watchlistTitle: String? = null
        var releaseYear: Int? = null
        // Año de la línea de metadatos de la ficha (gana al de las tarjetas de detrás).
        var metadataYear: Int? = null
        val labels = ArrayList<String>()
        val labelSeen = HashSet<String>()
        var sawPlay = false
        var detailSignals = 0
        var seriesSignals = 0
        var playerControls = 0
        var season: Int? = null
        var browseSignals = 0
        var strongDetailSignals = 0
        val detailSeen = HashSet<String>()
        val browseSeen = HashSet<String>()
        // Valores distintos de cada señal repetible (ver ScreenHeuristics.RepeatableKind).
        val repeats = HashMap<ScreenHeuristics.RepeatableKind, HashSet<String>>()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var visited = 0
        var previousRaw: String? = null
        while (queue.isNotEmpty() && visited < MAX_NODES) {
            val node = queue.removeFirst()
            visited++
            // Botón de reproducir por viewId: en Prime/Max el botón puede ser SOLO
            // un icono, sin texto ni contentDescription; su id de recurso
            // ("…:id/play_button") sigue identificándolo. Requiere flagReportViewIds.
            if (!sawPlay && ScreenHeuristics.isPlayViewId(node.viewIdResourceName)) {
                sawPlay = true
            }
            val raw = (node.text ?: node.contentDescription)?.toString()?.trim()
            // El nombre del perfil (Disney+) no es la ficha: resolvía una película.
            // La barra de navegación de la app tampoco («Popular» en Letterboxd).
            if (!raw.isNullOrBlank() && !ScreenHeuristics.isProfileViewId(node.viewIdResourceName) &&
                !ScreenHeuristics.isNavigationViewId(node.viewIdResourceName)
            ) {
                if (watchlistTitle == null) watchlistTitle = ScreenHeuristics.titleFromWatchlistLabel(raw)
                if (metadataYear == null && ScreenHeuristics.isDetailMetadataViewId(node.viewIdResourceName)) {
                    metadataYear = ScreenHeuristics.releaseYearFrom(raw)
                        ?: ScreenHeuristics.releaseYearFromDescription(raw)
                }
                if (metadataYear == null) {
                    metadataYear = ScreenHeuristics.releaseYearAfterLabel(previousRaw, raw)
                }
                if (releaseYear == null) {
                    releaseYear = ScreenHeuristics.releaseYearFrom(raw)
                        ?: ScreenHeuristics.releaseYearFromViewId(node.viewIdResourceName, raw)
                }
                if (!sawPlay && ScreenHeuristics.isPlayLabel(raw)) sawPlay = true
                // Año, edad y duración cuentan una vez por tipo: una lista los
                // repite en cada fila y sumaba señales de ficha.
                val kind = ScreenHeuristics.repeatableKind(raw)
                if (kind != null) {
                    repeats.getOrPut(kind) { HashSet() }.add(raw.lowercase())
                } else if (ScreenHeuristics.isDetailSignal(raw) && detailSeen.add(raw.lowercase())) {
                    detailSignals++
                }
                if (ScreenHeuristics.isSeriesSignal(raw)) seriesSignals++
                if (ScreenHeuristics.isBrowseSignal(raw) && browseSeen.add("b" + raw.lowercase())) {
                    browseSignals++
                }
                if (ScreenHeuristics.isStrongDetailSignal(raw) && browseSeen.add("d" + raw.lowercase())) {
                    strongDetailSignals++
                }
                playerControls += ScreenHeuristics.playerWeight(raw)
                if (season == null) season = EpisodeChoice.seasonFrom(raw)
                if (ScreenHeuristics.isLikelyTitle(raw)) {
                    val isHeading =
                        Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && node.isHeading
                    node.getBoundsInScreen(nodeBounds)
                    val rank = when {
                        // El título de la ficha por su id (Disney+): el primero.
                        ScreenHeuristics.isDetailTitleViewId(node.viewIdResourceName) -> TitleRank.BY_ID
                        ScreenHeuristics.isTitleLogo(
                            node.className?.toString(), nodeBounds.left, nodeBounds.top,
                            nodeBounds.right, nodeBounds.bottom, rootBounds.height(),
                        ) -> TitleRank.LOGO
                        isHeading -> TitleRank.HEADING
                        else -> TitleRank.TEXT
                    }
                    found.add(raw, rank)
                } else if (raw.length in 2..28 && raw.split(' ').size <= 4 &&
                    raw.any { it.isLetter() } && labels.size < MAX_LABELS &&
                    labelSeen.add(raw.lowercase())
                ) {
                    // Texto corto que NO es título (botón/estado): candidato a señal
                    // de ficha aún no reconocida. Solo para diagnóstico.
                    labels.add(raw)
                }
            }
            if (!raw.isNullOrBlank()) previousRaw = raw
            val count = node.childCount
            for (i in 0 until count) {
                node.getChild(i)?.let { queue.add(it) }
            }
        }
        val titled = found.of(TitleRank.BY_ID)
        // Pintado como logotipo (Prime Video, Crunchyroll): seguro, pero no ancla la app.
        val logos = found.of(TitleRank.LOGO)
        val headings = found.of(TitleRank.HEADING)
        val texts = found.of(TitleRank.TEXT)
        // Con el título de la ficha por su id (o, si el logotipo aún no ha cargado,
        // el que nombra el botón de la lista) se manda SOLO ese: el resto de textos
        // («Pablo», un carrusel) resolvía otro título cuando el de verdad casaba con
        // uno desconocido en TMDb y el servidor pasaba al siguiente texto.
        // El logotipo cuenta como seguro, pero no como título por id: anclar Prime
        // con él dejaba sin reconocer sus fichas que aún no lo han pintado.
        val sure = titled.ifEmpty { logos }.ifEmpty { listOfNotNull(watchlistTitle) }
        val ordered = sure.ifEmpty { headings + texts }.take(MAX_CANDIDATES)
        // El destacado de la portada trae «Reproducir» y sus señales de ficha: si
        // la pantalla es la portada, no es una ficha aunque lo parezca.
        val browse = ScreenHeuristics.isBrowseScreen(browseSignals, strongDetailSignals)
        detailSignals += repeats.size
        // Con su título por id es una ficha aunque liste años (sus recomendaciones).
        val list = titled.isEmpty() && ScreenHeuristics.isListScreen(
            sawPlay, repeats.values.maxOfOrNull { it.size } ?: 0, strongDetailSignals, seriesSignals,
        )
        return ScreenAnalysis(
            candidates = ordered,
            looksLikeDetail = !browse && !list && ScreenHeuristics.looksLikeDetail(sawPlay, detailSignals),
            sawPlay = sawPlay,
            detailSignals = detailSignals,
            headingCount = headings.size,
            uiLabels = labels,
            seriesSignals = seriesSignals,
            playerControls = playerControls,
            season = season,
            browse = browse,
            releaseYear = metadataYear ?: releaseYear,
            sureTitle = sure.isNotEmpty(),
            titledById = titled.isNotEmpty(),
            list = list,
        )
    }

    private fun isPrime(pkg: String): Boolean = Platforms.nameFor(pkg) == "Prime Video"

    /**
     * Busca el reproductor en [roots] y, si está, guarda su lectura para
     * MediaListenerService. Devuelve true si la pantalla ERA un reproductor.
     */
    private fun readPlayerScreen(p: Prefs, pkg: String, roots: List<AccessibilityNodeInfo>): Boolean {
        val now = SystemClock.elapsedRealtime()
        for (root in roots) {
            val (texts, seek) = playerTexts(root)
            val ad = texts.any { ScreenHeuristics.isAdText(it) }
            val known = ScreenHeuristics.isPlayerScreen(texts)
            val parsed = PlayerScreen.parse(texts, seek, now, knownPlayer = known) ?: continue
            // Un texto corregido como «no es un título» tampoco lo es en el reproductor.
            val reading = parsed.copy(
                loneTitle = parsed.loneTitle?.let { NotATitleList.filter(p, Platforms.idFor(pkg), listOf(it)).firstOrNull() },
            )
            ScreenPlayback.playerSeen(pkg, now, !ad && ScreenHeuristics.playerPaused(texts))
            // Durante el anuncio (Prime Video lo pone antes del título) se sabe que
            // se está reproduciendo, pero su tiempo y su título son los del anuncio:
            // no se guardan como lectura del contenido.
            if (ad) {
                if (lastPlayerLog != "ad") {
                    lastPlayerLog = "ad"
                    p.addLog(Idioma.t("Anuncio en ${Platforms.nameFor(pkg)}: se espera al título", "Ad on ${Platforms.nameFor(pkg)}: waiting for the title"))
                }
                return true
            }
            PlayerScreenCache.record(pkg, reading)
            // Los títulos del reproductor siguen sirviendo de último recurso (ScreenTexts).
            ScreenTexts.record(pkg, texts.filter { ScreenHeuristics.isLikelyTitle(it) }.take(MAX_CANDIDATES))
            if (reading.hasIdentity) {
                val desc = "«${reading.seriesTitle ?: "?"}» ${Idioma.episodio(reading.season, reading.episode)}" +
                    (reading.episodeName?.let { " «$it»" } ?: "")
                if (desc != lastPlayerLog) {
                    lastPlayerLog = desc
                    p.addLog(Idioma.t("Reproductor ${Platforms.nameFor(pkg)} en pantalla: $desc", "${Platforms.nameFor(pkg)} player on screen: $desc"))
                }
            }
            return true
        }
        return false
    }

    /**
     * Textos del árbol en ORDEN DE LECTURA (en profundidad: el título del
     * reproductor va justo antes que su línea de episodio, cosa que el recorrido
     * en anchura de analyzeScreen no respeta) y el avance de la barra (0..1).
     */
    private fun playerTexts(root: AccessibilityNodeInfo): Pair<List<String>, Double?> {
        val texts = ArrayList<String>()
        var seek: Double? = null
        val stack = ArrayDeque<AccessibilityNodeInfo>()
        stack.addLast(root)
        var visited = 0
        // El reproductor tiene pocos nodos de verdad; el tope es más bajo que el de
        // la ficha para no recorrer de más mientras el vídeo arranca.
        while (stack.isNotEmpty() && visited < MAX_PLAYER_NODES) {
            val node = stack.removeLast()
            visited++
            // Solo lo que se VE. Al ocultarse los controles, Prime Video deja su
            // barra en el árbol con una descripción congelada («A las 0 minutos,
            // 2 segundos») que no avanza con el vídeo; leída como si fuera nueva,
            // reiniciaba el reloj del reproductor y «Continuar viendo» se quedaba
            // en el segundo 0 durante toda la película. Sus hijos tampoco se ven.
            if (!node.isVisibleToUser) continue
            val isSeekBar = node.className?.toString()?.endsWith("SeekBar") == true
            if (isSeekBar && seek == null) {
                node.rangeInfo?.let { r ->
                    val span = r.max - r.min
                    if (span > 0f) seek = ((r.current - r.min) / span).toDouble().coerceIn(0.0, 1.0)
                }
            }
            val raw = (node.text ?: node.contentDescription)?.toString()?.trim()
            if (!raw.isNullOrBlank() && raw != texts.lastOrNull()) texts.add(raw)
            if (isSeekBar && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                node.stateDescription?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { texts.add(it) }
            }
            for (i in node.childCount - 1 downTo 0) {
                node.getChild(i)?.let { stack.addLast(it) }
            }
        }
        return texts to seek
    }

    // Ventanas a analizar. Para el resto de plataformas: solo la ventana activa
    // (rootInActiveWindow), sin cambios. En Prime (y Crunchyroll, cuyo reproductor y
    // controles de Cast también abren ventanas propias) se consideran TODAS las
    // ventanas de aplicación DE ESA APP (filtradas por paquete: excluye recientes, gestor de
    // archivos, overlays del sistema como "Controlador de ventana"…), porque la
    // ventana activa/superior no siempre es la ficha; luego processCurrent elige la
    // que más parece una ficha. Requiere `flagRetrieveInteractiveWindows` en la config.
    private fun candidateRoots(pkg: String): List<AccessibilityNodeInfo> {
        // La ventana activa solo vale si es DE la plataforma: en una tablet con dos
        // apps a la vez (o con The Show Verse delante) era la de otra app, y su texto
        // —p. ej. el aviso «Solo lectura · servidor no disponible…»— se mandaba
        // como si fuera la ficha de Prime Video.
        val active = rootInActiveWindow?.takeIf { it.packageName?.toString() == pkg }
        if (!Platforms.readsPlayerScreen(pkg)) return listOfNotNull(active)
        val wins = try { windows } catch (e: Exception) { null } ?: return listOfNotNull(active)
        val primeRoots = wins.asSequence()
            .filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
            .mapNotNull { try { it.root } catch (e: Exception) { null } }
            .filter { it.packageName?.toString() == pkg }
            .take(MAX_WINDOWS)
            .toList()
        return if (primeRoots.isNotEmpty()) primeRoots else listOfNotNull(active)
    }

    companion object {
        private const val DEBOUNCE_MS = 700L
        private const val MAX_WAIT_MS = 2_500L
        private const val DEDUP_MS = 60_000L
        // Lecturas (de DEBOUNCE_MS) que se espera al año de una ficha con título seguro.
        private const val MAX_YEAR_WAITS = 4
        // Lecturas (de DEBOUNCE_MS) que se espera al título seguro (ver
        // Platforms.waitsForSureTitle), y pausa tras la que la cuenta vuelve a cero.
        private const val MAX_SURE_WAITS = 4
        private const val SURE_WAIT_RESET_MS = 5_000L
        // 1600 (antes 900): las fichas de Prime son árboles muy poblados y las
        // señales de detalle (watchlist, IMDb, calidad…) quedaban fuera de la poda
        // → señales=0 → la ficha no se reconocía y no salía la notificación.
        private const val MAX_NODES = 1600
        private const val MAX_CANDIDATES = 4
        private const val MAX_LABELS = 8
        private const val MAX_WINDOWS = 6
        private const val MAX_PLAYER_NODES = 600
        private const val MAX_CLICK_NODES = 25
        private const val MAX_CLICK_PARENTS = 10
        private const val MAX_BOUNDS_NODES = 600
        // Lecturas espaciadas (ver spacedUntil): una cada SPACED_READ_MS, durante
        // SPACED_WINDOW_MS desde la última vez que se vio el reproductor.
        private const val SPACED_READ_MS = 5_000L
        private const val SPACED_WINDOW_MS = 60_000L
    }
}
