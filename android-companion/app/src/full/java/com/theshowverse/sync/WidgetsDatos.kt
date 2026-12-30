package com.theshowverse.sync

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/** Los widgets de la pantalla de inicio (ver docs/android). */
enum class TipoWidget { CONTINUAR, TE_TOCA, PROXIMOS, CUENTA_ATRAS, ESTA_NOCHE, RITMO, NIVEL, TAL_DIA }

/** Un título tal como lo enseña un widget; cada uno usa solo sus campos. */
data class TituloWidget(
    val mediaType: String,
    val tmdbId: Int,
    val titulo: String,
    val temporada: Int? = null,
    val episodio: Int? = null,
    val tituloEpisodio: String? = null,
    val porcentaje: Int = 0,
    val minutos: Int? = null,
    val faltan: Int = 0,
    val fecha: LocalDate? = null,
    val hace: Int = 0,
    val nota: Double? = null,
    val anio: String? = null,
    val duracion: Int? = null,
    val generos: List<String> = emptyList(),
    val sinopsis: String? = null,
    val poster: String? = null,
    val fondo: String? = null,
    val logo: String? = null,
)

/** Visionados por día (desde un lunes hasta hoy), minutos del mes y rachas. */
data class Ritmo(val dias: List<Int>, val minutosMes: Int, val racha: Int, val record: Int)

data class Nivel(val nivel: Int, val porcentaje: Int, val xpSiguiente: Int, val maximo: Boolean)

/** Respuesta de `GET /api/widgets`. PURA: la descarga y la caché, en [WidgetsAlmacen]. */
data class DatosWidgets(
    /** Día para el que se calculó. */
    val dia: LocalDate?,
    val continuar: List<TituloWidget>,
    val teToca: List<TituloWidget>,
    val proximos: List<TituloWidget>,
    val cuentaAtras: TituloWidget?,
    val estaNoche: List<TituloWidget>,
    val ritmo: Ritmo?,
    val nivel: Nivel?,
    val talDia: TituloWidget?,
) {
    /** Los datos pueden ser de ayer: lo ya estrenado no es «próximo». */
    fun proximosDesde(hoy: LocalDate): List<TituloWidget> =
        proximos.filter { it.fecha != null && it.fecha >= hoy }

    fun cuentaAtrasDesde(hoy: LocalDate): TituloWidget? {
        if (cuentaAtras?.fecha != null && cuentaAtras.fecha >= hoy) return cuentaAtras
        val siguientes = proximosDesde(hoy)
        return siguientes.firstOrNull { it.episodio == 1 } ?: siguientes.firstOrNull()
    }

    fun talDiaEn(hoy: LocalDate): TituloWidget? = talDia.takeIf { dia == hoy }

    fun propuesta(turno: Int): TituloWidget? =
        if (estaNoche.isEmpty()) null else estaNoche[Math.floorMod(turno, estaNoche.size)]

    companion object {
        fun leer(json: JSONObject) = DatosWidgets(
            dia = json.fecha("today"),
            continuar = json.titulos("continueWatching"),
            teToca = json.titulos("upNext"),
            proximos = json.titulos("upcoming"),
            cuentaAtras = json.optJSONObject("countdown")?.let(::titulo),
            estaNoche = json.titulos("tonight"),
            ritmo = json.optJSONObject("rhythm")?.let {
                val dias = it.optJSONArray("days") ?: JSONArray()
                Ritmo(
                    dias = List(dias.length()) { i -> dias.optInt(i) },
                    minutosMes = it.optInt("monthMinutes"),
                    racha = it.optInt("streak"),
                    record = it.optInt("longest"),
                )
            },
            nivel = json.optJSONObject("level")?.let {
                Nivel(it.optInt("level"), it.optInt("percent"), it.optInt("xpToNextLevel"), it.optBoolean("isMax"))
            },
            talDia = json.optJSONObject("onThisDay")?.let(::titulo),
        )

        /** [nuevo] con lo último que se supo de las partes que el servidor no pudo calcular. */
        fun conservarFallidas(nuevo: JSONObject, anterior: JSONObject?): JSONObject {
            val fallidas = nuevo.optJSONArray("failed") ?: return nuevo
            for (i in 0 until fallidas.length()) {
                val parte = fallidas.optString(i)
                // «Tal día como hoy» de otro día no vale para este.
                if (parte == "onThisDay" && nuevo.texto("today") != anterior?.texto("today")) continue
                if (anterior != null && !anterior.isNull(parte)) nuevo.put(parte, anterior.get(parte))
            }
            return nuevo
        }

        private fun titulo(json: JSONObject): TituloWidget? {
            val id = json.optInt("tmdbId")
            val nombre = json.texto("title")
            if (id <= 0 || nombre == null) return null
            val generos = json.optJSONArray("genres") ?: JSONArray()
            return TituloWidget(
                mediaType = if (json.texto("mediaType") == "movie") "movie" else "tv",
                tmdbId = id,
                titulo = nombre,
                temporada = json.entero("season"),
                episodio = json.entero("episode"),
                tituloEpisodio = json.texto("episodeTitle"),
                porcentaje = json.optInt("percent"),
                minutos = json.entero("minutesLeft"),
                faltan = json.optInt("remaining"),
                fecha = json.fecha("airDate"),
                hace = json.optInt("yearsAgo"),
                nota = if (json.isNull("rating")) null else json.optDouble("rating").takeIf { it > 0 },
                anio = json.texto("year"),
                duracion = json.entero("runtimeMins")?.takeIf { it > 0 },
                generos = List(generos.length()) { generos.optString(it) }.filter { it.isNotBlank() },
                sinopsis = json.texto("overview"),
                poster = json.texto("posterPath"),
                fondo = json.texto("backdropPath"),
                logo = json.texto("logoPath"),
            )
        }

        private fun JSONObject.titulos(clave: String): List<TituloWidget> {
            val lista = optJSONArray(clave) ?: return emptyList()
            return (0 until lista.length()).mapNotNull { lista.optJSONObject(it)?.let(::titulo) }
        }

        private fun JSONObject.texto(clave: String): String? =
            if (isNull(clave)) null else optString(clave).takeIf { it.isNotBlank() }

        private fun JSONObject.entero(clave: String): Int? = if (isNull(clave)) null else optInt(clave)

        private fun JSONObject.fecha(clave: String): LocalDate? =
            texto(clave)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    }
}

