package com.theshowverse.sync

/**
 * Decide cómo publicar el aviso de acceso rápido ([QuickAccessNotifier]), que
 * tiene un id fijo. Android (y sobre todo One UI de Samsung) solo ACTUALIZA en
 * silencio una notificación que ya está en la barra: no vuelve a salir en primer
 * plano. Por eso, cuando cambia el título, hay que retirar la anterior y publicar
 * otra.
 *
 * La identidad del título es la URL de su ficha (tipo e id de TMDb, y temporada y
 * episodio si los hay), no su nombre: dos títulos homónimos («Orgullo y
 * prejuicio» de 2005 y de 1995) son títulos distintos.
 */
object RelevoAviso {
    enum class Accion {
        /**
         * Título nuevo, o el mismo con otro texto («Estás viendo…» tras navegar
         * por su ficha, «Añadido a tu historial…»): retirar el aviso anterior y
         * publicarlo de nuevo, con alerta.
         */
        ALERTAR,

        /** Mismo título y texto, y el aviso sigue en la barra: se actualiza sin alertar. */
        ACTUALIZAR,

        /**
         * Mismo título y texto, y el aviso ya no está (el usuario lo tocó o lo
         * descartó): no se vuelve a publicar al releer la pantalla.
         */
        OMITIR,
    }

    fun decidir(
        claveAnterior: String?,
        textoAnterior: String?,
        clave: String,
        texto: String,
        avisoActivo: Boolean,
    ): Accion = when {
        clave != claveAnterior || texto != textoAnterior -> Accion.ALERTAR
        avisoActivo -> Accion.ACTUALIZAR
        else -> Accion.OMITIR
    }
}
