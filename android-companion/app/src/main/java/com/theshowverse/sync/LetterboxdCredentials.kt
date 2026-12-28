package com.theshowverse.sync

/**
 * Con qué vinculación (token y origen) pide la app la cola de Letterboxd: la
 * propia del envío (`own`) o, si no hay, la de la sincronización (`sync`).
 */
object LetterboxdCredentials {

    fun pick(own: Pair<String, String>?, sync: Pair<String, String>?): Pair<String, String>? = own ?: sync

    /**
     * Con cuál reintentar cuando el servidor rechaza [rejected] (401), o null si
     * no queda otra. Si [own] ya no es la rechazada, se volvió a vincular
     * entretanto y vale la nueva.
     */
    fun afterRejection(
        rejected: Pair<String, String>,
        own: Pair<String, String>?,
        sync: Pair<String, String>?,
    ): Pair<String, String>? = pick(own.takeIf { it != rejected }, sync).takeIf { it != rejected }
}
