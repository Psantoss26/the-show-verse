package com.theshowverse.sync

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.util.Log

/**
 * Motor de sincronización: como NotificationListenerService, puede enumerar las
 * MediaSession de OTRAS apps. Sondea las sesiones activas cada 3s y, cuando una
 * app lleva ≥15s reproduciendo (por RELOJ, sin depender de la posición que
 * reporte), construye un PlaybackSignal y lo envía al backend. Registra cada
 * paso en Prefs para poder diagnosticar desde la propia app.
 */
class MediaListenerService : NotificationListenerService() {

    private val component by lazy { ComponentName(this, MediaListenerService::class.java) }
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var prefs: Prefs
    private var msm: MediaSessionManager? = null
    private var polling = false

    private val resolutions = ResolutionRetry()
    private val lastSignals = HashMap<String, PlaybackSignal>()
    private val lastObservationAt = HashMap<String, Long>()
    private val playingSince = HashMap<String, Long>()
    // Inicio de la SESIÓN de reproducción por paquete: a diferencia de
    // `playingSince`, sobrevive a cortes breves (pausa corta, el cargando entre un
    // episodio y el siguiente, "¿Sigues viendo?"). Es la referencia para saber si
    // la pista de la serie sigue valiendo (ver RecentDetail): antes se medía con
    // `playingSince`, que se reinicia con cualquier corte, y la ficha abierta
    // antes de empezar dejaba de valer a mitad de la sesión.
    private val sessionStart = HashMap<String, Long>()
    private val stoppedAt = HashMap<String, Long>()
    private val lastKeyByPackage = HashMap<String, String>()
    private val loggedNotes = HashSet<String>() // para no repetir el mismo aviso
    // Progreso: entidad resuelta por paquete (para enviar posición sin re-resolver)
    // y control de cadencia de los pings.
    private val syncedByPackage = HashMap<String, SyncedInfo>()
    private val lastProgressAtByPackage = HashMap<String, Long>()
    // Último punto conocido por paquete (posición, duración y si la posición está
    // deducida). Sirve para volcar el punto EXACTO al salir, cuando la sesión ya
    // no puede leerse, y al encadenar con otro contenido. Ver PuntoDeReproduccion:
    // van juntos a propósito.
    private val puntos = PuntoDeReproduccion()
    // Prime Video / Crunchyroll: posición leída en el reproductor en pantalla y,
    // por paquete, qué contenido dice la SESIÓN que suena y desde cuándo valen las
    // lecturas del reproductor para él (ver lecturaDelReproductor).
    private val playerClock = PlayerClock()
    private val sessionContent = HashMap<String, Pair<String, Long>>()

    private val sessionsListener =
        MediaSessionManager.OnActiveSessionsChangedListener { _ ->
            // Even an empty list needs one final poll to flush stopped sessions.
            startPolling()
        }

    private val pollRunnable = object : Runnable {
        override fun run() {
            pollOnce()
            if (polling) handler.postDelayed(this, POLL_MS)
        }
    }

    override fun onListenerConnected() {
        prefs = Prefs(this)
        if (prefs.isPaired()) ProgressOutbox.schedule(this)
        // Apps sin MediaSession: el servicio de accesibilidad avisa al ver su
        // reproductor, y desde entonces se sondea igual que una sesión.
        ScreenPlayback.onPlayerSeen = { handler.post { startPolling() } }
        val manager = getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
        msm = manager
        try {
            manager.addOnActiveSessionsChangedListener(sessionsListener, component)
            Log.i(TAG, "Listener connected")
            prefs.addLog(Idioma.t("Servicio conectado (acceso a notificaciones OK)", "Service connected (notification access OK)"))
            startPolling()
        } catch (e: SecurityException) {
            prefs.addLog(Idioma.t("ERROR: sin acceso a notificaciones", "ERROR: no notification access"))
            Log.w(TAG, "Sin acceso a notificaciones: ${e.message}")
        }
    }

    override fun onListenerDisconnected() {
        if (::prefs.isInitialized && !prefs.paused) {
            lastKeyByPackage.keys.toList().forEach { volcarProgresoCacheado(it) }
        }
        resolutions.clear()
        stopPolling()
        msm?.removeOnActiveSessionsChangedListener(sessionsListener)
        requestRebind(component)
    }

    override fun onDestroy() {
        stopPolling()
        resolutions.clear()
        msm?.removeOnActiveSessionsChangedListener(sessionsListener)
        super.onDestroy()
    }

    private fun startPolling() {
        if (polling) return
        polling = true
        handler.post(pollRunnable)
    }

    private fun stopPolling() {
        polling = false
        handler.removeCallbacks(pollRunnable)
        // La notificación de acceso rápido PERSISTE al parar (hasta tocarla o
        // descartarla), para poder abrir la ficha después de terminar.
    }

