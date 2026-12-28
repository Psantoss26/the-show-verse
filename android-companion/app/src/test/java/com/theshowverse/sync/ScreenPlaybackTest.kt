package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScreenPlaybackTest {
    private val prime = "com.amazon.avod.thirdpartyclient"
    private val disney = "com.disney.disneyplus"

    @Test
    fun `el reproductor visto sigue contando aunque se oculten los controles`() {
        val v = ScreenPlayback.decide(prime, seenAt = 0L, paused = false, nowMs = 90 * 60_000L, interactive = true, foregroundPkg = prime)
        assertEquals(ScreenPlayback.Verdict.PLAYING, v)
    }

    @Test
    fun `otra app delante, pausa, pantalla apagada o demasiado tiempo`() {
        assertEquals(ScreenPlayback.Verdict.GONE, ScreenPlayback.decide(prime, 0L, false, 1_000L, true, "com.android.launcher"))
        assertEquals(ScreenPlayback.Verdict.IDLE, ScreenPlayback.decide(prime, 0L, true, 1_000L, true, prime))
        assertEquals(ScreenPlayback.Verdict.IDLE, ScreenPlayback.decide(prime, 0L, false, 1_000L, false, prime))
        assertEquals(ScreenPlayback.Verdict.GONE, ScreenPlayback.decide(prime, 0L, false, ScreenPlayback.MAX_MS + 1, true, null))
        // Sin saber qué ventana está delante, no cambia nada.
        assertEquals(ScreenPlayback.Verdict.PLAYING, ScreenPlayback.decide(prime, 0L, false, 1_000L, true, null))
    }

    @Test
    fun `episodio leido en el reproductor de Prime`() {
        val reading = PlayerReading(seriesTitle = "Suits", episodeName = "Vuelta al trabajo", season = 6, episode = 9)
        val s = ScreenSignal.build(prime, "Prime Video", reading, null)!!
        assertEquals("Suits", s.showName)
        assertEquals(6, s.season)
        assertEquals(9, s.episode)
        assertEquals("tv", s.mediaTypeHint)
        assertFalse(s.seriesFromHint)
    }

    @Test
    fun `numeros sin serie en pantalla toman la serie de la ficha`() {
        val reading = PlayerReading(episode = 9, season = 6)
        val s = ScreenSignal.build(prime, "Prime Video", reading, SyncedInfo(37680, "tv", title = "Suits: la clave del éxito"))!!
        assertEquals("Suits: la clave del éxito", s.showName)
        assertTrue(s.seriesFromHint)
    }

    @Test
    fun `sin nada legible vale la ficha abierta antes, pelicula o serie`() {
        val movie = ScreenSignal.build(disney, "Disney+", null, SyncedInfo(4951, "movie", title = "10 razones para odiarte"))!!
        assertEquals("10 razones para odiarte", movie.movieTitle)
        assertEquals("movie", movie.mediaTypeHint)
        val show = ScreenSignal.build(disney, "Disney+", null, SyncedInfo(1, "tv", title = "Andor"))!!
        assertEquals("Andor", show.showName)
        assertNull(ScreenSignal.build(disney, "Disney+", null, null))
    }

    @Test
    fun `titulo suelto sin ficha va sin tipo`() {
        val s = ScreenSignal.build(prime, "Prime Video", PlayerReading(seriesTitle = "Billy Elliot", positionSec = 60), null)!!
        assertEquals("Billy Elliot", s.mainTitle)
        assertNull(s.showName)
        assertNull(s.movieTitle)
    }

    @Test
    fun `sin nada en el reproductor vale el episodio pulsado en la ficha de la serie`() {
        val suits = SyncedInfo(37680, "tv", title = "Suits: la clave del éxito")
        val s = ScreenSignal.build(prime, "Prime Video", null, suits, EpisodeChoice.Choice(6, 9))!!
        assertEquals("Suits: la clave del éxito", s.showName)
        assertEquals(6, s.season)
        assertEquals(9, s.episode)
        // En una película no se aplica.
        val movie = ScreenSignal.build(prime, "Prime Video", null, SyncedInfo(1, "movie", title = "Dune"), EpisodeChoice.Choice(6, 9))!!
        assertNull(movie.episode)
        // Lo que lee el reproductor gana al episodio pulsado.
        val read = ScreenSignal.build(prime, "Prime Video", PlayerReading(seriesTitle = "Suits", season = 6, episode = 10), suits, EpisodeChoice.Choice(6, 9))!!
        assertEquals(10, read.episode)
    }

    @Test
    fun `pelicula con su titulo en el reproductor y sin ficha resuelta`() {
        val lone = PlayerReading(loneTitle = "Quantum of Solace", positionSec = 1269)
        assertEquals("Quantum of Solace", ScreenSignal.build(prime, "Prime Video", lone, null)!!.tabTitle)
        // La ficha de otra película abierta antes no manda sobre lo que se ve.
        val other = ScreenSignal.build(prime, "Prime Video", lone, SyncedInfo(1, "movie", title = "Dune"))!!
        assertEquals("Quantum of Solace", other.mainTitle)
        val same = ScreenSignal.build(prime, "Prime Video", lone, SyncedInfo(2, "movie", title = "Quantum of Solace"))!!
        assertEquals("movie", same.mediaTypeHint)
        // Con la ficha de una serie, el título suelto puede ser el del episodio.
        val show = ScreenSignal.build(prime, "Prime Video", lone, SyncedInfo(3, "tv", title = "Suits"))!!
        assertEquals("Suits", show.showName)
    }

    @Test
    fun `ficha sin resolver o tarjeta pulsada, de ultimo recurso`() {
        val movie = ScreenSignal.build(prime, "Prime Video", null, null, seen = SeenTitle("Dune", releaseYear = 2021))!!
        assertEquals("Dune", movie.tabTitle)
        assertEquals(2021, movie.releaseYear)
        assertNull(movie.mediaTypeHint)
        val show = ScreenSignal.build(prime, "Prime Video", null, null, seen = SeenTitle("Suits", isTv = true, choice = EpisodeChoice.Choice(6, 9)))!!
        assertEquals("Suits", show.showName)
        assertEquals(9, show.episode)
        // Números leídos en el reproductor, con la serie de esa ficha.
        val read = ScreenSignal.build(prime, "Prime Video", PlayerReading(season = 6, episode = 10), null, seen = SeenTitle("Suits", isTv = true))!!
        assertEquals("Suits", read.showName)
        assertEquals(10, read.episode)
        assertTrue(read.seriesFromHint)
    }

    @Test
    fun `una ficha posterior sin resolver deja sin valor a la anterior`() {
        val suits = SyncedInfo(1, "tv", title = "Suits: la clave del éxito", alternativeTitles = listOf("Suits"))
        assertTrue(HintFreshness.replacedByUnresolved("Dune", 200L, suits, 100L))
        assertFalse(HintFreshness.replacedByUnresolved("Dune", 50L, suits, 100L))
        assertFalse(HintFreshness.replacedByUnresolved("Suits", 200L, suits, 100L))
        assertFalse(HintFreshness.replacedByUnresolved(null, 200L, suits, 100L))
    }

    @Test
    fun `la respuesta tardia de una ficha no borra la que se ve ahora`() {
        // Se pidió «Suits» en 100 y en 200 ya se veía «Dune».
        assertTrue(HintFreshness.answeredLate("Suits", 100L, "Dune", 200L))
        // La misma ficha, releída mientras se esperaba.
        assertFalse(HintFreshness.answeredLate("Suits", 100L, "suits", 200L))
        // Lo visto es anterior a la pregunta, o no hay nada visto.
        assertFalse(HintFreshness.answeredLate("Suits", 100L, "Dune", 50L))
        assertFalse(HintFreshness.answeredLate("Suits", 100L, null, 0L))
    }
}
