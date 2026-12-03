package com.theshowverse.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * De estas reglas depende qué se abre DENTRO de la app y, sobre todo, a quién se
 * le deja usar el puente JS. Por eso son puras y están cubiertas.
 */
class WebOriginTest {

    @Test
    fun `normaliza lo que teclea el usuario`() {
        assertEquals("https://theshowverse.com", WebOrigin.normalize("theshowverse.com"))
        assertEquals("https://theshowverse.com", WebOrigin.normalize("  theshowverse.com/  "))
        assertEquals("https://theshowverse.com", WebOrigin.normalize("HTTPS://TheShowVerse.com/perfil"))
        assertEquals("http://192.168.1.50:3000", WebOrigin.normalize("http://192.168.1.50:3000"))
        // El puerto por defecto no forma parte del origen normalizado.
        assertEquals("https://theshowverse.com", WebOrigin.normalize("https://theshowverse.com:443"))
    }

    @Test
    fun `rechaza lo que no sirve como origen`() {
        assertNull(WebOrigin.normalize(null))
        assertNull(WebOrigin.normalize("   "))
        assertNull(WebOrigin.normalize("javascript:alert(1)"))
        assertNull(WebOrigin.normalize("file:///sdcard/x.html"))
        assertNull(WebOrigin.normalize("ftp://theshowverse.com"))
    }

    @Test
    fun `lo del propio sitio se queda dentro`() {
        val origen = "https://theshowverse.com"
        assertTrue(WebOrigin.isInternal("https://theshowverse.com/", origen))
        assertTrue(WebOrigin.isInternal("https://theshowverse.com/details/movie/27205", origen))
        // www es el mismo sitio: un enlace compartido no debe salir al navegador.
        assertTrue(WebOrigin.isInternal("https://www.theshowverse.com/social", origen))
    }

    @Test
    fun `lo de fuera no se queda dentro`() {
        val origen = "https://theshowverse.com"
        assertFalse(WebOrigin.isInternal("https://www.themoviedb.org/movie/27205", origen))
        assertFalse(WebOrigin.isInternal("https://youtube.com/watch?v=1", origen))
        // Mismo host pero otro esquema o puerto: NO es el mismo origen.
        assertFalse(WebOrigin.isInternal("http://theshowverse.com/", origen))
        assertFalse(WebOrigin.isInternal("https://theshowverse.com:8443/", origen))
        // Un dominio que solo TERMINA igual no cuela.
        assertFalse(WebOrigin.isInternal("https://malotheshowverse.com/", origen))
        assertFalse(WebOrigin.isInternal("https://theshowverse.com.evil.net/", origen))
        assertFalse(WebOrigin.isInternal(null, origen))
        assertFalse(WebOrigin.isInternal("no es una url", origen))
    }

    @Test
    fun `servidor propio en la LAN funciona igual`() {
        val origen = "http://192.168.1.50:3000"
        assertTrue(WebOrigin.isInternal("http://192.168.1.50:3000/watchlist", origen))
        assertFalse(WebOrigin.isInternal("http://192.168.1.51:3000/watchlist", origen))
        assertFalse(WebOrigin.isInternal("https://theshowverse.com/", origen))
    }

    @Test
    fun `los esquemas ajenos los resuelve el sistema`() {
        assertTrue(WebOrigin.isExternalScheme("mailto:hola@theshowverse.com"))
        assertTrue(WebOrigin.isExternalScheme("market://details?id=com.netflix.mediaclient"))
        assertTrue(WebOrigin.isExternalScheme("intent://x#Intent;scheme=http;end"))
        assertFalse(WebOrigin.isExternalScheme("https://theshowverse.com"))
        assertFalse(WebOrigin.isExternalScheme("http://192.168.1.50:3000"))
    }

