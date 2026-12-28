import assert from "node:assert/strict";
import test from "node:test";
import { createImageRetainer, observeNearViewportImages } from "./retainPageImages.js";

function fakeImages() {
  const created = [];
  return {
    created,
    createImage: () => {
      const image = { src: "", crossOrigin: null };
      created.push(image);
      return image;
    },
  };
}

const poster = (name, extra = {}) => ({ src: `https://image.tmdb.org/t/p/w780/${name}.jpg`, width: 780, height: 1170, ...extra });

test("conserva una referencia viva por imagen visible de la página", () => {
  const { created, createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage });
  retainer.replace("/favorites", [poster("a"), poster("a")]);
  assert.equal(created.length, 1, "la misma URL no se duplica");
  assert.equal(created[0].src, "https://image.tmdb.org/t/p/w780/a.jpg");
  assert.equal(retainer.has("https://image.tmdb.org/t/p/w780/a.jpg"), true);
});

test("cada instantánea sustituye a la anterior de esa página y reutiliza las que siguen", () => {
  const { created, createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage });
  retainer.replace("/favorites", [poster("a"), poster("b")]);
  retainer.replace("/favorites", [poster("b"), poster("c")]);
  assert.equal(retainer.has(poster("a").src), false, "la que salió de pantalla se suelta");
  assert.equal(retainer.has(poster("b").src), true);
  assert.equal(retainer.has(poster("c").src), true);
  assert.equal(created.length, 3, "b no se vuelve a crear");
});

test("copia crossOrigin: sin él la caché de memoria no reutiliza la imagen", () => {
  const { created, createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage });
  retainer.replace("/watchlist", [poster("b", { crossOrigin: "anonymous" })]);
  assert.equal(created[0].crossOrigin, "anonymous");
});

test("ignora URLs no remotas e imágenes enormes", () => {
  const { created, createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage, maxPixels: 1000 });
  retainer.replace("/favorites", [
    { src: "data:image/png;base64,AAAA", width: 1, height: 1 },
    { src: "blob:https://x/1", width: 1, height: 1 },
    { src: "https://image.tmdb.org/t/p/original/c.jpg", width: 3840, height: 2160 },
  ]);
  assert.equal(created.length, 0);
});

test("limita las imágenes por página", () => {
  const { createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage, maxPerPage: 2 });
  retainer.replace("/favorites", [poster("1"), poster("2"), poster("3")]);
  assert.equal(retainer.has(poster("3").src), false);
  assert.equal(retainer.has(poster("2").src), true);
});

test("solo guarda las últimas páginas; volver a una la renueva", () => {
  const { createImage } = fakeImages();
  const retainer = createImageRetainer({ createImage, maxPages: 2 });
  retainer.replace("/favorites", [poster("fav")]);
  retainer.replace("/details/movie/1", [poster("details")]);
  retainer.replace("/favorites", [poster("fav")]);
  retainer.replace("/details/movie/2", [poster("details-2")]);
  assert.equal(retainer.has(poster("fav").src), true, "Favoritos se usó después de la primera ficha");
  assert.equal(retainer.has(poster("details").src), false);
  assert.equal(retainer.has(poster("details-2").src), true);
});

function fakeObserver() {
  const observers = [];
  class Observer {
    constructor(callback) {
      this.callback = callback;
      this.targets = [];
      this.disconnected = false;
      observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    disconnect() {
      this.disconnected = true;
    }
  }
  return { observers, Observer };
}

const element = (name, extra = {}) => ({
  complete: true,
  naturalWidth: 780,
  naturalHeight: 1170,
  currentSrc: poster(name).src,
  crossOrigin: null,
  getBoundingClientRect() {
    throw new Error("medir aquí obliga a recalcular el diseño");
  },
  ...extra,
});

test("busca las imágenes cercanas sin medir el documento y suelta el observador", () => {
  const { observers, Observer } = fakeObserver();
  const visible = element("visible");
  const far = element("lejos");
  const hidden = element("oculta");
  const pending = element("pendiente", { complete: false });
  let result = null;
  observeNearViewportImages({
    images: [visible, far, hidden, pending],
    viewportHeight: 1000,
    Observer,
    onImages: (images) => (result = images),
  });
  const [observer] = observers;
  assert.deepEqual(observer.targets, [visible, far, hidden]);
  observer.callback([
    { target: visible, boundingClientRect: { width: 100, top: 1400, bottom: 1550 } },
    { target: far, boundingClientRect: { width: 100, top: 1600, bottom: 1750 } },
    { target: hidden, boundingClientRect: { width: 0, top: 0, bottom: 0 } },
  ]);
  assert.deepEqual(result, [
    { src: poster("visible").src, crossOrigin: null, width: 780, height: 1170 },
  ]);
  assert.equal(observer.disconnected, true);
});

test("cancelar suelta el observador; sin imágenes cargadas el resultado es vacío", () => {
  const { observers, Observer } = fakeObserver();
  const cancel = observeNearViewportImages({
    images: [element("a")],
    viewportHeight: 1000,
    Observer,
    onImages: () => assert.fail("cancelado"),
  });
  cancel();
  assert.equal(observers[0].disconnected, true);

  let result = null;
  observeNearViewportImages({ images: [], viewportHeight: 1000, Observer, onImages: (images) => (result = images) });
  assert.deepEqual(result, []);
  assert.equal(observers.length, 1);
});
