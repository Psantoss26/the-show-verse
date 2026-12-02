package com.theshowverse.sync

/**
 * Imágenes del aviso de acceso rápido. El póster vertical se recortaba en la
 * franja apaisada del aviso expandido (BigPictureStyle, ~2:1): ahí va el
 * backdrop (16:9) y el póster se queda de icono en el aviso contraído. Sin
 * backdrop (servidor antiguo o título sin fondos), el póster en los dos sitios,
 * como antes. PURA y testeable.
 */
data class ArteAviso(val icono: String?, val grande: String?) {
    companion object {
        fun de(synced: SyncedInfo): ArteAviso {
            val poster = synced.posterPath?.takeIf { it.isNotBlank() }?.let { Portadas.MEDIANA + it }
            val fondo = synced.cardBackdropPath?.takeIf { it.isNotBlank() }?.let { Portadas.FONDO + it }
            return ArteAviso(icono = poster, grande = fondo ?: poster)
        }
    }
}
