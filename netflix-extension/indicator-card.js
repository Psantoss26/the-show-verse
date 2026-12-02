// indicator-card.js — aspecto de la ficha de detección que la extensión muestra
// en las plataformas de streaming (acceso rápido a la ficha de The Show Verse).
//
// Solo el marcado y el CSS: content.js lo monta en un Shadow DOM (aislado del CSS
// de la plataforma) y le pone el comportamiento. Todo texto que llega de fuera
// (título, plataforma) pasa por `escapeHtml`: el título sale de la página o de
// TMDb y nunca debe interpretarse como HTML.
//
// Estética de la web: póster a sangre como protagonista, radios pequeños (10 px la
// tarjeta, 6 px los botones), dorado #eab308 como acento, logo oficial y los
// iconos de lucide que usa la web (trazo 2, extremos redondeados).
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
    flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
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
      width: 184px;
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
      padding-bottom: 30%;
    }
    .tsv-fallback img { width: 64px; height: 64px; opacity: 0.9; }
    .tsv-poster.no-image .tsv-fallback { display: flex; }
    .tsv-poster.no-image .tsv-poster-img { display: none; }
    .tsv-shade {
      position: absolute;
      inset: auto 0 0 0;
      height: 62%;
      background: linear-gradient(to top, rgba(0, 0, 0, 0.96) 0%, rgba(0, 0, 0, 0.82) 32%, rgba(0, 0, 0, 0.4) 64%, rgba(0, 0, 0, 0) 100%);
      pointer-events: none;
    }
    .tsv-info {
      position: absolute;
      inset: auto 0 0 0;
      padding: 0 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .tsv-eyebrow {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.72);
      min-width: 0;
    }
    .tsv-eyebrow span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tsv-eyebrow::before {
      content: "";
      flex: 0 0 auto;
      width: 12px;
      height: 1.5px;
      background: #eab308;
    }
    .tsv-title {
      font-size: 15px;
      font-weight: 700;
      line-height: 1.22;
      letter-spacing: -0.01em;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
      overflow-wrap: anywhere;
      text-shadow: 0 1px 8px rgba(0, 0, 0, 0.6);
    }

    /* ---- Marca (logo oficial) y cerrar, sobre el póster. ---- */
    .tsv-brand {
      position: absolute;
      top: 8px;
      left: 8px;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      background: rgba(0, 0, 0, 0.62);
      border: 1px solid rgba(255, 255, 255, 0.1);
      pointer-events: none;
    }
    .tsv-brand img { width: 20px; height: 20px; display: block; }
    .tsv-poster.no-image ~ .tsv-brand { display: none; }
    .tsv-close {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(0, 0, 0, 0.62);
      color: rgba(255, 255, 255, 0.85);
      cursor: pointer;
      transition: background-color 0.15s, color 0.15s;
    }
    .tsv-close:hover { background: rgba(0, 0, 0, 0.85); color: #fff; }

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
    .tsv-btn:focus-visible, .tsv-close:focus-visible { outline: 2px solid #eab308; outline-offset: 2px; }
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
      .tsv-title { font-size: 13px; }
      .tsv-btn { height: 30px; font-size: 12px; }
      .tsv-secondary { flex-basis: 30px; }
    }
  `;

  // Marcado de la ficha. `posterUrl`, `logoUrl` y `detailsUrl` los construye la
  // extensión; `title` y `platformName` se escapan siempre.
  function buildMarkup({ title, platformName, posterUrl, logoUrl, detailsUrl, canCorrect }) {
    const safeTitle = escapeHtml(title || "Ver detalles");
    const logo = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="" />` : "";
    const eyebrow = `<span>${platformName ? escapeHtml(platformName) : "Detectado"}</span>`;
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
      `target="_blank" rel="noopener noreferrer" title="Ver «${safeTitle}» en The Show Verse">` +
      poster +
      `<div class="tsv-fallback">${logo}</div>` +
      '<div class="tsv-shade"></div>' +
      `<div class="tsv-info"><div class="tsv-eyebrow" title="Detectado en ${escapeHtml(platformName || "esta plataforma")}">${eyebrow}</div><div class="tsv-title">${safeTitle}</div></div>` +
      "</a>" +
      (logo ? `<div class="tsv-brand" title="The Show Verse">${logo}</div>` : "") +
      `<button type="button" class="tsv-close" data-action="close" title="Cerrar" aria-label="Cerrar">${icon("x", 15)}</button>` +
      '<div class="tsv-actions">' +
      `<a class="tsv-btn tsv-primary" data-action="open" href="${escapeHtml(detailsUrl)}" target="_blank" rel="noopener noreferrer">` +
      `<span>Ver ficha</span>${icon("arrowUpRight", 15)}</a>` +
      correct +
      "</div>" +
      '<div class="tsv-timer"></div>' +
      "</div>"
    );
  }

  return { CSS, DISMISS_MS, buildMarkup, escapeHtml };
});
