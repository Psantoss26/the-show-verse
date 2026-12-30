package com.theshowverse.sync

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Lectura de la respuesta de `GET /api/widgets` (backend/src/routes/widgets.js). */
class WidgetsDatosTest {

    private val hoy = LocalDate.of(2026, 12, 30)

    private fun episodio(id: Int, fecha: String, numero: Int = 5) =
        """{"mediaType":"tv","tmdbId":$id,"title":"Serie $id","season":2,"episode":$numero,
            "episodeTitle":null,"airDate":"$fecha","posterPath":"/p.jpg","backdropPath":null}"""

    private fun datos(campos: String) =
        DatosWidgets.leer(JSONObject("""{"today":"2026-12-30","failed":[],$campos}"""))

    @Test
    fun `lee una reproduccion a medias con sus nulos`() {
        val item = datos(
            """"continueWatching":[{"mediaType":"movie","tmdbId":7,"title":"Dune","season":null,
               "episode":null,"percent":58,"minutesLeft":null,"posterPath":null,
               "backdropPath":"/b.jpg","logoPath":null}]""",
        ).continuar.single()
        assertEquals("Dune", item.titulo)
        assertEquals(58, item.porcentaje)
        assertNull(item.temporada)
        assertNull(item.minutos)
        assertNull(item.poster)
        assertEquals("/b.jpg", item.fondo)
    }

    @Test
    fun `una seccion nula o ausente queda vacia`() {
        val leidos = datos(""""upNext":null""")
        assertTrue(leidos.teToca.isEmpty())
        assertTrue(leidos.continuar.isEmpty())
        assertNull(leidos.ritmo)
        assertNull(leidos.nivel)
    }

    @Test
    fun `los episodios ya pasados no salen aunque los datos sean de otro dia`() {
        val leidos = datos(""""upcoming":[${episodio(1, "2026-12-29")},${episodio(2, "2026-12-30")}]""")
        assertEquals(listOf(2), leidos.proximosDesde(hoy).map { it.tmdbId })
    }

    @Test
    fun `una cuenta atras vencida pasa al siguiente estreno conocido`() {
        val leidos = datos(
            """"countdown":${episodio(1, "2026-12-29", 1)},
               "upcoming":[${episodio(2, "2026-12-31")},${episodio(3, "2027-01-04", 1)}]""",
        )
        assertEquals(1, leidos.cuentaAtrasDesde(LocalDate.of(2026, 12, 29))?.tmdbId)
        assertEquals(3, leidos.cuentaAtrasDesde(hoy)?.tmdbId)
        assertNull(leidos.cuentaAtrasDesde(LocalDate.of(2027, 2, 1)))
    }

    @Test
    fun `tal dia como hoy solo vale el dia para el que se calculo`() {
        val leidos = datos(""""onThisDay":{"mediaType":"movie","tmdbId":4,"title":"Interstellar","yearsAgo":3,"rating":10}""")
        assertEquals("Interstellar", leidos.talDiaEn(hoy)?.titulo)
        assertNull(leidos.talDiaEn(hoy.plusDays(1)))
    }

    @Test
    fun `Otra recorre las propuestas y vuelve a la primera`() {
        val leidos = datos(""""tonight":[{"mediaType":"movie","tmdbId":1,"title":"A"},{"mediaType":"movie","tmdbId":2,"title":"B"}]""")
        assertEquals(listOf(1, 2, 1), (0..2).map { leidos.propuesta(it)?.tmdbId })
        assertNull(datos(""""tonight":[]""").propuesta(3))
    }

    @Test
    fun `la parte que falla conserva lo ultimo que se supo`() {
        val anterior = JSONObject("""{"upNext":[1],"tonight":[2]}""")
        val nuevo = JSONObject("""{"upNext":null,"tonight":null,"failed":["upNext"]}""")
        val unido = DatosWidgets.conservarFallidas(nuevo, anterior)
        assertEquals("[1]", unido.getJSONArray("upNext").toString())
        assertTrue(unido.isNull("tonight"))
        assertTrue(DatosWidgets.conservarFallidas(JSONObject("""{"level":null,"failed":["level"]}"""), null).isNull("level"))
    }

