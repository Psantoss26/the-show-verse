package com.theshowverse.sync

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.graphics.Outline
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewOutlineProvider
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.widget.SwitchCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.theshowverse.sync.databinding.ActivityMainBinding

/**
 * PANEL NATIVO DE SINCRONIZACIÓN (permisos, apps a sincronizar, registro de
 * eventos y de detecciones).
 *
 * En The Show Verse Sync es la pantalla de inicio. En la app completa se llega
 * desde Ajustes de la web (puente JS) o al emparejar por enlace, y si Sync está
 * instalada solo explica que la sincronización es de ella (ver [Delegacion]).
 * El nombre de la clase se mantiene para no romper referencias antiguas.
 */
class MainActivity : IdiomaActivity() {

    companion object {
        const val EXTRA_PWA_UNAVAILABLE = "com.theshowverse.sync.PWA_UNAVAILABLE"
    }

    private lateinit var binding: ActivityMainBinding
    private lateinit var prefs: Prefs

    private val notifPermLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        BarrasDelSistema.ajustar(this)
        prefs = Prefs(this)
        if (prefs.isPaired()) ProgressOutbox.schedule(this)
        // Trae también el idioma elegido en la web (en Sync no hay otra vía).
        NotATitleList.refreshIfStale(prefs, force = true)
        requestNotifPermissionIfNeeded()

