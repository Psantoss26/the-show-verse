package com.theshowverse.sync

import java.net.URI

/**
 * Reglas de origen del shell web. TODO ES PURO y testeable: de aquí depende qué
 * se abre DENTRO de la app y qué se manda fuera, que es la decisión de seguridad
 * más importante de la carcasa (el puente JS solo existe para el origen propio).
 */
object WebOrigin {

    /**
     * Normaliza lo que escribe el usuario en los ajustes de servidor:
     * "theshowverse.com", "http://192.168.1.50:3000/", "HTTPS://X.com/ruta" →
     * "https://theshowverse.com", "http://192.168.1.50:3000", "https://x.com".
     *
     * Devuelve null si no es utilizable como origen (vacío, esquema que no es
     * http/https, sin host). Se queda solo con esquema+host+puerto: la ruta no
     * forma parte de un origen.
     */
    fun normalize(input: String?): String? {
        val raw = input?.trim().orEmpty()
        if (raw.isEmpty()) return null
        // Sin esquema se asume HTTPS: es lo que teclea cualquiera.
        val withScheme = if (raw.contains("://")) raw else "https://$raw"
        val uri = try {
            URI(withScheme)
        } catch (e: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        val host = uri.host?.lowercase()?.takeIf { it.isNotBlank() } ?: return null
        val port = uri.port
        val defaultPort = (scheme == "http" && port == 80) || (scheme == "https" && port == 443)
        return buildString {
            append(scheme).append("://").append(host)
            if (port > 0 && !defaultPort) append(':').append(port)
        }
    }

    /** Host de un origen ya normalizado (o de cualquier URL). */
    fun hostOf(url: String?): String? {
        if (url == null) return null
        return try {
            URI(url).host?.lowercase()
        } catch (e: Exception) {
            null
        }
    }

    /**
     * ¿[url] pertenece al origen [origin] y debe abrirse DENTRO de la app?
     *
     * Se comparan esquema, host y puerto. `www.` se trata como el mismo sitio:
     * un enlace compartido a www.theshowverse.com no debería salir al navegador.
     */
    fun isInternal(url: String?, origin: String?): Boolean {
        val target = try {
            URI(url ?: return false)
        } catch (e: Exception) {
            return false
        }
        val base = try {
            URI(normalize(origin) ?: return false)
        } catch (e: Exception) {
            return false
        }
        val targetScheme = target.scheme?.lowercase() ?: return false
        if (targetScheme != "http" && targetScheme != "https") return false
        if (targetScheme != base.scheme?.lowercase()) return false
        if (effectivePort(target) != effectivePort(base)) return false
        val targetHost = target.host?.lowercase() ?: return false
        val baseHost = base.host?.lowercase() ?: return false
        return canonicalHost(targetHost) == canonicalHost(baseHost)
    }

    /**
     * Proveedores cuyo login SÍ debe abrirse DENTRO del WebView.
     *
     * La regla general manda todo lo externo al navegador, y para un enlace
     * cualquiera está bien. Pero un OAuth abierto fuera termina creando la
     * sesión en las cookies DEL NAVEGADOR, no en las de la app: la conexión con
     * Trakt o Plex se quedaría a medias. Estos proveedores no tienen problema
     * con los WebViews, así que quedándose dentro el flujo funciona igual que en
     * la web —el proveedor redirige de vuelta a nuestro dominio y la sesión ya
     * está donde tiene que estar—.
     *
     * GOOGLE NO ESTÁ EN LA LISTA a propósito: rechaza su formulario en un
     * WebView (`disallowed_useragent`). Su caso lo resuelve [GoogleSignIn] con
     * el selector de cuentas del sistema, y si eso no está disponible, el flujo
     * por navegador con vuelta por `theshowverse://open`.
     */
    private val HOSTS_DE_LOGIN = setOf(
        "trakt.tv",
        "api.trakt.tv",
        "plex.tv",
        "app.plex.tv",
        "themoviedb.org",
        "www.themoviedb.org",
        "accounts.spotify.com",
        "open.spotify.com",
    )

    /**
     * ¿Se puede abrir en el navegador por petición de la web (openInBrowser)?
     * Solo páginas https con host: nada de esquemas propios ni de file:.
     */
    fun isBrowserUrl(url: String?): Boolean {
        val uri = try {
            URI(url ?: return false)
        } catch (e: Exception) {
            return false
        }
        return uri.scheme?.lowercase() == "https" && !uri.host.isNullOrBlank()
    }

    /** ¿Es el login de un proveedor que debe abrirse dentro de la app? */
    fun isProviderLogin(url: String?): Boolean {
        val host = hostOf(url) ?: return false
        if (HOSTS_DE_LOGIN.contains(host)) return true
        // Subdominios de los mismos sitios (p. ej. auth.plex.tv).
        return HOSTS_DE_LOGIN.any { host.endsWith(".$it") }
    }

    /**
     * ¿Es un esquema que debe delegarse al sistema (tienda, correo, teléfono,
     * intent://…)? Todo lo que no sea http(s) sale de la app.
     */
    fun isExternalScheme(url: String?): Boolean {
        val scheme = try {
            URI(url ?: return false).scheme?.lowercase()
        } catch (e: Exception) {
            null
        } ?: return false
        return scheme != "http" && scheme != "https"
    }

    /** Paquete de la app de Plex para Android (móvil y tablet). */
    const val PLEX_PACKAGE = "com.plexapp.android"

    // Película o serie, y en series también una temporada o un episodio
    // (/show/<slug>/season/<n>[/episode/<m>]): las fichas de temporada y
    // episodio enlazan ahí, y la app de Plex las abre igual.
    private val RUTA_FICHA_PLEX =
        Regex("^/(?:movie/[^/]+|show/[^/]+(?:/season/\\d+(?:/episode/\\d+)?)?)/?$")

    /**
     * ¿Es la ficha pública de un título en Plex (https://watch.plex.tv/movie|show/<slug>,
     * o una temporada o un episodio de la serie)?
     *
     * La app de Plex declara esas URLs, pero no las tiene verificadas como App
     * Links: un ACTION_VIEW implícito (o la pestaña personalizada) se queda en
     * el navegador. Estas se lanzan dirigidas a [PLEX_PACKAGE], igual que el
     * `intent://…;package=com.plexapp.android` que usa la PWA.
     */
    fun isPlexTitle(url: String?): Boolean {
        val uri = try {
            URI(url ?: return false)
        } catch (e: Exception) {
            return false
        }
        return uri.scheme?.lowercase() == "https" &&
            uri.host?.lowercase() == "watch.plex.tv" &&
            uri.port.let { it == -1 || it == 443 } &&
            RUTA_FICHA_PLEX.matches(uri.rawPath.orEmpty())
    }

    /** Paquete de la app de Disney+ para Android (móvil y tablet). */
    const val DISNEY_PLUS_PACKAGE = "com.disney.disneyplus"

    /**
     * ¿Es un enlace https a Disney+ (disneyplus.com o un subdominio suyo)?
     *
     * La app de Disney+ declara sus URLs pero no las tiene verificadas como App
     * Links: la pestaña personalizada, que sí cede a Netflix y Prime Video
     * (verificados), se quedaba en la web de Disney+. Se lanzan dirigidas a
     * [DISNEY_PLUS_PACKAGE]; si la app no está o no atiende esa ruta, sale la
     * pestaña como antes.
     */
    fun isDisneyPlusLink(url: String?): Boolean {
        val uri = try {
            URI(url ?: return false)
        } catch (e: Exception) {
            return false
        }
        val host = uri.host?.lowercase() ?: return false
        return uri.scheme?.lowercase() == "https" &&
            (host == "disneyplus.com" || host.endsWith(".disneyplus.com")) &&
            uri.port.let { it == -1 || it == 443 }
    }

    /**
     * Paquete de la app que debe abrir [url] dirigida a ella (enlaces a títulos
     * de plataformas sin App Links verificados), o null si va por el camino
     * normal (Netflix y Prime Video lo resuelven solos con la pestaña).
     */
    fun titleAppPackage(url: String?): String? = when {
        isPlexTitle(url) -> PLEX_PACKAGE
        isDisneyPlusLink(url) -> DISNEY_PLUS_PACKAGE
        else -> null
    }

    /**
     * URL con la que se autoriza el dispositivo cuando la web está tras el gate
     * de acceso privado. Devuelve null si no hay clave.
     */
    fun privateAccessUrl(origin: String?, key: String?): String? {
        val base = normalize(origin) ?: return null
        val clean = key?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return "$base/api/private-access?key=" + java.net.URLEncoder.encode(clean, "UTF-8")
    }

    private fun canonicalHost(host: String): String = host.removePrefix("www.")

    private fun effectivePort(uri: URI): Int {
        if (uri.port > 0) return uri.port
        return if (uri.scheme?.lowercase() == "http") 80 else 443
    }
}
