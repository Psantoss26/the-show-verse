package com.theshowverse.sync

import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Textos de los widgets en el idioma de la app. Los nombres de días y meses van
 * escritos: las abreviaturas de Android cambian con la versión.
 */
class TextosWidgets(private val espanol: Boolean) {

    private fun t(es: String, en: String) = if (espanol) es else en

    private fun unir(vararg partes: String?) = partes.filter { !it.isNullOrBlank() }.joinToString(" · ")

    private fun codigo(item: TituloWidget): String? {
        if (item.temporada == null || item.episodio == null) return null
        return "${t("T", "S")}${item.temporada} E${item.episodio}"
    }

    // ------------------------------------------------------------- por widget

    fun nombre(tipo: TipoWidget): String = when (tipo) {
        TipoWidget.CONTINUAR -> t("Continuar viendo", "Continue watching")
        TipoWidget.TE_TOCA -> t("Te toca", "Up next")
        TipoWidget.PROXIMOS -> t("Próximos episodios", "Upcoming episodes")
        TipoWidget.CUENTA_ATRAS -> t("Cuenta atrás", "Countdown")
        TipoWidget.ESTA_NOCHE -> t("Esta noche", "Tonight")
        TipoWidget.RITMO -> t("Tu ritmo", "Your rhythm")
        TipoWidget.NIVEL -> t("Tu nivel", "Your level")
        TipoWidget.TAL_DIA -> t("Tal día como hoy", "On this day")
    }

    fun vacio(tipo: TipoWidget): String = when (tipo) {
        TipoWidget.CONTINUAR -> t("No tienes nada a medias", "Nothing in progress")
        TipoWidget.TE_TOCA -> t("Estás al día con tus series", "You're all caught up")
        TipoWidget.PROXIMOS -> t("Sin episodios a la vista", "No episodes coming up")
        TipoWidget.CUENTA_ATRAS -> t("Sin estrenos a la vista", "No premieres coming up")
        TipoWidget.ESTA_NOCHE -> t("Añade títulos a Pendientes", "Add titles to your watchlist")
        TipoWidget.RITMO, TipoWidget.NIVEL -> t("Aún no hay datos", "No data yet")
        TipoWidget.TAL_DIA -> t("Hoy no hay recuerdos de otros años", "No memories from past years today")
    }

    val sinSesion get() = t("Abre la app e inicia sesión", "Open the app and sign in")
    val cargando get() = t("Cargando…", "Loading…")
    val verFicha get() = t("Ver ficha", "View details")
    val otra get() = t("Otra", "Another")

    // -------------------------------------------------------------- contenido

    fun continuar(item: TituloWidget, corto: Boolean): String {
        val minutos = item.minutos
        val resto = when {
            minutos == null -> t("${item.porcentaje} %", "${item.porcentaje}%")
            corto -> duracion(minutos)
            espanol -> "${if (minutos == 1 || minutos in 60..119) "Queda" else "Quedan"} ${duracion(minutos)}"
            else -> "${duracion(minutos)} left"
        }
        return unir(codigo(item), resto)
    }

    fun codigoEpisodio(item: TituloWidget): String = codigo(item).orEmpty()

    fun faltan(episodios: Int): String =
        t("${if (episodios == 1) "Falta" else "Faltan"} $episodios", "$episodios left")

    fun duracion(minutos: Int): String {
        val horas = minutos / 60
        val resto = minutos % 60
        return when {
            horas == 0 -> "$minutos min"
            resto == 0 -> t("$horas h", "${horas}h")
            else -> t("$horas h $resto min", "${horas}h ${resto}m")
        }
    }

    /** Película, serie y año de «Esta noche»: solo lo que se sepa. */
    fun ficha(item: TituloWidget): String =
        unir(item.anio, item.duracion?.let(::duracion), item.generos.firstOrNull())

    // ----------------------------------------------------------------- fechas

    fun dia(fecha: LocalDate, hoy: LocalDate): String {
        val semana = (if (espanol) DIAS_ES else DIAS_EN)[fecha.dayOfWeek.value - 1]
        return when (val dias = ChronoUnit.DAYS.between(hoy, fecha)) {
            0L -> t("Hoy", "Today")
            1L -> t("Mañana", "Tomorrow")
            else -> when {
                dias < 7 -> "$semana ${fecha.dayOfMonth}"
                espanol -> "$semana ${fecha.dayOfMonth} de ${mes(fecha).lowercase()}"
                else -> "$semana, ${mes(fecha)} ${fecha.dayOfMonth}"
            }
        }
    }

