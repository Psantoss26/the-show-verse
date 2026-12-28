package com.theshowverse.sync

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Almacenamiento cifrado del token/origen de emparejamiento y preferencias. */
class Prefs(context: Context) {

    private val appContext = context.applicationContext
    private val prefs: SharedPreferences

    init {
        Idioma.cargar(context)
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        prefs = EncryptedSharedPreferences.create(
            context,
            "tsv_sync_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    val deviceId: String
        get() {
            prefs.getString("sync_device_id", null)?.let { return it }
            val id = java.util.UUID.randomUUID().toString()
            prefs.edit().putString("sync_device_id", id).commit()
            return id
        }

    var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) {
            val edit = prefs.edit().putString(KEY_TOKEN, value)
            // Otra vinculación es otro usuario: sus pendientes y lo que aprendió no valen.
            if (value != token) edit.remove(KEY_PENDING_PROGRESS).remove(KEY_NOT_A_TITLE).remove(KEY_NOT_A_TITLE_AT)
            edit.apply()
        }

    var origin: String?
        get() = prefs.getString(KEY_ORIGIN, null)
        set(value) {
            val edit = prefs.edit().putString(KEY_ORIGIN, value)
            if (value != origin) edit.remove(KEY_PENDING_PROGRESS)
            edit.apply()
        }

    var paused: Boolean
        get() = prefs.getBoolean(KEY_PAUSED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_PAUSED, value).apply()
            if (!value && isPaired()) ProgressOutbox.schedule(appContext)
        }

    /** Indicador de acceso rápido a la ficha (notificación). Activado por defecto. */
    var indicatorEnabled: Boolean
        get() = prefs.getBoolean(KEY_INDICATOR, true)
        set(value) = prefs.edit().putBoolean(KEY_INDICATOR, value).apply()

    /** Detección por accesibilidad de la ficha en apps de streaming (sin reproducir).
     * Requiere además que el usuario active el servicio en Ajustes de Accesibilidad. */
    var a11yEnabled: Boolean
        get() = prefs.getBoolean(KEY_A11Y, true)
        set(value) = prefs.edit().putBoolean(KEY_A11Y, value).apply()

    /**
     * Origen que carga la app. Vacío = el de fábrica (BuildConfig.DEFAULT_ORIGIN).
     * Es independiente de [origin], que es el servidor con el que se emparejó la
     * sincronización: normalmente coinciden, pero no tienen por qué (se puede
     * estar viendo la web de producción con la sincronización apuntando al NAS).
     */
    var webOrigin: String?
        get() = prefs.getString(KEY_WEB_ORIGIN, null)
        set(value) = prefs.edit().putString(KEY_WEB_ORIGIN, value).apply()

    /** Clave del gate de acceso privado de la web, si el servidor lo tiene puesto. */
    var accessKey: String?
        get() = prefs.getString(KEY_ACCESS_KEY, null)
        set(value) = prefs.edit().putString(KEY_ACCESS_KEY, value).apply()

    /**
     * El login nativo de Google falló por configuración (no por cancelación).
     * Se recuerda para no volver a enseñar un selector de cuentas que acaba en
     * nada: durante un día se va directo al flujo por navegador. CADUCA para
     * que, en cuanto el cliente OAuth de Android esté registrado en Google
     * Cloud (o vuelvan los servicios de Google), el selector nativo regrese sin
     * tener que borrar los datos de la app.
     */
    var nativeGoogleUnavailable: Boolean
        get() {
            val desde = prefs.getLong(KEY_NO_NATIVE_GOOGLE_AT, 0L)
            return desde > 0L && System.currentTimeMillis() - desde < NO_NATIVE_GOOGLE_TTL_MS
        }
        set(value) {
            val editor = prefs.edit().remove(KEY_NO_NATIVE_GOOGLE) // marca antigua, sin caducidad
            if (value) {
                editor.putLong(KEY_NO_NATIVE_GOOGLE_AT, System.currentTimeMillis())
            } else {
                editor.remove(KEY_NO_NATIVE_GOOGLE_AT)
            }
            editor.apply()
        }

