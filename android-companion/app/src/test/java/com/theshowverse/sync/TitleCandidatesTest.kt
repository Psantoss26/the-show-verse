package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TitleCandidatesTest {
    // Ficha de «SPY x FAMILY» en Crunchyroll: el selector de temporada repite el
    // título y se recorre antes que el logotipo.
    @Test
    fun elLogotipoGanaAunqueSuTextoYaHayaSalido() {
        val c = TitleCandidates()
        c.add("SPY x FAMILY", TitleRank.TEXT)
        c.add("Otra cosa", TitleRank.TEXT)
        c.add("SPY x FAMILY", TitleRank.LOGO)
        assertEquals(listOf("SPY x FAMILY"), c.of(TitleRank.LOGO))
        assertEquals(listOf("Otra cosa"), c.of(TitleRank.TEXT))
    }

    @Test
    fun unTextoPosteriorNoRebajaAlLogotipo() {
        val c = TitleCandidates()
        c.add("SPY x FAMILY", TitleRank.LOGO)
        c.add("spy x family", TitleRank.TEXT)
        assertEquals(listOf("SPY x FAMILY"), c.of(TitleRank.LOGO))
        assertTrue(c.of(TitleRank.TEXT).isEmpty())
    }
}