    /** «2 días»; hoy y mañana ya lo dice el nombre del día. */
    fun enDias(fecha: LocalDate, hoy: LocalDate): String {
        val dias = ChronoUnit.DAYS.between(hoy, fecha)
        return if (dias < 2) "" else t("$dias días", "$dias days")
    }

    fun estreno(item: TituloWidget): String = unir(
        codigo(item),
        when {
            item.episodio != 1 -> item.tituloEpisodio
            item.temporada == 1 -> t("Estreno de la serie", "Series premiere")
            else -> t("Estreno de temporada", "Season premiere")
        },
    )

    /** Número grande y unidad de la cuenta atrás. */
    fun cuenta(fecha: LocalDate, hoy: LocalDate): Pair<String, String> {
        val dias = ChronoUnit.DAYS.between(hoy, fecha)
        return when {
            dias <= 0 -> t("Hoy", "Today") to ""
            dias == 1L -> "1" to t("día", "day")
            else -> "$dias" to t("días", "days")
        }
    }

    fun cuentaDetalle(item: TituloWidget, hoy: LocalDate): String {
        val que = if (item.episodio == 1) "${t("Temporada", "Season")} ${item.temporada}" else codigo(item)
        val fecha = item.fecha ?: return que.orEmpty()
        val semana = (if (espanol) DIAS_ES else DIAS_EN)[fecha.dayOfWeek.value - 1].take(3)
        val numero = fecha.dayOfMonth
        val cuando = when {
            ChronoUnit.DAYS.between(hoy, fecha) < 7 -> "$semana $numero"
            espanol -> "$semana $numero ${mes(fecha).take(3)}"
            else -> "$semana, ${mes(fecha).take(3)} $numero"
        }
        return unir(que, if (espanol) cuando.lowercase() else cuando)
    }

    fun estaSemana(items: List<TituloWidget>, hoy: LocalDate): String {
        val cuantos = items.count { it.fecha != null && it.fecha >= hoy && it.fecha < hoy.plusDays(7) }
        if (cuantos == 0) return ""
        // El servidor manda un máximo: si todos caen en la semana, puede haber más.
        val mas = if (cuantos >= MAXIMO_SERVIDOR) "+" else ""
        return "$cuantos$mas ${t("esta semana", "this week")}"
    }

    fun mes(fecha: LocalDate): String = (if (espanol) MESES_ES else MESES_EN)[fecha.monthValue - 1]

    // --------------------------------------------------------- ritmo y nivel

    fun racha(dias: Int): String = t(if (dias == 1) "día seguido" else "días seguidos", "day streak")

    fun record(dias: Int): String = t("Récord: $dias", "Best: $dias")

    fun nivel(nivel: Nivel): String {
        if (nivel.maximo) return t("Nivel máximo", "Max level")
        val xp = miles(nivel.xpSiguiente)
        return t("$xp XP para el nivel ${nivel.nivel + 1}", "$xp XP to level ${nivel.nivel + 1}")
    }

    /** En español las cifras de cuatro dígitos van sin separador. */
    private fun miles(numero: Int): String {
        if (espanol && numero < 10_000) return "$numero"
        return "$numero".reversed().chunked(3).joinToString(t(".", ",")).reversed()
    }

    fun talDia(item: TituloWidget): String {
        val hace = t(
            "Hoy hace ${item.hace} ${if (item.hace == 1) "año" else "años"}",
            "${item.hace} ${if (item.hace == 1) "year" else "years"} ago today",
        )
        val nota = item.nota?.let {
            val cifra = if (it % 1.0 == 0.0) "${it.toInt()}" else "$it"
            t("Le diste un ${cifra.replace('.', ',')}", "You rated it $cifra")
        }
        return unir(hace, nota)
    }

    private companion object {
        const val MAXIMO_SERVIDOR = 6
        val DIAS_ES = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")
        val DIAS_EN = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
        val MESES_ES = listOf(
            "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
            "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
        )
        val MESES_EN = listOf(
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December",
        )
    }
}
