package com.theshowverse.sync

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.text.TextPaint
import android.text.TextUtils
import java.time.LocalDate
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** Imágenes de TMDb que piden los widgets al dibujarse. */
interface ArteWidgets {
    /** La imagen, si está en el móvil, con al menos [anchoPx] de ancho cuando los tenga. */
    fun imagen(url: String, anchoPx: Int): Bitmap?

    /** Avisa de que hará falta pronto, sin cargarla. */
    fun prever(url: String)
}

/** Parte pulsable. [zona] va en fracciones del widget; [url] null = botón «Otra». */
data class ZonaWidget(val zona: RectF, val url: String?, val descripcion: String)

data class WidgetPintado(
    val imagen: Bitmap,
    val descripcion: String,
    /** Adónde lleva tocar fuera de las [zonas]. */
    val url: String?,
    val zonas: List<ZonaWidget>,
)

/** Tamaño de un widget en dp. */
data class MedidaWidget(val ancho: Float, val alto: Float)

/**
 * Dibuja los widgets en un bitmap: RemoteViews no tiene degradados sobre imagen,
 * recortes, anillos ni logotipos tintados. Las medidas son las del diseño, para
 * un widget de 158 unidades de ancho (pequeño) o de 338; el resto se escala.
 */
class WidgetsDibujo(
    private val textos: TextosWidgets,
    private val hoy: LocalDate,
    private val origen: String?,
    private val arte: ArteWidgets,
) {
    private lateinit var lienzo: Canvas
    private var ancho = 0f
    private var alto = 0f
    private var escalaPx = 1f
    private val zonas = mutableListOf<ZonaWidget>()

    fun pintar(
        tipo: TipoWidget,
        datos: DatosWidgets?,
        turno: Int,
        medida: MedidaWidget,
        densidad: Float,
        maxPixeles: Float,
        radio: Float,
    ): WidgetPintado {
        val pequeno = medida.ancho < 240 && tipo in CON_VERSION_PEQUENA
        val escala = escalaWidget(tipo, pequeno, medida.ancho, medida.alto)
        ancho = medida.ancho / escala
        alto = medida.alto / escala
        val pixeles = medida.ancho * medida.alto * densidad * densidad
        val px = densidad * min(1f, sqrt(maxPixeles / pixeles))
        escalaPx = px * escala
        val imagen = Bitmap.createBitmap(
            max(1, (medida.ancho * px).roundToInt()),
            max(1, (medida.alto * px).roundToInt()),
            Bitmap.Config.ARGB_8888,
        )
        lienzo = Canvas(imagen)
        lienzo.scale(imagen.width / ancho, imagen.height / alto)
        zonas.clear()

        val (descripcion, url) = contenido(tipo, datos, turno, pequeno)
        recortarEsquinas(radio / escala)
        return WidgetPintado(imagen, "${textos.nombre(tipo)}. $descripcion", url, zonas.toList())
    }

    /** Lo que dice el widget y adónde lleva. */
    private fun contenido(
        tipo: TipoWidget,
        datos: DatosWidgets?,
        turno: Int,
        pequeno: Boolean,
    ): Pair<String, String?> {
        if (origen == null) return aviso(tipo, textos.sinSesion) to null
        if (datos == null) return aviso(tipo, textos.cargando) to origen
        return when (tipo) {
            TipoWidget.CONTINUAR -> datos.continuar.firstOrNull()?.let { continuar(it, pequeno) }
            TipoWidget.TE_TOCA -> datos.teToca.takeIf { it.isNotEmpty() }?.let(::teToca)
            TipoWidget.PROXIMOS -> datos.proximosDesde(hoy).takeIf { it.isNotEmpty() }?.let(::proximos)
            TipoWidget.CUENTA_ATRAS -> datos.cuentaAtrasDesde(hoy)?.let(::cuentaAtras)
            TipoWidget.ESTA_NOCHE -> datos.propuesta(turno)?.let { estaNoche(it, datos.estaNoche) }
            TipoWidget.RITMO -> datos.ritmo?.let(::ritmo)
            TipoWidget.NIVEL -> datos.nivel?.let(::nivel)
            TipoWidget.TAL_DIA -> datos.talDiaEn(hoy)?.let(::talDia)
        } ?: (aviso(tipo, textos.vacio(tipo)) to seccion(tipo))
    }

    private fun seccion(tipo: TipoWidget): String = origen + when (tipo) {
        TipoWidget.CONTINUAR -> "/continue-watching"
        TipoWidget.TE_TOCA -> "/in-progress"
        TipoWidget.PROXIMOS, TipoWidget.CUENTA_ATRAS -> "/calendar"
        TipoWidget.ESTA_NOCHE -> "/watchlist"
        TipoWidget.RITMO, TipoWidget.TAL_DIA -> "/history"
        TipoWidget.NIVEL -> "/profile"
    }

    private fun ficha(item: TituloWidget): String? =
        DetailsUrl.build(origen, SyncedInfo(item.tmdbId, item.mediaType, item.temporada, item.episodio))

    // ------------------------------------------------------------- por widget

    private fun aviso(tipo: TipoWidget, mensaje: String): String {
        fondoLiso()
        val lineas = partir(mensaje, letra(12.5f, 500), ancho - 2 * MARGEN, 3)
        var y = (alto - 16f - 6f - lineas.size * 16f) / 2
        texto(textos.nombre(tipo), ancho / 2, y, 16f, letra(11f, 650, AMARILLO), Paint.Align.CENTER)
        y += 22f
        for (linea in lineas) {
            texto(linea, ancho / 2, y, 16f, letra(12.5f, 500, BLANCO_82), Paint.Align.CENTER)
            y += 16f
        }
        return mensaje
    }

    private fun continuar(item: TituloWidget, pequeno: Boolean): Pair<String, String?> {
        val detalle = textos.continuar(item, corto = pequeno)
        fondo(item, if (pequeno) 0.6f else 0.5f, 0.3f)
        if (pequeno) {
            degradado(0f, 0f, 0f, alto, 0.3f to 0x00000000, 1f to 0xDD000000.toInt())
            var y = alto - MARGEN - 4f
            barra(MARGEN, y, ancho - 2 * MARGEN, item.porcentaje)
            y -= 6f + 14f
            texto(detalle, MARGEN, y, 14f, letra(11f, 500, BLANCO_82))
            tituloAbajo(item.titulo, y - 6f)
        } else {
            degradado(0f, 0f, ancho, 0f, 0f to 0xCC000000.toInt(), 0.55f to 0x55000000, 0.8f to 0)
            degradado(0f, 0f, 0f, alto, 0.45f to 0, 1f to 0xBB000000.toInt())
            val centro = alto - MARGEN - 9f
            barra(MARGEN, centro - 2f, ancho - 2 * MARGEN - 14f - 32f, item.porcentaje)
            botonVer(ancho - MARGEN - 16f, centro - 7f)
            val y = centro - 2f - 10f - 16f
            texto(detalle, MARGEN, y, 16f, letra(12.5f, 500, BLANCO_82), hasta = ancho - 2 * MARGEN - 46f)
            logo(item, 150f, 30f, y - 6f)
        }
        return "${item.titulo}, $detalle" to ficha(item)
    }

    private fun teToca(items: List<TituloWidget>): Pair<String, String?> {
        fondoLiso()
        val hueco = 10f
        val util = ancho - 2 * MARGEN
        val columnas = ((util + hueco) / 79.5f).roundToInt().coerceIn(1, MAX_ZONAS)
        val anchoPoster = (util - hueco * (columnas - 1)) / columnas
        val altoPoster = min(anchoPoster * 1.5f, alto - 2 * MARGEN - 34f)
        val arriba = (alto - altoPoster - 34f) / 2
        items.take(columnas).forEachIndexed { i, item ->
            val x = MARGEN + i * (anchoPoster + hueco)
            val caja = RectF(x, arriba, x + anchoPoster, arriba + altoPoster)
            imagen(url(Portadas.MEDIANA, item.poster), caja, 11f)
            recortado(caja, 11f) {
                degradado(0f, caja.top, 0f, caja.bottom, 0.6f to 0, 1f to 0xBB000000.toInt(), zona = caja)
            }
            barra(x + 6f, caja.bottom - 10f, anchoPoster - 12f, item.porcentaje)
            val episodio = textos.codigoEpisodio(item)
            val faltan = textos.faltan(item.faltan)
            texto(episodio, x, caja.bottom + 6f, 14f, letra(11.5f, 660), hasta = anchoPoster)
            texto(faltan, x, caja.bottom + 20f, 14f, letra(10.5f, 400, BLANCO_60), hasta = anchoPoster)
            zona(RectF(x, 0f, x + anchoPoster, alto), ficha(item), "${item.titulo}, $episodio, $faltan")
        }
        return items.take(columnas).joinToString { it.titulo } to seccion(TipoWidget.TE_TOCA)
    }

    private fun proximos(items: List<TituloWidget>): Pair<String, String?> {
        fondoLiso()
        val semana = textos.estaSemana(items, hoy)
        val letraSemana = letra(11.5f, 400, BLANCO_56)
        val anchoSemana = letraSemana.measureText(semana)
        texto(
            textos.nombre(TipoWidget.PROXIMOS), MARGEN, MARGEN, 19f, letra(16f, 700),
            hasta = ancho - 2 * MARGEN - anchoSemana - 8f,
        )
        texto(semana, ancho - MARGEN, MARGEN + 3f, 14f, letraSemana, Paint.Align.RIGHT)
        for (linea in agendaQueCabe(items, alto)) when (linea) {
            is LineaAgenda.Dia -> texto(
                textos.dia(linea.fecha, hoy), MARGEN, linea.y, linea.alto,
                letra(11f, 620, if (linea.fecha == hoy) AMARILLO else BLANCO_56),
            )
            is LineaAgenda.Episodio -> filaAgenda(linea)
        }
        return semana to seccion(TipoWidget.PROXIMOS)
    }

    private fun filaAgenda(linea: LineaAgenda.Episodio) {
        val item = linea.item
        val y = linea.y
        imagen(url(MINIATURA, item.fondo ?: item.poster), RectF(MARGEN, y, MARGEN + 74f, y + linea.alto), 9f)
        val faltan = textos.enDias(item.fecha!!, hoy)
        val letraFaltan = letra(11f, 600, BLANCO_69)
        val anchoFaltan = if (faltan.isEmpty()) 0f else letraFaltan.measureText(faltan) + 11f
        texto(faltan, ancho - MARGEN, y + 14.5f, 14f, letraFaltan, Paint.Align.RIGHT)
        val x = MARGEN + 74f + 11f
        val detalle = textos.estreno(item)
        texto(item.titulo, x, y + 5f, 16f, letra(13f, 640), hasta = ancho - MARGEN - anchoFaltan - x)
        texto(detalle, x, y + 23f, 14f, letra(11f, 400, BLANCO_63), hasta = ancho - MARGEN - anchoFaltan - x)
        zona(
            RectF(0f, y - 3f, ancho, y + linea.alto + 3f), ficha(item),
            "${item.titulo}, $detalle, ${textos.dia(item.fecha, hoy)}",
        )
    }

    private fun cuentaAtras(item: TituloWidget): Pair<String, String?> {
        fondo(item, 0.5f, 0.3f)
        degradado(0f, 0f, 0f, alto, 0f to 0x33000000, 0.35f to 0x22000000, 1f to 0xDD000000.toInt())
        val detalle = textos.cuentaDetalle(item, hoy)
        var y = alto - MARGEN - 14f
        texto(detalle, MARGEN, y, 14f, letra(11f, 500, BLANCO_82))
        y = logo(item, min(180f, ancho - 36f), 26f, y - 6f)
        val (numero, unidad) = textos.cuenta(item.fecha!!, hoy)
        // «Hoy» y tres cifras no caben al tamaño de una o dos.
        val tamano = if (numero.length > 2) 40f else 54f
        val letraNumero = letra(tamano, 760, espaciado = -0.037f)
        val base = y - 9f
        sombra(letraNumero)
        lienzo.drawText(numero, MARGEN - 2f, base, letraNumero)
        val letraUnidad = letra(15f, 620)
        sombra(letraUnidad)
        lienzo.drawText(unidad, MARGEN + letraNumero.measureText(numero) + 3f, base, letraUnidad)
        return "${item.titulo}, $numero $unidad, $detalle" to ficha(item)
    }

    private fun estaNoche(item: TituloWidget, propuestas: List<TituloWidget>): Pair<String, String?> {
        // «Otra» no espera a la red: el arte de todas las propuestas se baja antes.
        for (otra in propuestas) {
            (url(GRANDE, otra.fondo) ?: url(MEDIO, otra.poster))?.let(arte::prever)
            url(MEDIO, otra.logo)?.let(arte::prever)
        }
        fondo(item, 0.65f, 0.25f)
        degradado(0f, 0f, 0f, alto, 0.35f to 0x22000000, 0.92f to 0xEE000000.toInt())
        var y = alto - MARGEN - 34f
        val hayOtra = propuestas.size > 1
        val finVer = ancho - MARGEN - if (hayOtra) 92f else 0f
        boton(RectF(MARGEN, y, finVer, y + 34f), textos.verFicha, Color.WHITE, TINTA)
        if (hayOtra) {
            boton(RectF(finVer + 8f, y, ancho - MARGEN, y + 34f), textos.otra, 0x2BFFFFFF, Color.WHITE)
            zona(RectF(finVer + 4f, y - 8f, ancho, alto), null, textos.otra)
        }
        y -= 12f
        val sinopsis = item.sinopsis.takeIf { alto >= 250f }
        if (sinopsis != null) {
            val letra = letra(12f, 400, BLANCO_75)
            val lineas = partir(sinopsis, letra, ancho - 2 * MARGEN, 3)
            y -= lineas.size * 16.8f
            lineas.forEachIndexed { i, linea -> texto(linea, MARGEN, y + i * 16.8f, 16.8f, letra) }
            y -= 6f
        }
        val datos = textos.ficha(item)
        if (datos.isNotEmpty()) {
            y -= 16f
            texto(datos, MARGEN, y, 16f, letra(12.5f, 500, BLANCO_82))
            y -= 6f
        }
        y = logo(item, 220f, min(64f, y - MARGEN - 34f), y)
        val letraChip = letra(11f, 650, TINTA)
        val etiqueta = textos.nombre(TipoWidget.ESTA_NOCHE)
        val chip = RectF(MARGEN, y - 10f - 22f, MARGEN + 20f + letraChip.measureText(etiqueta), y - 10f)
        lienzo.drawRoundRect(chip, 11f, 11f, relleno(AMARILLO))
        texto(etiqueta, chip.left + 10f, chip.top, 22f, letraChip)
        return listOf(item.titulo, datos).filter { it.isNotEmpty() }.joinToString() to ficha(item)
    }

    private fun ritmo(ritmo: Ritmo): Pair<String, String?> {
        fondoLiso()
        val racha = textos.racha(ritmo.racha)
        val record = textos.record(ritmo.record)
        val semanas = ceil(ritmo.dias.size / 7f).toInt()
        val columnas = min(semanas, ((ancho - 2 * MARGEN - 100f - 14f) / PASO_DIA).toInt()).coerceAtLeast(1)
        val anchoMapa = columnas * PASO_DIA - 2.4f
        val izquierda = ancho - MARGEN - anchoMapa

        var y = (alto - 98f) / 2
        llama(MARGEN, y)
        y += 21f
        texto("${ritmo.racha}", MARGEN - 1f, y, 44f, letra(44f, 760, espaciado = -0.034f))
        y += 47f
        texto(racha, MARGEN, y, 14.5f, letra(11f, 500, BLANCO_82), hasta = izquierda - MARGEN - 8f)
        texto(record, MARGEN, y + 14.5f, 14.5f, letra(11f, 500, BLANCO_50), hasta = izquierda - MARGEN - 8f)

        val arriba = (alto - 103f) / 2
        val primero = (semanas - columnas) * 7
        ritmo.dias.drop(primero).forEachIndexed { i, vistos ->
            val x = izquierda + i / 7 * PASO_DIA
            val top = arriba + i % 7 * PASO_DIA
            lienzo.drawRoundRect(
                RectF(x, top, x + 8.8f, top + 8.8f), 2.6f, 2.6f, relleno(DIAS[intensidadDia(vistos)]),
            )
        }
        val mes = textos.mes(hoy)
        val tiempo = textos.duracion(ritmo.minutosMes)
        val letraMes = letra(11.5f, 400, BLANCO_56)
        val letraTiempo = letra(11.5f, 640)
        // En estrecho no caben los dos: se queda el tiempo.
        if (letraMes.measureText(mes) + 8f + letraTiempo.measureText(tiempo) <= anchoMapa) {
            texto(mes, izquierda, arriba + 88f, 14f, letraMes)
        }
        texto(tiempo, ancho - MARGEN, arriba + 88f, 14f, letraTiempo, Paint.Align.RIGHT)
        return "${ritmo.racha} $racha, $record, $mes: $tiempo" to seccion(TipoWidget.RITMO)
    }

    private fun nivel(nivel: Nivel): Pair<String, String?> {
        fondoLiso()
        val detalle = textos.nivel(nivel)
        val arriba = (alto - 125f) / 2
        val x = ancho / 2
        val y = arriba + 52f
        val aro = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 9f
            strokeCap = Paint.Cap.ROUND
            color = 0x17FFFFFF
        }
        lienzo.drawCircle(x, y, 42f, aro)
        aro.color = AMARILLO
        val lleno = if (nivel.maximo) 100 else nivel.porcentaje.coerceIn(0, 100)
        if (lleno > 0) lienzo.drawArc(RectF(x - 42f, y - 42f, x + 42f, y + 42f), -90f, 3.6f * lleno, false, aro)
        val cifra = "${nivel.nivel}"
        val letra = letra(if (cifra.length > 2) 25f else 30f, 750)
        // Centrada por lo pintado, no por la caja de la línea.
        val caja = Rect().also { letra.getTextBounds(cifra, 0, cifra.length, it) }
        lienzo.drawText(cifra, x - caja.exactCenterX(), y - caja.exactCenterY(), letra)
        texto(detalle, x, arriba + 111f, 14f, letra(11f, 500, BLANCO_82), Paint.Align.CENTER, ancho - 16f)
        return "$cifra. $detalle" to seccion(TipoWidget.NIVEL)
    }

    private fun talDia(item: TituloWidget): Pair<String, String?> {
        fondo(item, 0.5f, 0.5f)
        degradado(0f, 0f, 0f, alto, 0f to 0x44000000, 0.4f to 0, 1f to 0xDD000000.toInt())
        val detalle = textos.talDia(item)
        val letra = letra(11f, 500, BLANCO_82)
        val lineas = partir(detalle, letra, ancho - 2 * MARGEN, 2)
        val y = alto - MARGEN - lineas.size * 14.3f
        lineas.forEachIndexed { i, linea -> texto(linea, MARGEN, y + i * 14.3f, 14.3f, letra) }
        tituloAbajo(item.titulo, y - 6f)
        return "${item.titulo}, $detalle" to ficha(item)
    }

    // ----------------------------------------------------------------- piezas

    private fun zona(caja: RectF, url: String?, descripcion: String) {
        if (zonas.size == MAX_ZONAS) return
        zonas += ZonaWidget(
            RectF(caja.left / ancho, caja.top / alto, caja.right / ancho, caja.bottom / alto), url, descripcion,
        )
    }

    /** Título en texto con la base en [abajo]; devuelve su borde superior. */
    private fun tituloAbajo(titulo: String, abajo: Float, tamano: Float = 15f, lineas: Int = 2): Float {
        val letra = letra(tamano, 680)
        val alturaLinea = tamano * 1.15f
        val partes = partir(titulo, letra, ancho - 2 * MARGEN, lineas)
        val arriba = abajo - partes.size * alturaLinea
        partes.forEachIndexed { i, linea -> texto(linea, MARGEN, arriba + i * alturaLinea, alturaLinea, letra) }
        return arriba
    }

    /** Logotipo en blanco con la base en [abajo], o el título si no sirve; devuelve su borde superior. */
    private fun logo(item: TituloWidget, maxAncho: Float, maxAlto: Float, abajo: Float): Float {
        val dibujo = url(MEDIO, item.logo)?.let { arte.imagen(it, (maxAncho * escalaPx).toInt()) }
        if (dibujo == null || esBloque(dibujo)) {
            return tituloAbajo(item.titulo, abajo, (maxAlto * 0.72f).coerceIn(15f, 26f), if (maxAlto > 40f) 2 else 1)
        }
        val factor = min(maxAncho / dibujo.width, maxAlto / dibujo.height)
        val arriba = abajo - dibujo.height * factor
        lienzo.drawBitmap(
            dibujo, null, RectF(MARGEN, arriba, MARGEN + dibujo.width * factor, abajo),
            Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG).apply {
                colorFilter = PorterDuffColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN)
            },
        )
        return arriba
    }

    /** Un logotipo casi todo opaco (letras sobre una caja) en blanco sería un rectángulo. */
    private fun esBloque(logo: Bitmap): Boolean {
        val muestra = Bitmap.createScaledBitmap(logo, 24, 12, true)
        val puntos = IntArray(24 * 12)
        muestra.getPixels(puntos, 0, 24, 0, 0, 24, 12)
        return puntos.count { Color.alpha(it) > 128 } > puntos.size * 0.7f
    }

    private fun fondoLiso() = degradado(0f, 0f, 0f, alto, 0f to 0xFF1B1B21.toInt(), 1f to 0xFF0F0F13.toInt())

    private fun fondo(item: TituloWidget, x: Float, y: Float) {
        fondoLiso()
        imagen(url(GRANDE, item.fondo) ?: url(MEDIO, item.poster), RectF(0f, 0f, ancho, alto), 0f, x, y)
    }

    /** Imagen que cubre [caja]; [x] e [y] dicen qué parte se conserva al recortar. */
    private fun imagen(url: String?, caja: RectF, radio: Float, x: Float = 0.5f, y: Float = 0.5f) {
        val dibujo = url?.let { arte.imagen(it, (caja.width() * escalaPx).toInt()) }
        recortado(caja, radio) {
            if (dibujo == null) {
                if (radio > 0) lienzo.drawColor(0x14FFFFFF)
                return@recortado
            }
            val factor = max(caja.width() / dibujo.width, caja.height() / dibujo.height)
            val w = dibujo.width * factor
            val h = dibujo.height * factor
            val izquierda = caja.left + (caja.width() - w) * x
            val arriba = caja.top + (caja.height() - h) * y
            lienzo.drawBitmap(
                dibujo, null, RectF(izquierda, arriba, izquierda + w, arriba + h), Paint(Paint.FILTER_BITMAP_FLAG),
            )
        }
    }

    private inline fun recortado(caja: RectF, radio: Float, dibujar: () -> Unit) {
        val guardado = lienzo.save()
        if (radio > 0) {
            lienzo.clipPath(Path().apply { addRoundRect(caja, radio, radio, Path.Direction.CW) })
        } else {
            lienzo.clipRect(caja)
        }
        dibujar()
        lienzo.restoreToCount(guardado)
    }

    private fun degradado(
        x0: Float, y0: Float, x1: Float, y1: Float,
        vararg paradas: Pair<Float, Int>,
        zona: RectF = RectF(0f, 0f, ancho, alto),
    ) {
        lienzo.drawRect(
            zona,
            Paint(Paint.DITHER_FLAG).apply {
                shader = LinearGradient(
                    x0, y0, x1, y1,
                    paradas.map { it.second }.toIntArray(),
                    paradas.map { it.first }.toFloatArray(),
                    Shader.TileMode.CLAMP,
                )
            },
        )
    }

    private fun barra(x: Float, y: Float, largo: Float, porcentaje: Int) {
        lienzo.drawRoundRect(RectF(x, y, x + largo, y + 4f), 2f, 2f, relleno(0x40FFFFFF))
        val hecho = largo * porcentaje.coerceIn(0, 100) / 100
        if (hecho > 0) lienzo.drawRoundRect(RectF(x, y, x + max(4f, hecho), y + 4f), 2f, 2f, relleno(AMARILLO))
    }

    private fun boton(caja: RectF, etiqueta: String, fondo: Int, color: Int) {
        lienzo.drawRoundRect(caja, 17f, 17f, relleno(fondo))
        texto(
            etiqueta, caja.centerX(), caja.top, caja.height(), letra(12.5f, 650, color),
            Paint.Align.CENTER, caja.width() - 12f,
        )
    }

    private fun botonVer(x: Float, y: Float) {
        lienzo.drawCircle(x, y, 16f, relleno(Color.WHITE))
        val icono = Path().apply {
            moveTo(x - 3.6f, y - 5.6f)
            lineTo(x + 5.6f, y)
            lineTo(x - 3.6f, y + 5.6f)
            close()
        }
        lienzo.drawPath(
            icono,
            relleno(TINTA).apply {
                style = Paint.Style.FILL_AND_STROKE
                strokeWidth = 1.4f
                strokeJoin = Paint.Join.ROUND
            },
        )
    }

    /** Llama de 19 unidades (lienzo de 24). */
    private fun llama(x: Float, y: Float) {
        val guardado = lienzo.save()
        lienzo.translate(x - 3f, y)
        lienzo.scale(19f / 24, 19f / 24)
        lienzo.drawPath(
            Path().apply {
                moveTo(12f, 2f)
                rCubicTo(1f, 4f, 6f, 6f, 6f, 12f)
                arcTo(RectF(6f, 8f, 18f, 20f), 0f, 180f)
                rCubicTo(0f, -2.5f, 1f, -4f, 2.2f, -5.2f)
                rCubicTo(0.3f, 1.7f, 1f, 2.7f, 2f, 3.2f)
                cubicTo(9.9f, 8.5f, 10.5f, 5f, 12f, 2f)
                close()
            },
            relleno(AMARILLO),
        )
        lienzo.restoreToCount(guardado)
    }

    private fun recortarEsquinas(radio: Float) {
        val fuera = Path().apply {
            addRoundRect(RectF(0f, 0f, ancho, alto), radio, radio, Path.Direction.CW)
            fillType = Path.FillType.INVERSE_WINDING
        }
        lienzo.drawPath(
            fuera,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) },
        )
    }

    // ------------------------------------------------------------------ texto

    /** Una línea de [altura] unidades desde [arriba], con puntos suspensivos si no cabe en [hasta]. */
    private fun texto(
        texto: String,
        x: Float,
        arriba: Float,
        altura: Float,
        letra: TextPaint,
        lado: Paint.Align = Paint.Align.LEFT,
        hasta: Float = ancho - 2 * MARGEN,
    ) {
        letra.textAlign = lado
        val metrica = letra.fontMetrics
        val base = arriba + (altura - (metrica.descent - metrica.ascent)) / 2 - metrica.ascent
        val visible = TextUtils.ellipsize(texto, letra, hasta, TextUtils.TruncateAt.END)
        lienzo.drawText(visible, 0, visible.length, x, base, letra)
    }

    /** [texto] en hasta [maximo] líneas; la última lleva puntos suspensivos si sobra. */
    private fun partir(texto: String, letra: TextPaint, hasta: Float, maximo: Int): List<String> {
        val lineas = mutableListOf<String>()
        var resto = texto.trim()
        while (resto.isNotEmpty() && lineas.size < maximo - 1) {
            val caben = letra.breakText(resto, true, hasta, null)
            if (caben >= resto.length) break
            val corte = resto.lastIndexOf(' ', caben).takeIf { it > 0 } ?: max(1, caben)
            lineas += resto.take(corte).trimEnd()
            resto = resto.drop(corte).trimStart()
        }
        if (resto.isNotEmpty()) lineas += TextUtils.ellipsize(resto, letra, hasta, TextUtils.TruncateAt.END).toString()
        return lineas
    }

    private fun letra(tamano: Float, peso: Int, color: Int = Color.WHITE, espaciado: Float = 0f) =
        TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            textSize = tamano
            this.color = color
            letterSpacing = espaciado
            typeface = when {
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.P -> Typeface.create(Typeface.SANS_SERIF, peso, false)
                peso >= 600 -> Typeface.create("sans-serif", Typeface.BOLD)
                peso >= 500 -> Typeface.create("sans-serif-medium", Typeface.NORMAL)
                else -> Typeface.SANS_SERIF
            }
        }

    private fun sombra(letra: TextPaint) = letra.setShadowLayer(6f, 0f, 1f, 0x66000000)

    private fun relleno(color: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }

    private fun url(base: String, ruta: String?): String? =
        ruta?.takeIf { it.startsWith("/") && !it.endsWith(".svg") }?.let { base + it }

    companion object {
        /** Zonas pulsables que tiene `res/layout/widget.xml`. */
        const val MAX_ZONAS = 6

        private const val TMDB = "https://image.tmdb.org/t/p"
        private const val GRANDE = "$TMDB/w1280"
        private const val MEDIO = "$TMDB/w500"
        private const val MINIATURA = "$TMDB/w300"

        private const val MARGEN = 15f
        private const val PASO_DIA = 11.2f

        private const val AMARILLO = 0xFFFACC15.toInt()
        private const val TINTA = 0xFF0B0B0F.toInt()
        private const val BLANCO_82 = 0xD0FFFFFF.toInt()
        private const val BLANCO_75 = 0xC0FFFFFF.toInt()
        private const val BLANCO_69 = 0xB0FFFFFF.toInt()
        private const val BLANCO_63 = 0xA0FFFFFF.toInt()
        private const val BLANCO_60 = 0x99FFFFFF.toInt()
        private const val BLANCO_56 = 0x90FFFFFF.toInt()
        private const val BLANCO_50 = 0x80FFFFFF.toInt()
        private val DIAS = intArrayOf(
            0x14FFFFFF, 0x40EAB308, 0x80EAB308.toInt(), 0xC0EAB308.toInt(), AMARILLO,
        )

        private val CON_VERSION_PEQUENA =
            setOf(TipoWidget.CONTINUAR, TipoWidget.CUENTA_ATRAS, TipoWidget.NIVEL, TipoWidget.TAL_DIA)
    }
}
