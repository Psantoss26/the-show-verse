// indicator-card.js — aspecto de la ficha de detección que la extensión muestra
// en las plataformas de streaming (acceso rápido a la ficha de The Show Verse).
//
// Solo el marcado y el CSS: content.js lo monta en un Shadow DOM (aislado del CSS
// de la plataforma) y le pone el comportamiento. Todo texto que llega de fuera
// (el título, solo para lectores de pantalla) pasa por `escapeHtml`: sale de la
// página o de TMDb y nunca debe interpretarse como HTML.
//
// Estética de la web: póster a sangre como protagonista y sin texto encima (ni
// título ni plataforma: el póster ya dice qué es; tampoco logo encima), un
// botón de cerrar en la esquina superior derecha que solo aparece al pasar el
// ratón (o con el foco; siempre en pantallas táctiles), aunque la ficha también
// se cierra sola, tamaño que crece con la ventana, radios pequeños (10 px la
// tarjeta, 6 px los botones), dorado #eab308 como acento, logo oficial (solo si
// no hay póster) y los iconos de lucide que usa la web (trazo 2, extremos redondeados).
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TSVIndicatorCard = api;
})(typeof self !== "undefined" ? self : this, function () {
  // Tiempo que la ficha queda a la vista si no se pasa el ratón por encima.
  const DISMISS_MS = 6000;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Iconos de lucide (los mismos que lucide-react en la web).
  const ICON_PATHS = {
    arrowUpRight: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>',
  };

  function icon(name, size) {
    return (
      `<svg class="tsv-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" ` +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      ICON_PATHS[name] +
      "</svg>"
    );
  }

  const CSS = `
    :host { all: initial; }
    .tsv-wrap {
      position: relative;
      /* Crece con la ventana: 200 px en un portátil, 260 px en 1080p o más. El
         alto también limita, para que el póster quepa en ventanas apaisadas. */
      width: clamp(200px, min(13vw, 26vh), 260px);
      max-width: 42vw;
      pointer-events: auto;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
      color: #fff;
      opacity: 0;
      transform: translateY(-10px);
      transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tsv-wrap.show { opacity: 1; transform: none; }
    .tsv-card {
      position: relative;
      overflow: hidden;
      border-radius: 10px;
      background: #0b0b0e;
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: 0 18px 40px -10px rgba(0, 0, 0, 0.85), 0 4px 12px rgba(0, 0, 0, 0.45);
    }

    /* ---- Póster: el protagonista. Toda la imagen abre la ficha. ---- */
    .tsv-poster {
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: 2 / 3;
      overflow: hidden;
      background: linear-gradient(160deg, #1c1c22 0%, #0b0b0e 100%);
      cursor: pointer;
      text-decoration: none;
      color: inherit;
      outline: none;
    }
    .tsv-poster-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.5s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tsv-poster:hover .tsv-poster-img { transform: scale(1.04); }
    .tsv-poster:focus-visible { box-shadow: inset 0 0 0 2px #eab308; }
    .tsv-fallback {
      position: absolute;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
    }
    .tsv-fallback img { width: 64px; height: 64px; opacity: 0.9; }
    .tsv-poster.no-image .tsv-fallback { display: flex; }
    .tsv-poster.no-image .tsv-poster-img { display: none; }
    /* ---- Cerrar: esquina superior derecha, solo con el ratón encima. ---- */
    .tsv-close {
      position: absolute;
      top: 6px;
      right: 6px;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      margin: 0;
      padding: 0;
      box-sizing: border-box;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(11, 11, 14, 0.62);
      -webkit-backdrop-filter: blur(6px);
      backdrop-filter: blur(6px);
      color: rgba(255, 255, 255, 0.85);
      cursor: pointer;
      opacity: 0;
      transform: scale(0.9);
      transition: opacity 0.15s, transform 0.15s, background-color 0.15s, color 0.15s;
    }
    .tsv-wrap:hover .tsv-close, .tsv-close:focus-visible { opacity: 1; transform: none; }
    .tsv-close:hover { background: rgba(11, 11, 14, 0.85); color: #fff; }
    .tsv-close:focus-visible { outline: 2px solid #eab308; outline-offset: 2px; }
    /* Sin ratón no hay hover: a la vista siempre. */
    @media (hover: none) { .tsv-close { opacity: 1; transform: none; } }

    /* ---- Acciones: una principal y una secundaria solo con icono. ---- */
    .tsv-actions {
      display: flex;
      gap: 6px;
      padding: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
    }
    .tsv-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 32px;
      margin: 0;
      padding: 0 10px;
      box-sizing: border-box;
      border-radius: 6px;
      border: 1px solid transparent;
      font: inherit;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1;
      text-decoration: none;
      cursor: pointer;
      transition: background-color 0.15s, border-color 0.15s, color 0.15s;
    }
    .tsv-primary { flex: 1 1 auto; background: #eab308; color: #0b0b0e; }
    .tsv-primary:hover { background: #facc15; }
    .tsv-secondary {
      flex: 0 0 32px;
      padding: 0;
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
      color: rgba(255, 255, 255, 0.78);
    }
    .tsv-secondary:hover {
      background: rgba(239, 68, 68, 0.16);
      border-color: rgba(239, 68, 68, 0.45);
      color: #fca5a5;
    }
    .tsv-btn:focus-visible { outline: 2px solid #eab308; outline-offset: 2px; }
    .tsv-icon { display: block; flex: 0 0 auto; }

    /* ---- Cuenta atrás del autocierre (se pausa con el ratón encima). ---- */
    .tsv-timer {
      position: absolute;
      left: 0;
      bottom: 0;
      width: 100%;
      height: 2px;
      background: #eab308;
      transform-origin: left center;
      animation: tsv-countdown ${DISMISS_MS}ms linear forwards;
    }
    .tsv-wrap:hover .tsv-timer, .tsv-wrap:focus-within .tsv-timer { animation-play-state: paused; }
    @keyframes tsv-countdown { from { transform: scaleX(1); } to { transform: scaleX(0); } }

    @media (max-width: 480px) {
      .tsv-wrap { width: 148px; }
      .tsv-btn { height: 30px; font-size: 12px; }
      .tsv-secondary { flex-basis: 30px; }
    }
  `;

  // Marcado de la ficha. `posterUrl`, `logoUrl` y `detailsUrl` los construye la
  // extensión; `title` no se pinta (solo va en aria-label) y se escapa siempre.
  function buildMarkup({ title, posterUrl, logoUrl, detailsUrl, canCorrect }) {
    const label = escapeHtml(title ? `Ver «${title}» en The Show Verse` : "Ver en The Show Verse");
    const logo = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="" />` : "";
    const poster = posterUrl
      ? `<img class="tsv-poster-img" src="${escapeHtml(posterUrl)}" alt="" />`
      : "";
    const correct = canCorrect
      ? `<button type="button" class="tsv-btn tsv-secondary" data-action="correct" ` +
        `title="¿No es correcto? Corregir la detección" aria-label="¿No es correcto? Corregir la detección">${icon("flag", 15)}</button>`
      : "";
    return (
      '<div class="tsv-card">' +
      `<a class="tsv-poster${posterUrl ? "" : " no-image"}" data-action="open" href="${escapeHtml(detailsUrl)}" ` +
      `target="_blank" rel="noopener noreferrer" aria-label="${label}">` +
      poster +
      `<div class="tsv-fallback">${logo}</div>` +
      "</a>" +
      // Fuera del enlace del póster (no se anidan controles) y encima de él.
      '<button type="button" class="tsv-close" data-action="close" title="Cerrar" aria-label="Cerrar">' +
      `${icon("x", 14)}</button>` +
      '<div class="tsv-actions">' +
      `<a class="tsv-btn tsv-primary" data-action="open" href="${escapeHtml(detailsUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${label}">` +
      `<span>Ver ficha</span>${icon("arrowUpRight", 15)}</a>` +
      correct +
      "</div>" +
      '<div class="tsv-timer"></div>' +
      "</div>"
    );
  }

  return { CSS, DISMISS_MS, buildMarkup, escapeHtml };
});
