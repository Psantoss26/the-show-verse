// Modales y vistas laterales de la ficha en carga diferida: fuera del JS inicial
// de la página de detalle, precargados en reposo y montados (cerrados) en
// cuanto llega su chunk, para que la primera apertura anime como las demás.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  SECTION_SHEET_IDS,
  hasSectionSheet,
  openSectionSheet,
} from "../../lib/details/sectionSheetIds.js";

const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");

const LAZY = [
  ["VideoModal", "./VideoModal"],
  ["SoundtrackModal", "./SoundtrackModal"],
  ["EpisodeRatingsModal", "./EpisodeRatingsModal"],
  ["TraktCommentModal", "./TraktCommentModal"],
  ["ExternalLinksModal", "./ExternalLinksModal"],
  ["AddToListModal", "./AddToListModal"],
  ["TraktWatchedModal", "@/components/trakt/TraktWatchedModal"],
  ["TraktEpisodesWatchedModal", "@/components/trakt/TraktEpisodesWatchedModal"],
];

test("cada modal es un next/dynamic sin SSR que se monta cerrado al llegar su chunk", async () => {
  const src = await read("./lazyDetailsModals.jsx");
  assert.match(src, /import dynamic from "next\/dynamic"/);
  assert.match(src, /const Lazy = dynamic\(CHUNKS\[key\], \{ ssr: false \}\)/);
  for (const [name, path] of LAZY) {
    const escaped = path.replace(/[/.]/g, "\\$&");
    const chunk = src.match(new RegExp(`\\n  (\\w+): \\(\\) => import\\("${escaped}"\\),\\n`));
    assert.ok(chunk, `${name}: chunk () => import("${path}") en CHUNKS`);
    assert.match(src, new RegExp(`export const ${name} = mountWhenLoaded\\("${chunk[1]}"\\);`), name);
  }
  // Se monta al llegar su chunk o al abrirse, y ya no se desmonta.
  assert.match(src, /if \(\(props\.open \|\| loaded\) && !mounted\) setMounted\(true\)/);
  assert.match(src, /export const DetailsSectionSheets/);
  assert.match(src, /sectionSheets: \(\) => import\("\.\/sectionSheet\/DetailsSectionSheets"\)/);
  assert.match(src, /dynamic\(CHUNKS\.sectionSheets, \{ ssr: false \}\)/);
  assert.match(src, /useChunkLoaded\("sectionSheets"\)/);
  // La precarga en reposo pide los mismos módulos y los marca como llegados.
  assert.match(src, /Object\.entries\(CHUNKS\)/);
  assert.match(src, /load\(\)\.then\(\(\) => markChunkLoaded\(key\)\)/);
  assert.match(src, /export function preloadDetailsModals\(/);
});

test("la ficha ya no importa los modales de forma estática", async () => {
  const src = await read("./DetailsClient.jsx");
  for (const [name] of [...LAZY, ["DetailsSectionSheets"]]) {
    assert.doesNotMatch(
      src,
      new RegExp(`^import ${name} from`, "m"),
      `${name} no debe importarse estáticamente en DetailsClient`,
    );
  }
  assert.match(src, /from "@\/components\/details\/lazyDetailsModals"/);
  assert.match(src, /preloadDetailsModals\(\)/);
  // Las vistas laterales se abren desde el hook de navegación por secciones.
  assert.match(src, /useSectionNavigation/);
  const nav = await read("./hooks/useSectionNavigation.js");
  assert.match(nav, /from "@\/lib\/details\/sectionSheetIds"/);
  // Ningún import estático del módulo pesado de las vistas laterales.
  for (const code of [src, nav]) {
    assert.doesNotMatch(code, /from "@\/components\/details\/sectionSheet\/DetailsSectionSheets"/);
  }
});

test("las vistas laterales se abren por id sin cargar su módulo", () => {
  let value = "sin tocar";
  const store = { set: (v) => { value = v; } };
  openSectionSheet(store, "cast");
  assert.equal(value, "cast");
  openSectionSheet(store, "no-existe");
  assert.equal(value, null);
  openSectionSheet(null, "cast"); // sin store: no falla
  assert.equal(hasSectionSheet("lists"), true);
  assert.equal(hasSectionSheet("hero"), false);
});

test("los ids ligeros coinciden con las secciones de DetailsSectionSheets", async () => {
  const src = await read("./sectionSheet/DetailsSectionSheets.jsx");
  const block = src.match(/const SECTIONS = \{([\s\S]*?)\n\};/);
  assert.ok(block, "SECTIONS en DetailsSectionSheets");
  const keys = [...block[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
  assert.deepEqual([...SECTION_SHEET_IDS].sort(), keys.sort());
  // Los importadores antiguos siguen pudiendo usar las funciones desde aquí.
  assert.match(src, /export \{ hasSectionSheet, openSectionSheet \} from "@\/lib\/details\/sectionSheetIds"/);
});
