// Logos de las pestañas de Ajustes (Conexiones y Datos). Cada pestaña se monta
// al abrirla y sus <img> se pedían entonces: la primera vez, sin nada en caché,
// las filas salían con el hueco del logo vacío hasta que llegaba la red.
export const SETTINGS_LOGOS = [
  "/logo-tsv-sync.png",
  "/netflix.png",
  "/amazonprimevideo.png",
  "/hbomax.png",
  "/disney.png",
  "/plex.png",
  "/logo-Plex.png",
  "/spotify.png",
  "/logo-Trakt.png",
  "/logo-TMDb.png",
  "/logoFilmaffinity.png",
  "/logo-IMDb.png",
  "/logo-Letterboxd.png",
];

// Se guardan las imágenes, no solo se piden: los PNG de `public/` van con
// `max-age=0` y solo mientras un elemento vivo las referencia se pintan en el
// acto, sin volver a preguntar al servidor.
let retained = null;

export function preloadSettingsLogos(createImage = () => new Image()) {
  if (retained) return;
  retained = SETTINGS_LOGOS.map((src) => {
    const image = createImage();
    image.src = src;
    return image;
  });
}