    /**
     * Resultado del último login con Google, en JSON, a la espera de que la web
     * lo recoja. Existe porque el aviso directo al WebView se puede perder: si
     * Android recrea la actividad mientras el selector de cuentas está encima,
     * la página se recarga y con ella desaparece quien esperaba la respuesta.
     * Guardado aquí, la web lo encuentra cuando vuelve a estar viva.
     */
    var pendingGoogleResult: String?
        get() = prefs.getString(KEY_GOOGLE_RESULT, null)
        set(value) = prefs.edit().putString(KEY_GOOGLE_RESULT, value).apply()

    /** Última página vista, para reabrir la app donde se dejó. */
    var lastUrl: String?
        get() = prefs.getString(KEY_LAST_URL, null)
        set(value) = prefs.edit().putString(KEY_LAST_URL, value).apply()

    /** Token de Firebase Cloud Messaging de este dispositivo (notificaciones push). */
    var pushToken: String?
        get() = prefs.getString(KEY_PUSH_TOKEN, null)
        set(value) = prefs.edit().putString(KEY_PUSH_TOKEN, value).apply()

    // Diagnóstico de rendimiento (ver RendimientoActivity). Por defecto, la app
    // tal cual: medidor apagado, frecuencia como Chrome y desenfoques de la web.

    var perfFrameMeter: Boolean
        get() = prefs.getBoolean(KEY_PERF_METER, false)
        set(value) = prefs.edit().putBoolean(KEY_PERF_METER, value).apply()

    var perfMaxRefresh: Boolean
        get() = prefs.getBoolean(KEY_PERF_MAX_REFRESH, true)
        set(value) = prefs.edit().putBoolean(KEY_PERF_MAX_REFRESH, value).apply()

    var perfNoBlur: Boolean
        get() = prefs.getBoolean(KEY_PERF_NO_BLUR, false)
        set(value) = prefs.edit().putBoolean(KEY_PERF_NO_BLUR, value).apply()

    // Barra de notificaciones de la app (WebAppActivity): true = VISIBLE y
    // transparente, con la web por detrás (por defecto); false = OCULTA, la
    // barra superior de la web ocupa su franja. Se elige en Ajustes de la web.
    var statusBarVisible: Boolean
        get() = prefs.getBoolean(KEY_STATUS_BAR_VISIBLE, true)
        set(value) = prefs.edit().putBoolean(KEY_STATUS_BAR_VISIBLE, value).apply()

    fun isPaired(): Boolean = !token.isNullOrBlank() && !origin.isNullOrBlank()

    /** Apps activadas para sincronizar. Por defecto, las de streaming conocidas. */
    fun enabledPackages(): Set<String> {
        if (!prefs.contains(KEY_ENABLED)) return Platforms.DEFAULT_ENABLED
        val stored = prefs.getStringSet(KEY_ENABLED, emptySet())?.toSet() ?: emptySet()
        // Las apps conocidas que NO existían cuando se guardó la lista no pueden
        // estar desactivadas por el usuario (no las llegó a ver): entran activadas.
        // Sin esto, quien hubiera tocado cualquier interruptor se quedaba sin las
        // apps añadidas después (p. ej. Prime Video de las tablets Fire).
        val knownAtSave = prefs.getStringSet(KEY_KNOWN_AT_SAVE, null)?.toSet()
            ?: Platforms.LEGACY_KNOWN
        return stored + (Platforms.DEFAULT_ENABLED - knownAtSave)
    }

    fun isEnabled(pkg: String): Boolean = enabledPackages().contains(pkg)

    fun setEnabled(pkg: String, enabled: Boolean) {
        val next = enabledPackages().toMutableSet()
        if (enabled) next.add(pkg) else next.remove(pkg)
        prefs.edit()
            .putStringSet(KEY_ENABLED, next)
            .putStringSet(KEY_KNOWN_AT_SAVE, Platforms.DEFAULT_ENABLED)
            .apply()
    }

