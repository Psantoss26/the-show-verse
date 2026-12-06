package com.theshowverse.sync

import com.theshowverse.sync.RelevoAviso.Accion
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * El aviso de ficha detectada vuelve a salir en primer plano con cada título
 * NUEVO, y no al releer la pantalla del mismo título.
 */
class RelevoAvisoTest {
    private val pelicula2005 = "https://tsv.test/details/movie/4348"
    private val serie1995 = "https://tsv.test/details/tv/164"

    @Test
    fun `el primer aviso alerta`() {
        assertEquals(Accion.ALERTAR, RelevoAviso.decidir(null, null, pelicula2005, "Orgullo y prejuicio", false))
    }

    @Test
    fun `pasar a otro titulo alerta aunque el aviso anterior siga en la barra`() {
        assertEquals(
            Accion.ALERTAR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", "https://tsv.test/details/movie/603", "Matrix", true),
        )
    }

    @Test
    fun `homonimos con distinta ficha alertan`() {
        assertEquals(
            Accion.ALERTAR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", serie1995, "Orgullo y prejuicio", true),
        )
    }

    @Test
    fun `el mismo titulo releido con el aviso en la barra no alerta`() {
        assertEquals(
            Accion.ACTUALIZAR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", pelicula2005, "Orgullo y prejuicio", true),
        )
    }

    @Test
    fun `el mismo titulo releido tras descartar el aviso no lo vuelve a publicar`() {
        assertEquals(
            Accion.OMITIR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", pelicula2005, "Orgullo y prejuicio", false),
        )
    }

    @Test
    fun `el mismo titulo con otro texto alerta aunque el aviso siga en la barra`() {
        assertEquals(
            Accion.ALERTAR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", pelicula2005, "Estás viendo: Orgullo y prejuicio", true),
        )
    }

    @Test
    fun `el mismo titulo con otro texto alerta tras descartar el aviso`() {
        assertEquals(
            Accion.ALERTAR,
            RelevoAviso.decidir(pelicula2005, "Orgullo y prejuicio", pelicula2005, "Estás viendo: Orgullo y prejuicio", false),
        )
    }
}