    private fun noteOnce(key: String, msg: String) {
        if (loggedNotes.add(key)) prefs.addLog(msg)
    }

    /** Extras de la notificación de la app (título/texto/subtexto). Algunas apps
     * (Netflix) NO exponen la serie en la MediaSession pero sí en su notificación. */
    private fun notifExtrasFor(pkg: String): Triple<String?, String?, String?> = try {
        val ex = activeNotifications
            ?.firstOrNull { it.packageName == pkg }
            ?.notification?.extras
        Triple(
            ex?.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
            ex?.getCharSequence(Notification.EXTRA_TEXT)?.toString(),
            ex?.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString(),
        )
    } catch (e: Exception) {
        Triple(null, null, null)
    }


    private fun pollOnce() {
        // Cedida: The Show Verse Sync está instalada y sincroniza ella (ver
        // Delegacion). Se limpia igual que en pausa.
        if (prefs.paused || !prefs.isPaired() || Delegacion.cedida(this)) {
            resolutions.clear()
            playingSince.clear()
            sessionStart.clear()
            stoppedAt.clear()
            lastKeyByPackage.keys.toList().forEach { puntos.olvidar(it) }
            lastKeyByPackage.clear()
            syncedByPackage.clear()
            lastObservationAt.clear()
            lastSignals.clear()
            return
        }
        val manager = msm ?: return
        val sessions = try {
            manager.getActiveSessions(component)
        } catch (e: SecurityException) {
            prefs.addLog(Idioma.t("ERROR: getActiveSessions sin permiso", "ERROR: getActiveSessions without permission"))
            return
        }

        val playingNow = HashSet<String>()
        for (controller in sessions) {
            val pkg = controller.packageName
            prefs.addSeen(pkg)
            val playing = controller.playbackState?.state == PlaybackState.STATE_PLAYING
            if (!playing) continue
            if (!prefs.isEnabled(pkg)) {
                resolutions.forget(pkg)
                playingSince.remove(pkg)
                sessionStart.remove(pkg)
                stoppedAt.remove(pkg)
                syncedByPackage.remove(pkg)
                lastKeyByPackage.remove(pkg)
                lastSignals.remove(pkg)
                puntos.olvidar(pkg)
                sessionContent.remove(pkg)
                playerClock.forget(pkg)
                continue
            }
            playingNow.add(pkg)
            noteOnce("detected:$pkg", Idioma.t("Detectado reproduciendo: ${Platforms.nameFor(pkg)}", "Detected playing: ${Platforms.nameFor(pkg)}"))
            evaluate(controller, pkg)
        }

        // Apps que no publican MediaSession (Prime Video y Disney+ casi nunca lo
        // hacen): lo que suena se ve en su reproductor en pantalla. Ver ScreenPlayback.
        val conSesion = sessions.map { it.packageName }.toSet()
        val interactive = (getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true
        for (pkg in ScreenPlayback.playing(SystemClock.elapsedRealtime(), interactive)) {
            if (pkg in conSesion || !prefs.isEnabled(pkg)) continue
            playingNow.add(pkg)
            noteOnce(
                "screen:$pkg",
                Idioma.t(
                    "Reproduciendo en ${Platforms.nameFor(pkg)} (visto en pantalla; la app no publica sesión multimedia)",
                    "Playing on ${Platforms.nameFor(pkg)} (seen on screen; the app doesn’t publish a media session)",
                ),
            )
            evaluate(null, pkg)
        }

        val stopped = playingSince.keys - playingNow
        for (pkg in stopped) {
            // Volcado del punto EXACTO al salir (pausa/stop) ANTES de olvidar la
            // resolución: usa la posición viva de la sesión (si sigue, pausada) o
            // la última conocida.
            flushProgressOnStop(pkg, sessions)
            resolutions.forget(pkg)
            lastObservationAt.remove(pkg)
            lastSignals.remove(pkg)
            playingSince.remove(pkg)
            // El reloj del reproductor no avanza en pausa; su lectura y el contenido
            // de la sesión se conservan por si se reanuda (ver sessionContent).
            playerClock.pause(pkg)
            stoppedAt[pkg] = SystemClock.elapsedRealtime()
            loggedNotes.removeAll { it.endsWith(":$pkg") }
            // Al parar, olvidamos la resolución y la clave: si se reanuda el mismo
            // título, se vuelve a resolver y a retomar el seguimiento de progreso.
            syncedByPackage.remove(pkg)
            lastProgressAtByPackage.remove(pkg)
            puntos.olvidar(pkg)
            lastKeyByPackage.remove(pkg)
        }

        if (sessions.isEmpty() && playingSince.isEmpty() && ScreenPlayback.isEmpty()) stopPolling()
    }

    private fun evaluate(controller: MediaController?, pkg: String) {
        if (!prefs.isPaired()) {
            noteOnce("unpaired:$pkg", Idioma.t("No vinculado: abre la web y pulsa Vincular app Android", "Not linked: open the website and tap Link Android app"))
            return
        }
        if (prefs.paused) return
        if (!prefs.isEnabled(pkg)) {
            noteOnce("disabled:$pkg", Idioma.t("Ignorada (app desactivada): ${Platforms.nameFor(pkg)}", "Ignored (app turned off): ${Platforms.nameFor(pkg)}"))
            return
        }

        val now = SystemClock.elapsedRealtime()
        val since = playingSince.getOrPut(pkg) {
            val parado = stoppedAt.remove(pkg)
            if (parado == null || now - parado > SESSION_GAP_MS || sessionStart[pkg] == null) {
                sessionStart[pkg] = now
                // Sesión nueva: lo leído en el reproductor antes ya no es de esto.
                sessionContent.remove(pkg)
                playerClock.forget(pkg)
            }
            now
        }
        val session = sessionStart[pkg] ?: since
        if (now - since < MIN_WATCH_MS) return // aún no lleva 15s reproduciendo

        val md = controller?.metadata
        val notif = notifExtrasFor(pkg)
        val rawSesion = RawMetadata(
            packageName = pkg,
            title = md?.getString(MediaMetadata.METADATA_KEY_TITLE),
            artist = md?.getString(MediaMetadata.METADATA_KEY_ARTIST),
            album = md?.getString(MediaMetadata.METADATA_KEY_ALBUM),
            albumArtist = md?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST),
            displayTitle = md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE),
            displaySubtitle = md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE),
            displayDescription = md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION),
            queueTitle = controller?.queueTitle?.toString(),
            notifTitle = notif.first,
            notifText = notif.second,
            notifSubText = notif.third,
            artUri = md?.getString(MediaMetadata.METADATA_KEY_ART_URI)
                ?: md?.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI),
            durationMs = md?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L,
        )
        val lectura = lecturaDelReproductor(pkg, rawSesion, session, now)

        // Posición REAL o, si la app no la publica, la del reproductor en pantalla
        // (Prime Video, Crunchyroll) o, en último caso, ESTIMADA por reloj desde que
        // empezamos a mirar. La estimación sirve para que el título aparezca en
        // "Continuar viendo", pero se marca como tal: no vale para dar nada por
        // visto ni para pisar una posición mejor (ver `estimatedPosition`). La del
        // reproductor no es una estimación: es lo que marcaba su barra, avanzado con
        // el tiempo que lleva sonando.
        val realPosMs = controller?.let { livePositionMs(it) }
        val pantallaPosMs = if (lectura != null) playerClock.positionMs(pkg, lectura, now, since) else null
        // Si la de la sesión no casa con la de la pantalla, manda la pantalla: Prime
        // Video publica una posición de risa (ver PosicionElegida).
        val elegidaMs = PosicionElegida.de(realPosMs, pantallaPosMs)
        val posMs = elegidaMs ?: (now - since).coerceAtLeast(0L)
        val posicionEstimada = elegidaMs == null
        if (realPosMs == null && pantallaPosMs != null) {
            noteOnce(
                "screenpos:$pkg",
                Idioma.t(
                    "${Platforms.nameFor(pkg)} no publica la posición: se toma la del reproductor en pantalla",
                    "${Platforms.nameFor(pkg)} doesn’t publish its position: using the on-screen player’s",
                ),
            )
        } else if (realPosMs != null && elegidaMs == pantallaPosMs && elegidaMs != realPosMs) {
            noteOnce(
                "badpos:$pkg",
                Idioma.t(
                    "${Platforms.nameFor(pkg)} publica una posición que no casa con su reproductor " +
                        "(${realPosMs / 1000}s frente a ${pantallaPosMs!! / 1000}s): se toma la de la pantalla",
                    "${Platforms.nameFor(pkg)} publishes a position that doesn’t match its player " +
                        "(${realPosMs / 1000}s vs ${pantallaPosMs / 1000}s): using the one on screen",
                ),
            )
        }
        if (posicionEstimada) {
            noteOnce(
                "nopos:$pkg",
                Idioma.t(
                    "${Platforms.nameFor(pkg)} no publica la posición: se estima para " +
                        "Continuar viendo, pero no se marcará como visto",
                    "${Platforms.nameFor(pkg)} doesn’t publish its position: it’s estimated for " +
                        "Continue watching, but it won’t be marked as watched",
                ),
            )
        }
        // OJO: el punto de este paquete NO se escribe aquí. Hasta que se vuelque el
        // contenido anterior (más abajo), la caché sigue siendo SUYA y no puede
        // pisarse con lo que acaba de empezar a sonar.
        val raw = rawSesion.copy(
            // Sin duración en la sesión, la del reproductor en pantalla (si la hay).
            durationMs = rawSesion.durationMs.takeIf { it > 0 }
                ?: lectura?.durationSec?.let { it * 1000 }
                ?: 0L,
            positionMs = posMs,
        )

        // Diagnóstico: vuelca (una vez por título) los metadatos crudos NO vacíos,
        // para saber en qué campo esconde cada app el nombre de la serie cuando el
        // episodio no resuelve. Visible en la pantalla "Registro" de la app.
        val metaDump = listOf(
            "title" to raw.title,
            "artist" to raw.artist,
            "album" to raw.album,
            "albumArtist" to raw.albumArtist,
            "dTitle" to raw.displayTitle,
            "dSub" to raw.displaySubtitle,
            "dDesc" to raw.displayDescription,
            "queue" to raw.queueTitle,
            "nTitle" to raw.notifTitle,
            "nText" to raw.notifText,
            "nSub" to raw.notifSubText,
        ).filter { !it.second.isNullOrBlank() }
            .joinToString(" ") { "${it.first}=«${it.second}»" }
        noteOnce("meta:$pkg:${raw.title}", Idioma.t("Metadatos ${Platforms.nameFor(pkg)} → $metaDump", "Metadata ${Platforms.nameFor(pkg)} → $metaDump"))

        // Diagnóstico de reproducción: posición/duración/estado. Sirve para saber por
        // qué un título no entra en "Continuar viendo" (p. ej. la app no da duración).
        noteOnce(
            "play:$pkg:${raw.title}",
            Idioma.t("Reproducción", "Playback") + " ${Platforms.nameFor(pkg)}: pos=${raw.positionMs / 1000}s " +
                "dur=${raw.durationMs / 1000}s " + Idioma.t("estado", "state") +
                "=${controller?.playbackState?.state ?: Idioma.t("en pantalla", "on screen")}",
        )

        // Pista de la serie desde la última ficha abierta (misma app, reciente):
        // cubre apps que no exponen la serie en la MediaSession (Netflix), donde
        // `title` es solo el episodio.
        val sinPista = SignalBuilder.build(raw, Platforms.nameFor(pkg))
        val episodeKey = HintFreshness.episodeKey(sinPista.episodeName, sinPista.season, sinPista.episode)
        val hintShowName = RecentDetail.showNameFor(pkg, session, episodeKey)
        val conPista = if (hintShowName == null) sinPista else SignalBuilder.build(raw, Platforms.nameFor(pkg), hintShowName)
        // Lo que muestra el reproductor (Prime Video, Crunchyroll) describe lo que
        // suena AHORA: completa la serie y los números que la sesión no da, y gana a
        // la pista de una ficha vista antes. Ver PlayerScreen.merge.
        // Sin sesión, lo que suena sale solo de la pantalla: el reproductor y, si no
        // pinta el título, la ficha abierta justo antes. Ver ScreenSignal.
        val built = if (controller == null) {
            ScreenSignal.build(
                pkg, Platforms.nameFor(pkg), lectura, RecentDetail.detailFor(pkg, session), RecentDetail.episodeFor(pkg, session),
                seen = RecentDetail.seenFor(pkg, session),
            )
                ?.copy(durationSec = sinPista.durationSec, positionSec = sinPista.positionSec)
                ?: sinPista
        } else {
            // Hay sesión pero sin título (Prime Video la publica vacía a veces):
            // se identifica igual que sin sesión.
            val merged = PlayerScreen.merge(conPista, lectura)
            if (!merged.mainTitle.isNullOrBlank()) {
                merged
            } else {
                ScreenSignal.build(
                    pkg, Platforms.nameFor(pkg), lectura, RecentDetail.detailFor(pkg, session), RecentDetail.episodeFor(pkg, session),
                    seen = RecentDetail.seenFor(pkg, session),
                )
                    ?.copy(durationSec = merged.durationSec, positionSec = merged.positionSec)
                    ?: merged
            }
        }
        if (built !== conPista && built.showName != conPista.showName) {
            noteOnce(
                "screenid:$pkg:${built.showName}:${built.season}:${built.episode}",
                "${Platforms.nameFor(pkg)}: " + Idioma.t("serie tomada del reproductor en pantalla", "show taken from the on-screen player") +
                    " → «${built.showName}» ${Idioma.episodio(built.season, built.episode)}",
            )
        }
        // Episodio sin serie conocida: se adjuntan los textos que la accesibilidad
        // ha visto en la pantalla de la app desde poco antes de empezar (la barra
        // del reproductor suele nombrar la serie). El servidor decide con doble
        // prueba; aquí solo se descarta el propio nombre del episodio.
        val signal = if (built.showName == null && (built.episode != null || !built.episodeName.isNullOrBlank())) {
            built.copy(
                screenTitles = ScreenTexts.recent(pkg, since - SCREEN_TEXTS_BEFORE_PLAY_MS)
                    .filterNot { it.equals(built.episodeName, ignoreCase = true) || it.equals(raw.title, ignoreCase = true) },
            )
        } else {
            built
        }
        if (signal.mainTitle.isNullOrBlank()) {
            noteOnce("notitle:$pkg", Idioma.t("Reproduciendo en ${Platforms.nameFor(pkg)} pero sin título legible", "Playing on ${Platforms.nameFor(pkg)} but no readable title"))
            // Una vez por sesión, al servidor (se guarda como descarte «empty_title»
            // con los textos de la pantalla): sin el Registro del móvil es la única
            // forma de ver qué muestra el reproductor de cada app.
            val token = prefs.token
            val origin = prefs.origin
            if (token != null && origin != null && loggedNotes.add("emptyreport:$pkg")) {
                val diag = signal.copy(screenTitles = ScreenTexts.recent(pkg, since - SCREEN_TEXTS_BEFORE_PLAY_MS))
                SyncClient.send(origin, token, diag, resolveOnly = true, detectionKind = "playback") { _, _, _, _ -> }
            }
            return
        }

        val key = signal.dedupKey
        val claveAnterior = lastKeyByPackage[pkg]
        val contenidoNuevo = claveAnterior != null && claveAnterior != key

        // CAMBIO DE CONTENIDO (el típico "siguiente episodio" que arranca solo).
        //
        // El volcado del anterior tiene que ir AQUÍ, antes de tocar ninguna caché,
        // porque todas ellas están indexadas por PAQUETE y no por contenido: en
        // cuanto se escriben con lo que acaba de empezar, el episodio que se acaba
        // de terminar ya no tiene dónde consultarse. Antes se volcaba después, y
        // salía mal por partida doble:
        //   - Con la POSICIÓN NUEVA (unos segundos) atribuida a la entidad ANTERIOR,
        //     así que el episodio terminado se guardaba por el minuto 0.
        //   - Con la marca de estimación NUEVA. Si el episodio siguiente no publica
        //     posición, el que sí la publicaba y acababa de terminar se volcaba
        //     como estimado, y el servidor no marca como visto una posición
        //     estimada: el episodio se quedaba sin registrar. Justo el caso de ver
        //     una serie del tirón, que es el más habitual.
        //
        // Tampoco se le pasa el `controller`: su posición viva ya es la del
        // contenido NUEVO. Del anterior solo vale lo que quedó cacheado.
        if (contenidoNuevo) {
            volcarProgresoCacheado(pkg)
            syncedByPackage.remove(pkg)
            lastProgressAtByPackage.remove(pkg)
            puntos.olvidar(pkg)
        }

        // A partir de aquí las cachés ya son del contenido ACTUAL. La duración puede
        // ser 0 (desconocida): el backend la completa desde TMDb.
        val dSec = signal.durationSec
        val pSec = signal.positionSec
        if (pSec != null) {
            puntos.registrar(pkg, pSec, dSec ?: 0L, posicionEstimada)
        }

        // Progreso: si ya resolvimos este contenido, enviamos posición/duración
        // (Continuar viendo + visto al 90%). Va ANTES del corte por dedup para que
        // siga latiendo mientras se reproduce el mismo título.
        maybeSendProgress(pkg, signal)

        lastKeyByPackage[pkg] = key
        lastSignals[pkg] = signal
        if (syncedByPackage[pkg] == null && resolutions.needsRecovery(pkg) && now - (lastObservationAt[pkg] ?: 0L) >= PROGRESS_PING_MS) {
            lastObservationAt[pkg] = now
            try {
                val observation = SyncClient.signalJson(signal).put("recordProgress", true)
                    .put("estimated", posicionEstimada)
                ProgressOutbox.enqueue(this, prefs.origin ?: return, prefs.token ?: return, observation)
            } catch (_: Exception) {
                prefs.addLog(Idioma.t("No se pudo guardar la observación pendiente", "Couldn’t save the pending observation"))
            }
        }
        val ticket = resolutions.begin(pkg, key, now) ?: return

        val token = prefs.token ?: return
        val origin = prefs.origin ?: return
        prefs.addLog("${Idioma.t("Enviando", "Sending")}: ${signal.mainTitle}${signal.episodeName?.let { " — $it" } ?: ""}")
        // resolveOnly: solo RESOLVEMOS el título (para "Continuar viendo" y el
        // indicador). El "visto" ya no se marca al detectar, sino al 90% vía pings.
        SyncClient.send(origin, token, signal, resolveOnly = true, detectionKind = "playback") { ok, err, synced, status ->
            handler.post {
                if (prefs.paused || prefs.token != token || prefs.origin != origin || lastKeyByPackage[pkg] != key) return@post
                // 404/422 = el servidor entendió la petición y no supo identificar el
                // título. No es un fallo transitorio, así que no tiene sentido
                // guardar observaciones de este contenido para reenviarlas luego.
                val unresolvable = status == 404 || status == 422
                if (!resolutions.finish(
                        pkg,
                        ticket,
                        ok && synced != null,
                        SystemClock.elapsedRealtime(),
                        unresolvable,
                    )
                ) return@post
                if (ok && synced != null) {
                    prefs.addLog(Idioma.t("✓ Detectado: ${signal.mainTitle}", "✓ Detected: ${signal.mainTitle}"))
                    // Serie confirmada por el servidor para ESTE episodio: si se
                    // reanuda tras una pausa larga, se reconoce sin depender de la
                    // ficha abierta antes.
                    RecentDetail.confirmEpisode(pkg, episodeKey, synced)
                    // Acceso rápido: notificación "en progreso" con enlace a la ficha.
                    QuickAccessNotifier.show(this, prefs, synced, R.string.notif_watching)
                    if (synced != null) {
                        syncedByPackage[pkg] = synced
                        lastProgressAtByPackage.remove(pkg) // fuerza un ping inmediato
                        val point = puntos.de(pkg)
                        maybeSendProgress(pkg, signal.copy(positionSec = point?.posSec, durationSec = point?.durSec))
                    }
                } else if (unresolvable && signal.seriesFromHint) {
                    // El servidor comprobó el episodio contra la serie de la ficha
                    // abierta antes (o la leída en el reproductor) y no casa: era de
                    // OTRO título. No se registra nada en vez de guardar una serie ajena.
                    noteOnce(
                        "hintmismatch:$pkg:${signal.showName}",
                        Idioma.t(
                            "${Platforms.nameFor(pkg)}: lo que suena no es de «${signal.showName}» " +
                                "(ficha abierta antes o texto del reproductor). No se registra.",
                            "${Platforms.nameFor(pkg)}: what’s playing isn’t from “${signal.showName}” " +
                                "(details page opened earlier or player text). Not recorded.",
                        ),
                    )
                } else if (unresolvable && signal.episode != null && signal.showName == null) {
                    // CAUSA CONCRETA, no un error genérico. Aquí se sabe que es un
                    // episodio (hay número) pero NO de qué serie: la app no publica
                    // el nombre de la serie en su MediaSession y el servidor solo ha
                    // recibido el nombre del EPISODIO, que TMDb no puede buscar. Sin
                    // esto el registro decía "no se pudo resolver" y no había forma
                    // de saber que lo que falta es la serie ni cómo aportarla.
                    noteOnce(
                        "noshow:$pkg",
                        Idioma.t(
                            "${Platforms.nameFor(pkg)} no dice de qué SERIE es este episodio " +
                                "(solo su nombre y ${Idioma.episodio(signal.season, signal.episode)}). " +
                                "Activa la detección por accesibilidad en Ajustes y abre la ficha " +
                                "de la serie antes de reproducir.",
                            "${Platforms.nameFor(pkg)} doesn’t say which SHOW this episode belongs to " +
                                "(only its name and ${Idioma.episodio(signal.season, signal.episode)}). " +
                                "Turn on accessibility detection in Settings and open the show’s " +
                                "details page before playing.",
                        ),
                    )
                } else {
                    prefs.addLog(Idioma.t("Reintentaremos la identificación: ${err ?: "sin coincidencia"}", "We’ll try to identify it again: ${err ?: "no match"}"))
                }
            }
        }
    }

    /**
     * Lectura del reproductor en pantalla que vale para lo que suena en [pkg], o
     * null. Solo en las apps que la necesitan (Platforms.readsPlayerScreen).
     *
     * Una lectura vale para el contenido en curso si se tomó después de que
     * empezara: desde poco antes de la sesión de reproducción (los controles se ven
     * al arrancar, a veces antes de que la sesión pase a "reproduciendo") o, si la
     * sesión ha cambiado de contenido (el siguiente episodio que arranca solo),
     * desde ese cambio. Así la lectura del episodio anterior no se atribuye al nuevo.
     */
    private fun lecturaDelReproductor(pkg: String, rawSesion: RawMetadata, session: Long, now: Long): PlayerReading? {
        if (!Platforms.readsPlayerScreen(pkg)) return null
        val clave = SignalBuilder.build(rawSesion, Platforms.nameFor(pkg)).dedupKey
        val previo = sessionContent[pkg]
        val desde = when {
            previo == null -> session - PLAYER_READING_BEFORE_SESSION_MS
            previo.first != clave -> {
                playerClock.forget(pkg)
                now - PLAYER_READING_KEY_CHANGE_MS
            }
            else -> previo.second
        }
        sessionContent[pkg] = clave to desde
        return PlayerScreenCache.latest(pkg, desde, now)
    }

    // Posición VIVA de la reproducción, o null si la app NO la publica.
    //
    // `PlaybackState.position` es una foto tomada en `lastPositionUpdateTime`, así
    // que suele estar estancada: hay que extrapolar con el tiempo transcurrido ×
    // velocidad.
    //
    // Si la app no publica posición se devuelve NULL, y quien llama decide: hoy
    // `evaluate` la deduce con el reloj de pared desde que empezó a mirar, pero
    // marcándola como ESTIMADA. Esa distinción es la que hace que la deducción sea
    // aceptable, porque el servidor la trata aparte: sirve para que el título
    // aparezca en "Continuar viendo" y nunca para dar nada por visto, y además no
    // puede hacer retroceder una posición real ya guardada. Sin esa marca —que es
    // justo lo que pasaba cuando el esquema del backend no la declaraba— la
    // deducción es dañina: al retomar un episodio por el minuto 40 se envía "15 s"
    // y, como el porcentaje se calcula contra la duración de TMDb, un rato largo de
    // reproducción cruza el 90% y marca como visto algo sin terminar.
    private fun livePositionMs(controller: MediaController): Long? {
        val ps = controller.playbackState ?: return null
        val base = ps.position
        val updated = ps.lastPositionUpdateTime
        if (ps.state == PlaybackState.STATE_PLAYING && updated > 0 && base >= 0) {
            val speed = if (ps.playbackSpeed > 0f) ps.playbackSpeed else 1f
            val live = base + ((SystemClock.elapsedRealtime() - updated) * speed).toLong()
            if (live > 0) return live
        }
        return if (base > 0) base else null
    }

    // Envía el progreso del contenido ya resuelto, como mucho una vez cada
    // PROGRESS_PING_MS. Si el servidor responde completed=true (≥90%), deja de
    // sondear ese paquete (ya está marcado como visto).
    private fun maybeSendProgress(pkg: String, signal: PlaybackSignal) {
        val synced = syncedByPackage[pkg] ?: return
        // Mantiene viva la pista de la serie durante la reproducción (y la actualiza
        // a lo realmente resuelto): así el episodio que auto-reproduce a continuación
        // sigue resolviéndose con la serie correcta aunque la MediaSession no la dé
        // (Netflix nunca la da, así que su serie SIEMPRE sale de la pista).
        //
        // Se renueva también cuando la serie salió de la propia pista: el servidor
        // ya comprobó que el episodio es de esa serie (si no, no habría `synced`),
        // y una pista PLAYBACK solo vale dentro de la sesión en curso, así que ya
        // no puede realimentarse hacia lo que se reproduzca en otra sesión. Sin
        // renovarla, la ficha caducaba a los 30 min y los episodios siguientes de
        // una maratón dejaban de sincronizarse.
        RecentDetail.remember(pkg, synced, RecentDetail.Source.PLAYBACK)
        // Solo se exige POSICIÓN (casi siempre disponible ya, viva o estimada). La
        // DURACIÓN es opcional: si la app no la da, se envía 0 y el backend la
        // rellena desde TMDb. Así el título entra en "Continuar viendo" aunque la
        // MediaSession no reporte duración (Plex, algunos episodios de Netflix).
        val positionSec = signal.positionSec ?: return
        if (positionSec < 0) return
        val durationSec = signal.durationSec ?: 0L
        val now = SystemClock.elapsedRealtime()
        val last = lastProgressAtByPackage[pkg] ?: 0L
        if (now - last < PROGRESS_PING_MS) return
        lastProgressAtByPackage[pkg] = now

        val token = prefs.token ?: return
        val origin = prefs.origin ?: return
        SyncClient.sendProgress(
            this, origin, token, synced, positionSec, durationSec, Platforms.idFor(pkg),
            estimated = puntos.de(pkg)?.estimado == true,
        ) { ok, completed ->
            handler.post {
                if (prefs.paused || prefs.token != token || syncedByPackage[pkg] !== synced) return@post
                when {
                    ok && completed -> {
                        prefs.addLog("✓ ${Idioma.t("Visto al completar", "Watched on completion")}: ${synced.title ?: "#${synced.tmdbId}"}")
                        // Notificación de "añadido al historial".
                        QuickAccessNotifier.show(this, prefs, synced, R.string.notif_watched)
                        syncedByPackage.remove(pkg)
                    }
                    ok -> noteOnce(
                        "cw:$pkg:${synced.tmdbId}:${synced.season}:${synced.episode}",
                        "${Idioma.t("Progreso guardado para sincronizar", "Progress saved to sync")}: ${synced.title ?: "#${synced.tmdbId}"}",
                    )
                    else -> noteOnce(
                        "cwfail:$pkg:${synced.tmdbId}",
                        Idioma.t("✗ Progreso no sincronizado (${Platforms.nameFor(pkg)})", "✗ Progress not synced (${Platforms.nameFor(pkg)})"),
                    )
                }
            }
        }
    }

    // Volcado inmediato al SALIR (pausa/stop). Ignora la cadencia de
    // PROGRESS_PING_MS: es la última oportunidad de guardar el punto exacto.
    private fun flushProgressOnStop(pkg: String, sessions: List<MediaController>) {
        volcarProgreso(pkg, sessions.firstOrNull { it.packageName == pkg })
    }

    /**
     * Guarda el punto de reproducción de [pkg] AHORA, sin esperar al siguiente
     * ping. Se usa al parar y al cambiar de contenido.
     *
     * La posición sale de la misma extrapolación que durante la reproducción. Antes
     * se leía `playbackState.position` en crudo, que es una foto vieja —a menudo 0—
     * y podía sobrescribir hacia ATRÁS un progreso bueno: se veía media película y
     * al salir "Continuar viendo" la mandaba al principio. Por eso, además, nunca se
     * envía una posición MENOR que la última conocida de este mismo contenido.
     */
    private fun volcarProgreso(pkg: String, controller: MediaController?) {
        val cached = puntos.de(pkg)
        val liveSec = controller?.let { livePositionMs(it) }?.let { it / 1000 }
        val dur = controller?.metadata?.getLong(MediaMetadata.METADATA_KEY_DURATION)
            ?.let { if (it > 0) it / 1000 else null }
            ?: cached?.durSec
            ?: 0L

        // El mayor entre lo que dice la sesión y lo último que vimos: una foto
        // obsoleta no puede hacer retroceder el progreso.
        val pos = maxOf(liveSec ?: 0L, cached?.posSec ?: 0L)
        enviarVolcado(pkg, pos, dur, cached?.estimado == true)
    }

    /**
     * Volcado del contenido que ACABA de terminar, cuando ya suena otro en el mismo
     * paquete. Solo mira las cachés: la sesión viva ya está reproduciendo lo
     * siguiente, así que su posición y su duración no son las de este contenido.
     */
    private fun volcarProgresoCacheado(pkg: String) {
        val cached = puntos.de(pkg) ?: return
        enviarVolcado(pkg, cached.posSec, cached.durSec, cached.estimado)
    }

    /** Tronco común de los dos volcados. */
    private fun enviarVolcado(pkg: String, posSec: Long, durSec: Long, estimado: Boolean) {
        val synced = syncedByPackage[pkg]
        if (posSec <= 0L || prefs.paused || !prefs.isEnabled(pkg)) return
        if (synced == null) {
            val signal = lastSignals[pkg] ?: return
            try {
                val payload = SyncClient.signalJson(signal.copy(positionSec = posSec, durationSec = durSec))
                    .put("recordProgress", true).put("estimated", estimado)
                ProgressOutbox.enqueue(this, prefs.origin ?: return, prefs.token ?: return, payload)
            } catch (_: Exception) { prefs.addLog(Idioma.t("No se pudo guardar el último punto de reproducción", "Couldn’t save the last playback position")) }
            return
        }

        val token = prefs.token ?: return
        val origin = prefs.origin ?: return
        SyncClient.sendProgress(
            this, origin, token, synced, posSec, durSec, Platforms.idFor(pkg),
            estimated = estimado,
        ) { ok, completed ->
            handler.post {
                if (ok && completed) {
                    prefs.addLog("✓ ${Idioma.t("Visto al completar", "Watched on completion")}: ${synced.title ?: "#${synced.tmdbId}"}")
                    QuickAccessNotifier.show(this, prefs, synced, R.string.notif_watched)
                }
            }
        }
    }

    companion object {
        private const val TAG = "TSVSync"
        private const val POLL_MS = 3_000L
        private const val MIN_WATCH_MS = 15_000L
        private const val PROGRESS_PING_MS = 30_000L
        private const val SCREEN_TEXTS_BEFORE_PLAY_MS = 60_000L
        private const val PLAYER_READING_BEFORE_SESSION_MS = 60_000L
        private const val PLAYER_READING_KEY_CHANGE_MS = 5_000L
        // Un corte más corto que esto no empieza una sesión nueva (ver sessionStart).
        private const val SESSION_GAP_MS = 5 * 60 * 1000L
    }
}
