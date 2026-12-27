package com.theshowverse.sync

import android.content.Context
import android.content.res.Configuration
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

/**
 * Idioma de la app: el elegido en la web, no el del sistema. Inglés mientras no
 * se sepa otro. La app completa lo lee de la cookie de su web y Sync de la
 * respuesta del servidor (ver [NotATitleList.refreshIfStale]).
 */
object Idioma {
    private const val ARCHIVO = "tsv_idioma"
    private const val CLAVE = "idioma"
    private const val COOKIE = "showverse_lang"

    @Volatile private var cargado = false

    /** ¿Se ha elegido español? Si no, inglés. */
    @Volatile var espanol = false
        private set

    /** Lo pone la pantalla visible para rehacerse si el idioma cambia con ella delante. */
    @Volatile var alCambiar: (() -> Unit)? = null

    val locale: Locale get() = if (espanol) Locale("es", "ES") else Locale.ENGLISH

    /** El texto en el idioma elegido, para lo que no sale de `strings.xml`. */
    fun t(es: String, en: String): String = if (espanol) es else en

    /** «T1:E2» o «S1:E2»; lo que no se sepa, «?». */
    fun episodio(temporada: Int?, episodio: Int?): String =
        "${t("T", "S")}${temporada ?: "?"}:E${episodio ?: "?"}"

    fun cargar(ctx: Context) {
        if (cargado) return
        espanol = almacen(ctx).getString(CLAVE, null) == "es"
        cargado = true
    }

    /** Guarda el idioma elegido (`es` o `en`); cualquier otro valor se ignora. */
    fun guardar(ctx: Context, codigo: String?) {
        if (codigo != "es" && codigo != "en") return
        cargar(ctx)
        val nuevo = codigo == "es"
        if (nuevo == espanol) return
        espanol = nuevo
        almacen(ctx).edit().putString(CLAVE, codigo).apply()
        alCambiar?.invoke()
    }

    /** Idioma de la web según su cabecera de cookies: sin cookie, inglés. PURA. */
    fun deCookies(cookies: String?): String {
        val valor = cookies.orEmpty().split(';').map { it.trim() }
            .firstOrNull { it.startsWith("$COOKIE=") }?.substringAfter('=')
        return if (valor == "es") "es" else "en"
    }

    /** [base] con los recursos en el idioma elegido, sin tocar lo demás de su configuración. */
    fun envolver(base: Context): Context {
        cargar(base)
        val config = Configuration()
        config.fontScale = 0f // 0 = la del sistema
        config.setLocale(locale)
        return base.createConfigurationContext(config)
    }

    private fun almacen(ctx: Context) = ctx.getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE)
}

/** Pantalla nativa en el idioma elegido; se rehace si cambia. */
abstract class IdiomaActivity : AppCompatActivity() {
    private var enEspanol = false
    private val comprobar: () -> Unit = {
        runOnUiThread { if (!isFinishing && !isDestroyed && enEspanol != Idioma.espanol) recreate() }
    }

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(Idioma.envolver(newBase))
        enEspanol = Idioma.espanol
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // El título del manifiesto lo resuelve el sistema en su propio idioma.
        val etiqueta = packageManager.getActivityInfo(componentName, 0).labelRes
        if (etiqueta != 0) setTitle(etiqueta)
    }

    override fun onResume() {
        super.onResume()
        Idioma.alCambiar = comprobar
        window.decorView.post(comprobar)
    }

    override fun onPause() {
        if (Idioma.alCambiar === comprobar) Idioma.alCambiar = null
        super.onPause()
    }
}
