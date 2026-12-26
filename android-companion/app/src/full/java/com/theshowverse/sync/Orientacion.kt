package com.theshowverse.sync

import android.app.Activity
import android.content.pm.ActivityInfo
import android.util.DisplayMetrics
import kotlin.math.min

/**
 * En el móvil la app va siempre en vertical, aunque el giro automático esté
 * activado: el diseño móvil de la web no contempla el apaisado. En tablets gira
 * con el dispositivo.
 *
 * No se puede declarar en el manifiesto, porque allí `screenOrientation` es un
 * valor único para todos los tamaños de pantalla.
 */
object Orientacion {

    /** Lado corto, en dp, desde el que Android considera tablet (`sw600dp`). */
    private const val TABLET_MIN_DP = 600f

    fun esTablet(anchoPx: Int, altoPx: Int, densidad: Float): Boolean =
        densidad > 0f && min(anchoPx, altoPx) / densidad >= TABLET_MIN_DP

    fun aplicar(activity: Activity) {
        // La pantalla entera y no la ventana: una tablet en pantalla dividida
        // tiene una ventana estrecha y sigue siendo una tablet.
        val medidas = DisplayMetrics()
        @Suppress("DEPRECATION")
        activity.windowManager.defaultDisplay.getRealMetrics(medidas)

        val orientacion =
            if (esTablet(medidas.widthPixels, medidas.heightPixels, medidas.density)) {
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            } else {
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            }
        if (activity.requestedOrientation != orientacion) {
            activity.requestedOrientation = orientacion
        }
    }
}
