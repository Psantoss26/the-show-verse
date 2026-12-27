package com.theshowverse.sync

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.Build
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.util.concurrent.Executors

/**
 * Notificación de acceso rápido a la ficha en The Show Verse. Compartida por el
 * servicio de sesiones multimedia (reproducción → "en progreso"/"historial") y el
 * de accesibilidad (navegar por la ficha). Aparece en PRIMER PLANO (heads-up) con
 * el título y el backdrop, contraída y al expandirse (ArteAviso), e
 * id fijo: el último título reemplaza al anterior y persiste hasta
 * tocarla/descartarla. Con cada título (o texto) NUEVO se retira la anterior y se publica
 * otra, para que vuelva a salir en primer plano (una actualización del mismo id
 * no lo hace); releer el mismo título solo la actualiza (ver [RelevoAviso]).
 */
object QuickAccessNotifier {
    // v2: canal de importancia ALTA (heads-up). El id cambia porque Android no
    // permite subir la importancia de un canal ya creado.
    const val CHANNEL_ID = "tsv_quick_access_v2"
    private const val OLD_CHANNEL_ID = "tsv_quick_access"
    const val NOTIF_ID = 1001

    private val bg = Executors.newSingleThreadExecutor()

    // Último aviso publicado: URL de su ficha y texto. Solo se tocan desde `bg`
    // (un único hilo), así que no hay carreras entre los dos servicios.
    private var ultimaClave: String? = null
    private var ultimoTexto: String? = null

    /**
     * Publica/actualiza la notificación para [synced]. Descarga la portada en
     * segundo plano y la muestra en primer plano. No hace nada si falta origen o
     * título, o si el indicador está desactivado.
     */
    fun show(ctx: Context, prefs: Prefs, synced: SyncedInfo?, contentTitleRes: Int) {
        if (!prefs.indicatorEnabled) return
        if (Delegacion.cedida(ctx)) return
        val url = DetailsUrl.build(prefs.origin, synced) ?: return
        val title = synced?.title ?: return
        val app = Idioma.envolver(ctx.applicationContext)
        val contentTitle = app.getString(contentTitleRes, title)
        val arte = ArteAviso.de(synced)
        // «No es correcto»: solo si el servidor registró la detección (los
        // servidores antiguos no devuelven su id).
        val detectionId = synced.detectionId?.takeIf { DetailsUrl.isDetectionId(it) }

        // Descarga las imágenes (si las hay) y luego muestra UNA sola vez con ellas.
        bg.execute {
            val poster = arte.icono?.let { Portadas.cargar(it) }
            val grande = arte.grande?.let { if (it == arte.icono) poster else Portadas.cargar(it) }
            // El backdrop del contraído es el mismo que el grande (misma URL, caché).
            val fondo = arte.contraida?.let { if (it == arte.grande) grande else Portadas.cargar(it) }
            notifyNow(app, contentTitle, url, poster, grande ?: poster, fondo, detectionId)
        }
    }

    fun cancel(ctx: Context) {
        bg.execute {
            ultimaClave = null
            ultimoTexto = null
        }
        try {
            NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
        } catch (e: Exception) {
            /* noop */
        }
    }

