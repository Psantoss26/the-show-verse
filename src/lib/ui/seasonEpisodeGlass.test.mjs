import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const SEASON = new URL("../../components/details/SeasonDetailsClient.jsx", import.meta.url);
const EPISODE = new URL("../../components/details/EpisodeDetailsClient.jsx", import.meta.url);
// El chip de icono de la ficha vive en SectionTitle (la Colección, que lo
// llevaba copiado en DetailsClient, ya usa SectionTitle).
const FICHA = new URL("../../components/details/SectionTitle.jsx", import.meta.url);

// Firma del cristal hecho A MANO: la capa de reflejo interior que acompañaba a
// cada copia del acabado. Es lo que delata que una superficie no usa la receta
// compartida.
const A_MANO = /shadow-\[inset_0_1px_2px_rgba\(255,255,255,0\.15\)/g;

// Desde c5394d6b7 la temporada pinta cada episodio con EpisodeCard (la misma
// tarjeta que las temporadas de la ficha de la serie).
const EPISODE_CARD = new URL("../../components/details/EpisodeCard.jsx", import.meta.url);

test("las tarjetas de episodio usan la receta compartida", async () => {
  const [season, card] = await Promise.all([
    readFile(SEASON, "utf8"),
    readFile(EPISODE_CARD, "utf8"),
  ]);

  assert.match(season, /import EpisodeCard from "@\/components\/details\/EpisodeCard"/);
  assert.match(season, /<EpisodeCard\b/);
  assert.match(card, /import \{ LIQUID_GLASS_CARD \} from "@\/lib\/ui\/liquidGlass"/);
  assert.match(card, /\$\{LIQUID_GLASS_CARD\}/);

  // Su copia a mano: 64px de desenfoque y un velo que no dejaba pasar color.
  assert.doesNotMatch(season, /bg-zinc-900\/20 backdrop-blur-2xl/);
  assert.doesNotMatch(card, /bg-zinc-900\/20 backdrop-blur-2xl/);
});

test("se usa la variante SIN sombra, porque los episodios van en lista", async () => {
  const card = await readFile(EPISODE_CARD, "utf8");

  // `LIQUID_GLASS_BAR` (el del ScoreboardPanel) lleva sombra: apilada en una
  // lista, la de cada tarjeta se solapa con la vecina y forma una banda oscura
  // detrás del grupo. Por eso existe la variante CARD.
  const tarjeta = card.match(/className=\{`group relative isolate block[^`]*`\}/)?.[0];
  assert.ok(tarjeta, "no se localiza la tarjeta de episodio");
  assert.match(tarjeta, /\$\{LIQUID_GLASS_CARD\}/);
  assert.doesNotMatch(tarjeta, /LIQUID_GLASS_BAR/);
});

test("solo queda cristal a mano donde YA coincide con la ficha", async () => {
  const [season, episode, ficha] = await Promise.all([
    readFile(SEASON, "utf8"),
    readFile(EPISODE, "utf8"),
    readFile(FICHA, "utf8"),
  ]);

  // Lo que queda es el chip de icono de `SectionTitle`, que está duplicado
  // VERBATIM en los tres ficheros: ya comparte diseño, así que tocarlo aquí lo
  // habría separado de la ficha en vez de acercarlo.
  for (const [nombre, source] of [
    ["SeasonDetailsClient", season],
    ["EpisodeDetailsClient", episode],
  ]) {
    assert.equal(
      (source.match(A_MANO) || []).length,
      1,
      `${nombre} tiene superficies con el acabado copiado a mano`,
    );
  }

  // SectionTitle compone la cajita con su base y el tono amarillo
  // (`tone.box`): se comparan las clases, sin importar el orden.
  // `sv-section-title-fx` no es acabado: solo marca lo que se queda quieto
  // mientras se desplaza el panel lateral.
  const clases = (str) => str.split(/\s+/).filter(Boolean).sort();
  const chip = (src) => {
    const i = src.indexOf("rounded-[14px] bg-yellow-500/5");
    assert.ok(i >= 0, "no se localiza el chip de icono");
    const j = src.lastIndexOf('className="', i) + 11;
    return clases(src.slice(j, src.indexOf('"', j)));
  };
  const base = ficha.match(/className=\{`(?:sv-section-title-fx )?(relative flex items-center justify-center w-11 h-11[^`]*?) \$\{tone\.box\}`\}/)?.[1];
  assert.ok(base, "no se localiza la cajita de SectionTitle");
  const yellowBox = ficha.match(/yellow: \{\s*box: "([^"]+)"/)?.[1];
  assert.ok(yellowBox, "no se localiza el tono amarillo de SectionTitle");
  const fichaChip = clases(`${base} ${yellowBox}`);
  assert.deepEqual(chip(season), fichaChip);
  assert.deepEqual(chip(episode), fichaChip);
});
