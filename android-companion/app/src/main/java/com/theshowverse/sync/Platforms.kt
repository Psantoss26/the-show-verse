package com.theshowverse.sync

/**
 * Mapa de paquetes de apps de streaming conocidas → nombre legible. Las claves
 * forman la lista de apps activadas por defecto (equivalente a la lista curada
 * de dominios de la extensión). Cualquier otra app que emita una MediaSession
 * aparece en la pantalla principal para activarla manualmente (así evitamos, por
 * defecto, registrar apps de música como Spotify).
 */
object Platforms {
    val KNOWN: Map<String, String> = linkedMapOf(
        "com.netflix.mediaclient" to "Netflix",
        "com.amazon.avod.thirdpartyclient" to "Prime Video",
        // Tablets Fire (Fire OS): Prime Video viene de serie con otro paquete. Sin
        // él, en esas tablets no se detectaba ni la ficha ni la reproducción.
        "com.amazon.avod" to "Prime Video",
        "com.amazon.amazonvideo.livingroom" to "Prime Video",
        "com.wbd.stream" to "Max",
        "com.hbo.hbonow" to "Max",
        "com.disney.disneyplus" to "Disney+",
        "com.crunchyroll.crunchyroid" to "Crunchyroll",
        "com.telefonica.gvp" to "Movistar+",
        "es.plus.yomvi" to "Movistar+",
        "com.apple.atve.androidtv.appletv" to "Apple TV+",
        "com.filmin" to "Filmin",
        "com.skyshowtime.skyshowtime" to "SkyShowtime",
        "tv.pluto.android" to "Pluto TV",
        "com.rakuten.tv" to "Rakuten TV",
        "com.atresmedia.atresplayer" to "Atresplayer",
        "es.rtve.rtvePlay" to "RTVE",
        "app.plex.android" to "Plex",
        "com.plexapp.android" to "Plex",
        // Letterboxd no reproduce nada: solo se detectan sus fichas (acceso rápido),
        // como al añadir letterboxd.com en la extensión del navegador.
        "com.letterboxd.letterboxd" to "Letterboxd",
    )

    /** Paquetes activados por defecto (todas las apps de streaming conocidas). */
    val DEFAULT_ENABLED: Set<String> = KNOWN.keys.toSet()

    /**
     * Apps conocidas ANTES de que se guardara qué apps conocía la lista al tocar
     * un interruptor (ver Prefs.enabledPackages). Las que se añadan después de esta
     * lista entran activadas aunque el usuario ya hubiera personalizado la suya.
     * No se toca: es una foto del pasado.
     */
    val LEGACY_KNOWN: Set<String> = setOf(
        "com.netflix.mediaclient", "com.amazon.avod.thirdpartyclient",
        "com.amazon.amazonvideo.livingroom", "com.wbd.stream", "com.hbo.hbonow",
        "com.disney.disneyplus", "com.crunchyroll.crunchyroid", "com.telefonica.gvp",
        "es.plus.yomvi", "com.apple.atve.androidtv.appletv", "com.filmin",
        "com.skyshowtime.skyshowtime", "tv.pluto.android", "com.rakuten.tv",
        "com.atresmedia.atresplayer", "es.rtve.rtvePlay", "app.plex.android",
        "com.plexapp.android",
    )

    /** Nombre legible: el conocido, o el propio paquete si es una app añadida. */
    fun nameFor(pkg: String): String = KNOWN[pkg] ?: pkg

    /**
     * Apps cuyo REPRODUCTOR se lee en pantalla (ver PlayerScreen) porque su
     * MediaSession no dice de qué serie es el episodio ni, a veces, por dónde va,
     * o porque no publican ninguna.
     */
    //
    // Todas menos Netflix y Plex, que siempre publican una MediaSession completa:
    // Prime Video y Disney+ casi nunca la publican, y entonces su reproductor en
    // pantalla es lo único que dice que se está viendo algo (ver ScreenPlayback).
    private val SESSION_ONLY_PLATFORMS = setOf("Netflix", "Plex")

    // Letterboxd no tiene reproductor: no hay nada que leer en él.
    private val NO_PLAYER_PLATFORMS = setOf("Letterboxd")

    fun readsPlayerScreen(pkg: String): Boolean =
        KNOWN[pkg]?.let { it !in SESSION_ONLY_PLATFORMS && it !in NO_PLAYER_PLATFORMS } == true

    // Prime Video pinta el título de la ficha como logotipo (una imagen) unos
    // instantes después del resto: sin esperarlo, el primer texto de la pantalla
    // (una tarjeta relacionada) resolvía otra película de la saga.
    private val WAITS_FOR_SURE_TITLE = setOf("Prime Video")

    /** ¿Se espera unas lecturas al título seguro de la ficha antes de mandarla? */
    fun waitsForSureTitle(pkg: String): Boolean = KNOWN[pkg] in WAITS_FOR_SURE_TITLE

    /** Id de plataforma corto para logs/UI. */
    fun idFor(pkg: String): String {
        KNOWN[pkg]?.let { return it.lowercase().replace(Regex("[^a-z0-9]+"), "") }
        return pkg
    }
}
