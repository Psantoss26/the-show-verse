package com.theshowverse.sync

import com.theshowverse.sync.ProgressDelivery.Outcome
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/** Un evento que falla no puede dejar atascados a los demás. */
class ProgressDeliveryTest {
    private val hour = 3_600_000L
    private var clock = 1_000L
    private val sent = mutableListOf<String>()
    private val ok = SyncClient.Delivery(200, true)

    private class MemoryQueue : ProgressDelivery.Queue {
        val items = mutableListOf<JSONObject>()
        fun add(vararg ids: String) = ids.forEach {
            items += JSONObject().put("payload", JSONObject().put("eventId", it))
        }
        fun ids() = items.map { it.getJSONObject("payload").getString("eventId") }
        // Copias, como las que da el almacenamiento real.
        override fun entries() = items.map { JSONObject(it.toString()) }
        override fun update(eventId: String, change: (JSONObject) -> Unit) = items.filter { it.getJSONObject("payload").getString("eventId") == eventId }.forEach(change)
        override fun remove(eventId: String) { items.removeAt(ids().indexOf(eventId)) }
    }
    private val queue = MemoryQueue()

    private fun pass(stop: () -> Boolean = { false }, respond: (String) -> SyncClient.Delivery) =
        ProgressDelivery.run(queue, stop, {
            val id = it.getString("eventId")
            sent += id
            respond(id)
        }, {}, { clock++ })

    private fun status(code: Int) = SyncClient.Delivery(code, false)

    @Test fun `un fallo del primero no bloquea a los demas`() {
        val failures = listOf<() -> SyncClient.Delivery>(
            { status(500) }, { status(200) }, { throw IOException("timeout") })
        for (failure in failures) {
            queue.items.clear()
            queue.add("malo", "b", "c")
            assertEquals(Outcome.RETRY, pass { if (it == "malo") failure() else ok })
            assertEquals(listOf("malo"), queue.ids())
        }
    }

    @Test fun `los puntos nuevos salen antes que el que ya fallo`() {
        queue.add("malo")
        pass { status(500) }
        queue.add("nuevo")
        sent.clear()
        pass { if (it == "malo") status(500) else ok }
        assertEquals(listOf("nuevo", "malo"), sent)
    }

    @Test fun `una caida general para a los tres fallos y no pierde nada`() {
        queue.add("a", "b", "c", "d", "e")
        repeat(20) {
            sent.clear()
            assertEquals(Outcome.RETRY, pass { status(503) })
            assertEquals(3, sent.size)
            clock += 24 * hour
        }
        assertEquals(5, queue.items.size)
        assertEquals(Outcome.DONE, pass { ok })
        assertTrue(queue.items.isEmpty())
    }

    @Test fun `una cola larga se vacia en una sola pasada`() {
        queue.add(*Array(200) { "e$it" })
        assertEquals(Outcome.DONE, pass { ok })
        assertTrue(queue.items.isEmpty())
    }

    @Test fun `solo se abandona tras un dia fallando mientras otros se confirman`() {
        queue.add("malo")
        repeat(6) {
            queue.add("ok$it")
            pass { id -> if (id == "malo") status(500) else ok }
            assertEquals(listOf("malo"), queue.ids())
            clock += hour
        }
        clock += 24 * hour
        queue.add("ultimo")
        assertEquals(Outcome.DONE, pass { if (it == "malo") status(500) else ok })
        assertTrue(queue.items.isEmpty())
    }

    @Test fun `un titulo sin identificar se descarta a la tercera`() {
        queue.add("raro")
        repeat(2) {
            assertEquals(Outcome.DONE, pass { status(404) })
            assertEquals(1, queue.items.size)
        }
        pass { status(404) }
        assertTrue(queue.items.isEmpty())
    }

    @Test fun `sin permiso o con limite de peticiones se para sin tocar la cola`() {
        for ((code, outcome) in listOf(401 to Outcome.REVOKED, 403 to Outcome.DONE, 429 to Outcome.RETRY)) {
            queue.items.clear(); sent.clear()
            queue.add("a", "b")
            assertEquals(outcome, pass { status(code) })
            assertEquals(1, sent.size)
            assertEquals(listOf("a", "b"), queue.ids())
        }
    }

    @Test fun `si un punto nuevo sustituye la entrega, el que fallaba no vuelve a salir primero`() {
        queue.add("malo")
        var stopped = false
        pass({ stopped }) { stopped = true; status(500) }
        queue.add("nuevo")
        sent.clear()
        pass { if (it == "malo") status(500) else ok }
        assertEquals(listOf("nuevo", "malo"), sent)
    }
}
