package com.theshowverse.sync

import org.json.JSONObject

/**
 * Una pasada de entrega de la cola de progreso. Sin Android dentro, para poder
 * probarla en la JVM; [ProgressOutbox] pone el almacenamiento y WorkManager.
 *
 * Un evento que falla nunca bloquea a los demás: salen primero los que no han
 * fallado y después los que sí, empezando por el que falló hace más tiempo. El
 * orden de entrega no altera el resultado, porque el servidor deduplica por
 * `eventId` e ignora los puntos anteriores al último confirmado (`observedAt`).
 */
internal object ProgressDelivery {
    /** Tres eventos distintos fallan seguidos: es la conexión o el servidor, no ellos. */
    private const val MAX_FAILURES_IN_A_ROW = 3
    private const val MAX_UNRESOLVED = 3

    /**
     * Un evento solo se abandona si el servidor lo rechaza durante un día entero
     * mientras confirma otros. Una caída, por larga que sea, no descarta nada.
     */
    private const val MIN_REJECTIONS = 5
    private const val GIVE_UP_AFTER_MS = 24L * 60 * 60 * 1000

    interface Queue {
        fun entries(): List<JSONObject>
        fun update(eventId: String, change: (JSONObject) -> Unit)
        fun remove(eventId: String)
    }

    enum class Outcome {
        /** Nada más que hacer ahora. */
        DONE,

        /** Queda algo que falló por la conexión o el servidor: reintentar con espera. */
        RETRY,

        /** Token inexistente o revocado (401). */
        REVOKED,
    }

    fun run(
        queue: Queue,
        shouldStop: () -> Boolean,
        send: (JSONObject) -> SyncClient.Delivery,
        log: (String) -> Unit,
        now: () -> Long = System::currentTimeMillis,
    ): Outcome {
        val attempted = HashSet<String>()
        var delivered = 0
        var failuresInARow = 0
        var pendingRetry = false
        while (!shouldStop()) {
            val entry = queue.entries().filter { idOf(it) !in attempted }.minByOrNull { it.optLong("failedAt") }
                ?: break
            val eventId = idOf(entry)
            attempted.add(eventId)
            val payload = entry.getJSONObject("payload")
            val response = try { send(payload) } catch (_: Exception) { null }
            // Detenida durante la petición: un punto nuevo la sustituye (REPLACE), o se
            // ha pausado o desvinculado. El fallo se anota igual; si no, este evento
            // volvería a salir el primero en la entrega siguiente y taparía al nuevo.
            if (shouldStop()) {
                if (response != null && response.status in 200..299 && response.valid) queue.remove(eventId)
                else queue.update(eventId) { it.put("failedAt", now()) }
                break
            }
            val status = response?.status ?: 0
            when {
                response != null && status in 200..299 && response.valid -> {
                    delivered++
                    failuresInARow = 0
                    queue.remove(eventId)
                    val nombre = payload.optString("title", payload.optString("mainTitle"))
                    // Confirmado por el servidor, que no es lo mismo que «guardado
                    // para sincronizar» (eso solo dice que entró en la cola local).
                    log(
                        if (response.completed) Idioma.t("✓ Visionado confirmado: $nombre", "✓ Watch confirmed: $nombre")
                        else Idioma.t("✓ Progreso sincronizado: $nombre", "✓ Progress synced: $nombre"),
                    )
                }
                status == 401 -> return Outcome.REVOKED
                // Un 403 (proxy, WAF) no desvincula la app.
                status == 403 -> {
                    log(Idioma.t("El servidor rechazó la sincronización (HTTP 403).", "The server rejected the sync (HTTP 403)."))
                    return Outcome.DONE
                }
                status == 429 -> return Outcome.RETRY
                status == 400 || status == 410 || status == 413 -> {
                    failuresInARow = 0
                    discard(queue, eventId, status, log)
                }
                status == 404 || status == 422 -> {
                    // El servidor aún no sabe qué título es: otra oportunidad más tarde.
                    failuresInARow = 0
                    val failures = entry.optInt("resolutionFailures") + 1
                    if (failures >= MAX_UNRESOLVED) {
                        discard(queue, eventId, status, log)
                    } else {
                        queue.update(eventId) { it.put("resolutionFailures", failures).put("failedAt", now()) }
                    }
                }
                else -> {
                    failuresInARow++
                    val rejections = entry.optInt("rejections") + if (delivered > 0) 1 else 0
                    val since = entry.optLong("rejectedSince").takeIf { it > 0 } ?: now()
                    if (delivered > 0 && rejections >= MIN_REJECTIONS && now() - since >= GIVE_UP_AFTER_MS) {
                        discard(queue, eventId, status, log)
                    } else {
                        pendingRetry = true
                        queue.update(eventId) {
                            it.put("failedAt", now())
                            // Acaba de confirmar otro: el problema es de este evento.
                            if (delivered > 0) it.put("rejections", rejections).put("rejectedSince", since)
                        }
                    }
                    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return Outcome.RETRY
                }
            }
        }
        return if (pendingRetry) Outcome.RETRY else Outcome.DONE
    }

    private fun idOf(entry: JSONObject): String = entry.getJSONObject("payload").getString("eventId")

    private fun discard(queue: Queue, eventId: String, status: Int, log: (String) -> Unit) {
        val codigo = if (status > 0) " (HTTP $status)" else ""
        log(Idioma.t("No se pudo sincronizar un evento$codigo.", "Couldn’t sync an event$codigo."))
        queue.remove(eventId)
    }
}
