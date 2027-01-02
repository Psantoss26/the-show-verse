---
tags: [area/features, type/referencia]
aliases: [Listas, Lists, Colecciones]
---
# Listas

Listas del usuario, listas de Trakt y colecciones de películas.

## Página `/lists`

Tres pestañas (la elegida se guarda en la cookie `showverse_lists_source`, para que el
servidor la pinte ya):

- **Personales:** listas propias, guardadas en el backend.
- **Trakt:** las listas de la cuenta de Trakt conectada (pestaña por defecto).
- **Colecciones:** sagas de películas de TMDb. El catálogo (`/api/tmdb/collections/featured`) se guarda en el servidor, que lo prepara al arrancar en producción (`src/lib/server/warmPublicRoutes.js`), y `/lists` lo pide al entrar sea cual sea la pestaña. Una colección borrada de TMDb (404) se omite; con cualquier otro fallo la respuesta sale incompleta y no se guarda.

Cada lista se ve como tarjeta con mosaico de portadas o en filas.

Las portadas del mosaico (`PosterStack`, y la fila de cinco en móvil) llevan `srcSet` con los tamaños 185, 342 y 500 de TMDb (`tmdbThumbSrcSet`) y un `sizes` de aproximadamente 1,5 veces su ancho, para que se vean nítidas también giradas y ampliadas. El marco solo tiene fondo si la imagen falla: detrás de una portada cargada asomaría como un canto oscuro y dentado.

## Detalle de una lista

| Ruta | Qué es |
| --- | --- |
| `/lists/[listId]` | Lista personal o de Trakt. |
| `/lists/collection/[collectionId]` | Colección de TMDb. |
| `/lists/community/[id]` | Lista pública de otro usuario. |

- Cabecera con portada, descripción y progreso (cuántos títulos ha visto el usuario).
- El me gusta y «Tu progreso» (`ListProgressAction`) cargan como los botones de la ficha de un título,
  y lo mismo en la página de una persona. Mientras se lee el estado van en `pending`, que guarda el
  toque y abre el modal al llegar el dato. Un fallo se vuelve a pedir con `loadWithRetry`
  (`src/lib/ui/viewerActionState.js`), salvo los 4xx definitivos, y nunca se da por leído.
- Ordenar, filtrar y cambiar de vista.
- En el móvil, el marcador de la cabecera (media TMDb, media IMDb y estadísticas) reserva el hueco de
  cada nota mientras se calcula, para que no crezca ni mueva el contenido al llegar. La lógica está
  en `reserveRatingSlot` (`src/lib/lists/ratingSummary.js`) y el hook `useListImdbRatings` indica
  con `pending` si faltan notas por resolver.
- Desde la ficha de un título se añade a cualquier lista con «Añadir a lista».
- «Añadir títulos» (listas propias): busca o recorre un catálogo y añade con el botón «+» de cada
  portada. Esas tarjetas no tienen efecto al pasar el ratón, para que no tapen el botón. Si el
  título ya está en la lista, el botón se ve en verde con una ✓.

Las listas públicas, los «me gusta» y «Tus amigos» se explican en [[comunidad]].

## Listas colaborativas

El dueño activa «Lista colaborativa» en «Editar lista» e invita a personas que le siguen. La invitación queda pendiente hasta que se acepta: avisa en la campana y por push
(`list_invite`) y, al aceptarla, avisa al dueño (`list_accepted`).

| Acción | Dueño | Colaborador | Invitado sin responder |
| --- | --- | --- | --- |
| Ver la lista, aunque sea privada | Sí | Sí | Sí |
| Añadir títulos | Sí | Sí | No |
| Quitar títulos | Todos | Solo los que añadió | No |
| Editar, reordenar, vaciar o borrar | Sí | No | No |
| Invitar o quitar personas | Sí | No | No |
| Salir o rechazar | No | Sí | Sí |

- Hasta 10 personas por lista, contando las invitaciones pendientes. Las listas ajenas no cuentan para
  el límite del plan.
- Al desactivar la colaboración, los títulos se quedan y se borran participantes e invitaciones. Si
  alguien sale o borra su cuenta, sus títulos también se quedan.
- En `/lists`, las compartidas van detrás de las propias, y las invitaciones, encima de todas.
- Los cambios de otras personas se ven al recargar: no hay edición en directo.

En el detalle, todo va tras el botón de acción «Colaboradores», que solo sale en una lista colaborativa
y a quien participa; fuera del modal no se muestra nada. Al dueño le enseña los participantes, las
invitaciones pendientes (con «Cancelar») y el buscador de seguidores; a un colaborador, los
participantes y «Salir de la lista»; a quien está invitado, «Invitación
a colaborar», con «Aceptar» y «Rechazar». Junto a cada participante sale cuántos títulos ha añadido.

Los permisos se deciden en el servidor (`backend/src/lib/listCollaboration.js`); el cliente solo lee
`role`, `canAddItems` y el `canRemove` de cada título. Datos: `user_lists.is_collaborative`,
`user_list_collaborators` (estado `pending` o `accepted`) y `user_list_items.added_by` (migración 0037).

## Código

- `src/app/lists/` (páginas), `src/components/lists/` (cabecera y piezas del detalle),
  `src/lib/lists/` (preferencias y datos).
- Colaboración: `src/components/lists/ListCollaboration.jsx` y `src/lib/lists/collaboration.js`.
- Rutas `/api/lists/**` hacia el backend y hacia Trakt.

## Relacionado
- [[Features]]
- [[comunidad]]
- [[ficha]]
- [[app-router-pages]]
