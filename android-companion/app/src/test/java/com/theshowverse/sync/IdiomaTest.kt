package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class IdiomaTest {

    @Test
    fun `el idioma sale de la cookie de la web`() {
        assertEquals("es", Idioma.deCookies("a=1; showverse_lang=es; b=2"))
        assertEquals("en", Idioma.deCookies("showverse_lang=en"))
    }

    @Test
    fun `sin cookie o con otro valor, ingles`() {
        assertEquals("en", Idioma.deCookies(null))
        assertEquals("en", Idioma.deCookies("otra_showverse_lang=es"))
        assertEquals("en", Idioma.deCookies("showverse_lang=fr"))
    }

    @Test
    fun `sin idioma elegido, los textos van en ingles`() {
        assertEquals("Test", Idioma.t("Prueba", "Test"))
        assertEquals("S1:E?", Idioma.episodio(1, null))
    }

    @Test
    fun `idioma de la cuenta en la respuesta del servidor`() {
        assertEquals("es", NotATitleList.idioma("""{"platforms":{},"language":"es"}"""))
        assertNull(NotATitleList.idioma("""{"platforms":{},"language":null}"""))
        assertNull(NotATitleList.idioma("""{"platforms":{}}"""))
        assertNull(NotATitleList.idioma("<html>"))
    }
}
