package com.theshowverse.sync

import android.app.Activity
import android.app.Application
import android.content.res.Configuration
import android.os.Bundle

/**
 * Aplica [Orientacion] a todas las pantallas de la app completa desde un solo
 * sitio, al crearse y cuando cambia la pantalla (un plegable que se abre o se
 * cierra pasa de móvil a tablet sin recrear la actividad).
 */
class TheShowVerseApp : Application(), Application.ActivityLifecycleCallbacks {

    private val abiertas = mutableSetOf<Activity>()

    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(this)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        abiertas.forEach(Orientacion::aplicar)
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        abiertas += activity
        Orientacion.aplicar(activity)
    }

    override fun onActivityDestroyed(activity: Activity) {
        abiertas -= activity
    }

    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
}
