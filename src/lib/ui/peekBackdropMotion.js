// Fondo de la vista previa de pulsación larga (DetailPeekLayout): la página se
// difumina y se apaga al abrir, y vuelve al cerrar.
//
// Cuatro reglas, cada una por un parpadeo visto:
// - El RADIO del desenfoque es fijo y lo que se anima es cuánto se ve, con
//   `opacity()` DENTRO del filtro. Al animar el radio (0→24px) el navegador
//   cambia varias veces de escala de trabajo y en cada cambio la imagen
//   desenfocada salta: apenas se nota sobre un fondo oscuro, pero sobre uno
//   claro o con imagen se ve como un parpadeo.
// - Nunca la propiedad `opacity`: la WebView de Android no aplica el
//   `backdrop-filter` de un elemento mientras se anima su opacidad.
// - El oscurecido va también dentro del filtro (`brightness`) y no como
//   `background-color`: ese color lo anima el hilo principal, ocupado en ese
//   momento pintando la tarjeta, y el velo avanzaba a saltos (hasta 50 niveles
//   de golpe sobre un fondo claro) mientras el desenfoque iba suave.
// - API de animaciones y no framer, que calcula `backdropFilter` en el hilo
//   principal: el fondo iba a tirones mientras React pinta la tarjeta. Así lo
//   mueve el compositor.

export const PEEK_BACKDROP_HIDDEN = {
  backdropFilter: "blur(24px) brightness(0.65) opacity(0)",
};
export const PEEK_BACKDROP_SHOWN = {
  backdropFilter: "blur(24px) brightness(0.65) opacity(1)",
};

const timing = (reduceMotion) => ({
  duration: reduceMotion ? 120 : 240,
  easing: "ease-out",
});

// El elemento lleva PEEK_BACKDROP_SHOWN como estilo en línea. `backwards`: el
// inicio se aplica ya en el primer fotograma, aunque la animación aún espere.
export function enterPeekBackdrop(node, reduceMotion = false) {
  if (typeof node?.animate !== "function") return null;
  return node.animate([PEEK_BACKDROP_HIDDEN, PEEK_BACKDROP_SHOWN], {
    ...timing(reduceMotion),
    fill: "backwards",
  });
}

// Sale desde donde esté, también a mitad de la entrada. El estilo computado es
// vivo: se copia antes de cancelar la entrada o se leería ya el final.
export function exitPeekBackdrop(
  node,
  reduceMotion = false,
  readStyle = (el) => window.getComputedStyle(el),
) {
  if (typeof node?.animate !== "function") return null;
  const { backdropFilter } = readStyle(node);
  node.getAnimations().forEach((animation) => animation.cancel());
  return node.animate(
    [{ backdropFilter }, PEEK_BACKDROP_HIDDEN],
    { ...timing(reduceMotion), fill: "both" },
  );
}