    @Test
    fun `solo las fichas de watch plex tv se mandan a la app de Plex`() {
        assertTrue(WebOrigin.isPlexTitle("https://watch.plex.tv/movie/fight-club"))
        assertTrue(WebOrigin.isPlexTitle("https://watch.plex.tv/show/the-sopranos/"))
        assertTrue(WebOrigin.isPlexTitle("https://WATCH.plex.tv/movie/a%2Fb%23c"))
        assertTrue(WebOrigin.isPlexTitle("https://watch.plex.tv/show/breaking-bad/season/2"))
        assertTrue(WebOrigin.isPlexTitle("https://watch.plex.tv/show/breaking-bad/season/2/episode/5"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv/movie/fight-club/season/1"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv/show/breaking-bad/season/x"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv/show/breaking-bad/episode/5"))
        assertFalse(WebOrigin.isPlexTitle("http://watch.plex.tv/movie/fight-club"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv/"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv/movie/a/b"))
        assertFalse(WebOrigin.isPlexTitle("https://watch.plex.tv.evil.example/movie/x"))
        assertFalse(WebOrigin.isPlexTitle("https://app.plex.tv/desktop/#!/server/abc/details?key=1"))
        assertFalse(WebOrigin.isPlexTitle(null))
    }

    @Test
    fun `los enlaces a Disney+ van dirigidos a su app`() {
        assertTrue(WebOrigin.isDisneyPlusLink("https://www.disneyplus.com/es-es/browse/entity-0d1e9a4c-6a8f-4b2b-9b1e-1a2b3c4d5e6f"))
        assertTrue(WebOrigin.isDisneyPlusLink("https://www.disneyplus.com/movies/encanto/33q7DY1rtHQH"))
        assertTrue(WebOrigin.isDisneyPlusLink("https://disneyplus.com/video/abc"))
        assertTrue(WebOrigin.isDisneyPlusLink("https://WWW.DisneyPlus.com/series/x/1"))
        assertFalse(WebOrigin.isDisneyPlusLink("http://www.disneyplus.com/movies/x/1"))
        assertFalse(WebOrigin.isDisneyPlusLink("https://www.disneyplus.com.evil.example/movies/x/1"))
        assertFalse(WebOrigin.isDisneyPlusLink("https://notdisneyplus.com/movies/x/1"))
        assertFalse(WebOrigin.isDisneyPlusLink("https://www.disneyplus.com:8443/movies/x/1"))
        assertFalse(WebOrigin.isDisneyPlusLink(null))
    }

    @Test
    fun `solo Plex y Disney+ se dirigen a su app, Netflix y Prime siguen por la pestana`() {
        assertEquals(WebOrigin.PLEX_PACKAGE, WebOrigin.titleAppPackage("https://watch.plex.tv/movie/fight-club"))
        assertEquals(
            WebOrigin.DISNEY_PLUS_PACKAGE,
            WebOrigin.titleAppPackage("https://www.disneyplus.com/movies/encanto/33q7DY1rtHQH"),
        )
        assertNull(WebOrigin.titleAppPackage("https://www.netflix.com/title/81231974"))
        assertNull(WebOrigin.titleAppPackage("https://www.primevideo.com/detail/0ABCDEF"))
        assertNull(WebOrigin.titleAppPackage("https://app.plex.tv/desktop/"))
        assertNull(WebOrigin.titleAppPackage(null))
    }

    @Test
    fun `solo se fuerzan al navegador paginas https`() {
        assertTrue(WebOrigin.isBrowserUrl("https://letterboxd.com/data/export"))
        assertFalse(WebOrigin.isBrowserUrl("http://letterboxd.com/data/export"))
        assertFalse(WebOrigin.isBrowserUrl("intent://letterboxd.com#Intent;scheme=https;end"))
        assertFalse(WebOrigin.isBrowserUrl("file:///sdcard/x"))
        assertFalse(WebOrigin.isBrowserUrl("https:///sin-host"))
        assertFalse(WebOrigin.isBrowserUrl(null))
    }

    @Test
    fun `el login de otros proveedores se queda dentro de la app`() {
        assertTrue(WebOrigin.isProviderLogin("https://trakt.tv/oauth/authorize?client_id=x"))
        assertTrue(WebOrigin.isProviderLogin("https://app.plex.tv/auth"))
        assertTrue(WebOrigin.isProviderLogin("https://auth.plex.tv/sign-in"))
        assertTrue(WebOrigin.isProviderLogin("https://www.themoviedb.org/authenticate/abc"))
        // Google NO: rechaza los WebViews, tiene su propio camino nativo.
        assertFalse(WebOrigin.isProviderLogin("https://accounts.google.com/o/oauth2/v2/auth"))
        // Y nada de dominios que solo terminen parecido.
        assertFalse(WebOrigin.isProviderLogin("https://trakt.tv.evil.net/"))
        assertFalse(WebOrigin.isProviderLogin("https://youtube.com/watch?v=1"))
        assertFalse(WebOrigin.isProviderLogin(null))
    }

    @Test
    fun `url de acceso privado`() {
        assertEquals(
            "https://theshowverse.com/api/private-access?key=cla+ve%2F1",
            WebOrigin.privateAccessUrl("theshowverse.com", "cla ve/1"),
        )
        assertNull(WebOrigin.privateAccessUrl("theshowverse.com", "  "))
        assertNull(WebOrigin.privateAccessUrl(null, "x"))
    }
}
