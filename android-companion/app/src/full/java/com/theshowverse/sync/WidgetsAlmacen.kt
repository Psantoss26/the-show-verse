package com.theshowverse.sync

import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/** Cuenta de la que se alimentan los widgets; el token es propio y de solo lectura. */
data class VinculoWidgets(val token: String, val origen: String, val usuario: String)

/**
 * Lo que los widgets guardan en el móvil: vínculo, última respuesta del servidor,
 * turno de «Esta noche» y arte. En [raiz], fuera de las copias de seguridad: en
 * otro móvil el token no debe aparecer.
 */
class WidgetsAlmacen(private val raiz: File) {

    private val archivoVinculo = File(raiz, "vinculo.json")
    private val archivoDatos = File(raiz, "datos.json")
    private val archivoTurno = File(raiz, "turno.json")
    private val carpetaArte = File(raiz, "arte")

    // --------------------------------------------------------------- vínculo

    fun vinculo(): VinculoWidgets? = synchronized(CERROJO) {
        val json = leer(archivoVinculo) ?: return null
        val token = json.optString("token")
        val origen = json.optString("origen")
        if (token.isEmpty() || origen.isEmpty()) return null
        VinculoWidgets(token, origen, json.optString("usuario"))
    }

    fun vincular(nuevo: VinculoWidgets): Unit = synchronized(CERROJO) {
        val anterior = vinculo()
        if (anterior?.usuario != nuevo.usuario || anterior.origen != nuevo.origen) archivoDatos.delete()
        escribir(
            archivoVinculo,
            JSONObject().put("token", nuevo.token).put("origen", nuevo.origen).put("usuario", nuevo.usuario),
        )
    }

    /** Olvida la cuenta si sigue siendo la de [token]: entretanto ha podido entrar otra. */
    fun desvincular(token: String): Boolean = synchronized(CERROJO) {
        if (vinculo()?.token != token) return false
        archivoVinculo.delete()
        archivoDatos.delete()
        true
    }

    // ----------------------------------------------------------------- datos

    fun datos(): DatosWidgets? = synchronized(CERROJO) { leer(archivoDatos) }?.let(DatosWidgets::leer)

    /** Guarda lo descargado con [token]; false si la cuenta ya es otra. */
    fun guardarDatos(token: String, json: JSONObject): Boolean = synchronized(CERROJO) {
        if (vinculo()?.token != token) return false
        escribir(archivoDatos, DatosWidgets.conservarFallidas(json, leer(archivoDatos)))
        true
    }

    // ------------------------------------------------------ «Otra» propuesta

    fun turno(hoy: LocalDate): Int = synchronized(CERROJO) {
        leer(archivoTurno)?.takeIf { it.optString("dia") == "$hoy" }?.optInt("turno") ?: 0
    }

    fun siguienteTurno(hoy: LocalDate): Unit = synchronized(CERROJO) {
        escribir(archivoTurno, JSONObject().put("dia", "$hoy").put("turno", turno(hoy) + 1))
    }

    // ------------------------------------------------------------------ arte

    /** Dónde se guarda la imagen de [url] (`…/t/p/w500/x.png` → `w500_x.png`). */
    fun archivoArte(url: String): File =
        File(carpetaArte, url.substringAfter("/t/p/").replace(Regex("[^A-Za-z0-9._-]"), "_"))

    /** Borra el arte que ningún widget ha usado en dos semanas. */
    fun purgarArte() {
        val limite = System.currentTimeMillis() - DOS_SEMANAS
        carpetaArte.listFiles()?.filter { it.lastModified() < limite }?.forEach { it.delete() }
    }

    // -------------------------------------------------------------- archivos

    private fun leer(archivo: File): JSONObject? =
        runCatching { JSONObject(archivo.readText()) }.getOrNull()

    /** Escribe aparte y cambia el nombre: si el proceso muere a medias, queda lo anterior. */
    private fun escribir(archivo: File, json: JSONObject) {
        raiz.mkdirs()
        val temporal = File(raiz, "${archivo.name}.tmp")
        temporal.writeText(json.toString())
        temporal.renameTo(archivo)
    }

    private companion object {
        /** Común a todas las instancias: worker, receptores y bridge usan la misma carpeta. */
        val CERROJO = Any()
        const val DOS_SEMANAS = 14L * 24 * 60 * 60 * 1000
    }
}
