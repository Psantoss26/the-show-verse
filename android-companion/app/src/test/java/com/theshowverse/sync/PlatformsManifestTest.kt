package com.theshowverse.sync

import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * El panel solo ve las apps declaradas en <queries> del manifiesto (Android 11+).
 * Una plataforma nueva en Platforms.KNOWN sin su <package> saldría como «no
 * instalada» aunque lo estuviera.
 */
class PlatformsManifestTest {
    @Test
    fun cadaPlataformaConocidaEstaEnQueries() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val faltan = Platforms.KNOWN.keys.filter { "<package android:name=\"$it\" />" !in manifest }
        assertTrue("Faltan en <queries>: $faltan", faltan.isEmpty())
    }
}
