package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScreenHeuristicsTest {

    @Test
    fun playLabelMatchesCommonVariantsAndLanguages() {
        assertTrue(ScreenHeuristics.isPlayLabel("Reproducir"))
        assertTrue(ScreenHeuristics.isPlayLabel("PLAY"))
        assertTrue(ScreenHeuristics.isPlayLabel("Ver ahora"))
        assertTrue(ScreenHeuristics.isPlayLabel("Reanudar"))
        assertTrue(ScreenHeuristics.isPlayLabel("Continuar viendo"))
        assertTrue(ScreenHeuristics.isPlayLabel("Reproducir T1:E1"))
        assertTrue(ScreenHeuristics.isPlayLabel("Watch now"))
        assertFalse(ScreenHeuristics.isPlayLabel("Stranger Things"))
        assertFalse(ScreenHeuristics.isPlayLabel(""))
        assertFalse(ScreenHeuristics.isPlayLabel(null))
    }

    @Test
    fun detailSignalsRecognizeTypicalDetailPageElements() {
        assertTrue(ScreenHeuristics.isDetailSignal("Añadir a Mi lista"))
        assertTrue(ScreenHeuristics.isDetailSignal("Descargar"))
        assertTrue(ScreenHeuristics.isDetailSignal("Tráiler"))
        assertTrue(ScreenHeuristics.isDetailSignal("Episodios"))
        assertTrue(ScreenHeuristics.isDetailSignal("Temporada 1"))
        assertTrue(ScreenHeuristics.isDetailSignal("1 h 32 min"))
        assertTrue(ScreenHeuristics.isDetailSignal("45 min"))
        assertTrue(ScreenHeuristics.isDetailSignal("16+"))
        assertTrue(ScreenHeuristics.isDetailSignal("TV-MA"))
        // Etiquetas propias de la ficha de Prime Video.
        assertTrue(ScreenHeuristics.isDetailSignal("Watchlist"))
        assertTrue(ScreenHeuristics.isDetailSignal("Incluido con Prime"))
        assertTrue(ScreenHeuristics.isDetailSignal("Comprar"))
        assertTrue(ScreenHeuristics.isDetailSignal("Alquilar"))
        assertTrue(ScreenHeuristics.isDetailSignal("X-Ray"))
        // Señales robustas de Prime: nota IMDb, año suelto y badges de calidad.
        assertTrue(ScreenHeuristics.isDetailSignal("IMDb 8,1"))
        assertTrue(ScreenHeuristics.isDetailSignal("2023"))
        assertTrue(ScreenHeuristics.isDetailSignal("4K UHD"))
        assertTrue(ScreenHeuristics.isDetailSignal("HDR"))
        assertTrue(ScreenHeuristics.isDetailSignal("Dolby Vision"))
        assertFalse(ScreenHeuristics.isDetailSignal("The Boys"))
        assertFalse(ScreenHeuristics.isDetailSignal(""))
    }

    @Test
    fun playViewIdRecognizesIconOnlyPlayButtons() {
        assertTrue(ScreenHeuristics.isPlayViewId("com.amazon.avod.thirdpartyclient:id/play_button"))
        assertTrue(ScreenHeuristics.isPlayViewId("com.wbd.stream:id/btn_play_main"))
        assertTrue(ScreenHeuristics.isPlayViewId("app:id/play"))
        assertFalse(ScreenHeuristics.isPlayViewId("com.amazon.avod:id/player_settings"))
        assertFalse(ScreenHeuristics.isPlayViewId(null))
        assertFalse(ScreenHeuristics.isPlayViewId(""))
    }

    @Test
    fun rejectsNavigationAndPlatformChromeAsTitles() {
        // Cromo de navegación/sistema que Prime Video emitía como candidatos.
        assertFalse(ScreenHeuristics.isLikelyTitle("Back"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Atrás"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Cargando…"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Reproductor de vídeo"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Reproduciendo vídeo"))
        // Nombres de plataforma a secas.
        assertFalse(ScreenHeuristics.isLikelyTitle("Amazon Prime Video"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Max"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Netflix"))
        // Títulos reales que se parecen pero SÍ deben pasar.
        assertTrue(ScreenHeuristics.isLikelyTitle("Off Campus"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Secretos compartidos"))
    }

    @Test
    fun looksLikeDetailFromPlayButtonOrEnoughSignals() {
        // Netflix: botón de reproducir reconocido → ficha.
        assertTrue(ScreenHeuristics.looksLikeDetail(sawPlay = true, detailSignals = 0))
        // Prime/Max: sin botón reconocido pero con varias señales de detalle → ficha.
        assertTrue(ScreenHeuristics.looksLikeDetail(sawPlay = false, detailSignals = 2))
        assertTrue(ScreenHeuristics.looksLikeDetail(sawPlay = false, detailSignals = 5))
        // Home/grid: ni botón ni señales suficientes → NO ficha.
        assertFalse(ScreenHeuristics.looksLikeDetail(sawPlay = false, detailSignals = 1))
        assertFalse(ScreenHeuristics.looksLikeDetail(sawPlay = false, detailSignals = 0))
    }

    @Test
    fun likelyTitleFiltersUiNoiseButAcceptsRealTitles() {
        assertTrue(ScreenHeuristics.isLikelyTitle("Stranger Things"))
        assertTrue(ScreenHeuristics.isLikelyTitle("The Boys"))
        assertTrue(ScreenHeuristics.isLikelyTitle("La Casa de Papel"))
        // Botones y señales de ficha no son títulos.
        assertFalse(ScreenHeuristics.isLikelyTitle("Reproducir"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Añadir a Mi lista"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Temporada 1"))
        assertFalse(ScreenHeuristics.isLikelyTitle("1 h 32 min"))
        // Ruido de UI / sinopsis.
        assertFalse(ScreenHeuristics.isLikelyTitle("Inicio"))
        assertFalse(
            ScreenHeuristics.isLikelyTitle(
                "Una sinopsis muy larga que claramente no es un título porque tiene demasiadas palabras seguidas",
            ),
        )
        assertFalse(ScreenHeuristics.isLikelyTitle("2024"))
        assertFalse(ScreenHeuristics.isLikelyTitle(""))
    }

    @Test
    fun betterDetailPrefersTheRealFichaOverEmptyOverlays() {
        // Caso del bug real de Prime: la ficha (muchas señales) DEBE ganar al overlay
        // "Prime Video Controlador de ventana" y a la pantalla de recientes (0 señales).
        // ficha: looksDetail=true, signals=5, cands=3   ·   overlay: false, 0, 1
        assertTrue(
            ScreenHeuristics.isBetterDetail(true, 5, 3, false, 0, 1),
        )
        assertFalse(
            ScreenHeuristics.isBetterDetail(false, 0, 1, true, 5, 3),
        )
        // Recientes (0 señales, 3 candidatos "Cerrar todo/YouTube/Mis archivos") no gana
        // a la ficha.
        assertFalse(
            ScreenHeuristics.isBetterDetail(false, 0, 3, true, 4, 2),
        )
    }

    @Test
    fun betterDetailBreaksTiesBySignalsThenCandidates() {
        // A igualdad de "parece ficha", gana la de más señales de detalle.
        assertTrue(ScreenHeuristics.isBetterDetail(true, 4, 1, true, 2, 3))
        assertFalse(ScreenHeuristics.isBetterDetail(true, 2, 3, true, 4, 1))
        // A igualdad de señales, gana la de más candidatos de título.
        assertTrue(ScreenHeuristics.isBetterDetail(true, 3, 4, true, 3, 2))
        // Empate total: no es estrictamente mejor.
        assertFalse(ScreenHeuristics.isBetterDetail(true, 3, 2, true, 3, 2))
    }

    @Test
    fun crunchyrollDetailPlayButtonsAreRecognized() {
        assertTrue(ScreenHeuristics.isPlayLabel("EMPEZAR A VER T1 E1"))
        assertTrue(ScreenHeuristics.isPlayLabel("Comenzar a ver T1 E1"))
        assertTrue(ScreenHeuristics.isPlayLabel("CONTINUAR VIENDO T1 E5"))
        assertTrue(ScreenHeuristics.isPlayLabel("Start watching S1 E1"))
        assertTrue(ScreenHeuristics.isPlayLabel("Continue watching S1 E3"))
        assertTrue(ScreenHeuristics.isDetailSignal("Añadir a Crunchylista"))
        assertTrue(ScreenHeuristics.isDetailSignal("Lista de seguimiento"))
    }

    @Test
    fun episodeRowsGenresAndCastButtonsAreNotTitles() {
        // Filas de la lista de episodios: ni título ni señal de ficha (la portada
        // de Crunchyroll las muestra en "Seguir viendo").
        assertFalse(ScreenHeuristics.isLikelyTitle("T1 E3 - El fin del viaje"))
        assertFalse(ScreenHeuristics.isLikelyTitle("E12 - La promesa"))
        assertFalse(ScreenHeuristics.isLikelyTitle("S1:E3 Pilot"))
        assertFalse(ScreenHeuristics.isDetailSignal("E12 - La promesa"))
        // Géneros e idiomas.
        assertFalse(ScreenHeuristics.isLikelyTitle("Acción, Aventura, Fantasía"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Sub | Dob"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Anime"))
        assertFalse(ScreenHeuristics.isDetailSignal("Sub | Dob"))
        // Botones de icono.
        assertFalse(ScreenHeuristics.isLikelyTitle("Transmitir"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Chromecast"))
        // Títulos de verdad siguen pasando, aunque empiecen por S o T y un número.
        assertTrue(ScreenHeuristics.isLikelyTitle("Frieren"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Se7en"))
        assertTrue(ScreenHeuristics.isLikelyTitle("T2 Trainspotting"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Dan Da Dan"))
    }

    @Test
    fun `las temporadas y los episodios delatan una serie`() {
        assertTrue(ScreenHeuristics.isSeriesSignal("Temporada 6"))
        assertTrue(ScreenHeuristics.isSeriesSignal("Season 2"))
        assertTrue(ScreenHeuristics.isSeriesSignal("Episodios"))
        assertTrue(ScreenHeuristics.isSeriesSignal("16 episodios"))
        assertTrue(ScreenHeuristics.isSeriesSignal("T6 E9 - Vuelta al trabajo"))
        // Una película no trae nada de esto, aunque lleve números en el nombre.
        assertFalse(ScreenHeuristics.isSeriesSignal("La clave del éxito"))
        assertFalse(ScreenHeuristics.isSeriesSignal("John Wick: Capítulo 2"))
        assertFalse(ScreenHeuristics.isSeriesSignal("1 h 58 min"))
        // Descripción de una tarjeta del carrusel, no la etiqueta de la ficha.
        assertFalse(ScreenHeuristics.isSeriesSignal("Season 1. Prime Video"))
        assertFalse(ScreenHeuristics.isSeriesSignal("Temporada 2. Incluido con Prime"))
        assertTrue(ScreenHeuristics.isSeriesSignal("Temporada 1, Episodio 3"))
        assertFalse(ScreenHeuristics.isSeriesSignal(null))
    }

    @Test
    fun `las pestanas de Prime Video no son titulos`() {
        assertFalse(ScreenHeuristics.isLikelyTitle("Suscripciones"))
        assertFalse(ScreenHeuristics.isLikelyTitle("Prime"))
        assertTrue(ScreenHeuristics.isLikelyTitle("La clave del éxito"))
    }

    @Test
    fun `los controles del reproductor de Netflix no son titulos`() {
        for (t in listOf("Brillo", "Adelantar 10 segundos", "Retrasar 10 segundos", "Pausar",
            "Calificación", "Desplazarse hacia arriba", "Mostrar controles", "Sin sonido",
            "Me encanta", "No es para mí")) {
            assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        }
        val reproductor = listOf("Retrasar 10 segundos", "Adelantar 10 segundos", "Brillo", "Pausar")
        assertTrue(reproductor.count { ScreenHeuristics.isPlayerControl(it) } >= ScreenHeuristics.MIN_PLAYER_CONTROLS)
        // La vista previa de una ficha (tráiler) no es el reproductor.
        val ficha = listOf("Mostrar controles", "Sin sonido", "The Blacklist")
        assertTrue(ficha.count { ScreenHeuristics.isPlayerControl(it) } < ScreenHeuristics.MIN_PLAYER_CONTROLS)
    }

    @Test
    fun `filas de episodios y recomendaciones de Netflix no son titulos`() {
        for (t in listOf("5. Pastorcito alpino", "17. Iván (N.° 88)", "Porque has visto Jujutsu Kaisen",
            "1 notificación nueva. Visualiza y administra las notificaciones.",
            "2 Emmy · 86 premios · 237 nominaciones")) {
            assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        }
        assertTrue(ScreenHeuristics.isSeriesSignal("5. Pastorcito alpino"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Better Call Saul"))
        assertTrue(ScreenHeuristics.isLikelyTitle("The Blacklist"))
    }

    @Test
    fun `pestanas y controles de Prime Video y Disney+ no son titulos`() {
        for (t in listOf("Mi espacio", "Para ti", "Búsqueda", "Comparte", "Velocidad, 1x",
            "Enviar; desconectado", "conectar al dispositivo de envío", "Rick Hoffman portrays Louis Litt",
            "Retroceder 10 s")) {
            assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        }
        assertTrue(ScreenHeuristics.isPlayerControl("Velocidad, 1x"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Suits"))
    }

    @Test
    fun `el logo de la ficha de Disney+ es su titulo y los episodios no`() {
        assertTrue(ScreenHeuristics.isDetailTitleViewId("com.disney.disneyplus:id/detailLogoImage"))
        for (id in listOf(
            "com.disney.disneyplus:id/detailEpisodeTitle", "com.disney.disneyplus:id/titleView",
            "com.disney.disneyplus:id/detailPageMetadataTextView", "com.disney.disneyplus:id/profileName",
            "com.disney.disneyplus:id/shelfTitle", null,
        )) {
            assertFalse(id.toString(), ScreenHeuristics.isDetailTitleViewId(id))
        }
        // La ficha de Disney+ (tablet, español): señales de sobra para ser ficha.
        val signals = listOf("TRÁILER", "DESCARGAR", "EXTRAS", "DETALLES", "2011", "6+")
            .count { ScreenHeuristics.isDetailSignal(it) }
        assertTrue(ScreenHeuristics.looksLikeDetail(false, signals))
        assertFalse(ScreenHeuristics.isLikelyTitle("Hulu"))
    }

    @Test
    fun `el perfil de Disney+ no es la ficha`() {
        assertTrue(ScreenHeuristics.isProfileViewId("com.disney.disneyplus:id/profileName"))
        assertTrue(ScreenHeuristics.isProfileViewId("com.disney.disneyplus:id/sideMenuProfile"))
        assertFalse(ScreenHeuristics.isProfileViewId("com.disney.disneyplus:id/detailLogoImage"))
        assertFalse(ScreenHeuristics.isProfileViewId(null))
    }

    @Test
    fun `el boton de la lista de Disney+ nombra el titulo`() {
        assertEquals("The Punisher", ScreenHeuristics.titleFromWatchlistLabel(
            "Selecciona esta opción para añadir The Punisher a tu lista."))
        assertEquals("This Is Us: La serie", ScreenHeuristics.titleFromWatchlistLabel(
            "Selecciona esta opción para eliminar This Is Us: La serie de tu lista."))
        assertNull(ScreenHeuristics.titleFromWatchlistLabel("Añadir a mi lista"))
        assertNull(ScreenHeuristics.titleFromWatchlistLabel(null))
    }

    @Test
    fun `Disney da el año de la ficha en la descripcion del contenedor`() {
        // uiautomator, 2026-12-06: el TextView «1995 • …» no sale en el árbol de
        // accesibilidad, solo la descripción del contenedor.
        val d = "9+, HD, 5.1, Subtítulos y subtítulos descriptivos, Audiodescripción, 1995, 1 h 43 min, Drama, Comedia romántica"
        assertEquals(1995, ScreenHeuristics.releaseYearFromDescription(d))
        assertEquals(2017, ScreenHeuristics.releaseYearFromDescription("2017, 2 temporadas, Drama"))
        assertNull(ScreenHeuristics.releaseYearFromDescription("Mientras dormías, 1995 estrenos, Drama"))
        assertNull(ScreenHeuristics.releaseYearFromDescription(null))
    }

    @Test
    fun `la ficha de Letterboxd da su titulo, su año y cuenta como ficha`() {
        // Textos e ids reales de la ficha de la app (uiautomator, 2026-12-02).
        assertTrue(ScreenHeuristics.isDetailTitleViewId("com.letterboxd.letterboxd:id/title_view_main"))
        assertFalse(ScreenHeuristics.isDetailTitleViewId("com.letterboxd.letterboxd:id/title_view"))
        assertFalse(ScreenHeuristics.isDetailTitleViewId("com.letterboxd.letterboxd:id/director_view"))
        assertEquals(2024, ScreenHeuristics.releaseYearFromViewId("com.letterboxd.letterboxd:id/release_year_label", "2024"))
        assertNull(ScreenHeuristics.releaseYearFromViewId("com.letterboxd.letterboxd:id/release_year_label_separator", "\u00a0·\u00a0"))
        assertNull(ScreenHeuristics.releaseYearFromViewId("com.letterboxd.letterboxd:id/runtime_view", "2024"))
        assertNull(ScreenHeuristics.releaseYearFromViewId(null, "2024"))
        assertTrue(ScreenHeuristics.isDetailSignal("167 mins"))
        val signals = listOf("2024", "DIRECTED BY", "TRAILER", "167 mins", "RATINGS")
            .count { ScreenHeuristics.isDetailSignal(it) }
        assertTrue(ScreenHeuristics.looksLikeDetail(false, signals))
        assertTrue(ScreenHeuristics.isLikelyTitle("Dune: Part Two"))
        assertFalse(Platforms.readsPlayerScreen("com.letterboxd.letterboxd"))
        assertEquals("Letterboxd", Platforms.nameFor("com.letterboxd.letterboxd"))
    }

    @Test
    fun `la linea de metadatos de la ficha se reconoce por su id`() {
        assertTrue(ScreenHeuristics.isDetailMetadataViewId("com.disney.disneyplus:id/detailPageMetadataTextView"))
        assertFalse(ScreenHeuristics.isDetailMetadataViewId("com.disney.disneyplus:id/cardTitle"))
        assertFalse(ScreenHeuristics.isDetailMetadataViewId(null))
    }

    @Test
    fun `el año sale de la linea de metadatos de la ficha`() {
        assertEquals(2017, ScreenHeuristics.releaseYearFrom("2017 – 2019 • 2 temporadas • 16+"))
        assertEquals(2023, ScreenHeuristics.releaseYearFrom("2023 • 1 h 52 min • Acción"))
        assertEquals(2016, ScreenHeuristics.releaseYearFrom("2016- • 6 temporadas"))
        // Un título que empieza por un número no es la línea de metadatos.
        assertEquals(1995, ScreenHeuristics.releaseYearFrom("Comedia • 1995 • 1 h 43 min"))
        assertEquals(1995, ScreenHeuristics.releaseYearFrom("Película • 1995"))
        // La descripción de una tarjeta de fondo no es la ficha: no da año.
        assertNull(ScreenHeuristics.releaseYearFrom("Lanzamiento: 1995."))
        assertNull(ScreenHeuristics.releaseYearFrom("9+  1995 • Drama"))
        assertNull(ScreenHeuristics.releaseYearFrom("Mientras dormías 1995"))
        assertNull(ScreenHeuristics.releaseYearFrom("1917"))
        assertNull(ScreenHeuristics.releaseYearFrom("2001: Una odisea del espacio"))
        assertNull(ScreenHeuristics.releaseYearFrom("Temporada 2"))
    }

    @Test
    fun `el reproductor en pausa muestra reproducir y no pausa`() {
        assertTrue(ScreenHeuristics.playerPaused(listOf("Suits", "Reproducir", "Retroceder 10 s")))
        assertFalse(ScreenHeuristics.playerPaused(listOf("Suits", "Pausa", "Retroceder 10 s")))
        assertFalse(ScreenHeuristics.playerPaused(listOf("Suits")))
    }

    @Test
    fun `carruseles y etiquetas de la ficha de Prime Video no son titulos`() {
        for (t in listOf("Otros clientes también vieron", "Películas dramáticas", "TODOS", "( 23 episodios)",
            "( 16 episodios)", "Estreno", "Relacionado", "NUEVA SERIE", "#1 en España", "Se incluye con Prime",
            "Se aplican términos", "Lanzamientos", "Calificada 16+", "Volver a ver episodio 9",
            "Descargar episodio 9", "Descargar T1", "Descargar T6")) {
            assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        }
        assertTrue(ScreenHeuristics.isSeriesSignal("( 16 episodios)"))
        for (t in listOf("Suits", "La clave del éxito", "The Mentalist", "El Hobbit: Un viaje inesperado", "Interstellar")) {
            assertTrue(t, ScreenHeuristics.isLikelyTitle(t))
        }
    }

    @Test
    fun `botones y tarjetas de la ficha de Prime Video no son titulos`() {
        for (t in listOf("Volver a empezar", "NUEVA PELÍCULA", "MEJOR VALORADO", "EL MEJOR ANIME",
            "Más opciones para disfrutar", "Carrie (2013). Prime Video", "Viernes 13. Prime Video",
            "Descargar 2. Cuentas a Pagar a tu dispositivo", "Estuvo 8 semanas en el Top 10",
            "N .º 4 en películas de anime", "Ganadora de 6 OSCAR®", "17 agosto a. m.",
            "Amazon Originals y Exclusivos", "Títulos europeos populares", "TV en directo")) {
            assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        }
        for (t in listOf("Shutter Island", "LA ASISTENTA", "Hereditary", "Your name", "Dune")) {
            assertTrue(t, ScreenHeuristics.isLikelyTitle(t))
        }
    }

    @Test
    fun `el reproductor de Prime se reconoce por la velocidad, X-Ray o un anuncio`() {
        assertTrue(ScreenHeuristics.isPlayerScreen(listOf("Suits", "Velocidad, 1x")))
        assertTrue(ScreenHeuristics.isPlayerScreen(listOf("Rick Hoffman portrays Louis Litt")))
        assertTrue(ScreenHeuristics.isPlayerScreen(listOf("Anuncio", "0:25")))
        assertTrue(ScreenHeuristics.isPlayerScreen(listOf("Retroceder 10 segundos", "Avanzar 10 segundos")))
        assertFalse(ScreenHeuristics.isPlayerScreen(listOf("Suits", "Reproducir", "Descargar T6", "AD", "Volver a empezar")))
        assertTrue(ScreenHeuristics.isAdText("Anuncio 1 de 2"))
        assertTrue(ScreenHeuristics.isAdText("Ad 1 of 2"))
        assertFalse(ScreenHeuristics.isAdText("AD"))
    }

    @Test
    fun elDestacadoDeLaPortadaNoEsUnaFicha() {
        // Destacado de Netflix: «Reproducir», «Mi lista», «Más información», «7
        // temporadas». Antes contaba como la ficha de One Piece.
        assertTrue(ScreenHeuristics.isBrowseSignal("Más información"))
        assertTrue(ScreenHeuristics.isBrowseSignal("Seguir viendo para Pablo"))
        assertTrue(ScreenHeuristics.isBrowseSignal("Nuevo y popular"))
        assertTrue(ScreenHeuristics.isBrowseSignal("Top 10 series en España hoy"))
        assertFalse(ScreenHeuristics.isBrowseSignal("Breaking Bad"))
        assertFalse(ScreenHeuristics.isBrowseSignal("Reproducir"))
        assertFalse(ScreenHeuristics.isDetailSignal("Más información"))
        assertTrue(ScreenHeuristics.isBrowseScreen(browseSignals = 2, strongDetailSignals = 0))
        assertTrue(ScreenHeuristics.isBrowseScreen(browseSignals = 1, strongDetailSignals = 1))
        // Portada con varias filas cuyas tarjetas traen «Compartir» o «Episodios».
        assertTrue(ScreenHeuristics.isBrowseSignal("Episodios e información"))
        assertTrue(ScreenHeuristics.isBrowseScreen(browseSignals = 3, strongDetailSignals = 2))
    }

    @Test
    fun laFichaSigueSiendoFichaAunqueAsomeLaBarraDePestanas() {
        assertTrue(ScreenHeuristics.isStrongDetailSignal("Episodios"))
        assertTrue(ScreenHeuristics.isStrongDetailSignal("Temporada 2"))
        assertTrue(ScreenHeuristics.isStrongDetailSignal("Más títulos similares"))
        assertTrue(ScreenHeuristics.isStrongDetailSignal("Descargar T1:E1"))
        assertFalse(ScreenHeuristics.isStrongDetailSignal("Mi lista"))
        assertFalse(ScreenHeuristics.isStrongDetailSignal("7 temporadas"))
        assertFalse(ScreenHeuristics.isBrowseScreen(browseSignals = 1, strongDetailSignals = 3))
        assertFalse(ScreenHeuristics.isBrowseScreen(browseSignals = 0, strongDetailSignals = 0))
    }

    @Test
    fun elTituloDeLaTarjetaPulsada() {
        assertEquals("Breaking Bad", ScreenHeuristics.clickedTitle(listOf("Breaking Bad, T5:E3, Reanudar")))
        assertEquals("Breaking Bad", ScreenHeuristics.clickedTitle(listOf("Reanudar Breaking Bad")))
        assertEquals("One Piece", ScreenHeuristics.clickedTitle(listOf("Reproducir", "One Piece")))
        assertNull(ScreenHeuristics.clickedTitle(listOf("Reproducir")))
        assertNull(ScreenHeuristics.clickedTitle(listOf("Más información")))
        assertNull(ScreenHeuristics.clickedTitle(emptyList()))
    }

    private fun level(vararg texts: String, list: Boolean = false, row: Boolean = false) =
        ScreenHeuristics.ClickLevel(texts.toList(), isList = list, isRow = row)

    @Test
    fun clickedCardTakesTheTitleFromTheTappedCardNotTheRow() {
        // Botón de reproducir de la 4.ª tarjeta de «Seguir viendo»: el título está
        // en otro hijo de la tarjeta; la fila de encima empieza por Breaking Bad.
        val card = ScreenHeuristics.clickedCard(
            listOf(
                level("Reproducir"),
                level("Outlander", "T2:E7", "Reproducir"),
                level(list = true, row = true),
            ),
        )
        assertEquals("Outlander", card.title)
    }

    @Test
    fun clickedCardStopsAtTheRowWithoutTakingAnotherCard() {
        val card = ScreenHeuristics.clickedCard(
            listOf(level("Reproducir"), level(), level(list = true, row = true)),
        )
        assertNull(card.title)
        assertTrue(card.insideRow)
    }

    @Test
    fun clickedCardTreatsAnAncestorWithManyTitlesAsAList() {
        val card = ScreenHeuristics.clickedCard(
            listOf(level("Reproducir"), level("Breaking Bad", "One Piece", "Dark", "Outlander")),
        )
        assertNull(card.title)
        assertTrue(card.insideRow)
    }

    @Test
    fun clickedCardOnTheBillboardIsNotInsideARow() {
        // «Reproducir» del destacado: sube hasta la lista vertical de la portada.
        val card = ScreenHeuristics.clickedCard(
            listOf(level("Reproducir"), level("Mi lista", "Más información"), level(list = true)),
        )
        assertNull(card.title)
        assertFalse(card.insideRow)
    }

    @Test
    fun clickedCardKeepsTheTitleOfTheTappedElement() {
        val card = ScreenHeuristics.clickedCard(listOf(level("Breaking Bad, T5:E3, Reanudar")))
        assertEquals("Breaking Bad", card.title)
    }

    @Test
    fun clickedTitleCutsTheEpisodeAndProgressOffTheCardDescription() {
        assertEquals("Outlander", ScreenHeuristics.clickedTitle(listOf("Outlander T2:E7 La batalla")))
        assertEquals("Outlander", ScreenHeuristics.clickedTitle(listOf("Outlander: Temporada 2 Episodio 7")))
        assertEquals("Dark", ScreenHeuristics.clickedTitle(listOf("Dark Quedan 34 min")))
        assertEquals("The Office", ScreenHeuristics.clickedTitle(listOf("Reanudar The Office S3 E5")))
        assertEquals("Breaking Bad", ScreenHeuristics.clickedTitle(listOf("Breaking Bad (T2:E7)")))
        // Un texto que empieza por el episodio no es un título.
        assertNull(ScreenHeuristics.clickedTitle(listOf("T2:E7 La batalla")))
        // Números que son parte del título se quedan.
        assertEquals("The 100", ScreenHeuristics.clickedTitle(listOf("The 100")))
    }

    @Test
    fun singleTitleOnlyWhenTheCardAreaHasOne() {
        assertEquals("Outlander", ScreenHeuristics.singleTitle(listOf("Reproducir", "Outlander", "T2:E7")))
        assertNull(ScreenHeuristics.singleTitle(listOf("Outlander", "Breaking Bad")))
        assertNull(ScreenHeuristics.singleTitle(listOf("Reproducir", "34 min")))
    }

    @Test
    fun clickedCardWithoutReachingAListDoesNotKnowItIsOutsideARow() {
        // Subida cortada antes de llegar a ninguna lista: ni fila ni portada
        // confirmadas, así que el título del destacado no vale.
        val card = ScreenHeuristics.clickedCard(listOf(level("Reproducir"), level(), level()))
        assertNull(card.title)
        assertFalse(card.reachedList)
        val billboard = ScreenHeuristics.clickedCard(listOf(level("Reproducir"), level(list = true)))
        assertTrue(billboard.reachedList)
        assertFalse(billboard.insideRow)
    }

    @Test
    fun `una lista que repite años, días o duraciones no es una ficha`() {
        // Letterboxd, Diario: cada fila trae su día («2», «30», «29»), que casaba
        // con la edad, y con eso pasaba por ficha («Popular» salía como título).
        val diary = listOf("2", "30", "30", "29", "31", "16", "17", "10")
        val kinds = diary.mapNotNull { ScreenHeuristics.repeatableKind(it) }
        assertTrue(kinds.all { it == ScreenHeuristics.RepeatableKind.RATING })
        assertTrue(ScreenHeuristics.isListScreen(false, diary.toSet().size, strongDetailSignals = 0, seriesSignals = 0))
        assertEquals(ScreenHeuristics.RepeatableKind.YEAR, ScreenHeuristics.repeatableKind(" 2024 "))
        assertEquals(ScreenHeuristics.RepeatableKind.RUNTIME, ScreenHeuristics.repeatableKind("167 mins"))
        assertNull(ScreenHeuristics.repeatableKind("Skyfall 2012"))
        // La ficha trae su año y su edad una vez.
        assertFalse(ScreenHeuristics.isListScreen(false, 1, strongDetailSignals = 0, seriesSignals = 0))
        assertFalse(ScreenHeuristics.isListScreen(false, 2, strongDetailSignals = 0, seriesSignals = 0))
        // Con reproducir, con lo propio de una ficha o con temporadas, la lista de
        // episodios (una duración por fila) no la convierte en lista.
        assertFalse(ScreenHeuristics.isListScreen(true, 5, strongDetailSignals = 0, seriesSignals = 0))
        assertFalse(ScreenHeuristics.isListScreen(false, 5, strongDetailSignals = 2, seriesSignals = 0))
        assertFalse(ScreenHeuristics.isListScreen(false, 5, strongDetailSignals = 0, seriesSignals = 1))
    }

    @Test
    fun `la barra de navegación de la app no da títulos`() {
        assertTrue(ScreenHeuristics.isNavigationViewId("com.letterboxd.letterboxd:id/nav_popular"))
        assertTrue(ScreenHeuristics.isNavigationViewId("com.x:id/bottom_navigation_item"))
        assertFalse(ScreenHeuristics.isNavigationViewId("com.letterboxd.letterboxd:id/title_view_main"))
        assertFalse(ScreenHeuristics.isNavigationViewId("com.disney.disneyplus:id/detailLogoImage"))
        assertFalse(ScreenHeuristics.isNavigationViewId(null))
    }

    @Test
    fun `una app con título anclado solo da fichas con ese título`() {
        // Sin ancla aprendida: manda la heurística de siempre.
        assertTrue(ScreenHeuristics.acceptsDetail(looksLikeDetail = true, sureTitle = false, anchoredApp = false))
        // Con ancla (Letterboxd «title_view_main», Disney+ «detailLogoImage»): una
        // pantalla sin ella no es una ficha aunque lo parezca.
        assertFalse(ScreenHeuristics.acceptsDetail(looksLikeDetail = true, sureTitle = false, anchoredApp = true))
        assertTrue(ScreenHeuristics.acceptsDetail(looksLikeDetail = true, sureTitle = true, anchoredApp = true))
        // Lo que no parece ficha sigue sin serlo.
        assertFalse(ScreenHeuristics.acceptsDetail(looksLikeDetail = false, sureTitle = true, anchoredApp = true))
    }

    @Test
    fun `Prime el año va en un nodo suelto tras Estreno`() {
        assertEquals(2016, ScreenHeuristics.releaseYearAfterLabel("Estreno", "2016"))
        assertEquals(2001, ScreenHeuristics.releaseYearAfterLabel("Released", " 2001 "))
        assertEquals(1995, ScreenHeuristics.releaseYearAfterLabel("Lanzamientos", "1995"))
        assertEquals(1995, ScreenHeuristics.releaseYearAfterLabel("Fecha de estreno", "1995"))
        assertEquals(1995, ScreenHeuristics.releaseYearAfterLabel("Release date", "1995"))
        assertNull(ScreenHeuristics.releaseYearAfterLabel("Reparto", "2016"))
        assertNull(ScreenHeuristics.releaseYearAfterLabel("Estreno", "1 h 40 min"))
        assertNull(ScreenHeuristics.releaseYearAfterLabel(null, "2016"))
    }

    @Test
    fun watchlistBadgeIsNotATitle() {
        // Insignia de las tarjetas relacionadas de Prime Video.
        assertFalse(ScreenHeuristics.isLikelyTitle("En Mi lista"))
    }

    @Test
    fun titleLogoIsAWideImageInTheTopHalf() {
        // Logo de «Harry Potter» en Prime Video: [168,518][601,707] en 1080x2400.
        assertTrue(ScreenHeuristics.isTitleLogo("android.widget.ImageView", 168, 518, 601, 707, 2400))
        // Una insignia pequeña no es el logo.
        assertFalse(ScreenHeuristics.isTitleLogo("android.widget.ImageView", 764, 1668, 829, 1685, 2400))
        // Ni una imagen en la mitad de abajo (carrusel), ni una cuadrada (póster).
        assertFalse(ScreenHeuristics.isTitleLogo("android.widget.ImageView", 168, 1500, 601, 1690, 2400))
        assertFalse(ScreenHeuristics.isTitleLogo("android.widget.ImageView", 100, 300, 500, 700, 2400))
        // Solo imágenes.
        assertFalse(ScreenHeuristics.isTitleLogo("android.widget.TextView", 168, 518, 601, 707, 2400))
    }

    @Test
    fun acceptsLongTitlesWithDashAndRejectsPrimeRankingBadge() {
        // Logotipos de Prime Video: 11 «palabras» contando el guion; se tomaban
        // por sinopsis y la ficha mandaba la insignia «EL MEJOR SUSPENSE».
        assertTrue(ScreenHeuristics.isLikelyTitle("Harry Potter Y Las Reliquias De La Muerte - Parte 1"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Harry Potter y Las Reliquias de la Muerte - Parte 2"))
        // Una sinopsis sigue sin serlo.
        assertFalse(ScreenHeuristics.isLikelyTitle("Harry, Ron y Hermione emprenden la búsqueda de los horrocruxes de Voldemort"))
        // Insignias de clasificación de la ficha de Prime Video.
        assertFalse(ScreenHeuristics.isLikelyTitle("EL MEJOR SUSPENSE"))
        assertFalse(ScreenHeuristics.isLikelyTitle("LO MEJOR DE 2025"))
        assertTrue(ScreenHeuristics.isLikelyTitle("El mejor verano de mi vida"))
    }

    // Netflix, «Seguir viendo»: la descripción se trocea por «·» y comas, y el
    // marcador suelto («T4») pasaba por el título de la serie.
    @Test
    fun unMarcadorDeEpisodioNoEsElTituloDeLaTarjeta() {
        assertNull(ScreenHeuristics.clickedTitle(listOf("T4 · E1")))
        assertNull(ScreenHeuristics.clickedTitle(listOf("T4, E1, Reanudar")))
        assertNull(ScreenHeuristics.clickedTitle(listOf("Reproducir", "T4")))
        assertEquals("Dark", ScreenHeuristics.clickedTitle(listOf("T4 · E1", "Dark")))
        for (marker in listOf("T4", "T4:", "S4", "E12", "4x05", "Temp. 4", "Cap. 1", "T4 • E1", "T4/E1", "4.ª temporada")) {
            assertFalse(marker, ScreenHeuristics.isLikelyTitle(marker))
        }
        assertTrue(ScreenHeuristics.isLikelyTitle("T2 Trainspotting"))
        assertTrue(ScreenHeuristics.isLikelyTitle("Se7en"))
    }

    @Test
    fun losTextosFijosDeLaFichaDeCrunchyrollNoSonTitulos() {
        for (t in listOf(
            "Menú de opciones", "Enviar; desconectado", "Favoritos", "Compartir", "Detalles de la serie",
            "Música destacada", "Más como esto", "Descargar todo", "Dob | Sub", "Media:", "Ordenar",
            "El botón de sincronización está NotStarted", "Añadir a Favoritos", "Episodios",
        )) assertFalse(t, ScreenHeuristics.isLikelyTitle(t))
        for (t in listOf("SPY x FAMILY", "Los diarios de la boticaria", "Media Noche")) {
            assertTrue(t, ScreenHeuristics.isLikelyTitle(t))
        }
    }
}
