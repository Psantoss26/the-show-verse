package com.theshowverse.sync

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El móvil se queda en vertical; las tablets giran. */
class OrientacionTest {

    @Test
    fun `un movil no es tablet, ni en vertical ni girado`() {
        assertFalse(Orientacion.esTablet(1080, 2280, 2.625f))
        assertFalse(Orientacion.esTablet(2280, 1080, 2.625f))
        assertFalse(Orientacion.esTablet(1440, 3200, 3.5f))
    }

    @Test
    fun `una tablet lo es en las dos posiciones`() {
        assertTrue(Orientacion.esTablet(1600, 2560, 2f))
        assertTrue(Orientacion.esTablet(2560, 1600, 2f))
    }

    @Test
    fun `el limite son 600 dp de lado corto`() {
        assertTrue(Orientacion.esTablet(1200, 1920, 2f))
        assertFalse(Orientacion.esTablet(1198, 1920, 2f))
    }

    @Test
    fun `un plegable cambia al abrirse`() {
        assertFalse(Orientacion.esTablet(904, 2316, 2.625f))
        assertTrue(Orientacion.esTablet(1812, 2176, 2.625f))
    }
}
