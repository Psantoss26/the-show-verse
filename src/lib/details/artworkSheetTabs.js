// Pestañas de la vista lateral «Portadas y fondos»: las MISMAS categorías que
// la galería de la ficha (DetailsClient → artworkSelection), con todas sus
// imágenes (sin el filtro de resolución de la galería). Las categorías con
// idioma traen las que están en español e inglés y abren filtradas en el idioma
// activo de las portadas (`defaultLanguage`, ver `sheetTabLanguage`).
//
//   - Escritorio: Portada, Backdrop, Fondo y Logo. «Vista previa» (el backdrop de
//     DetailModal) se edita desde el propio DetailModal: ver
//     `buildDetailModalArtworkTabs`.
//   - Móvil: Portada, Tarjetas, Backdrop y Logo. «Portada» (`mobilePoster`,
//     SOLO de la ficha móvil) trae las portadas sin idioma y las que tienen
//     idioma en español e inglés (o, sin ninguna, las de otros idiomas), y abre
//     filtrada en «Sin idioma» (`defaultLanguage`): la portada móvil va
//     sin idioma con el logo encima; elegir una con idioma desde el filtro de
//     idioma la sustituye y el logo se oculta (ya trae el título impreso).
//     Antes esas iban en una pestaña aparte, «Con idioma». «Tarjetas» es la
//     portada de las tarjetas de páginas y dashboards: la misma preferencia
//     que «Portada» en escritorio (`poster`).
//
// En cada pestaña la imagen elegida va primero y se marca (`activePath`), y
// se señala la que da el criterio automático sin elecciones ni votos
// (`defaultPath`, de `defaults`), solo como información.

import { isLanguageNeutralImage } from "./tmdbImages.js";
import { tr } from "../language/activeLanguage.js";
import { artworkBackgroundLabel } from "./artworkGallery.js";

const withPath = (list) => (Array.isArray(list) ? list : []).filter((img) => img?.file_path);

// Como en la galería: si el filtro de la categoría deja la lista vacía, se
// usa la lista completa.
const orAll = (subset, all) => (subset.length ? subset : all);

// «es-ES» → «es»
const baseLanguage = (value) => String(value || "").trim().toLowerCase().split("-")[0];

// Imágenes sin idioma (sin texto): TMDb las marca con null, "" o "xx".
export const NO_LANGUAGE = "none";
export const imageLanguage = (img) => {
  const code = baseLanguage(img?.iso_639_1);
  return code && code !== "xx" ? code : NO_LANGUAGE;
};

const FILTER_LANGUAGES = ["es", "en"];

// Imágenes de una categoría CON IDIOMA (portadas, tarjetas, backdrops y
// logos): las de los idiomas dados; si el título no tiene ninguna, las que
// están en inglés, luego las de los idiomas que haya y, sin ninguna con idioma,
// todas. Sin idiomas que filtrar, las de todos. La comparten la vista lateral
// (español e inglés) y la galería de la ficha (sus botones ES/EN).
export function imagesInLanguages(images, languages) {
  const localized = images.filter((img) => !isLanguageNeutralImage(img));
  const inLanguages = (wanted) => localized.filter((img) => wanted.includes(imageLanguage(img)));
  const steps = languages.length ? [inLanguages(languages), inLanguages(["en"]), localized] : [localized];
  return steps.find((list) => list.length) ?? images;
}

// Idioma en el que abre una categoría con idioma: el activo; si no hay ninguna
// imagen en él, inglés y, si tampoco, sin filtrar.
function openingLanguage(images, language) {
  return [baseLanguage(language), "en"].find((code) => images.some((img) => imageLanguage(img) === code)) ?? null;
}

const activeImageOf = (tab) =>
  (tab.activePath && tab.images.find((img) => img.file_path === tab.activePath)) || null;

// Filtro de idioma con el que la vista lateral abre una pestaña. La portada
// móvil abre en «Sin idioma», salvo que la elegida tenga idioma: entonces en el
// suyo, para que se vea marcada. Las pestañas sin `defaultLanguage`, en «Todos».
export function sheetTabLanguage(tab) {
  if (!tab?.defaultLanguage) return "all";
  if (tab.defaultLanguage !== NO_LANGUAGE) return tab.defaultLanguage;
  const active = activeImageOf(tab);
  return active ? imageLanguage(active) : NO_LANGUAGE;
}

// Imágenes de una pestaña con un filtro de idioma. En el de apertura se sigue
// viendo la elegida aunque esté en otro idioma, como en la galería.
export function sheetTabImages(tab, language) {
  if (language === "all") return tab.images;
  const keepActive = language === sheetTabLanguage(tab);
  return tab.images.filter(
    (img) => imageLanguage(img) === language || (keepActive && img.file_path === tab.activePath),
  );
}

