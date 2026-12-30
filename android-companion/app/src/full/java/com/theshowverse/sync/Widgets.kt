package com.theshowverse.sync

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.LocalDate
import java.util.TimeZone
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Widgets de la pantalla de inicio: descarga, pintado y refresco (ver docs/android). */
object Widgets {

    private const val PERIODICO = "widgets"
    private const val AHORA = "widgets-ahora"

    private val receptores = mapOf(
        TipoWidget.CONTINUAR to WidgetContinuar::class.java,
        TipoWidget.TE_TOCA to WidgetTeToca::class.java,
        TipoWidget.PROXIMOS to WidgetProximos::class.java,
        TipoWidget.CUENTA_ATRAS to WidgetCuentaAtras::class.java,
        TipoWidget.ESTA_NOCHE to WidgetEstaNoche::class.java,
        TipoWidget.RITMO to WidgetRitmo::class.java,
        TipoWidget.NIVEL to WidgetNivel::class.java,
        TipoWidget.TAL_DIA to WidgetTalDia::class.java,
    )

    fun almacen(ctx: Context) = WidgetsAlmacen(File(ctx.noBackupFilesDir, "widgets"))

    /** Los que hay puestos, con su tipo. */
    private fun puestos(ctx: Context): List<Pair<Int, TipoWidget>> {
        val gestor = AppWidgetManager.getInstance(ctx) ?: return emptyList()
        return receptores.flatMap { (tipo, clase) ->
            gestor.getAppWidgetIds(ComponentName(ctx, clase)).map { it to tipo }
        }
    }

    // -------------------------------------------------------------- refresco

