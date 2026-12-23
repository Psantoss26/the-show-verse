import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const clientSource = await readFile(
  new URL("../../components/details/DetailsClient.jsx", import.meta.url),
  "utf8",
);
// La carga de comentarios (página, filtros y tamaño) vive en el hook de la
// comunidad de Trakt; la ficha solo pinta la lista y su paginación.
const communitySource = await readFile(
  new URL("../../components/details/hooks/useTraktCommunity.js", import.meta.url),
  "utf8",
);

test("cada pestaña de comentarios consulta y muestra su propia página", () => {
  assert.match(communitySource, /const COMMENTS_PAGE_SIZE = 5/);
  assert.match(
    communitySource,
    /tab: tCommentsTab,\s*byLikes: tCommentsByLikes,/,
    "Populares / Recientes y el orden por likes deben delegarse a la API paginada",
  );
  assert.match(
    communitySource,
    /page: tComments\.page,\s*limit: COMMENTS_PAGE_SIZE/,
    "la solicitud debe pedir la página activa con un tamaño estable",
  );
  assert.match(
    communitySource,
    /items,\s*page,\s*pageCount,\s*hasMore: page < pageCount/,
    "la respuesta debe reemplazar el contenido con la página recibida",
  );
  assert.doesNotMatch(clientSource, /COMMENTS_SECTION_LIMIT/);
  assert.doesNotMatch(communitySource, /COMMENTS_SECTION_LIMIT/);
});

test("los comentarios ofrecen navegación anterior y siguiente accesible", () => {
  assert.match(clientSource, /aria-label=\{t\("Paginación de comentarios"\)\}/);
  assert.match(clientSource, /\{t\("Página"\)\}\{" "\}\{tComments\.page\}\{" "\}\{t\("de"\)\}\{" "\}\{tComments\.pageCount\}/);
  assert.match(clientSource, /selectCommentsPage\(tComments\.page - 1\)/);
  assert.match(clientSource, /selectCommentsPage\(tComments\.page \+ 1\)/);
  // Los filtros (CommentFilterBar) controlan la lista paginada.
  assert.match(clientSource, /controlsId="comments-list"/);
});