// La elegida va primero. Como en la galería, aparece aunque el filtro de la
// categoría la dejara fuera (p. ej. la vista previa por defecto con texto).
function selectedFirst(list, activePath, source) {
  if (!activePath) return list;
  const index = list.findIndex((img) => img.file_path === activePath);
  if (index === 0) return list;
  if (index > 0) return [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
  const selected = source.find((img) => img.file_path === activePath);
  return selected ? [selected, ...list] : list;
}

function finishTabs(tabs, sources) {
  return tabs
    .map((tab) => {
      const images = selectedFirst(tab.images, tab.activePath, sources[tab.kind]);
      return { ...tab, images, count: images.length };
    })
    .filter((tab) => tab.count > 0);
}

// Editor de imágenes de DetailModal (botón Editar de sus controles): las dos
// capas de su cabecera, el backdrop de «Vista previa» (sin idioma, con el logo
// encima; kind `backdrop`) y el logo.
export function buildDetailModalArtworkTabs({ language, backdrops, logos, active = {}, defaults = {} }) {
  const allBackdrops = withPath(backdrops);
  const galleryBackdrops = orAll(
    allBackdrops.filter((img) => img.from !== "main"),
    allBackdrops,
  );
  const allLogos = withPath(logos);
  return finishTabs(
    [
      {
        id: "backdrops",
        label: tr("Vista previa"),
        kind: "backdrop",
        aspect: "backdrop",
        images: orAll(galleryBackdrops.filter(isLanguageNeutralImage), galleryBackdrops),
        activePath: active.preview,
        defaultPath: defaults.preview ?? null,
      },
      {
        id: "logos",
        label: tr("Logo"),
        kind: "logo",
        aspect: "logo",
        images: imagesInLanguages(allLogos, FILTER_LANGUAGES),
        defaultLanguage: openingLanguage(allLogos, language),
        activePath: active.logo,
        defaultPath: defaults.logo ?? null,
      },
    ],
    { backdrop: allBackdrops, logo: allLogos },
  );
}

export function buildArtworkSheetTabs({
  mobile = false,
  language,
  posters,
  backdrops,
  logos,
  active = {},
  defaults = {},
}) {
  const allPosters = withPath(posters);
  const allBackdrops = withPath(backdrops);
  const neutralBackdrops = orAll(allBackdrops.filter(isLanguageNeutralImage), allBackdrops);

  const allLogos = withPath(logos);
  const languageLogos = imagesInLanguages(allLogos, FILTER_LANGUAGES);
  const sources = { poster: allPosters, mobilePoster: allPosters, cardBackdrop: allBackdrops, background: allBackdrops, logo: allLogos };

  const neutralPosters = allPosters.filter(isLanguageNeutralImage);
  const languagePosters = imagesInLanguages(allPosters, FILTER_LANGUAGES);
  const posterLanguage = openingLanguage(allPosters, language);
  // «Backdrop»: la portada backdrop de la ficha y las tarjetas backdrop de
  // páginas y dashboards (kind `cardBackdrop`). Con idioma, como «Tarjetas».
  const cardBackdropTab = {
    id: "cardBackdrops",
    label: "Backdrop",
    kind: "cardBackdrop",
    aspect: "backdrop",
    images: imagesInLanguages(allBackdrops, FILTER_LANGUAGES),
    defaultLanguage: openingLanguage(allBackdrops, language),
    activePath: active.cardBackdrop ?? null,
    defaultPath: defaults.cardBackdrop ?? null,
  };

  const tabs = mobile
    ? [
        {
          id: "posters",
          label: tr("Portada"),
          kind: "mobilePoster",
          aspect: "poster",
          // Primero las sin idioma y después las con idioma en español e
          // inglés (o las que haya). Se abre en «Sin idioma» si hay alguna;
          // la vista lateral abre en el idioma de la elegida si es otro.
          images: [...neutralPosters, ...languagePosters.filter((img) => !isLanguageNeutralImage(img))],
          defaultLanguage: neutralPosters.length ? NO_LANGUAGE : posterLanguage,
          activePath: active.mobilePoster,
          defaultPath: defaults.mobilePoster ?? null,
        },
        {
          id: "cardPosters",
          label: tr("Tarjetas"),
          kind: "poster",
          aspect: "poster",
          // Las con idioma de «Portada»; sin ninguna con idioma, todas.
          images: languagePosters,
          defaultLanguage: posterLanguage,
          // La que usan las tarjetas: la elegida, la más votada o la
          // automática.
          activePath: active.cardPoster ?? null,
          defaultPath: defaults.cardPoster ?? null,
        },
        cardBackdropTab,
        {
          id: "logos",
          label: tr("Logo"),
          kind: "logo",
          aspect: "logo",
          images: languageLogos,
          defaultLanguage: openingLanguage(allLogos, language),
          activePath: active.logo,
          defaultPath: defaults.logo ?? null,
        },
      ]
    : [
        {
          id: "posters",
          label: tr("Portada"),
          kind: "poster",
          aspect: "poster",
          images: allPosters,
          defaultLanguage: posterLanguage,
          activePath: active.poster,
          defaultPath: defaults.poster ?? null,
        },
        cardBackdropTab,
        {
          id: "background",
          label: artworkBackgroundLabel(),
          kind: "background",
          aspect: "backdrop",
          images: neutralBackdrops,
          activePath: active.background,
          defaultPath: defaults.background ?? null,
        },
        {
          id: "logos",
          label: tr("Logo"),
          kind: "logo",
          aspect: "logo",
          images: languageLogos,
          defaultLanguage: openingLanguage(allLogos, language),
          activePath: active.logo,
          defaultPath: defaults.logo ?? null,
        },
      ];

  return finishTabs(tabs, sources);
}
