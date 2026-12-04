// SALTAR SIN TRANSICIÓN UN CAMBIO QUE ESCRIBE JS.
//
// Algunos valores que tienen transición en su CSS los recalcula JS cuando la
// página cambia de tamaño (el zoom en reposo de las tarjetas, el relleno del
// buscador de la barra). Ese cambio no es un gesto del usuario: debe aparecer
// ya en su valor nuevo, no deslizarse hasta él. Si no, al acoplar o retirar el
// panel lateral cientos de tarjetas arrancaban a la vez una transición de su
// escala que nadie había pedido.
//
// Uso: `skipTransitionOnce(el)` JUSTO ANTES de escribir el valor nuevo. La
// transición se apaga en línea y se devuelve dos fotogramas después: el estilo
// con el valor nuevo se calcula sin ella (el primer `requestAnimationFrame`
// puede correr antes del recálculo de ese mismo fotograma si la escritura llega
// desde una tarea), y al devolverla el valor ya no cambia, así que no arranca
// ninguna. Varias llamadas en el mismo fotograma comparten un único rAF.
//
// Si el elemento ya llevaba una transición en línea propia, se respeta: el
// componente que la puso la gestiona él.

const pending = new Map();
let frame = 0;

function restore() {
  frame = 0;
  for (const [el, previous] of pending) {
    if (el.style.transition === "none") el.style.transition = previous;
  }
  pending.clear();
}

export function skipTransitionOnce(el) {
  if (!el || typeof window === "undefined") return;
  if (!pending.has(el)) {
    const inline = el.style.transition;
    if (inline && inline !== "none") return;
    pending.set(el, inline);
  }
  el.style.transition = "none";
  if (frame) return;
  frame = window.requestAnimationFrame(() => {
    frame = window.requestAnimationFrame(restore);
  });
}
