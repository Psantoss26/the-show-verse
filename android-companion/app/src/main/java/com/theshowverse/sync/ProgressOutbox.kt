package com.theshowverse.sync

import android.content.Context
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Encrypted durable outbox. Network I/O is never performed under the storage lock. */
object ProgressOutbox {
    private const val WORK = "streaming-progress-delivery"
    private const val PERIODIC = "streaming-progress-recovery"
    private val storageLock = Any()
    internal val deliveryLock = Any()

    private fun owner(origin: String, token: String): String =
        MessageDigest.getInstance("SHA-256").digest("$origin|$token".toByteArray())
            .joinToString("") { "%02x".format(it) }
    private fun read(prefs: Prefs): JSONArray = JSONArray(prefs.pendingProgress ?: "[]")

    fun enqueue(context: Context, origin: String, token: String, payload: JSONObject) {
        val prefs = Prefs(context)
        synchronized(storageLock) {
            if (prefs.paused || prefs.origin != origin || prefs.token != token) return
            val entries = read(prefs)
            check(entries.length() < 1000) { "Cola llena: revisa la conexión en el panel de sincronización" }
            payload.put("eventId", UUID.randomUUID().toString())
            payload.put("observedAt", Instant.now().toString())
            entries.put(JSONObject().put("owner", owner(origin, token)).put("payload", payload))
            check(prefs.savePendingProgress(entries.toString())) { "No se pudo guardar el progreso" }
        }
        schedule(context)
    }
    fun pendingCount(context: Context): Int = synchronized(storageLock) { read(Prefs(context)).length() }
    /** Pendientes de la vinculación actual; los de otra anterior se eliminan. */
    internal fun entries(prefs: Prefs): List<JSONObject> = synchronized(storageLock) {
        val origin = prefs.origin ?: return@synchronized emptyList()
        val token = prefs.token ?: return@synchronized emptyList()
        val all = read(prefs)
        val expected = owner(origin, token)
        val retained = (0 until all.length()).map { all.getJSONObject(it) }.filter { it.optString("owner") == expected }
        if (retained.size != all.length()) prefs.savePendingProgress(JSONArray(retained).toString())
        retained
    }
    internal fun remove(prefs: Prefs, eventId: String) = synchronized(storageLock) {
        val entries = read(prefs)
        val remaining = JSONArray()
        for (i in 0 until entries.length()) {
            val entry = entries.getJSONObject(i)
            if (entry.getJSONObject("payload").optString("eventId") != eventId) remaining.put(entry)
        }
        check(prefs.savePendingProgress(remaining.toString()))
    }
    internal fun update(prefs: Prefs, eventId: String, change: (JSONObject) -> Unit) = synchronized(storageLock) {
        val entries = read(prefs)
        for (i in 0 until entries.length()) {
            val entry = entries.getJSONObject(i)
            if (entry.getJSONObject("payload").optString("eventId") == eventId) change(entry)
        }
        check(prefs.savePendingProgress(entries.toString()))
    }
    /**
     * Programa la entrega. SUSTITUYE la que hubiera pendiente en vez de conservarla:
     * con `KEEP`, una entrega que se estaba reintentando seguía esperando su
     * retraso, que se duplica en cada intento (10 s, 20 s, 40 s… hasta 5 horas), y
     * ni los puntos nuevos ni abrir la app la adelantaban. Sustituirla es seguro:
     * la entrega va bajo `deliveryLock` y el servidor deduplica por `eventId`.
     */
    fun schedule(context: Context) {
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val manager = WorkManager.getInstance(context.applicationContext)
        manager.enqueueUniqueWork(WORK, ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<ProgressWorker>().setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS).build())
        // Recovery after reboot/process death. UPDATE: las instalaciones anteriores
        // reciben la marca PERIODIC_INPUT sin reiniciar el intervalo.
        manager.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<ProgressWorker>(15, TimeUnit.MINUTES).setConstraints(constraints)
                .setInputData(workDataOf(PERIODIC_INPUT to true)).build())
    }
    internal const val PERIODIC_INPUT = "periodic"
}

class ProgressWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result = synchronized(ProgressOutbox.deliveryLock) {
        val prefs = Prefs(applicationContext)
        val origin = prefs.origin ?: return@synchronized Result.success()
        val token = prefs.token ?: return@synchronized Result.success()
        val outcome = ProgressDelivery.run(
            queue = object : ProgressDelivery.Queue {
                override fun entries() = ProgressOutbox.entries(prefs)
                override fun update(eventId: String, change: (JSONObject) -> Unit) =
                    ProgressOutbox.update(prefs, eventId, change)
                override fun remove(eventId: String) = ProgressOutbox.remove(prefs, eventId)
            },
            shouldStop = {
                isStopped || prefs.paused || !prefs.isPaired() || prefs.origin != origin || prefs.token != token
            },
            send = { SyncClient.deliver(origin, token, it) },
            log = prefs::addLog,
        )
        when (outcome) {
            ProgressDelivery.Outcome.DONE -> Result.success()
            // La periódica no acumula retraso: vuelve a su hora, a los 15 minutos.
            ProgressDelivery.Outcome.RETRY ->
                if (inputData.getBoolean(ProgressOutbox.PERIODIC_INPUT, false)) Result.success() else Result.retry()
            ProgressDelivery.Outcome.REVOKED -> {
                prefs.addLog(Idioma.t("Vinculación caducada o revocada: vuelve a vincular la app.", "Link expired or revoked: link the app again."))
                prefs.dropRevokedToken(token)
                Result.success()
            }
        }
    }
}
