// src/lib/ui/rowAutoplay.js
//
// Avance automático de una fila de Swiper («Mejor valoradas») con un solo
// temporizador por espera.
//
// Sustituye al módulo Autoplay de Swiper: este pide un fotograma en CADA
// refresco para informar de la cuenta atrás (`autoplayTimeLeft`), que aquí no
// usa nadie, y no se detiene con la fila fuera de la pantalla. En la app de
// Android eso tenía al móvil trabajando sin parar con el dashboard quieto.
//
// Igual que aquel: pasa a la siguiente cada `delay`, al final vuelve al
// principio, espera mientras se toca la fila y con la app en segundo plano, y
// cualquier cambio de tarjeta reinicia la espera.

export function attachRowAutoplay(swiper, { delay = 5000 } = {}) {
  let timer = null;
  let visible = false;
  let touching = false;
  let detached = false;

  const restart = () => {
    clearTimeout(timer);
    timer = null;
    if (detached || !visible || touching || document.hidden) return;
    timer = setTimeout(() => {
      if (swiper.isEnd) swiper.slideTo(0);
      else swiper.slideNext();
      restart();
    }, delay);
  };

  const onDown = () => {
    touching = true;
    restart();
  };
  // `pointercancel` no cuenta como soltar: es el navegador quedándose el gesto
  // para desplazar la fila, con el dedo aún puesto. Ahí avisa `touchend`.
  const onRelease = () => {
    if (!touching) return;
    touching = false;
    restart();
  };
  const releaseEvents = ["pointerup", "touchend", "touchcancel"];

  const { el, wrapperEl } = swiper;
  el.addEventListener("pointerdown", onDown);
  for (const name of releaseEvents) window.addEventListener(name, onRelease, true);
  // Inercia del desplazamiento nativo: la espera cuenta desde que se para.
  wrapperEl.addEventListener("scroll", restart, { passive: true });
  document.addEventListener("visibilitychange", restart);

  const io = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    restart();
  });
  io.observe(el);

  const detach = () => {
    detached = true;
    clearTimeout(timer);
    io.disconnect();
    el.removeEventListener("pointerdown", onDown);
    for (const name of releaseEvents) window.removeEventListener(name, onRelease, true);
    wrapperEl.removeEventListener("scroll", restart);
    document.removeEventListener("visibilitychange", restart);
  };

  swiper.on("slideChange", restart);
  swiper.on("destroy", detach);
  return detach;
}
