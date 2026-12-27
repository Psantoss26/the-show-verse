// Los ayudantes que reciben el idioma como opción usan, sin ella, el idioma
// activo. Antes caían siempre al español y, con la web en inglés, dejaban
// fechas, cifras, géneros o premios sin traducir donde nadie lo pasaba.
import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import app from "./enApp.js";
import base from "./en.js";
import { setActiveLanguage } from "./activeLanguage.js";
import { SPANISH } from "./spanish.js";
import { createTranslator } from "./translate.js";
import { formatDashboardAwards } from "../details/awardsText.js";
import { formatShare, formatVoteCount } from "../details/communityRatings.js";
import { activityMarks, episodeLabel, primaryMark, relativeTime, summarySentence } from "../details/followingActivity.js";
import { formatCountShort, formatDateEs, formatDateTimeEs, translateGenre, formatVoteCount as formatVotes } from "../details/formatters.js";
import { videoPublishedDate, videoTypeLabel, videoTypeOptions } from "../details/videos.js";
import { alertLook, alertPerson, alertPhrase, describeAlertGroup, followerName, upcomingRelease } from "../notifications/alerts.js";
import { createCinemaPlatformItems, describeCinemaStatus, formatCinemaDate } from "../streaming/cinema.js";
import { pickTitleMeta } from "../tmdb/titleMeta.js";

const ENGLISH = { lang: "en", tmdb: "en-US", t: createTranslator({ ...app, ...base }) };

beforeEach(() => setActiveLanguage(ENGLISH));
afterEach(() => setActiveLanguage(SPANISH));

/** Sin idioma, lo mismo que pasándole el inglés; y distinto del español. */
function followsActive(name, run) {
  test(name, () => {
    const byDefault = run();
    assert.deepEqual(byDefault, run(ENGLISH));
    // Los mapas de géneros y vídeos se leen con el idioma activo.
    setActiveLanguage(SPANISH);
    assert.notDeepEqual(byDefault, run(SPANISH));
  });
}

const DATE = "2026-03-05T12:00:00Z";
const NOW = Date.parse("2026-12-20T12:00:00Z");
const ITEM = { rating: 7.5, watched: { plays: 3 }, favorite: true, lists: [1, 2] };
const CINEMA = { status: "upcoming", releaseDate: "2026-03-05", chains: [{ id: "yelmo", name: "Yelmo", url: "https://yelmo.test" }] };
const RATED = { kind: "action", item: { type: "rating", title: "Dark", mediaType: "tv", season: 2, rating: 8 } };

followsActive("fecha", (l) => formatDateEs(DATE, l));
followsActive("fecha y hora", (l) => formatDateTimeEs(DATE, l));
followsActive("cifra corta", (l) => formatCountShort(2_498_190, l));
followsActive("votos", (l) => formatVotes(2_498_190, l));
followsActive("género", (l) => translateGenre("Science Fiction", l));
followsActive("votos de la comunidad", (l) => formatVoteCount(12_500, l));
followsActive("porcentaje", (l) => formatShare(0.25, l));
followsActive("resumen de amigos", (l) => summarySentence({ items: [1, 2] }, l));
followsActive("episodio de amigos", (l) => episodeLabel({ season: 2, episode: 5 }, l));
followsActive("tiempo relativo", (l) => relativeTime("2026-12-17T12:00:00Z", NOW, l));
followsActive("marcas de actividad", (l) => activityMarks(ITEM, "movie", l).map((m) => m.label));
followsActive("marca principal", (l) => primaryMark({ watchlist: true }, "movie", l).label);
followsActive("premios", (l) => formatDashboardAwards("Nominated for 1 Golden Globe. 1 win & 1 nomination", l));
followsActive("tipo de vídeo", (l) => videoTypeLabel("Trailer", l));
followsActive("tipos de vídeo", (l) => videoTypeOptions([{ type: "Trailer" }], l).map((o) => o.label));
followsActive("fecha de vídeo", (l) => videoPublishedDate({ published_at: DATE }, l));
followsActive("aspecto de alerta", (l) => alertLook("rating", l).label);
followsActive("seguidor sin nombre", (l) => followerName({}, l));
followsActive("persona de la alerta", (l) => alertPerson({ type: "new_follower" }, l).name);
followsActive("estreno próximo", (l) => upcomingRelease("2027-12-12", NOW, l));
followsActive("frase de alerta", (l) => alertPhrase(RATED, l));
followsActive("aviso emergente", (l) => describeAlertGroup([RATED], l));
followsActive("estado en cines", (l) => describeCinemaStatus(CINEMA, l));
followsActive("cines disponibles", (l) => createCinemaPlatformItems(CINEMA, l).map((c) => c.detail));
followsActive("estreno en cines", (l) => formatCinemaDate("2026-03-05", l));

test("premios: los textos se traducen una sola vez", () => {
  // Con el inglés activo, pedir el español no puede dejar restos en inglés.
  assert.equal(
    formatDashboardAwards("Nominated for 1 Golden Globe. 1 win & 1 nomination", SPANISH),
    "1 nominación Globo de Oro · 1 premio · 1 nominación",
  );
});

test("géneros de /api/tmdb/title-meta: el idioma de la petición, no el del proceso", () => {
  setActiveLanguage(SPANISH);
  const details = { genres: [{ name: "Sci-Fi & Fantasy" }, { name: "Science Fiction" }] };
  assert.deepEqual(pickTitleMeta(details, "tv", ENGLISH).genres, ["Sci-Fi & Fantasy", "Science Fiction"]);
  assert.deepEqual(pickTitleMeta(details, "tv").genres, ["Ciencia ficción y fantasía", "Ciencia ficción"]);
});