    /** Paquetes que hemos visto emitir sesiones (para listarlos en la UI). */
    fun seenPackages(): Set<String> =
        prefs.getStringSet(KEY_SEEN, emptySet())?.toSet() ?: emptySet()

    fun addSeen(pkg: String) {
        val next = seenPackages().toMutableSet()
        if (next.add(pkg)) prefs.edit().putStringSet(KEY_SEEN, next).apply()
    }

    /**
     * Apps cuyas fichas traen un título SEGURO por el id de su vista (ver
     * ScreenHeuristics.acceptsDetail): en ellas una pantalla sin ese título no es
     * una ficha.
     */
    fun anchoredApps(): Set<String> =
        prefs.getStringSet(KEY_ANCHORED, emptySet())?.toSet() ?: emptySet()

    fun addAnchoredApp(pkg: String) {
        val next = anchoredApps().toMutableSet()
        if (next.add(pkg)) prefs.edit().putStringSet(KEY_ANCHORED, next).apply()
    }

    /**
     * El servidor rechazó el token de sincronización (se borró su vinculación,
     * por ejemplo al desconectarlo todo desde la web): la app deja de mostrarse
     * como vinculada para que se vea que hay que volver a vincularla. El token
     * de Letterboxd es otra vinculación y se queda. Solo se borra si sigue
     * siendo el token rechazado: si entretanto se volvió a vincular, el nuevo
     * se conserva.
     */
    fun dropRevokedToken(rejected: String) {
        if (token == rejected) prefs.edit().remove(KEY_TOKEN).commit()
    }

    fun clearPairing() {
        prefs.edit().remove(KEY_TOKEN).remove(KEY_ORIGIN).remove(KEY_PENDING_PROGRESS)
            .remove(KEY_LB_TOKEN).remove(KEY_LB_ORIGIN).remove(KEY_LB_RESULT).apply()
    }

    // ------------------------------------------- envío a Letterboxd (app completa)

    /**
     * Identificador propio del envío a Letterboxd: si hace falta vincular solo
     * para eso (sin token de sincronización, o rechazado), se vincula con este y
     * no con [deviceId], para no invalidar el token de la sincronización.
     */
    val letterboxdDeviceId: String
        get() {
            prefs.getString(KEY_LB_DEVICE_ID, null)?.let { return it }
            val id = java.util.UUID.randomUUID().toString()
            prefs.edit().putString(KEY_LB_DEVICE_ID, id).commit()
            return id
        }

    /** Token y origen vinculados solo para el envío a Letterboxd (ver [letterboxdDeviceId]). */
    fun setLetterboxdPairing(token: String, origin: String) {
        prefs.edit().putString(KEY_LB_TOKEN, token).putString(KEY_LB_ORIGIN, origin).apply()
    }

    /** Con qué token y origen pide la cola: el propio del envío o, si no hay, el de la sincronización. */
    fun letterboxdCredentials(): Pair<String, String>? =
        LetterboxdCredentials.pick(letterboxdPairing(), syncPairing())

    /**
     * El servidor rechazó [rejected] al pedir la cola: si es la vinculación
     * propia del envío, se borra (si no, taparía para siempre a la de la
     * sincronización). Devuelve con cuál reintentar, o null si no queda otra.
     */
    fun dropRejectedLetterboxdPairing(rejected: Pair<String, String>): Pair<String, String>? {
        val own = letterboxdPairing()
        if (own == rejected) prefs.edit().remove(KEY_LB_TOKEN).remove(KEY_LB_ORIGIN).commit()
        return LetterboxdCredentials.afterRejection(rejected, own, syncPairing())
    }

    private fun letterboxdPairing(): Pair<String, String>? =
        pairing(prefs.getString(KEY_LB_TOKEN, null), prefs.getString(KEY_LB_ORIGIN, null))

    private fun syncPairing(): Pair<String, String>? = pairing(token, origin)

    private fun pairing(token: String?, origin: String?): Pair<String, String>? =
        if (!token.isNullOrBlank() && !origin.isNullOrBlank()) token to origin else null

