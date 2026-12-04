import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const detailModalPath = new URL(
  "../../components/dashboard/DetailModal.jsx",
  import.meta.url,
);

test("los controles superiores de DetailModal reutilizan el liquid glass del navbar", async () => {
  const source = await readFile(detailModalPath, "utf8");
  // La constante se trasladó a la receta compartida (liquidGlass.js) para
  // reutilizarla fuera del modal; DetailModal la importa de ahí.
  const glass = await readFile(new URL("../ui/liquidGlass.js", import.meta.url), "utf8");
  const uses = source.match(/\$\{DETAIL_MODAL_GLASS_CONTROL\}/g) || [];

  assert.match(
    source,
    /import \{[^}]*\bDETAIL_MODAL_GLASS_CONTROL\b[^}]*\} from "@\/lib\/ui\/liquidGlass"/,
  );
  assert.match(
    glass,
    /export const DETAIL_MODAL_GLASS_CONTROL = `\$\{LIQUID_GLASS_PANEL\}/,
  );
  // Se comprueba que la constante SE USA, no cuántos controles hay. Un número
  // exacto no protegía de nada: añadir un control sin la constante lo deja
  // igual, y solo saltaba al añadir uno correctamente (que es lo que pasó al
  // sumar "Ver temporada" junto a "Ver ficha completa").
  assert.ok(
    uses.length >= 2,
    `los controles superiores deberían usar la constante (usos: ${uses.length})`,
  );
  assert.doesNotMatch(source, /bg-black\/\[0\.48\]/);
  assert.match(glass, /DETAIL_MODAL_GLASS_CONTROL = `[^`]*border-0/);
  assert.doesNotMatch(glass, /DETAIL_MODAL_GLASS_CONTROL = `[^`]*border-white/);
});
