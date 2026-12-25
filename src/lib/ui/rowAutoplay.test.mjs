import assert from "node:assert/strict";
import test from "node:test";
import { attachRowAutoplay } from "./rowAutoplay.js";

// Avance automático de «Mejor valoradas». El módulo Autoplay de Swiper pide un
// fotograma en cada refresco para calcular la cuenta atrás (que nadie usa), y
// eso tenía al móvil componiendo sin parar con el dashboard quieto.

class FakeIO {
  static last = null;
  constructor(cb) {
    this.cb = cb;
    FakeIO.last = this;
  }
  observe() {}
  disconnect() { this.disconnected = true; }
  emit(isIntersecting) { this.cb([{ isIntersecting }]); }
}

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.IntersectionObserver = FakeIO;
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  let frames = 0;
  globalThis.requestAnimationFrame = () => { frames += 1; };
  const calls = [];
  const handlers = {};
  const swiper = {
    el: new EventTarget(),
    wrapperEl: new EventTarget(),
    isEnd: false,
    slideNext: () => calls.push("next"),
    slideTo: (i) => calls.push(`to:${i}`),
    on: (name, fn) => { handlers[name] = fn; },
  };
  const detach = attachRowAutoplay(swiper, { delay: 5000 });
  return { swiper, calls, handlers, detach, io: FakeIO.last, frames: () => frames };
}

test("avanza cada 5 s sin pedir fotogramas entre medias", (t) => {
  const { calls, io, frames } = setup(t);
  io.emit(true);
  t.mock.timers.tick(4999);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(1);
  t.mock.timers.tick(5000);
  assert.deepEqual(calls, ["next", "next"]);
  assert.equal(frames(), 0);
});

test("al llegar al final vuelve al principio", (t) => {
  const { swiper, calls, io } = setup(t);
  io.emit(true);
  swiper.isEnd = true;
  t.mock.timers.tick(5000);
  assert.deepEqual(calls, ["to:0"]);
});

test("parado fuera de pantalla", (t) => {
  const { calls, io } = setup(t);
  t.mock.timers.tick(20000);
  assert.deepEqual(calls, []);
  io.emit(true);
  io.emit(false);
  t.mock.timers.tick(20000);
  assert.deepEqual(calls, []);
});

test("parado con la app en segundo plano", (t) => {
  const { calls, io } = setup(t);
  io.emit(true);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(20000);
  assert.deepEqual(calls, []);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(5000);
  assert.deepEqual(calls, ["next"]);
});

test("no avanza con el dedo puesto, aunque el navegador se quede el gesto", (t) => {
  const { swiper, calls, io } = setup(t);
  io.emit(true);
  swiper.el.dispatchEvent(new Event("pointerdown"));
  window.dispatchEvent(new Event("pointercancel"));
  t.mock.timers.tick(20000);
  assert.deepEqual(calls, []);
  window.dispatchEvent(new Event("touchend"));
  t.mock.timers.tick(5000);
  assert.deepEqual(calls, ["next"]);
});

test("la inercia del carril reinicia la espera", (t) => {
  const { swiper, calls, io } = setup(t);
  io.emit(true);
  t.mock.timers.tick(4000);
  swiper.wrapperEl.dispatchEvent(new Event("scroll"));
  t.mock.timers.tick(4000);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(1000);
  assert.deepEqual(calls, ["next"]);
});

test("se suelta al destruirse el Swiper", (t) => {
  const { calls, handlers, io } = setup(t);
  io.emit(true);
  handlers.destroy();
  t.mock.timers.tick(20000);
  assert.deepEqual(calls, []);
  assert.equal(io.disconnected, true);
});
