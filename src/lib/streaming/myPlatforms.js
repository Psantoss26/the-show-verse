// «Mis plataformas»: las que el usuario tiene contratadas. Se eligen en Ajustes,
// se guardan en la cuenta (`uiSettings.streamingPlatforms`) y solo dan un empujón
// en las recomendaciones: la ficha y «Dónde ver» no cambian.
// Mismas claves que backend/src/dashboard/platforms.js.
export const STREAMING_PLATFORMS = [
  { key: "netflix", name: "Netflix", logo: "/netflix.png" },
  { key: "prime", name: "Prime Video", logo: "/amazonprimevideo.png" },
  { key: "hbo-max", name: "HBO Max", logo: "/logo-HBOMax.png" },
  { key: "disney", name: "Disney+", logo: "/logo-DisneyPlus.png" },
  { key: "movistar", name: "Movistar Plus+", logo: "/movistar.png" },
  { key: "crunchyroll", name: "Crunchyroll", logo: "/crunchyroll.png" },
];

/** Plataformas elegidas, en el orden del catálogo; `[]` = sin elección. */
export function readMyPlatforms(uiSettings) {
  const saved = uiSettings?.streamingPlatforms;
  if (!Array.isArray(saved)) return [];
  return STREAMING_PLATFORMS.map(({ key }) => key).filter((key) => saved.includes(key));
}
