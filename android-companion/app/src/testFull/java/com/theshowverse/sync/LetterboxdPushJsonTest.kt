package com.theshowverse.sync

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Lo que va y viene en el envío a Letterboxd desde la app: el resultado de
 * `sendLetterboxdPushItems` (netflix-extension/letterboxd-push.js) convertido
 * en el ack que valida el backend (ackSchema en routes/letterboxdPush.js) y en
 * el resumen que lee la web.
 */
class LetterboxdPushJsonTest {

    private val a = "11111111-1111-4111-8111-111111111111"
    private val b = "22222222-2222-4222-8222-222222222222"
    private val c = "33333333-3333-4333-8333-333333333333"
    private val review = "44444444-4444-4444-8444-444444444444"

    private val items = JSONArray(
        """
        [{"id":"$a","action":"diary","tmdbId":550,"mergedIds":["$review"]},
         {"id":"$b","action":"rating","tmdbId":13},
         {"id":"$c","action":"watchlist_add","tmdbId":680}]
        """.trimIndent(),
    )

    @Test
    fun `filas de la cola con las que van dentro`() {
        assertEquals(listOf(a, review, b, c), LetterboxdPushJson.rowIds(items))
    }

    @Test
    fun `pasada completa con un fallo`() {
        val result = JSONObject(
            """{"results":[{"id":"$a","ok":true},{"id":"$review","ok":true},
               {"id":"$b","ok":false,"error":"HTTP 500","retry":true}],"skipped":["$c"],"stopped":null}""",
        )
        val summary = LetterboxdPushJson.summary(result, items)
        assertTrue(summary.getBoolean("success"))
        assertEquals(2, summary.getInt("sent"))
        assertEquals(1, summary.getInt("failed"))
        assertEquals(1, summary.getInt("skipped"))

        val ack = LetterboxdPushJson.ackBody(result)!!
        assertEquals(3, ack.getJSONArray("results").length())
        assertEquals(c, ack.getJSONArray("skipped").getString(0))
        assertEquals(JSONArray(listOf(a, review, b)).toString(), LetterboxdPushJson.resultIds(result).toString())
    }

    @Test
    fun `sin sesion para y lo suelta todo`() {
        val result = JSONObject(
            """{"results":[],"skipped":["$a","$review","$b","$c"],
               "stopped":{"code":"not_logged_in","error":"No has iniciado sesión en letterboxd.com"}}""",
        )
        val summary = LetterboxdPushJson.summary(result, items)
        assertFalse(summary.getBoolean("success"))
        assertEquals("not_logged_in", summary.getString("code"))
        assertEquals(0, summary.getInt("sent"))
        // El ack sigue haciendo falta: suelta la reserva para el ordenador.
        assertEquals(4, LetterboxdPushJson.ackBody(result)!!.getJSONArray("skipped").length())
    }

    @Test
    fun `nada que confirmar`() {
        assertNull(LetterboxdPushJson.ackBody(JSONObject("""{"results":[],"skipped":[]}""")))
    }

    @Test
    fun `lo que devuelve evaluateJavascript`() {
        // Una cadena JS llega serializada: comillas y escapes alrededor del JSON.
        val raw = JSONObject.quote("""{"status":200,"loggedIn":true}""")
        assertTrue(LetterboxdPushJson.decodeEvaluated(raw)!!.getBoolean("loggedIn"))
        assertNull(LetterboxdPushJson.decodeEvaluated("null"))
        assertNull(LetterboxdPushJson.decodeEvaluated(null))
        assertNull(LetterboxdPushJson.decodeEvaluated("true"))
    }

    @Test
    fun `llamadas al script inyectado`() {
        assertEquals(
            "(function () { if (!window.__tsvLetterboxd) return false; " +
                "window.__tsvLetterboxd.send(\"k\", [1]); return true; })()",
            LetterboxdPushJson.callJs("send", "k", "[1]"),
        )
        assertTrue(LetterboxdPushJson.injectionJs("/*x*/").contains("/*x*/"))
        assertTrue(LetterboxdPushJson.takeResultJs("k\"1").contains("\"k\\\"1\""))
    }

    @Test
    fun `fallo con el mismo formato que la extension`() {
        val f = LetterboxdPushJson.failure("unauthorized", "Token no válido")
        assertFalse(f.getBoolean("success"))
        assertEquals("unauthorized", f.getString("code"))
        assertEquals("Token no válido", f.getString("error"))
        assertFalse(LetterboxdPushJson.failure("busy").has("error"))
    }
}