/** Casilla del calendario del ritmo: de 0 (nada) a 4 (cuatro o más). */
fun intensidadDia(visionados: Int): Int = visionados.coerceIn(0, 4)

/**
 * Cuántos dp mide una unidad del diseño (158 de ancho el pequeño, 338 los demás).
 * Entre 250 y 338 dp se recorta contenido en vez de encoger la letra, y
 * «Próximos» aprovecha el sitio de más con filas, no con letra más grande.
 */
fun escalaWidget(tipo: TipoWidget, pequeno: Boolean, ancho: Float, alto: Float): Float {
    val porAncho = if (pequeno) ancho / 158f else maxOf(ancho / 338f, minOf(1f, ancho / 250f))
    val escala = minOf(porAncho, alto / 158f)
    return if (tipo == TipoWidget.PROXIMOS) minOf(escala, 1.15f) else escala
}

/** Una línea de «Próximos episodios», con su sitio en el widget (unidades del diseño). */
sealed interface LineaAgenda {
    val y: Float
    val alto: Float

    data class Dia(val fecha: LocalDate, override val y: Float) : LineaAgenda {
        override val alto = 13f
    }

    data class Episodio(val item: TituloWidget, override val y: Float) : LineaAgenda {
        override val alto = 43f
    }
}

private const val MARGEN_AGENDA = 15f
private const val CABECERA_AGENDA = 28f
private const val SEPARACION_AGENDA = 6f

/** Los episodios de [lista] (por fecha) que caben enteros en [alto], bajo el nombre de su día. */
fun agendaQueCabe(lista: List<TituloWidget>, alto: Float): List<LineaAgenda> {
    val lineas = mutableListOf<LineaAgenda>()
    var y = MARGEN_AGENDA + CABECERA_AGENDA
    var dia: LocalDate? = null
    for (item in lista) {
        val fecha = item.fecha ?: continue
        val cabecera = if (fecha != dia) LineaAgenda.Dia(fecha, y + 5f) else null
        val episodio = LineaAgenda.Episodio(item, cabecera?.let { it.y + it.alto + 5f } ?: y)
        if (episodio.y + episodio.alto > alto - MARGEN_AGENDA) break
        cabecera?.let(lineas::add)
        lineas += episodio
        dia = fecha
        y = episodio.y + episodio.alto + SEPARACION_AGENDA
    }
    return lineas
}

/** Lo que ve la web: el usuario solo si los widgets apuntan al servidor que tiene abierto. */
fun estadoWidgets(deviceId: String, usuario: String?, vinculado: String?, actual: String): String =
    JSONObject()
        .put("deviceId", deviceId)
        .put("user", usuario?.takeIf { vinculado == actual } ?: JSONObject.NULL)
        .toString()
