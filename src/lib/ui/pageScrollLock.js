// Estilos del bloqueo de scroll de la página (useBodyScrollLock).
//
// Solo se pone `overflow: hidden` en <html>, que es quien se desplaza: así el
// viewport deja de responder al dedo y a la rueda sin perder su scrollTop.
// El <body> NO lleva `overflow: hidden`: con <html> ya no `visible`, el
// overflow del body deja de propagarse al viewport y el body pasaría a ser un
// contenedor de scroll propio (scrollTop 0). Todo lo `sticky` se pegaría a él
// en vez de al viewport: la barra superior y el menú de secciones de la ficha
// saltaban a su sitio en el flujo (fuera de la pantalla) al abrir cualquier
// modal, y en el móvil se veía un parpadeo en la parte de arriba de la página
// mientras entraba el panel. Al body solo se le corta el rebote.
//
// Devuelve la función que repone los valores previos.
export function lockPageScrollStyles(html, body) {
  const saved = {
    htmlOverflow: html.style.overflow,
    htmlOverscroll: html.style.overscrollBehavior,
    bodyOverscroll: body.style.overscrollBehavior,
  };
  html.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  body.style.overscrollBehavior = "none";
  html.setAttribute("data-sv-modal-open", "");
  return () => {
    html.style.overflow = saved.htmlOverflow;
    html.style.overscrollBehavior = saved.htmlOverscroll;
    body.style.overscrollBehavior = saved.bodyOverscroll;
    html.removeAttribute("data-sv-modal-open");
  };
}
