package com.theshowverse.sync

/**
 * Imágenes del aviso de acceso rápido. El backdrop (16:9) es la imagen del aviso
 * en los dos tamaños: en el contraído, a todo el alto de la fila con una vista
 * propia ([contraida]); al expandirlo, en la franja apaisada de BigPictureStyle
 * ([grande]), donde el póster vertical se recortaba. Es el mismo backdrop que
 * DetailsClient muestra por defecto (`cardBackdropPath`, que elige el servidor).
 * Sin backdrop (servidor antiguo o título sin fondos), el póster como icono del
 * contraído y como imagen grande, sin vista propia. PURA y testeable.
 */
data class ArteAviso(val icono: String?, val grande: String?, val contraida: String? = null) {
    companion object {
        fun de(synced: SyncedInfo): ArteAviso {
            val poster = synced.posterPath?.takeIf { it.isNotBlank() }?.let { Portadas.MEDIANA + it }
            val fondo = synced.cardBackdropPath?.takeIf { it.isNotBlank() }?.let { Portadas.FONDO + it }
            return ArteAviso(icono = poster, grande = fondo ?: poster, contraida = fondo)
        }
    }
}