    /**
     * Pasada cada media hora mientras haya widgets. Sin exigir red: también es la
     * que cambia «Mañana» por «Hoy». Nunca un trabajo suelto desde `onUpdate`:
     * WorkManager activa y desactiva un receptor al vaciarse su cola y eso vuelve
     * a llamar a `onUpdate`, en bucle.
     */
    fun programar(ctx: Context) {
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
            PERIODICO,
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<WidgetsWorker>(30, TimeUnit.MINUTES).build(),
        )
    }

    fun pararSiNoHay(ctx: Context) {
        if (puestos(ctx).isEmpty()) WorkManager.getInstance(ctx).cancelUniqueWork(PERIODICO)
    }

    fun refrescarAhora(ctx: Context) {
        if (puestos(ctx).isEmpty()) return
        WorkManager.getInstance(ctx).enqueueUniqueWork(
            AHORA, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<WidgetsWorker>().build(),
        )
    }

    /** BLOQUEANTE. False si el servidor no ha contestado y merece la pena repetir. */
    fun refrescar(ctx: Context): Boolean {
        if (puestos(ctx).isEmpty()) {
            pararSiNoHay(ctx)
            return true
        }
        val almacen = almacen(ctx)
        val vinculo = almacen.vinculo()
        val contestado = vinculo == null || descargarDatos(ctx, almacen, vinculo)
        // Con arte pendiente, los widgets siguen como estaban hasta tenerlo.
        val faltan = pintar(ctx, soloCompletos = true)
        faltan.forEach { descargarArte(it, almacen.archivoArte(it)) }
        if (faltan.isNotEmpty()) pintar(ctx)
        almacen.purgarArte()
        return contestado
    }

    private fun descargarDatos(ctx: Context, almacen: WidgetsAlmacen, vinculo: VinculoWidgets): Boolean {
        Idioma.cargar(ctx)
        val zona = URLEncoder.encode(TimeZone.getDefault().id, "UTF-8")
        val idioma = if (Idioma.espanol) "es" else "en"
        return try {
            val conn = conectar(vinculo, "GET", "?tz=$zona&lang=$idioma")
            try {
                when (conn.responseCode) {
                    HttpURLConnection.HTTP_OK -> {
                        val texto = conn.inputStream.bufferedReader().use { it.readText() }
                        almacen.guardarDatos(vinculo.token, JSONObject(texto))
                        true
                    }
                    HttpURLConnection.HTTP_UNAUTHORIZED -> {
                        almacen.desvincular(vinculo.token)
                        true
                    }
                    else -> false
                }
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            false
        }
    }

    private fun conectar(vinculo: VinculoWidgets, metodo: String, consulta: String = ""): HttpURLConnection {
        val conn = URL("${vinculo.origen}/api/widgets$consulta").openConnection() as HttpURLConnection
        conn.requestMethod = metodo
        conn.connectTimeout = 10_000
        conn.readTimeout = 25_000
        // Una redirección no debe llevarse el token a otro sitio.
        conn.instanceFollowRedirects = false
        conn.setRequestProperty("Authorization", "Bearer ${vinculo.token}")
        conn.setRequestProperty("Accept", "application/json")
        return conn
    }

    private fun descargarArte(url: String, destino: File) {
        val temporal = File(destino.path + ".tmp")
        try {
            destino.parentFile?.mkdirs()
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 6000
            conn.readTimeout = 10_000
            conn.inputStream.use { entrada -> temporal.outputStream().use { entrada.copyTo(it) } }
            temporal.renameTo(destino)
        } catch (e: Exception) {
            temporal.delete()
        }
    }

    // ---------------------------------------------------------------- cuenta

    fun vincular(ctx: Context, vinculo: VinculoWidgets) {
        almacen(ctx).vincular(vinculo)
        refrescarAhora(ctx)
    }

    /** Vacía los widgets al momento y revoca el token en segundo plano. */
    fun desvincular(ctx: Context) {
        val almacen = almacen(ctx)
        val vinculo = almacen.vinculo() ?: return
        if (!almacen.desvincular(vinculo.token)) return
        thread(name = "widgets-salir") {
            pintar(ctx)
            try {
                conectar(vinculo, "DELETE").apply { responseCode }.disconnect()
            } catch (e: Exception) {
                // Sin red: el token queda sin dueño en el móvil y solo permitía leer.
            }
        }
    }

    // --------------------------------------------------------------- pintado

    /**
     * Pinta con lo que hay en el móvil y devuelve las imágenes que faltan. Con
     * [soloCompletos], el widget al que le falte alguna se queda como estaba.
     */
    @Synchronized
    fun pintar(ctx: Context, soloCompletos: Boolean = false): Set<String> {
        val puestos = puestos(ctx)
        if (puestos.isEmpty()) return emptySet()
        Idioma.cargar(ctx)
        val almacen = almacen(ctx)
        val hoy = LocalDate.now()
        val vinculo = almacen.vinculo()
        val datos = if (vinculo == null) null else almacen.datos()
        val turno = almacen.turno(hoy)
        val gestor = AppWidgetManager.getInstance(ctx)
        val faltan = linkedSetOf<String>()
        for ((id, tipo) in puestos) {
            val arte = ArteEnDisco(almacen)
            val dibujo = WidgetsDibujo(TextosWidgets(Idioma.espanol), hoy, vinculo?.origen, arte)
            val vistas = vistas(ctx, tipo, gestor.getAppWidgetOptions(id)) { medida, densidad, pixeles, radio ->
                dibujo.pintar(tipo, datos, turno, medida, densidad, pixeles, radio)
            }
            faltan += arte.faltan
            if (!soloCompletos || arte.faltan.isEmpty()) gestor.updateAppWidget(id, vistas)
        }
        return faltan
    }

    /** Una versión por orientación: el widget mide distinto en cada una. */
    private fun vistas(
        ctx: Context,
        tipo: TipoWidget,
        opciones: Bundle,
        pintar: (MedidaWidget, Float, Float, Float) -> WidgetPintado,
    ): RemoteViews {
        val metrica = ctx.resources.displayMetrics
        // El sistema rechaza un widget cuyos bitmaps sumen más de 1,5 pantallas.
        val pixeles = 0.6f * metrica.widthPixels * metrica.heightPixels
        val radio = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ctx.resources.getDimension(android.R.dimen.system_app_widget_background_radius) / metrica.density
        } else {
            26f
        }
        fun version(claveAncho: String, claveAlto: String): Pair<MedidaWidget, () -> RemoteViews> {
            val inicial = medidaInicial(tipo)
            val medida = MedidaWidget(
                opciones.getInt(claveAncho).toFloat().takeIf { it > 0 } ?: inicial.ancho,
                opciones.getInt(claveAlto).toFloat().takeIf { it > 0 } ?: inicial.alto,
            )
            return medida to { remoteViews(ctx, medida, pintar(medida, metrica.density, pixeles, radio)) }
        }
        val (medidaVertical, vertical) = version(
            AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,
        )
        val (medidaHorizontal, horizontal) = version(
            AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,
        )
        if (medidaVertical == medidaHorizontal) return vertical()
        return RemoteViews(horizontal(), vertical())
    }

    private fun medidaInicial(tipo: TipoWidget) = when (tipo) {
        TipoWidget.CONTINUAR, TipoWidget.TE_TOCA, TipoWidget.RITMO -> MedidaWidget(338f, 158f)
        TipoWidget.PROXIMOS, TipoWidget.ESTA_NOCHE -> MedidaWidget(338f, 354f)
        TipoWidget.CUENTA_ATRAS, TipoWidget.NIVEL, TipoWidget.TAL_DIA -> MedidaWidget(158f, 158f)
    }

    private fun remoteViews(ctx: Context, medida: MedidaWidget, pintado: WidgetPintado): RemoteViews {
        val vistas = RemoteViews(ctx.packageName, R.layout.widget)
        vistas.setImageViewBitmap(R.id.widget_imagen, pintado.imagen)
        vistas.setContentDescription(R.id.widget_imagen, pintado.descripcion)
        vistas.setOnClickPendingIntent(R.id.widget_imagen, abrir(ctx, pintado.url))
        val densidad = ctx.resources.displayMetrics.density
        val ancho = medida.ancho * densidad
        val alto = medida.alto * densidad
        ZONAS.forEachIndexed { i, (zona, toque) ->
            val datos = pintado.zonas.getOrNull(i)
            vistas.setViewVisibility(zona, if (datos == null) View.GONE else View.VISIBLE)
            if (datos == null) return@forEachIndexed
            // La posición de una vista de un widget no se puede fijar; su relleno sí.
            vistas.setViewPadding(
                zona,
                (datos.zona.left * ancho).toInt(),
                (datos.zona.top * alto).toInt(),
                ((1 - datos.zona.right) * ancho).toInt(),
                ((1 - datos.zona.bottom) * alto).toInt(),
            )
            vistas.setContentDescription(toque, datos.descripcion)
            vistas.setOnClickPendingIntent(toque, if (datos.url == null) otra(ctx) else abrir(ctx, datos.url))
        }
        return vistas
    }

    private fun abrir(ctx: Context, url: String?): PendingIntent = PendingIntent.getActivity(
        ctx, 0,
        WebAppActivity.intentFor(ctx, url ?: BuildConfig.DEFAULT_ORIGIN),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun otra(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
        ctx, 0,
        Intent(ctx, WidgetEstaNoche::class.java).setAction(WidgetEstaNoche.OTRA),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private val ZONAS = listOf(
        R.id.widget_zona_1 to R.id.widget_toque_1,
        R.id.widget_zona_2 to R.id.widget_toque_2,
        R.id.widget_zona_3 to R.id.widget_toque_3,
        R.id.widget_zona_4 to R.id.widget_toque_4,
        R.id.widget_zona_5 to R.id.widget_toque_5,
        R.id.widget_zona_6 to R.id.widget_toque_6,
    )
}

/** Arte ya descargado; apunta lo que falta para que lo baje el worker. */
private class ArteEnDisco(private val almacen: WidgetsAlmacen) : ArteWidgets {
    val faltan = linkedSetOf<String>()

    override fun prever(url: String) {
        val archivo = almacen.archivoArte(url)
        if (archivo.exists()) archivo.setLastModified(System.currentTimeMillis()) else faltan += url
    }

    override fun imagen(url: String, anchoPx: Int): Bitmap? {
        prever(url)
        if (url in faltan) return null
        val ruta = almacen.archivoArte(url).path
        val opciones = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(ruta, opciones)
        opciones.inJustDecodeBounds = false
        opciones.inSampleSize = Integer.highestOneBit((opciones.outWidth / anchoPx.coerceAtLeast(1)).coerceAtLeast(1))
        return BitmapFactory.decodeFile(ruta, opciones)
    }
}

class WidgetsWorker(ctx: Context, parametros: WorkerParameters) : Worker(ctx, parametros) {
    override fun doWork(): Result =
        if (Widgets.refrescar(applicationContext) || runAttemptCount >= 3) Result.success() else Result.retry()
}

/** Receptor de un widget; el sistema exige una clase por cada uno que se ofrece. */
abstract class ReceptorWidget : AppWidgetProvider() {

    override fun onUpdate(ctx: Context, gestor: AppWidgetManager, ids: IntArray) {
        Widgets.programar(ctx)
        enSegundoPlano { Widgets.pintar(ctx) }
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, gestor: AppWidgetManager, id: Int, opciones: Bundle) =
        enSegundoPlano { Widgets.pintar(ctx) }

    override fun onDisabled(ctx: Context) = Widgets.pararSiNoHay(ctx)

    protected fun enSegundoPlano(tarea: () -> Unit) {
        val pendiente = goAsync()
        thread(name = "widgets") {
            try {
                tarea()
            } finally {
                pendiente?.finish()
            }
        }
    }
}

class WidgetContinuar : ReceptorWidget()
class WidgetTeToca : ReceptorWidget()
class WidgetProximos : ReceptorWidget()
class WidgetCuentaAtras : ReceptorWidget()
class WidgetRitmo : ReceptorWidget()
class WidgetNivel : ReceptorWidget()
class WidgetTalDia : ReceptorWidget()

class WidgetEstaNoche : ReceptorWidget() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != OTRA) return super.onReceive(ctx, intent)
        enSegundoPlano {
            Widgets.almacen(ctx).siguienteTurno(LocalDate.now())
            if (Widgets.pintar(ctx).isNotEmpty()) Widgets.refrescarAhora(ctx)
        }
    }

    companion object {
        const val OTRA = "com.theshowverse.sync.widget.OTRA"
    }
}
