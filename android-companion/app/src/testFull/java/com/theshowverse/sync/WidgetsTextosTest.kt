package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Textos de los widgets, en español y en inglés. */
class WidgetsTextosTest {

    private val es = TextosWidgets(espanol = true)
    private val en = TextosWidgets(espanol = false)
    private val hoy = LocalDate.of(2026, 12, 30) // miércoles

    private fun serie(
        temporada: Int? = 2, episodio: Int? = 4, minutos: Int? = null, porcentaje: Int = 58,
        tituloEpisodio: String? = null, fecha: LocalDate? = null, hace: Int = 0, nota: Double? = null,
    ) = TituloWidget(
        mediaType = "tv", tmdbId = 1, titulo = "Serie", temporada = temporada, episodio = episodio,
        minutos = minutos, porcentaje = porcentaje, tituloEpisodio = tituloEpisodio, fecha = fecha,
        hace = hace, nota = nota,
    )

    private val pelicula = TituloWidget(mediaType = "movie", tmdbId = 2, titulo = "Dune")

    @Test
    fun `continuar viendo`() {
        assertEquals("T2 E4 · Quedan 21 min", es.continuar(serie(minutos = 21), corto = false))
        assertEquals("T2 E4 · 21 min", es.continuar(serie(minutos = 21), corto = true))
        assertEquals("Queda 1 min", es.continuar(pelicula.copy(minutos = 1), corto = false))
        assertEquals("T2 E4 · 58 %", es.continuar(serie(), corto = false))
        assertEquals("S2 E4 · 21 min left", en.continuar(serie(minutos = 21), corto = false))
        assertEquals("1h 30m left", en.continuar(pelicula.copy(minutos = 90), corto = false))
    }

    @Test
    fun `episodios que faltan`() {
        assertEquals("Faltan 5", es.faltan(5))
        assertEquals("Falta 1", es.faltan(1))
        assertEquals("5 left", en.faltan(5))
    }

    @Test
    fun `duraciones`() {
        assertEquals("18 h 40 min", es.duracion(1120))
        assertEquals("2 h", es.duracion(120))
        assertEquals("45 min", es.duracion(45))
        assertEquals("18h 40m", en.duracion(1120))
        assertEquals("45 min", en.duracion(45))
    }

    @Test
    fun `dias de la agenda`() {
        assertEquals("Hoy", es.dia(hoy, hoy))
        assertEquals("Mañana", es.dia(hoy.plusDays(1), hoy))
        assertEquals("Viernes 1", es.dia(hoy.plusDays(2), hoy))
        assertEquals("Viernes 8 de enero", es.dia(hoy.plusDays(9), hoy))
        assertEquals("Tomorrow", en.dia(hoy.plusDays(1), hoy))
        assertEquals("Friday 1", en.dia(hoy.plusDays(2), hoy))
        assertEquals("Friday, January 8", en.dia(hoy.plusDays(9), hoy))
        assertEquals("", es.enDias(hoy.plusDays(1), hoy))
        assertEquals("2 días", es.enDias(hoy.plusDays(2), hoy))
        assertEquals("2 days", en.enDias(hoy.plusDays(2), hoy))
    }

    @Test
    fun `detalle de un episodio por estrenar`() {
        assertEquals("T2 E4 · Solo", es.estreno(serie(tituloEpisodio = "Solo")))
        assertEquals("T2 E4", es.estreno(serie()))
        assertEquals("T4 E1 · Estreno de temporada", es.estreno(serie(4, 1, tituloEpisodio = "Uno")))
        assertEquals("T1 E1 · Estreno de la serie", es.estreno(serie(1, 1)))
        assertEquals("S4 E1 · Season premiere", en.estreno(serie(4, 1)))
    }

    @Test
    fun `cuenta atras`() {
        assertEquals("4" to "días", es.cuenta(hoy.plusDays(4), hoy))
        assertEquals("1" to "día", es.cuenta(hoy.plusDays(1), hoy))
        assertEquals("Hoy" to "", es.cuenta(hoy, hoy))
        assertEquals("1" to "day", en.cuenta(hoy.plusDays(1), hoy))
        assertEquals("Temporada 3 · dom 3", es.cuentaDetalle(serie(3, 1, fecha = hoy.plusDays(4)), hoy))
        assertEquals("T3 E2 · vie 8 ene", es.cuentaDetalle(serie(3, 2, fecha = hoy.plusDays(9)), hoy))
        assertEquals("Season 3 · Sun 3", en.cuentaDetalle(serie(3, 1, fecha = hoy.plusDays(4)), hoy))
        assertEquals("S3 E2 · Fri, Jan 8", en.cuentaDetalle(serie(3, 2, fecha = hoy.plusDays(9)), hoy))
    }

    @Test
    fun `episodios de la semana`() {
        val cerca = List(4) { serie(fecha = hoy.plusDays(it.toLong())) }
        assertEquals("4 esta semana", es.estaSemana(cerca + serie(fecha = hoy.plusDays(7)), hoy))
        assertEquals("", es.estaSemana(listOf(serie(fecha = hoy.plusDays(9))), hoy))
        // El servidor manda seis como mucho: puede haber más.
        assertEquals("6+ this week", en.estaSemana(List(6) { serie(fecha = hoy) }, hoy))
    }

    @Test
    fun `esta noche junta solo lo que se sabe`() {
        val dune = pelicula.copy(anio = "2024", duracion = 167, generos = listOf("Ciencia ficción", "Aventura"))
        assertEquals("2024 · 2 h 47 min · Ciencia ficción", es.ficha(dune))
        assertEquals("2024", es.ficha(pelicula.copy(anio = "2024")))
        assertEquals("", es.ficha(pelicula))
    }

    @Test
    fun `ritmo y nivel`() {
        assertEquals("Diciembre", es.mes(hoy))
        assertEquals("December", en.mes(hoy))
        assertEquals("día seguido", es.racha(1))
        assertEquals("días seguidos", es.racha(0))
        assertEquals("day streak", en.racha(12))
        assertEquals("320 XP para el nivel 25", es.nivel(Nivel(24, 68, 320, false)))
        assertEquals("Nivel máximo", es.nivel(Nivel(100, 100, 0, true)))
        assertEquals("1,320 XP to level 25", en.nivel(Nivel(24, 68, 1320, false)))
    }

    @Test
    fun `tal dia como hoy`() {
        assertEquals("Hoy hace 3 años · Le diste un 10", es.talDia(serie(hace = 3, nota = 10.0)))
        assertEquals("Hoy hace 1 año", es.talDia(serie(hace = 1)))
        assertEquals("Hoy hace 2 años · Le diste un 8,5", es.talDia(serie(hace = 2, nota = 8.5)))
        assertEquals("3 years ago today · You rated it 8.5", en.talDia(serie(hace = 3, nota = 8.5)))
    }

    @Test
    fun `cada widget tiene nombre y texto sin contenido en los dos idiomas`() {
        for (tipo in TipoWidget.entries) for (textos in listOf(es, en)) {
            assertTrue(textos.nombre(tipo).isNotBlank())
            assertTrue(textos.vacio(tipo).isNotBlank())
        }
    }
}
