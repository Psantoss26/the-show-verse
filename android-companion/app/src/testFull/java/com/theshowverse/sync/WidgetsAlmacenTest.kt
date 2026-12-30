package com.theshowverse.sync

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.LocalDate

class WidgetsAlmacenTest {

    @get:Rule val carpeta = TemporaryFolder()

    private val hoy = LocalDate.of(2026, 12, 30)
    private val ana = VinculoWidgets("token-ana", "https://theshowverse.com", "1")
    private val luis = VinculoWidgets("token-luis", "https://theshowverse.com", "2")

    private fun almacen() = WidgetsAlmacen(carpeta.root)

    private fun nivel(n: Int) =
        JSONObject("""{"today":"2026-12-30","failed":[],"level":{"level":$n,"percent":10,"xpToNextLevel":5}}""")

    @Test
    fun `el vinculo y los datos sobreviven a otro proceso`() {
        almacen().vincular(ana)
        assertTrue(almacen().guardarDatos(ana.token, nivel(3)))
        assertEquals(ana, almacen().vinculo())
        assertEquals(3, almacen().datos()?.nivel?.nivel)
    }

    @Test
    fun `otra cuenta no hereda los datos de la anterior`() {
        almacen().vincular(ana)
        almacen().guardarDatos(ana.token, nivel(3))
        almacen().vincular(luis)
        assertNull(almacen().datos())
    }

    @Test
    fun `una respuesta que llega tras cambiar de cuenta se descarta`() {
        almacen().vincular(ana)
        almacen().vincular(luis)
        assertFalse(almacen().guardarDatos(ana.token, nivel(3)))
        assertNull(almacen().datos())
    }

    @Test
    fun `un token rechazado solo borra su propio vinculo`() {
        almacen().vincular(luis)
        assertFalse(almacen().desvincular(ana.token))
        assertEquals(luis, almacen().vinculo())
        assertTrue(almacen().desvincular(luis.token))
        assertNull(almacen().vinculo())
    }

    @Test
    fun `una parte fallida conserva lo ultimo que se supo`() {
        almacen().vincular(ana)
        almacen().guardarDatos(ana.token, nivel(3))
        almacen().guardarDatos(ana.token, JSONObject("""{"today":"2026-12-30","failed":["level"],"level":null}"""))
        assertEquals(3, almacen().datos()?.nivel?.nivel)
    }

    @Test
    fun `un archivo estropeado equivale a no tener nada`() {
        almacen().vincular(ana)
        carpeta.root.walk().filter { it.isFile }.forEach { it.writeText("{") }
        assertNull(almacen().vinculo())
        assertNull(almacen().datos())
    }

    @Test
    fun `Otra avanza la propuesta y vuelve a empezar al dia siguiente`() {
        assertEquals(0, almacen().turno(hoy))
        almacen().siguienteTurno(hoy)
        almacen().siguienteTurno(hoy)
        assertEquals(2, almacen().turno(hoy))
        assertEquals(0, almacen().turno(hoy.plusDays(1)))
    }

    @Test
    fun `solo se purga el arte que lleva semanas sin usarse`() {
        val viejo = almacen().archivoArte("https://image.tmdb.org/t/p/w500/viejo.png")
        val nuevo = almacen().archivoArte("https://image.tmdb.org/t/p/w500/nuevo.png")
        viejo.parentFile!!.mkdirs()
        viejo.writeText("a")
        nuevo.writeText("b")
        viejo.setLastModified(System.currentTimeMillis() - 30L * 24 * 3600 * 1000)
        almacen().purgarArte()
        assertFalse(viejo.exists())
        assertTrue(nuevo.exists())
    }
}
