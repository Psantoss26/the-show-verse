package com.theshowverse.sync

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Envío a Letterboxd desde la app, sin el ordenador: lo mismo que hace la
 * extensión del navegador (netflix-extension/letterboxd-push.js), con la
 * sesión de letterboxd.com que la persona abre en [LetterboxdLoginActivity].
 *
 *   1. Pide la cola a The Show Verse (GET /api/letterboxd/outbox) con el token
 *      de la app. Lo que recibe queda reservado para este dispositivo unos
 *      minutos: el ordenador no lo duplica.
 *   2. En un WebView oculto sobre letterboxd.com carga el script de la
 *      extensión (copiado a los assets en el build) y lo registra con la API
 *      interna de Letterboxd, con las cookies de la sesión.
 *   3. Confirma (POST …/outbox/ack), y suelta lo que no llegó a intentar.
 *
 * Corre al pulsar «Enviar ahora» en Ajustes, al volver a la app y cada 15
 * minutos en segundo plano ([LetterboxdPushWorker]). Las pasadas automáticas
 * solo se hacen si la última vio la sesión de Letterboxd abierta: sin sesión
 * no se carga nada ni se pide la cola.
 */
object LetterboxdPusher {

    private const val TAG = "TsvLetterboxd"
    private const val PAGE = "https://letterboxd.com/"
    private const val ASSET = "letterboxd/letterboxd-push.js"
    /** Toda la pasada, como mucho (la extensión espera 30 s por petición). */
    private const val PASS_TIMEOUT_MS = 4 * 60 * 1000L
    private const val POLL_MS = 400L
    /** Una pasada automática no se repite antes de esto. */
    private const val AUTO_MIN_INTERVAL_MS = 2 * 60 * 1000L
    /** Evento de la web con el resultado de cada pasada (ver src/lib/android/appBridge.js). */
    const val WEB_EVENT = "tsv-letterboxd-push"

    private val running = AtomicBoolean(false)
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val json = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var lastAutoAt = 0L

    fun isRunning(): Boolean = running.get()

    /** Pasada automática (al volver a la app, en segundo plano). */
    fun runIfDue(context: Context, done: (JSONObject) -> Unit = {}) {
        val now = System.currentTimeMillis()
        if (now - lastAutoAt < AUTO_MIN_INTERVAL_MS) return done(LetterboxdPushJson.failure("too_soon"))
        lastAutoAt = now
        run(context, manual = false, done = done)
    }

    /**
     * Una pasada. [manual] («Enviar ahora», justo tras iniciar sesión) comprueba
     * la sesión aunque la última pasada no la viera. [done] va en el hilo principal.
     */
    fun run(context: Context, manual: Boolean, done: (JSONObject) -> Unit = {}) {
        val app = context.applicationContext
        if (!running.compareAndSet(false, true)) {
            main.post { done(LetterboxdPushJson.failure("busy", Idioma.t("Ya se está enviando a Letterboxd", "Already sending to Letterboxd"))) }
            return
        }
        io.execute {
            val prefs = Prefs(app)
            val credentials = prefs.letterboxdCredentials()
            val last = prefs.letterboxdLastResult?.let { runCatching { JSONObject(it) }.getOrNull() }
            when {
                credentials == null -> finish(app, prefs, null, LetterboxdPushJson.failure("unauthorized", Idioma.t("La app no está vinculada a tu cuenta", "The app isn’t linked to your account")), done)
                !manual && last?.optBoolean("loggedIn") != true -> finish(app, prefs, null, LetterboxdPushJson.failure("not_logged_in"), done, save = false)
                else -> main.post { Pass(app, prefs, credentials.first, credentials.second, manual, done).start() }
            }
        }
    }

    /** Estado para la web: `{ available, linked, loggedIn, running, last }`. */
    fun status(context: Context): JSONObject {
        val prefs = Prefs(context)
        val last = prefs.letterboxdLastResult?.let { runCatching { JSONObject(it) }.getOrNull() }
        return JSONObject()
            .put("available", true)
            .put("linked", prefs.letterboxdCredentials() != null)
            .put("loggedIn", if (last?.has("loggedIn") == true) last.optBoolean("loggedIn") else JSONObject.NULL)
            .put("running", running.get())
            .put("deviceId", prefs.letterboxdDeviceId)
            .put("last", last ?: JSONObject.NULL)
    }

    private fun finish(
        app: Context,
        prefs: Prefs,
        loggedIn: Boolean?,
        result: JSONObject,
        done: (JSONObject) -> Unit,
        save: Boolean = true,
    ) {
        result.put("at", System.currentTimeMillis())
        if (loggedIn != null) result.put("loggedIn", loggedIn)
        else prefs.letterboxdLastResult?.let { runCatching { JSONObject(it) }.getOrNull() }
            ?.takeIf { it.has("loggedIn") }?.let { result.put("loggedIn", it.optBoolean("loggedIn")) }
        if (save) prefs.letterboxdLastResult = result.toString()
        if (save && (result.optInt("sent") > 0 || result.optInt("failed") > 0 || !result.optBoolean("success"))) {
            prefs.addLog("Letterboxd: ${result.optInt("sent")} ${Idioma.t("enviados", "sent")}, ${result.optInt("failed")} ${Idioma.t("fallidos", "failed")}${result.optString("code").takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""}")
        }
        running.set(false)
        main.post {
            // Una pasada automática que no llegó a hacer nada no se anuncia.
            if (save) WebAppActivity.enviarEventoALaWeb(WEB_EVENT, result.toString())
            done(result)
        }
    }

