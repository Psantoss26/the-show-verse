package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Con qué vinculación pide la app la cola de Letterboxd y con cuál lo reintenta
 * si el servidor la rechaza (401): la propia del envío puede quedarse revocada
 * mientras la de la sincronización sigue valiendo.
 */
class LetterboxdCredentialsTest {

    private val origin = "https://theshowverse.example"
    private val own = "propio" to origin
    private val sync = "sincronizacion" to origin

    @Test
    fun `la propia del envio va antes que la de la sincronizacion`() {
        assertEquals(own, LetterboxdCredentials.pick(own, sync))
        assertEquals(sync, LetterboxdCredentials.pick(null, sync))
        assertNull(LetterboxdCredentials.pick(null, null))
    }

    @Test
    fun `rechazada la propia, se reintenta con la de la sincronizacion`() {
        assertEquals(sync, LetterboxdCredentials.afterRejection(rejected = own, own = own, sync = sync))
    }

    @Test
    fun `sin otra vinculacion no hay reintento`() {
        assertNull(LetterboxdCredentials.afterRejection(rejected = own, own = own, sync = null))
        assertNull(LetterboxdCredentials.afterRejection(rejected = sync, own = null, sync = sync))
    }

    @Test
    fun `el mismo token guardado en los dos sitios no se reintenta`() {
        assertNull(LetterboxdCredentials.afterRejection(rejected = own, own = own, sync = own))
    }

    @Test
    fun `si entretanto se volvio a vincular, se usa la nueva`() {
        val nueva = "nuevo" to origin
        assertEquals(nueva, LetterboxdCredentials.afterRejection(rejected = own, own = nueva, sync = sync))
    }
}