    /** Resultado JSON de la última pasada de envío a Letterboxd (o null). */
    var letterboxdLastResult: String?
        get() = prefs.getString(KEY_LB_RESULT, null)
        set(value) = prefs.edit().putString(KEY_LB_RESULT, value).apply()

    /** Registro de eventos visible en la app (para diagnosticar sin adb). */
    fun addLog(line: String) {
        // En depuración, también a logcat («adb logcat -s TsvSync»).
        if (BuildConfig.DEBUG) android.util.Log.i("TsvSync", line)
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        val prev = prefs.getString(KEY_LOGS, "") ?: ""
        val lines = ("$ts  $line\n$prev")
            .split("\n")
            .filter { it.isNotBlank() }
            .take(40)
        prefs.edit().putString(KEY_LOGS, lines.joinToString("\n")).apply()
    }

    fun logs(): String = prefs.getString(KEY_LOGS, "") ?: ""

    fun guardarIdioma(codigo: String?) = Idioma.guardar(appContext, codigo)

    fun clearLogs() = prefs.edit().remove(KEY_LOGS).apply()

    val pendingProgress: String? get() = prefs.getString(KEY_PENDING_PROGRESS, null)

    /** Textos que no son títulos (JSON del servidor, ver [NotATitleList]). */
    var notATitleJson: String?
        get() = prefs.getString(KEY_NOT_A_TITLE, null)
        set(value) {
            prefs.edit()
                .putString(KEY_NOT_A_TITLE, value)
                .putLong(KEY_NOT_A_TITLE_AT, if (value == null) 0L else System.currentTimeMillis())
                .apply()
        }

    val notATitleFetchedAt: Long get() = prefs.getLong(KEY_NOT_A_TITLE_AT, 0L)
    fun savePendingProgress(value: String): Boolean = prefs.edit().putString(KEY_PENDING_PROGRESS, value).commit()

    companion object {
        private const val KEY_PENDING_PROGRESS = "streaming_pending_progress"
        private const val KEY_TOKEN = "token"
        private const val KEY_LB_TOKEN = "letterboxd_push_token"
        private const val KEY_LB_ORIGIN = "letterboxd_push_origin"
        private const val KEY_LB_DEVICE_ID = "letterboxd_push_device_id"
        private const val KEY_LB_RESULT = "letterboxd_push_result"
        private const val KEY_ORIGIN = "origin"
        private const val KEY_PAUSED = "paused"
        private const val KEY_INDICATOR = "indicator_enabled"
        private const val KEY_A11Y = "a11y_enabled"
        private const val KEY_ENABLED = "enabled_packages"
        private const val KEY_KNOWN_AT_SAVE = "known_packages_at_save"
        private const val KEY_SEEN = "seen_packages"
        private const val KEY_ANCHORED = "anchored_title_apps"
        private const val KEY_LOGS = "event_logs"
        private const val KEY_WEB_ORIGIN = "web_origin"
        private const val KEY_ACCESS_KEY = "private_access_key"
        private const val KEY_LAST_URL = "last_url"
        private const val KEY_NO_NATIVE_GOOGLE = "no_native_google"
        private const val KEY_NO_NATIVE_GOOGLE_AT = "no_native_google_at"
        private const val NO_NATIVE_GOOGLE_TTL_MS = 24L * 60 * 60 * 1000
        private const val KEY_GOOGLE_RESULT = "google_result"
        private const val KEY_PUSH_TOKEN = "push_token"
        private const val KEY_PERF_METER = "perf_frame_meter"
        private const val KEY_PERF_MAX_REFRESH = "perf_max_refresh"
        private const val KEY_PERF_NO_BLUR = "perf_no_blur"
        private const val KEY_STATUS_BAR_VISIBLE = "status_bar_visible"
        private const val KEY_NOT_A_TITLE = "not_a_title_rules"
        private const val KEY_NOT_A_TITLE_AT = "not_a_title_fetched_at"
    }
}
