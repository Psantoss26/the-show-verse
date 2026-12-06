package com.theshowverse.sync

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TitleMatchTest {

    @Test
    fun similarIgnoresAccentsCaseAndPunctuation() {
        assertTrue(TitleMatch.similar("La Casa del Dragón", "la casa del dragon"))
        assertTrue(TitleMatch.similar("¿Quién es Erin Carter?", "Quien es Erin Carter"))
        assertTrue(TitleMatch.similar("Hunter × Hunter", "Hunter x Hunter"))
    }

    @Test
    fun similarAcceptsTheDecorationsThePlatformsAdd() {
        // Lo que pinta la app suele traer coletillas; sigue siendo el mismo título.
        assertTrue(TitleMatch.similar("La casa del dragón", "La Casa del Dragón: Temporada 2"))
        assertTrue(TitleMatch.similar("Stranger Things", "Stranger Things 4"))
    }

    @Test
    fun similarRejectsUnrelatedTitles() {
        assertFalse(TitleMatch.similar("El padrino", "Los Soprano"))
        assertFalse(TitleMatch.similar("Breaking Bad", "Better Call Saul"))
        // Una palabra suelta NO puede pasar por un título que la contenga.
        assertFalse(TitleMatch.similar("Bola", "Bola de Dragón"))
        assertFalse(TitleMatch.similar("El", "El padrino"))
    }

    @Test
    fun corroboratesRequiresTheTitleToAppearOnScreen() {
        val pantalla = listOf("La casa del dragón", "Añadir a mi lista", "2022")
        assertTrue(TitleMatch.corroborates("La Casa del Dragón", pantalla))
        // Esto es lo que evita el fallo: TMDb devolvió algo que no está en pantalla.
        assertFalse(TitleMatch.corroborates("Los Soprano", pantalla))
        assertFalse(TitleMatch.corroborates("", pantalla))
        assertFalse(TitleMatch.corroborates("La casa del dragón", emptyList()))
    }

    @Test
    fun corroboratesToleratesNullsInTheScreenTexts() {
        assertTrue(TitleMatch.corroborates("Dune", listOf(null, "Dune", null)))
        assertFalse(TitleMatch.corroborates("Dune", listOf(null, null)))
    }

    @Test
    fun corroboratesAnyAcceptsTheOriginalOrEnglishTitle() {
        // Prime Video pinta «The Mentalist» y TMDb (es-ES) devuelve «El mentalista».
        val pantalla = listOf("The Mentalist", "Temporada 1")
        assertFalse(TitleMatch.corroborates("El mentalista", pantalla))
        assertTrue(TitleMatch.corroboratesAny(listOf("El mentalista", "The Mentalist"), pantalla))
        // Ningún nombre en pantalla: se sigue descartando.
        assertFalse(TitleMatch.corroboratesAny(listOf("Los Soprano", "The Sopranos"), pantalla))
    }

    @Test
    fun hintIsUsableOnlyWhenTheSessionLacksTheSeries() {
        // Caso Netflix: la sesión da el episodio, la ficha aportó la serie.
        assertTrue(TitleMatch.hintIsUsable("Los Simpson", "Bart el temerario", null))
        // La sesión YA trae la serie: la pista sobra y no debe pisarla.
        assertFalse(TitleMatch.hintIsUsable("Los Simpson", "Bart el temerario", "Padre de familia"))
        // La pista es el propio episodio: la ficha era del episodio, no de la serie.
        assertFalse(TitleMatch.hintIsUsable("Bart el temerario", "Bart el temerario", null))
        assertFalse(TitleMatch.hintIsUsable(null, "Bart el temerario", null))
    }

    @Test
    fun corroboratesAcceptsEitherPartOfALocalizedTitle() {
        assertTrue(TitleMatch.corroborates("Suits: la clave del éxito", listOf("( 16 episodios)", "Suits")))
        assertTrue(TitleMatch.corroborates("Suits: la clave del éxito", listOf("La clave del éxito")))
        assertFalse(TitleMatch.corroborates("Suits: la clave del éxito", listOf("Descargar T6", "Lanzamientos")))
        // Una parte demasiado corta no basta («Up» no respalda «Up: Una aventura…»).
        assertFalse(TitleMatch.corroborates("Up: Una aventura de altura", listOf("Up")))
    }

    @Test
    fun corroboratesRejectsALongerTitleThanTheScreenShows() {
        assertFalse(TitleMatch.corroborates("Interstellar Ella", listOf("Otros clientes también vieron", "Interstellar")))
        assertTrue(TitleMatch.corroborates("Interstellar", listOf("Interstellar")))
        assertTrue(TitleMatch.corroborates("La casa del dragón", listOf("Casa del dragón")))
    }

    @Test
    fun corroboratesRejectsASiblingWithAnotherSubtitle() {
        // Prime Video: «Animales fantásticos: Los secretos de Dumbledore». TMDb
        // devolvía el documental de la misma saga; comparten la primera parte,
        // pero cada uno tiene un subtítulo que el otro no trae.
        val screen = listOf("Animales fantásticos: Los secretos de Dumbledore")
        assertFalse(TitleMatch.corroborates("Animales fantásticos: Una historia natural", screen))
        assertTrue(TitleMatch.corroborates("Animales fantásticos III. Los secretos de Dumbledore", screen))
        // Una temporada no es un subtítulo: sigue siendo la misma serie.
        assertTrue(TitleMatch.corroborates("La casa del dragón", listOf("La Casa del Dragón: Temporada 2")))
        assertTrue(TitleMatch.corroborates("Suits: la clave del éxito", listOf("Suits")))
    }

    @Test
    fun corroboratesRejectsAnotherPartNumber() {
        val screen = listOf("Harry Potter y las Reliquias de la Muerte - Parte 2")
        assertFalse(TitleMatch.corroborates("Harry Potter y las Reliquias de la Muerte - Parte 1", screen))
        assertTrue(TitleMatch.corroborates("Harry Potter y las Reliquias de la Muerte - Parte 2", screen))
        // El año no cuenta como número de entrega.
        assertTrue(TitleMatch.corroborates("Dune: Parte dos", listOf("Dune: Parte dos (2024)")))
    }
}