        binding.grantButton.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        binding.pauseSwitch.setOnCheckedChangeListener { _, checked ->
            prefs.paused = checked
            render()
        }
        binding.indicatorSwitch.setOnCheckedChangeListener { _, checked ->
            prefs.indicatorEnabled = checked
            if (checked) requestNotifPermissionIfNeeded()
        }
        binding.a11ySwitch.setOnCheckedChangeListener { _, checked ->
            prefs.a11yEnabled = checked
            render()
        }
        filaConmuta(binding.pauseRow, binding.pauseSwitch)
        filaConmuta(binding.indicatorRow, binding.indicatorSwitch)
        filaConmuta(binding.a11yRow, binding.a11ySwitch)
        binding.a11yButton.setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
        binding.unpairButton.setOnClickListener {
            prefs.clearPairing()
            render()
        }
        binding.refreshButton.setOnClickListener { render() }
        binding.clearLogsButton.setOnClickListener {
            prefs.clearLogs()
            render()
        }
        binding.testButton.setOnClickListener { sendTest() }
        // Diagnóstico de fluidez de la web: solo existe en la app completa.
        val rendimiento = AppVariante.rendimiento(this)
        binding.perfButton.visibility = if (rendimiento != null) View.VISIBLE else View.GONE
        binding.perfButton.setOnClickListener { rendimiento?.let { startActivity(it) } }
        binding.detectionsButton.setOnClickListener {
            startActivity(DeteccionesActivity.intentFor(this))
        }
        binding.delegatedOpenButton.setOnClickListener { Delegacion.abrirSync(this) }
        binding.openWebButton.setOnClickListener { abrirWeb() }
        mostrarPwaNoDisponible()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        mostrarPwaNoDisponible()
    }

    private fun mostrarPwaNoDisponible() {
        if (!intent.getBooleanExtra(EXTRA_PWA_UNAVAILABLE, false)) return
        intent.removeExtra(EXTRA_PWA_UNAVAILABLE)
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle(R.string.pwa_unavailable_title)
            .setMessage(R.string.pwa_unavailable_message)
            .setPositiveButton(android.R.string.ok, null)
            .show()
    }

    /** Android 13+ requiere permiso en runtime para publicar la notificación. */
    private fun requestNotifPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics,
        ).toInt()

    /** Envía un visionado de prueba (película conocida) para verificar de punta a
     * punta el token + origen + backend, sin depender de la detección. */
    private fun sendTest() {
        val token = prefs.token
        val origin = prefs.origin
        if (token.isNullOrBlank() || origin.isNullOrBlank()) {
            prefs.addLog(Idioma.t("Prueba: no vinculado (falta token/origen)", "Test: not linked (token/origin missing)"))
            render()
            return
        }
        val test = PlaybackSignal(
            host = "test",
            platformId = "test",
            platformName = Idioma.t("Prueba", "Test"),
            movieTitle = "Interstellar",
            tabTitle = "Interstellar",
        )
        prefs.addLog(Idioma.t("Prueba enviada a $origin", "Test sent to $origin"))
        SyncClient.send(origin, token, test) { ok, err, _, _ ->
            runOnUiThread {
                prefs.addLog(
                    if (ok) Idioma.t("Prueba: ✓ OK (mira el historial)", "Test: ✓ OK (check your history)")
                    else Idioma.t("Prueba: ✗ $err", "Test: ✗ $err"),
                )
                render()
            }
        }
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun hasNotificationAccess(): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)

    /** Ajustes de la web, donde se vincula (Sync no tiene web dentro). */
    private fun abrirWeb() {
        val origen = (prefs.origin ?: BuildConfig.DEFAULT_ORIGIN).trimEnd('/')
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$origen/profile/settings")))
        } catch (e: Exception) {
            /* Sin navegador: no se puede hacer más. */
        }
    }

    /** Con la sincronización cedida a Sync, solo se ve el título y el aviso. */
    private fun renderCedida(cedida: Boolean) {
        binding.delegatedPanel.visibility = if (cedida) View.VISIBLE else View.GONE
        val contenido = binding.content
        for (i in 0 until contenido.childCount) {
            val hijo = contenido.getChildAt(i)
            if (i == 0 || hijo === binding.delegatedPanel) continue
            if (cedida) {
                hijo.tag = hijo.tag ?: hijo.visibility
                hijo.visibility = View.GONE
            } else if (hijo.tag is Int) {
                hijo.visibility = hijo.tag as Int
                hijo.tag = null
            }
        }
    }

    private fun render() {
        val cedida = Delegacion.cedida(this)
        renderCedida(cedida)
        if (cedida) return
        val access = hasNotificationAccess()
        binding.pauseSwitch.isChecked = prefs.paused
        binding.indicatorSwitch.isChecked = prefs.indicatorEnabled
        pintarPuntoEstado(
            when {
                !prefs.isPaired() -> R.color.tsv_text_muted
                !access || prefs.paused -> R.color.tsv_amber
                else -> R.color.tsv_success
            },
        )
        binding.statusText.text = when {
            !prefs.isPaired() -> getString(R.string.status_not_paired)
            !access -> getString(R.string.status_no_access)
            prefs.paused -> getString(R.string.status_paused)
            else -> getString(R.string.status_active, prefs.origin ?: "")
        }
        val pending = ProgressOutbox.pendingCount(this)
        if (prefs.isPaired() && pending > 0) {
            binding.statusText.append("\n" + Idioma.t("Envíos pendientes de sincronizar: $pending", "Waiting to sync: $pending"))
        }
        binding.grantButton.visibility = if (access) View.GONE else View.VISIBLE
        binding.detectionsButton.visibility = if (prefs.isPaired()) View.VISIBLE else View.GONE
        // En la app completa se vincula desde su propia web; en Sync, fuera.
        binding.openWebButton.visibility =
            if (!prefs.isPaired() && !BuildConfig.CEDE_A_SYNC) View.VISIBLE else View.GONE

        // Detección de ficha por accesibilidad: activa solo si el servicio está
        // concedido en Ajustes Y el toggle de la app está encendido.
        binding.a11ySwitch.isChecked = prefs.a11yEnabled
        val a11yGranted = isAccessibilityServiceEnabled()
        binding.a11yStatus.text = getString(
            if (a11yGranted && prefs.a11yEnabled) R.string.a11y_status_on
            else R.string.a11y_status_off,
        )
        binding.a11yButton.visibility = if (a11yGranted) View.GONE else View.VISIBLE

        renderLogs(prefs.logs())
        renderApps()
    }

    /** ¿Está concedido nuestro servicio de accesibilidad en Ajustes del sistema? */
    private fun isAccessibilityServiceEnabled(): Boolean {
        val expected = "$packageName/${AccessibilityStreamingService::class.java.name}"
        val enabled = Settings.Secure.getString(
            contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        ) ?: return false
        return enabled.split(':').any { it.equals(expected, ignoreCase = true) }
    }

    /** Pinta el registro con color por tipo: ✓ éxito (verde), ✗ error (rojo),
     * resto atenuado. Mucho más legible que un bloque monocromo. */
    private fun renderLogs(raw: String) {
        if (raw.isBlank()) {
            binding.logText.text = getString(R.string.log_empty)
            return
        }
        val success = ContextCompat.getColor(this, R.color.tsv_success)
        val error = ContextCompat.getColor(this, R.color.tsv_error)
        val muted = ContextCompat.getColor(this, R.color.tsv_muted)
        val sb = SpannableStringBuilder()
        raw.split("\n").forEachIndexed { i, line ->
            if (i > 0) sb.append("\n")
            val start = sb.length
            sb.append(line)
            val color = when {
                line.contains("✓") -> success
                line.contains("✗") -> error
                else -> muted
            }
            sb.setSpan(
                ForegroundColorSpan(color),
                start,
                sb.length,
                Spannable.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        binding.logText.text = sb
    }

    /** App instalada en este móvil (con su icono y su nombre reales). */
    private data class AppInstalada(val pkg: String, val nombre: String, val icono: Drawable)

    private fun appInstalada(pkg: String): AppInstalada? = try {
        val info = packageManager.getApplicationInfo(pkg, 0)
        // El nombre de la lista manda (une variantes como «Prime Video»); el de
        // la app solo para las que se añaden a mano, que si no serían el paquete.
        val nombre = Platforms.KNOWN[pkg] ?: packageManager.getApplicationLabel(info).toString()
        AppInstalada(pkg, nombre, packageManager.getApplicationIcon(info))
    } catch (e: PackageManager.NameNotFoundException) {
        null
    }

    /**
     * Una fila por app INSTALADA (conocida o vista reproduciendo) con su icono y
     * su nombre reales. Las plataformas compatibles que no están instaladas van
     * en una línea aparte, sin interruptor: no hay nada que activar en ellas, y
     * los paquetes duplicados (tres de Prime Video) salían repetidos.
     */
    private fun renderApps() {
        val container = binding.appsContainer
        container.removeAllViews()
        val instaladas = (Platforms.KNOWN.keys + prefs.seenPackages())
            .distinct()
            .mapNotNull { appInstalada(it) }
            .sortedBy { it.nombre.lowercase() }
        val nombresInstalados = instaladas.map { it.nombre }.toSet()
        val noInstaladas = Platforms.KNOWN.values.distinct()
            .filter { it !in nombresInstalados }
            .sortedBy { it.lowercase() }

        if (instaladas.isEmpty()) {
            container.addView(TextView(this).apply {
                text = getString(R.string.apps_none_installed)
                setTextColor(ContextCompat.getColor(context, R.color.tsv_text_muted))
                textSize = 13f
                setPadding(0, dp(16), 0, dp(16))
            })
        }
        for (app in instaladas) container.addView(filaApp(app))

        binding.appsOtherText.visibility = if (noInstaladas.isEmpty()) View.GONE else View.VISIBLE
        binding.appsOtherText.text = getString(
            R.string.apps_also_supported,
            noInstaladas.joinToString(", "),
        )
    }

    private fun filaApp(app: AppInstalada): View {
        val enabled = prefs.isEnabled(app.pkg)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(64)
            setPadding(0, dp(10), 0, dp(10))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }
        // Icono de la app recortado en un cuadrado redondeado, como las baldosas
        // de Ajustes (los adaptativos llegan sin máscara).
        val icono = ImageView(this).apply {
            setImageDrawable(app.icono)
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = LinearLayout.LayoutParams(dp(40), dp(40)).apply {
                marginEnd = dp(16)
            }
            outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) {
                    outline.setRoundRect(0, 0, view.width, view.height, dp(12).toFloat())
                }
            }
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            alpha = if (enabled) 1f else 0.45f
        }
        val label = TextView(this).apply {
            text = app.nombre
            setTextColor(ContextCompat.getColor(context, R.color.tsv_text))
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            alpha = if (enabled) 1f else 0.5f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                .apply { marginEnd = dp(12) }
        }
        val toggle = SwitchCompat(this).apply {
            isChecked = enabled
            contentDescription = app.nombre
            setOnCheckedChangeListener { _, checked ->
                prefs.setEnabled(app.pkg, checked)
                icono.alpha = if (checked) 1f else 0.45f
                label.alpha = if (checked) 1f else 0.5f
            }
        }
        row.setOnClickListener { toggle.toggle() }
        row.addView(icono)
        row.addView(label)
        row.addView(toggle)
        return row
    }

    /** Toda la fila (icono, textos) cambia el interruptor, como en la web. */
    private fun filaConmuta(fila: View, interruptor: SwitchCompat) {
        fila.setOnClickListener { interruptor.toggle() }
    }

    private fun pintarPuntoEstado(color: Int) {
        binding.statusDot.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(ContextCompat.getColor(this@MainActivity, color))
        }
    }
}
