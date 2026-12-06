package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ArteAvisoTest {
    @Test
    fun conBackdrop_elGrandeEsElBackdropYElIconoElPoster() {
        val arte = ArteAviso.de(SyncedInfo(1, "tv", posterPath = "/p.jpg", cardBackdropPath = "/b.jpg"))
        assertEquals("https://image.tmdb.org/t/p/w342/p.jpg", arte.icono)
        assertEquals("https://image.tmdb.org/t/p/w780/b.jpg", arte.grande)
    }

    @Test
    fun conBackdrop_laContraidaLlevaElBackdrop() {
        val arte = ArteAviso.de(SyncedInfo(1, "tv", posterPath = "/p.jpg", cardBackdropPath = "/b.jpg"))
        assertEquals("https://image.tmdb.org/t/p/w780/b.jpg", arte.contraida)
    }

    @Test
    fun sinBackdrop_laContraidaNoLlevaVistaPropia() {
        val arte = ArteAviso.de(SyncedInfo(1, "movie", posterPath = "/p.jpg"))
        assertNull(arte.contraida)
    }

    @Test
    fun sinBackdrop_elPosterEnLosDos() {
        val arte = ArteAviso.de(SyncedInfo(1, "movie", posterPath = "/p.jpg", cardBackdropPath = " "))
        assertEquals("https://image.tmdb.org/t/p/w342/p.jpg", arte.icono)
        assertEquals(arte.icono, arte.grande)
    }

    @Test
    fun soloBackdrop_sinIcono() {
        val arte = ArteAviso.de(SyncedInfo(1, "movie", cardBackdropPath = "/b.jpg"))
        assertNull(arte.icono)
        assertEquals("https://image.tmdb.org/t/p/w780/b.jpg", arte.grande)
    }
}
