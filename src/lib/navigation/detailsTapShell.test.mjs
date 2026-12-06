import { test } from "node:test";
import assert from "node:assert/strict";
import { OWN_RELAY_SELECTOR, detailsPageLoaded, entryVeilCovering, isDetailsPath, isRecentTouch, isTapGesture, rscNavigationTarget, visibleCoverTarget } from "./detailsTapShell.js";

const HERE = "https://tsv.test/movies?sort=popular";
const nav = { headers: { RSC: "1", "Next-Router-State-Tree": "%5B%5D" } };

test("una navegación RSC a una ficha da su ruta (la capa sale sin esperar al servidor)", () => {
  const target = rscNavigationTarget("/details/movie/550?_rsc=abc", nav, HERE);
  assert.equal(target, "/details/movie/550");
  assert.equal(isDetailsPath(target), true);
  assert.equal(rscNavigationTarget(new URL("https://tsv.test/details/tv/1399?_rsc=x"), { headers: new Headers({ rsc: "1" }) }, HERE), "/details/tv/1399");
  assert.equal(rscNavigationTarget("/details/person/31?_rsc=1", { headers: [["rsc", "1"]] }, HERE), "/details/person/31");
});

test("precargas, acciones de servidor, peticiones normales y refrescos no cuentan", () => {
  assert.equal(rscNavigationTarget("/details/movie/550?_rsc=a", { headers: { RSC: "1", "Next-Router-Prefetch": "1" } }, HERE), null);
  assert.equal(rscNavigationTarget("/details/movie/550?_rsc=a", { headers: { RSC: "1", "Next-Router-Segment-Prefetch": "/_tree" } }, HERE), null);
  assert.equal(rscNavigationTarget("/details/movie/550", { method: "POST", headers: { RSC: "1", "Next-Action": "x" } }, HERE), null);
  assert.equal(rscNavigationTarget("/api/tmdb/details/movie/550", {}, HERE), null);
  assert.equal(rscNavigationTarget("/movies?_rsc=a", nav, HERE), null);
  assert.equal(rscNavigationTarget("https://otro.test/details/movie/1?_rsc=a", nav, HERE), null);
});

test("otras páginas son navegación, pero no ficha (quitan la capa)", () => {
  const target = rscNavigationTarget("/favorites?_rsc=a", nav, HERE);
  assert.equal(target, "/favorites");
  assert.equal(isDetailsPath(target), false);
});

test("solo tras un toque reciente", () => {
  assert.equal(isRecentTouch(null, 1000), false);
  assert.equal(isRecentTouch(1000, 1100), true);
  assert.equal(isRecentTouch(1000, 3000), false);
});

test("la precarga completa de un <Link prefetch> (sin cabecera de precarga, prioridad baja) no es una navegación", () => {
  // Next 16 (segment-cache, FetchStrategy.Full) pide la ficha entera con las
  // mismas cabeceras que una navegación; solo la delata `priority: "low"`.
  const fullPrefetch = { headers: { RSC: "1", "Next-Router-State-Tree": "%5B%5D", "Next-Url": "/history" }, priority: "low" };
  assert.equal(rscNavigationTarget("/details/movie/862?_rsc=a", fullPrefetch, HERE), null);
  assert.equal(rscNavigationTarget("/favorites?_rsc=a", fullPrefetch, HERE), null);
  assert.equal(rscNavigationTarget("/details/movie/862?_rsc=a", { ...nav, priority: "auto" }, HERE), "/details/movie/862");
});

test("solo un toque sin desplazar cuenta: deslizar sobre una tarjeta no abre la capa", () => {
  assert.equal(isTapGesture({ lastTouchAt: 1000, scrolled: false }, 1100), true);
  // El navegador se quedó el gesto para desplazar (pointercancel) o el dedo se movió.
  assert.equal(isTapGesture({ lastTouchAt: 1000, scrolled: true }, 1100), false);
  // Toque antiguo o ratón.
  assert.equal(isTapGesture({ lastTouchAt: 1000, scrolled: false }, 3000), false);
  assert.equal(isTapGesture({ lastTouchAt: null, scrolled: false }, 1100), false);
});

// Documento mínimo: cada nodo con sus atributos y si tiene cajas (oculto = display:none).
const node = (attrs = {}, visible = true) => ({ getAttribute: (name) => attrs[name] ?? null, getClientRects: () => (visible ? [{}] : []) });
const docWith = (bySelector) => ({ querySelectorAll: (selector) => bySelector[selector] || [] });

test("la ficha lista (aria-busy=\"false\") cuenta como cargada: sin portada móvil la capa se va", () => {
  const roots = (...nodes) => ({ querySelectorAll: (selector) => (selector.includes("[data-details-root]") ? nodes : []) });
  // DetailsClient en tablet/escritorio: aria-busy="false" y sin portada móvil.
  assert.equal(detailsPageLoaded(roots(node({ "aria-busy": "false" }))), true);
  assert.equal(detailsPageLoaded(roots(node({}))), true);
  // details/loading.jsx a la vista: aún no.
  assert.equal(detailsPageLoaded(roots(node({ "aria-busy": "true" }))), false);
  // Una ficha anterior oculta en la pila no cuenta por la que está cargando.
  assert.equal(detailsPageLoaded(roots(node({ "aria-busy": "false" }, false), node({ "aria-busy": "true" }))), false);
  assert.equal(detailsPageLoaded(roots(node({ "aria-busy": "false" }, false))), false);
  assert.equal(detailsPageLoaded(roots()), false);
});

test("temporada y episodio (data-subroute-root, sin aria-busy) cuentan como cargados: sin esto la capa negra duraba 6 s en tablet", () => {
  const doc = (roots, subroutes) => ({
    querySelectorAll: (selector) => [...(selector.includes("[data-details-root]") ? roots : []), ...(selector.includes("[data-subroute-root]") ? subroutes : [])],
  });
  assert.equal(detailsPageLoaded(doc([], [node({})])), true);
  // El loading de /details sigue ahí mientras llega la temporada: aún no.
  assert.equal(detailsPageLoaded(doc([node({ "aria-busy": "true" })], [])), false);
  // Una temporada oculta en la pila no cuenta.
  assert.equal(detailsPageLoaded(doc([], [node({}, false)])), false);
});

test("solo retiene la capa una portada a la vista, no la de una ficha oculta en la pila", () => {
  const hidden = node({}, false);
  const shown = node({});
  assert.equal(visibleCoverTarget(docWith({ "[data-peek-handoff-target]": [hidden] })), null);
  assert.equal(visibleCoverTarget(docWith({ "[data-peek-handoff-target]": [hidden, shown] })), shown);
});

test("el velo del panel lateral hacia la ficha completa es un relevo propio: la capa no lo tapa", () => {
  assert.ok(OWN_RELAY_SELECTOR.split(",").map((part) => part.trim()).includes("[data-details-route-transition]"));
});

test("la capa no se funde mientras el velo de entrada de la ficha a la vista no esté a 0", () => {
  const veil = (opacity, shown = true) => ({ opacity, getClientRects: () => (shown ? [{}] : []) });
  const veils = (...nodes) => docWith({ "[data-details-entry-veil]": nodes });
  const opacityOf = (el) => el.opacity;
  assert.equal(entryVeilCovering(veils(veil("0.05")), opacityOf), true);
  assert.equal(entryVeilCovering(veils(veil("0")), opacityOf), false);
  // El de una ficha oculta en la pila no cuenta.
  assert.equal(entryVeilCovering(veils(veil("1", false), veil("0")), opacityOf), false);
  assert.equal(entryVeilCovering(veils(), opacityOf), false);
});
