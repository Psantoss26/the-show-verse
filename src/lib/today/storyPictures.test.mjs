import assert from "node:assert/strict";
import test from "node:test";

import {
  createPicturePreloader,
  nearbyMedia,
  pictureUrls,
  showLayer,
  readyLayer,
  settleLayer,
  staleLayers,
} from "./storyPictures.js";

const A = { key: "a", src: "/a.jpg" };
const B = { key: "b", src: "/b.jpg", dir: "forward" };
const C = { key: "c", src: "/c.jpg", dir: "forward" };
const ready = (layers, instant = false) => readyLayer(layers, layers.at(-1).id, { instant });
const srcs = (layers) => layers.map((l) => l.src);

test("la imagen anterior sigue debajo hasta que la nueva está lista", () => {
  const waiting = showLayer(ready(showLayer([], A)), B);
  assert.deepEqual(srcs(waiting), ["/a.jpg", "/b.jpg"]);
  assert.equal(waiting[1].ready, false);
  assert.equal(waiting[0].leaving, false);
});

test("al estar lista entra con el sentido del paso y la anterior se retira", () => {
  const entering = ready(showLayer(ready(showLayer([], A)), B));
  assert.equal(entering[1].enter, "slide");
  assert.equal(entering[0].leaving, true);
  assert.deepEqual(srcs(settleLayer(entering, entering[1].id)), ["/b.jpg"]);
});

test("pasando deprisa se descarta la que no llegó a cargar", () => {
  const layers = showLayer(showLayer(ready(showLayer([], A)), B), C);
  assert.deepEqual(srcs(layers), ["/a.jpg", "/c.jpg"]);
});

test("volver a la que seguía a la vista no la carga otra vez", () => {
  const first = ready(showLayer([], A));
  const layers = showLayer(staleLayers(showLayer(first, B)), A);
  assert.deepEqual(srcs(layers), ["/a.jpg"]);
  assert.equal(layers[0].ready, true);
  assert.equal(layers[0].leaving, false);
});

test("repetir la misma imagen devuelve la misma pila", () => {
  const layers = showLayer([], A);
  assert.equal(showLayer(layers, A), layers);
});

test("otra portada del mismo título se funde, sin deslizarse ni hueco", () => {
  const layers = ready(showLayer(ready(showLayer([], B)), { ...B, src: "/b2.jpg" }));
  assert.equal(layers[1].enter, "fade");
  assert.equal(layers[0].leaving, false);
});

test("al abrir, lo que ya estaba en caché sale sin animación y lo demás se funde", () => {
  assert.equal(ready(showLayer([], A), true)[0].enter, "none");
  assert.equal(ready(showLayer([], A), false)[0].enter, "fade");
});

test("si la nueva tarda, la anterior se retira; si ya está lista, no cambia nada", () => {
  const waiting = showLayer(ready(showLayer([], A)), B);
  assert.equal(staleLayers(waiting)[0].leaving, true);
  const single = ready(showLayer([], A));
  assert.equal(staleLayers(single), single);
});

test("un aviso atrasado de una capa que ya no está no cambia nada", () => {
  const layers = showLayer([], B);
  assert.equal(readyLayer(layers, "otra", {}), layers);
  assert.equal(settleLayer(layers, layers[0].id), layers);
});

const m = (id) => ({ type: "movie", tmdbId: id, posterPath: `/p${id}.jpg`, backdropPath: `/b${id}.jpg` });
const group = (...media) => ({ frames: media.map((x) => ({ media: x })) });

test("cerca están los dos títulos siguientes y el anterior, sin repetir el actual", () => {
  const groups = [group(m(1)), group(m(2), m(2)), group(m(3)), group(m(4)), group(m(5))];
  assert.deepEqual(nearbyMedia(groups, 1, 0).map((x) => x.tmdbId), [3, 4, 1]);
});

test("en «Para ti» también se prepara el grupo al que lleva deslizar", () => {
  const groups = [group(m(1), m(2), m(3), m(4)), group(m(5))];
  assert.deepEqual(nearbyMedia(groups, 0, 0).map((x) => x.tmdbId), [2, 3, 5]);
});

test("el fondo desenfocado usa una imagen pequeña", () => {
  const urls = pictureUrls(m(1), "/elegida.jpg");
  assert.match(urls.poster, /\/w500\/elegida\.jpg$/);
  assert.match(urls.backdrop, /\/w1280\/b1\.jpg$/);
  assert.match(urls.blur, /\/w300\/b1\.jpg$/);
});

test("sin fondo se usa la portada, y sin imágenes no hay direcciones", () => {
  const urls = pictureUrls({ posterPath: "/p.jpg" });
  assert.match(urls.backdrop, /\/w780\/p\.jpg$/);
  assert.match(urls.blur, /\/w185\/p\.jpg$/);
  assert.deepEqual(pictureUrls(null), { poster: null, thumb: null, backdrop: null, blur: null });
});

test("la precarga pide cada imagen una vez, reintenta las fallidas y no crece sin fin", () => {
  const made = [];
  const preload = createPicturePreloader({
    limit: 2,
    createImage: () => {
      const image = {};
      made.push(image);
      return image;
    },
  });
  preload(["/1", null, "/1"]);
  assert.deepEqual(made.map((i) => i.src), ["/1"]);
  made[0].onerror();
  preload(["/1"]);
  assert.equal(made.length, 2);
  preload(["/2", "/3"]);
  preload(["/1"]);
  assert.equal(made.length, 5);
});