    // ------------------------------------------------------------------ HTTP

    private class Outbox(val code: Int, val enabled: Boolean, val items: JSONArray)

    private fun fetchOutbox(origin: String, token: String): Outbox {
        val request = Request.Builder()
            .url(origin.trimEnd('/') + "/api/letterboxd/outbox")
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store")
            .get().build()
        return http.newCall(request).execute().use { res ->
            if (!res.isSuccessful) return Outbox(res.code, false, JSONArray())
            val body = runCatching { JSONObject(res.body?.string() ?: "{}") }.getOrDefault(JSONObject())
            Outbox(res.code, body.optBoolean("enabled"), body.optJSONArray("items") ?: JSONArray())
        }
    }

    private fun postAck(origin: String, token: String, body: JSONObject): Boolean {
        val request = Request.Builder()
            .url(origin.trimEnd('/') + "/api/letterboxd/outbox/ack")
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
            .post(body.toString().toRequestBody(json)).build()
        return runCatching { http.newCall(request).execute().use { it.isSuccessful } }.getOrDefault(false)
    }

    // --------------------------------------------------------------- la pasada

    /** Una pasada en el hilo principal (el WebView solo se toca desde ahí). */
    private class Pass(
        val app: Context,
        val prefs: Prefs,
        private var token: String,
        private var origin: String,
        val manual: Boolean,
        val done: (JSONObject) -> Unit,
    ) {
        private var web: WebView? = null
        private var ended = false
        private var pageReady = false
        private var onPageReady: (() -> Unit)? = null
        private var loggedIn: Boolean? = null
        private val script: String? = runCatching {
            app.assets.open(ASSET).bufferedReader().use { it.readText() }
        }.getOrNull()

        fun start() {
            main.postDelayed({ end(null, LetterboxdPushJson.failure("network", Idioma.t("Letterboxd tardó demasiado", "Letterboxd took too long"))) }, PASS_TIMEOUT_MS)
            if (script == null) return end(null, LetterboxdPushJson.failure("push", Idioma.t("Falta el script de envío en la app", "The app is missing its sending script")))
            // Manual: primero la sesión, para no reservar la cola sin poder enviarla.
            if (manual) withSession { outbox() } else outbox()
        }

        private fun outbox() {
            io.execute {
                val outbox = runCatching { fetchOutboxOrRetry() }.getOrElse {
                    main.post { end(loggedIn, LetterboxdPushJson.failure("network", it.message)) }
                    return@execute
                }
                main.post {
                    when {
                        outbox.code == 401 -> end(loggedIn, LetterboxdPushJson.failure("unauthorized", Idioma.t("Token de sincronización no válido", "Invalid sync token")))
                        outbox.code !in 200..299 -> end(loggedIn, LetterboxdPushJson.failure("network", Idioma.t("The Show Verse respondió HTTP ${outbox.code}", "The Show Verse responded HTTP ${outbox.code}")))
                        !outbox.enabled || outbox.items.length() == 0 -> end(
                            loggedIn,
                            JSONObject().put("success", true).put("enabled", outbox.enabled).put("sent", 0).put("failed", 0).put("skipped", 0),
                        )
                        else -> {
                            // Reservado ya en el servidor: si no hay sesión, se suelta.
                            leased = outbox.items
                            withSession { send(outbox.items) }
                        }
                    }
                }
            }
        }

        /**
         * Pide la cola; si el servidor rechaza la vinculación (401), una vez más
         * con la otra, que se queda para el resto de la pasada (los acks).
         */
        private fun fetchOutboxOrRetry(): Outbox {
            val first = fetchOutbox(origin, token)
            if (first.code != 401) return first
            val next = prefs.dropRejectedLetterboxdPairing(token to origin) ?: return first
            token = next.first
            origin = next.second
            return fetchOutbox(origin, token)
        }

        /** Sigue con [next] si hay sesión en letterboxd.com; si no, suelta la cola y termina. */
        private fun withSession(next: () -> Unit) {
            if (loggedIn == true) return next()
            whenPageReady {
                ask("session", null, 45_000L) { result ->
                    val state = result?.opt("loggedIn")
                    when {
                        state == true -> { loggedIn = true; next() }
                        state == false -> { loggedIn = false; notLoggedIn() }
                        else -> end(null, LetterboxdPushJson.failure("network", result?.optString("error")?.takeIf { it.isNotBlank() } ?: Idioma.t("Letterboxd no responde", "Letterboxd isn’t responding")))
                    }
                }
            }
        }

        private var leased: JSONArray? = null

        private fun notLoggedIn() {
            val items = leased
            val result = LetterboxdPushJson.failure("not_logged_in", Idioma.t("No has iniciado sesión en letterboxd.com en la app", "You aren’t signed in to letterboxd.com in the app"))
            if (items == null || items.length() == 0) return end(false, result)
            // Sin sesión no se gasta un intento: la reserva se suelta para el ordenador.
            val ids = JSONArray(LetterboxdPushJson.rowIds(items))
            io.execute {
                postAck(origin, token, JSONObject().put("results", JSONArray()).put("skipped", ids))
                main.post { end(false, result) }
            }
        }

        private fun send(items: JSONArray) {
            leased = items
            ask("send", items.toString(), PASS_TIMEOUT_MS) { result ->
                if (result == null || result.has("error") && !result.has("results")) {
                    // El script falló sin enviar: se suelta todo para otra pasada.
                    val ids = JSONArray(LetterboxdPushJson.rowIds(items))
                    io.execute {
                        postAck(origin, token, JSONObject().put("results", JSONArray()).put("skipped", ids))
                        main.post { end(loggedIn, LetterboxdPushJson.failure("push", result?.optString("error") ?: Idioma.t("No se pudo enviar a Letterboxd", "Couldn’t send to Letterboxd"))) }
                    }
                    return@ask
                }
                val summary = LetterboxdPushJson.summary(result, items)
                if (summary.optString("code") == "not_logged_in") loggedIn = false
                val body = LetterboxdPushJson.ackBody(result) ?: return@ask end(loggedIn, summary)
                io.execute {
                    val acked = postAck(origin, token, body)
                    main.post {
                        // Confirmado: se olvida lo apuntado. Si no, sigue apuntado y la
                        // próxima pasada lo da por hecho sin repetirlo.
                        if (!acked) return@post end(loggedIn, summary)
                        ask("forget", LetterboxdPushJson.resultIds(result).toString(), 10_000L) { end(loggedIn, summary) }
                    }
                }
            }
        }

        // ------------------------------------------------------------ WebView

        @SuppressLint("SetJavaScriptEnabled")
        private fun whenPageReady(next: () -> Unit) {
            if (pageReady) return next()
            onPageReady = next
            if (web != null) return
            CookieManager.getInstance().setAcceptCookie(true)
            web = WebView(app).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                // Solo hace falta el documento de letterboxd.com, no la portada entera.
                settings.loadsImagesAutomatically = false
                settings.blockNetworkImage = true
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        if (ended || android.net.Uri.parse(url ?: "").host?.endsWith("letterboxd.com") != true) return
                        // Se inyecta en cada carga (un reto de Cloudflare recarga la página).
                        view.evaluateJavascript(LetterboxdPushJson.injectionJs(script!!)) {
                            if (pageReady || ended) return@evaluateJavascript
                            pageReady = true
                            onPageReady?.also { onPageReady = null }?.invoke()
                        }
                    }
                }
                loadUrl(PAGE)
            }
        }

        /**
         * Llama a `__tsvLetterboxd.<operation>` y recoge su resultado sondeando
         * (evaluateJavascript no espera promesas). Null si no llega a tiempo.
         */
        private fun ask(operation: String, argumentJson: String?, timeoutMs: Long, then: (JSONObject?) -> Unit) {
            val view = web ?: return then(null)
            val key = UUID.randomUUID().toString()
            val deadline = System.currentTimeMillis() + timeoutMs
            view.evaluateJavascript(LetterboxdPushJson.callJs(operation, key, argumentJson)) { started ->
                if (ended) return@evaluateJavascript
                if (started != "true") return@evaluateJavascript then(null)
                fun poll() {
                    if (ended) return
                    view.evaluateJavascript(LetterboxdPushJson.takeResultJs(key)) { raw ->
                        if (ended) return@evaluateJavascript
                        val result = LetterboxdPushJson.decodeEvaluated(raw)
                        when {
                            result != null -> then(result)
                            System.currentTimeMillis() > deadline -> then(null)
                            else -> main.postDelayed(::poll, POLL_MS)
                        }
                    }
                }
                poll()
            }
        }

        private fun end(loggedIn: Boolean?, result: JSONObject) {
            if (ended) return
            ended = true
            web?.apply {
                stopLoading()
                destroy()
            }
            web = null
            CookieManager.getInstance().flush()
            io.execute { finish(app, prefs, loggedIn, result, done) }
        }
    }

    // ------------------------------------------------------- segundo plano

    /** Pasada cada 15 minutos con red (lo mínimo de WorkManager). */
    fun schedule(context: Context) {
        val request = PeriodicWorkRequestBuilder<LetterboxdPushWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork("letterboxd-push", ExistingPeriodicWorkPolicy.KEEP, request)
    }

    internal fun log(message: String) {
        if (BuildConfig.DEBUG) Log.i(TAG, message)
    }
}

/** La pasada periódica: espera a que acabe (el WebView vive en el hilo principal). */
class LetterboxdPushWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val latch = CountDownLatch(1)
        LetterboxdPusher.run(applicationContext, manual = false) { latch.countDown() }
        latch.await(5, TimeUnit.MINUTES)
        return Result.success()
    }
}
