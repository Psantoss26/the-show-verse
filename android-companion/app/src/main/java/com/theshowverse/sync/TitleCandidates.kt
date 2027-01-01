package com.theshowverse.sync

/** De dónde sale un posible título de la ficha, del más seguro al menos. */
enum class TitleRank { BY_ID, LOGO, HEADING, TEXT }

/**
 * Posibles títulos de una pantalla, sin repetir y en el orden en que aparecen. Un
 * texto repetido se queda con su procedencia más segura: el selector de temporada de
 * Crunchyroll pone «SPY x FAMILY» antes que el logotipo, y descartar el segundo por
 * ya visto dejaba la ficha sin título seguro.
 */
class TitleCandidates {
    private class Entry(val text: String, val rank: TitleRank)

    private val entries = LinkedHashMap<String, Entry>()

    fun add(text: String, rank: TitleRank) {
        val key = text.lowercase()
        val known = entries[key]
        if (known != null && known.rank <= rank) return
        entries.remove(key)
        entries[key] = Entry(text, rank)
    }

    fun of(rank: TitleRank): List<String> = entries.values.filter { it.rank == rank }.map { it.text }
}