    @Test
    fun `el calendario del ritmo tiene cinco intensidades`() {
        assertEquals(listOf(0, 1, 2, 3, 4, 4), listOf(0, 1, 2, 3, 4, 9).map(::intensidadDia))
    }

    @Test
    fun `la agenda agrupa por dia y solo pone lo que cabe`() {
        val lista = datos(
            """"upcoming":[${episodio(1, "2026-12-30")},${episodio(2, "2026-12-30")},${episodio(3, "2027-01-02")},${episodio(4, "2027-01-04")}]""",
        ).proximos
        val grande = agendaQueCabe(lista, 354f)
        assertEquals(listOf(1, 2, 3, 4), grande.mapNotNull { (it as? LineaAgenda.Episodio)?.item?.tmdbId })
        assertEquals(3, grande.count { it is LineaAgenda.Dia })

        val pequena = agendaQueCabe(lista, 158f)
        assertEquals(listOf(1), pequena.mapNotNull { (it as? LineaAgenda.Episodio)?.item?.tmdbId })
        // Nunca un día sin ningún episodio debajo.
        for (alto in 100..500 step 10) {
            val lineas = agendaQueCabe(lista, alto.toFloat())
            assertTrue(lineas.isEmpty() || lineas.last() is LineaAgenda.Episodio)
            assertTrue(lineas.all { it.y + it.alto <= alto - 15f })
        }
    }

    @Test
    fun `la escala estrecha recorta contenido antes que letra`() {
        fun escala(tipo: TipoWidget, ancho: Float, alto: Float, pequeno: Boolean = false) =
            escalaWidget(tipo, pequeno, ancho, alto)
        assertEquals(1f, escala(TipoWidget.CONTINUAR, 158f, 158f, pequeno = true), 0.001f)
        assertEquals(1f, escala(TipoWidget.TE_TOCA, 338f, 158f), 0.001f)
        assertEquals(1f, escala(TipoWidget.TE_TOCA, 260f, 200f), 0.001f)
        assertEquals(0.88f, escala(TipoWidget.TE_TOCA, 220f, 300f), 0.001f)
        // Nunca se sale por abajo.
        assertEquals(0.696f, escala(TipoWidget.RITMO, 380f, 110f), 0.001f)
    }

    @Test
    fun `proximos crece en filas y no en letra`() {
        assertEquals(1.15f, escalaWidget(TipoWidget.PROXIMOS, false, 640f, 300f), 0.001f)
        assertEquals(1.893f, escalaWidget(TipoWidget.RITMO, false, 640f, 300f), 0.01f)
    }

    @Test
    fun `la web solo ve la cuenta vinculada al servidor que tiene abierto`() {
        fun user(vinculado: String?, actual: String) =
            JSONObject(estadoWidgets("id-1", "42", vinculado, actual)).opt("user")
        assertEquals("42", user("https://a.com", "https://a.com"))
        assertEquals(JSONObject.NULL, user("https://a.com", "https://b.com"))
        assertEquals(JSONObject.NULL, user(null, "https://b.com"))
        assertEquals("id-1", JSONObject(estadoWidgets("id-1", null, null, "https://a.com")).getString("deviceId"))
    }

    @Test
    fun `lee ritmo nivel y propuesta`() {
        val leidos = datos(
            """"rhythm":{"startDate":"2026-09-07","days":[0,3],"monthMinutes":1120,"streak":12,"longest":31},
               "level":{"level":24,"percent":68,"xpToNextLevel":320,"isMax":false},
               "tonight":[{"mediaType":"movie","tmdbId":1,"title":"Dune","year":"2024","runtimeMins":167,"genres":["Ciencia ficción"],"overview":"Paul"}]""",
        )
        assertEquals(Ritmo(listOf(0, 3), 1120, 12, 31), leidos.ritmo)
        assertEquals(Nivel(24, 68, 320, false), leidos.nivel)
        assertEquals(listOf("Ciencia ficción"), leidos.estaNoche.single().generos)
        assertEquals(167, leidos.estaNoche.single().duracion)
    }
}