    private fun notifyNow(
        app: Context,
        contentTitle: String,
        url: String,
        poster: Bitmap?,
        grande: Bitmap?,
        fondo: Bitmap?,
        detectionId: String?,
    ) {
        ensureChannel(app)
        val mgr = NotificationManagerCompat.from(app)
        val activo = try {
            app.getSystemService(NotificationManager::class.java)
                ?.activeNotifications?.any { it.id == NOTIF_ID } == true
        } catch (e: Exception) {
            false
        }
        val accion = RelevoAviso.decidir(ultimaClave, ultimoTexto, url, contentTitle, activo)
        if (accion == RelevoAviso.Accion.OMITIR) return
        // La app completa abre la ficha en su WebView; Sync apunta directamente
        // a la PWA instalada, sin pasar por el navegador (ver AppVariante).
        val intent = AppVariante.abrirFicha(app, url)
        val pi = PendingIntent.getActivity(
            app,
            0,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val builder = NotificationCompat.Builder(app, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_tsv)
            .setContentTitle(contentTitle)
            .setContentText(app.getString(R.string.notif_open_details))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH) // heads-up en Android < 8
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            // Una actualización del mismo aviso (mismo título releído) no suena
            // ni sale en primer plano; un título o texto nuevo se publica de cero abajo.
            .setOnlyAlertOnce(true)
            .addAction(0, app.getString(R.string.notif_open_details), pi)
        if (detectionId != null) {
            // Abre la corrección NATIVA de esta detección («no había ninguna
            // ficha» / «el título es otro»): el registro del móvil es de la app,
            // no de la web. Código de petición propio: con el mismo que `pi`,
            // FLAG_UPDATE_CURRENT sustituiría uno por otro.
            val fixIntent = PendingIntent.getActivity(
                app,
                1,
                CorreccionActivity.intentFor(app, detectionId),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            builder.addAction(0, app.getString(R.string.notif_not_correct), fixIntent)
        }
        // Contraído (y en primer plano): el backdrop a todo el alto de la fila, en
        // una vista propia que el sistema decora (Android 12+). Antes de Android 12
        // una vista propia no se decora, así que ahí va de icono grande. Sin
        // backdrop, el póster de icono. Al expandir, la imagen grande (el
        // backdrop, que encaja en la franja apaisada sin recortarse) y sin
        // miniatura.
        val contraida = fondo?.takeIf { Build.VERSION.SDK_INT >= Build.VERSION_CODES.S }
            ?.let { vistaContraida(app, contentTitle, it) }
        if (contraida != null) {
            builder.setCustomContentView(contraida)
            builder.setCustomHeadsUpContentView(contraida)
        } else {
            (fondo ?: poster)?.let { builder.setLargeIcon(it) }
        }
        if (grande != null) {
            builder.setStyle(
                NotificationCompat.BigPictureStyle()
                    .bigPicture(grande)
                    .bigLargeIcon(null as Bitmap?),
            )
        }
        try {
            // Título o texto nuevo: se retira el aviso anterior para que el siguiente sea
            // una notificación nueva y salga en primer plano.
            if (accion == RelevoAviso.Accion.ALERTAR && activo) mgr.cancel(NOTIF_ID)
            mgr.notify(NOTIF_ID, builder.build())
            ultimaClave = url
            ultimoTexto = contentTitle
        } catch (e: SecurityException) {
            // Sin permiso POST_NOTIFICATIONS (Android 13+): se ignora.
        }
    }

    /** Título, texto y backdrop del aviso contraído (layout aviso_contraido). */
    private fun vistaContraida(app: Context, contentTitle: String, fondo: Bitmap): RemoteViews {
        val res = app.resources
        val ancho = res.getDimensionPixelSize(R.dimen.aviso_fondo_ancho)
        val alto = res.getDimensionPixelSize(R.dimen.aviso_fondo_alto)
        val radio = res.getDimension(R.dimen.aviso_fondo_radio)
        return RemoteViews(app.packageName, R.layout.aviso_contraido).apply {
            setTextViewText(R.id.aviso_titulo, contentTitle)
            setTextViewText(R.id.aviso_texto, app.getString(R.string.notif_open_details))
            setImageViewBitmap(R.id.aviso_fondo, recorteRedondeado(fondo, ancho, alto, radio))
        }
    }

    /**
     * El backdrop recortado al centro a [ancho]×[alto] px con esquinas de
     * [radio]: una RemoteViews no recorta su ImageView, y un bitmap del tamaño
     * justo no lleva el w780 entero en cada vista de la notificación.
     */
    private fun recorteRedondeado(src: Bitmap, ancho: Int, alto: Int, radio: Float): Bitmap {
        val escala = maxOf(ancho.toFloat() / src.width, alto.toFloat() / src.height)
        val matriz = Matrix().apply {
            setScale(escala, escala)
            postTranslate((ancho - src.width * escala) / 2f, (alto - src.height * escala) / 2f)
        }
        val shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
            setLocalMatrix(matriz)
        }
        val pintura = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { this.shader = shader }
        return Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888).also {
            Canvas(it).drawRoundRect(RectF(0f, 0f, ancho.toFloat(), alto.toFloat()), radio, radio, pintura)
        }
    }

    private fun ensureChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = ctx.getSystemService(NotificationManager::class.java) ?: return
            // Retira el canal antiguo silencioso (importancia baja).
            try {
                mgr.deleteNotificationChannel(OLD_CHANNEL_ID)
            } catch (e: Exception) {
                /* noop */
            }
            // Aunque ya exista: así su nombre sigue al idioma elegido (lo demás no cambia).
            val textos = Idioma.envolver(ctx)
            val ch = NotificationChannel(
                CHANNEL_ID,
                textos.getString(R.string.notif_channel_name),
                NotificationManager.IMPORTANCE_HIGH, // heads-up (primer plano)
            )
            ch.description = textos.getString(R.string.notif_channel_desc)
            mgr.createNotificationChannel(ch)
        }
    }
}
