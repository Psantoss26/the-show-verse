import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");

// Pósters de las tarjetas de listas (rejilla de /lists, Perfil y sección Listas
// de la ficha): entran con fundido cuando su imagen está descargada y
// decodificada, no a opacidad completa saltando una tras otra al llegar.
test("PosterFadeIn: oculto mientras carga, visible al estar lista o fallar", async () => {
  const source = await read("./PosterFadeIn.jsx");

  assert.match(source, /useImageLoadReady\(src\)/);
  assert.match(source, /const shown = ready \|\| failed;/);
  assert.match(source, /shown \? "opacity-100" : "opacity-0"/);
  assert.match(source, /onError=\{\(\) => setFailed\(true\)\}/);
  // Desde caché, sin fundido; con reducir movimiento, sin transición.
  assert.match(source, /instant \? "" : "transition-opacity duration-500 ease-out motion-reduce:transition-none"/);
});

// El fondo del marco asomaba por el suavizado del recorte redondeado: un canto
// oscuro y dentado alrededor de cada póster girado.
test("el fondo del marco solo se pinta si la imagen falla", async () => {
  const fade = await read("./PosterFadeIn.jsx");
  const stack = await read("./PosterStack.jsx");

  assert.match(fade, /failed \? "bg-zinc-900" : ""/);
  assert.doesNotMatch(stack, /bg-zinc-900/);
});

test("PosterStack y la fila móvil piden el tamaño según la pantalla", async () => {
  assert.match(await read("./PosterFadeIn.jsx"), /srcSet=\{sizes \? tmdbThumbSrcSet\(src\) : undefined\}/);
  assert.match(await read("./PosterStack.jsx"), /sizes=\{POSTER_STACK_SIZES\}/);
  assert.match(await read("../lists/ListShowcaseCard.jsx"), /sizes=\{POSTER_ROW_SIZES\}/);
});

test("PosterStack y la fila móvil de ListShowcaseCard usan PosterFadeIn", async () => {
  for (const rel of ["./PosterStack.jsx", "../lists/ListShowcaseCard.jsx"]) {
    const source = await read(rel);
    assert.match(source, /<PosterFadeIn/, rel);
    assert.doesNotMatch(source, /<OptimizedImage/, rel);
  }
});
