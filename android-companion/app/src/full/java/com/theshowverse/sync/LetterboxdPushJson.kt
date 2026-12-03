package com.theshowverse.sync

import org.json.JSONArray
import org.json.JSONObject

/**
 * Lo puro del envío a Letterboxd desde la app (ver [LetterboxdPusher]): el
 * código que se inyecta en el WebView y el JSON que va y viene. Sin Android,
 * para poder probarlo en la JVM.
 */
object LetterboxdPushJson {

    /** Donde el script deja cada resultado, por clave de la petición. */
    private const val RESULTS = "window.__tsvLetterboxdResults"

    /**
     * Envuelve `letterboxd-push.js` (el de la extensión) para la página de
     * letterboxd.com: lo deja dentro de una función (se puede inyectar varias
     * veces) y expone `window.__tsvLetterboxd` con tres operaciones que dejan
     * su resultado en [RESULTS] para que Kotlin lo recoja con [takeResultJs].
     * Lo ya enviado se apunta en localStorage de letterboxd.com, como hace la
     * extensión en chrome.storage.local.
     */
    fun injectionJs(script: String): String = """
        (function () {
          if (window.__tsvLetterboxd) return;
          $script
          const storage = {
            get: async (key) => {
              try {
                const raw = window.localStorage.getItem("tsv." + key);
                return { [key]: raw ? JSON.parse(raw) : undefined };
              } catch (_) { return {}; }
            },
            set: async (values) => {
              for (const [key, value] of Object.entries(values)) {
                try { window.localStorage.setItem("tsv." + key, JSON.stringify(value)); } catch (_) {}
              }
            },
          };
          const finish = (key, value) => {
            $RESULTS = $RESULTS || {};
            $RESULTS[key] = JSON.stringify(value);
          };
          const fail = (key, err) => finish(key, { error: String((err && err.message) || err) });
          window.__tsvLetterboxd = {
            session(key) {
              (async () => {
                const res = await letterboxdPushFetch(LETTERBOXD_PUSH_ORIGIN + "/tmdb/550/");
                const film = parseLetterboxdFilmPage(await res.text());
                finish(key, { status: res.status, loggedIn: film.loggedIn });
              })().catch((err) => fail(key, err));
            },
            send(key, items) {
              sendLetterboxdPushItems(items, storage).then((value) => finish(key, value), (err) => fail(key, err));
            },
            forget(key, ids) {
              forgetLetterboxdSentIds(storage, ids).then(() => finish(key, { ok: true }), (err) => fail(key, err));
            },
          };
        })();
    """.trimIndent()

    /** Llama a una operación de `__tsvLetterboxd`; false si la página aún no la tiene. */
    fun callJs(operation: String, key: String, argumentJson: String? = null): String {
        val args = listOfNotNull(JSONObject.quote(key), argumentJson).joinToString(", ")
        return "(function () { if (!window.__tsvLetterboxd) return false; " +
            "window.__tsvLetterboxd.$operation($args); return true; })()"
    }

    /** Recoge (y borra) el resultado de [key]: la cadena JSON, o null si aún no está. */
    fun takeResultJs(key: String): String {
        val k = JSONObject.quote(key)
        return "(function () { var r = $RESULTS && $RESULTS[$k]; " +
            "if (r) delete $RESULTS[$k]; return r || null; })()"
    }

    /**
     * Lo que devuelve `evaluateJavascript` es el valor serializado en JSON: una
     * cadena entre comillas con el JSON dentro, o `null`.
     */
    fun decodeEvaluated(raw: String?): JSONObject? {
        if (raw.isNullOrBlank() || raw == "null") return null
        return try {
            val inner = JSONArray("[$raw]").get(0)
            if (inner is String) JSONObject(inner) else null
        } catch (_: Exception) {
            null
        }
    }

    /** Filas de la cola de una entrada: la suya y las que lleva dentro (`mergedIds`). */
    fun rowIds(items: JSONArray): List<String> {
        val out = mutableListOf<String>()
        for (i in 0 until items.length()) {
            val item = items.optJSONObject(i) ?: continue
            item.optString("id").takeIf { it.isNotBlank() }?.let(out::add)
            val merged = item.optJSONArray("mergedIds") ?: continue
            for (j in 0 until merged.length()) merged.optString(j).takeIf { it.isNotBlank() }?.let(out::add)
        }
        return out
    }

    /**
     * Cuerpo de `POST /api/letterboxd/outbox/ack` a partir de lo que devolvió
     * `sendLetterboxdPushItems`. Null si no hay nada que confirmar ni soltar.
     */
    fun ackBody(sendResult: JSONObject): JSONObject? {
        val results = sendResult.optJSONArray("results") ?: JSONArray()
        val skipped = sendResult.optJSONArray("skipped") ?: JSONArray()
        if (results.length() == 0 && skipped.length() == 0) return null
        return JSONObject().put("results", results).put("skipped", skipped)
    }

    /** Ids confirmados en un resultado de envío (para olvidarlos tras el ack). */
    fun resultIds(sendResult: JSONObject): JSONArray {
        val out = JSONArray()
        val results = sendResult.optJSONArray("results") ?: return out
        for (i in 0 until results.length()) results.optJSONObject(i)?.optString("id")?.takeIf { it.isNotBlank() }?.let(out::put)
        return out
    }

    /** Resumen de una pasada, el mismo formato que la extensión: `{ success, code?, error?, sent, failed, skipped }`. */
    fun summary(sendResult: JSONObject, items: JSONArray): JSONObject {
        val results = sendResult.optJSONArray("results") ?: JSONArray()
        var sent = 0
        var failed = 0
        val handled = HashSet<String>()
        for (i in 0 until results.length()) {
            val r = results.optJSONObject(i) ?: continue
            handled += r.optString("id")
            if (r.optBoolean("ok")) sent++ else failed++
        }
        val stopped = sendResult.optJSONObject("stopped")
        val out = JSONObject().put("sent", sent).put("failed", failed)
        if (stopped != null) {
            return out.put("success", false).put("code", stopped.optString("code", "push"))
                .put("error", stopped.optString("error"))
        }
        var skipped = 0
        for (i in 0 until items.length()) if (items.optJSONObject(i)?.optString("id") !in handled) skipped++
        return out.put("success", true).put("enabled", true).put("skipped", skipped)
    }

    fun failure(code: String, error: String? = null): JSONObject =
        JSONObject().put("success", false).put("code", code).put("sent", 0).put("failed", 0).apply {
            if (!error.isNullOrBlank()) put("error", error)
        }
}
