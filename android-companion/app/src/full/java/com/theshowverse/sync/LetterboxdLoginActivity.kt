package com.theshowverse.sync

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.MenuItem
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

/**
 * Inicio de sesión en letterboxd.com DENTRO de la app, para que
 * [LetterboxdPusher] pueda enviar con esa sesión (las cookies del WebView son
 * compartidas por toda la app). Se cierra sola en cuanto la página dice que hay
 * sesión, y lanza una pasada de envío.
 *
 * La sesión se detecta igual que la extensión (`parseLetterboxdFilmPage`): las
 * páginas declaran `person = { loggedIn: false }` y, con sesión, más abajo
 * `person.loggedIn = true`; vale la última asignación.
 */
class LetterboxdLoginActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var listo = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = getString(R.string.letterboxd_login_title)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        CookieManager.getInstance().setAcceptCookie(true)

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            webViewClient = object : WebViewClient() {
                // Solo letterboxd.com (y su reto de Cloudflare) dentro; el resto, fuera no.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host?.let { it == "letterboxd.com" || it.endsWith(".letterboxd.com") || it.endsWith("cloudflare.com") } != true

                override fun onPageFinished(view: WebView, url: String?) = comprobarSesion(view)
            }
            loadUrl(START)
        }
        ViewCompat.setOnApplyWindowInsetsListener(web) { v, insets ->
            val barras = insets.getInsets(WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(0, 0, 0, barras.bottom)
            insets
        }
        setContentView(web)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })
    }

    private fun comprobarSesion(view: WebView) {
        if (listo || isFinishing) return
        view.evaluateJavascript(DETECT_JS) { raw ->
            if (listo || isFinishing || raw != "true") return@evaluateJavascript
            listo = true
            CookieManager.getInstance().flush()
            val prefs = Prefs(this)
            // Lo sabe ya: las pasadas automáticas empiezan a correr.
            val last = prefs.letterboxdLastResult?.let { runCatching { JSONObject(it) }.getOrNull() } ?: JSONObject()
            prefs.letterboxdLastResult = last.put("loggedIn", true).toString()
            WebAppActivity.enviarEventoALaWeb(LetterboxdPusher.WEB_EVENT, last.toString())
            Toast.makeText(this, R.string.letterboxd_login_done, Toast.LENGTH_SHORT).show()
            LetterboxdPusher.run(applicationContext, manual = true)
            LetterboxdPusher.schedule(applicationContext)
            finish()
        }
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId == android.R.id.home) {
            finish()
            return true
        }
        return super.onOptionsItemSelected(item)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        web.apply {
            stopLoading()
            destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val START = "https://letterboxd.com/sign-in/"

        /** "true" si la página en curso es de letterboxd.com con sesión iniciada. */
        private const val DETECT_JS = """
            (function () {
              if (!/(^|\.)letterboxd\.com$/.test(location.hostname)) return false;
              var html = document.documentElement ? document.documentElement.innerHTML : "";
              var m = html.match(/\bloggedIn\s*[:=]\s*(true|false)/g);
              return !!m && /true$/.test(m[m.length - 1]);
            })()
        """
    }
}
