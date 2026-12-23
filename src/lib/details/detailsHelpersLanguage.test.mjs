// Los textos y formatos de los ayudantes de la ficha en inglés; sin idioma
// siguen en español (los usan páginas aún sin traducir).
import test from "node:test";
import assert from "node:assert/strict";
import messages from "../language/en.js";
import { createTranslator } from "../language/translate.js";
import { activityMarks, episodeLabel, primaryMark, relativeTime, summarySentence } from "./followingActivity.js";
import { formatShare, formatVoteCount } from "./communityRatings.js";
import { formatCountShort, formatDateEs, formatDateTimeEs, translateGenre } from "./formatters.js";
import { videoPublishedDate, videoTypeLabel, videoTypeOptions } from "./videos.js";

const EN = { lang: "en", tmdb: "en-US", t: createTranslator(messages) };

test("actividad de amigos", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  assert.equal(summarySentence({ items: [1, 2] }, EN), "2 users with activity");
  assert.equal(summarySentence({ items: [1] }, EN), "1 user with activity");
  assert.equal(relativeTime("2026-12-17T12:00:00Z", now, EN), "3 days ago");
  assert.equal(relativeTime("2026-12-20T12:00:00Z", now, EN), "just now");
  assert.equal(relativeTime("2026-12-17T12:00:00Z", now), "hace 3 días");
  assert.equal(episodeLabel({ season: 2, episode: 5 }, EN), "S2 · E5");
  const item = { rating: 7.5, watched: { plays: 3 }, favorite: true, lists: [1, 2] };
  assert.deepEqual(activityMarks(item, "movie", EN).map((mark) => mark.label), [
    "Their rating: 7.5", "Watched 3 times", "In favorites", "In 2 lists",
  ]);
  assert.equal(primaryMark({ watchlist: true }, "movie", EN).label, "In watchlist");
});

test("votos y porcentajes", () => {
  assert.equal(formatVoteCount(1, EN), "1 vote");
  assert.equal(formatVoteCount(12500, EN), "12.5K votes");
  assert.equal(formatVoteCount(2), "2 votos");
  assert.equal(formatShare(0.25, EN), "25%");
  assert.equal(formatShare(0.005, EN), "<1%");
  assert.equal(formatShare(0.25), "25 %");
});

test("fechas, cifras y géneros", () => {
  assert.equal(formatCountShort(2_498_190, EN), "2.5M");
  assert.equal(formatCountShort(2_498_190), "2,5M");
  assert.equal(formatDateEs("2026-03-05T12:00:00Z", EN), "Mar 05, 2026");
  assert.match(formatDateTimeEs("2026-03-05T12:00:00Z", EN), /^Mar 5, 2026/);
  assert.equal(translateGenre("Science Fiction", EN), "Science Fiction");
  assert.equal(translateGenre("Science Fiction"), "Ciencia ficción");
});

test("vídeos", () => {
  assert.equal(videoTypeLabel("Trailer", EN), "Trailer");
  assert.equal(videoTypeLabel("Trailer"), "Tráiler");
  assert.equal(videoTypeLabel(null, EN), "Video");
  assert.deepEqual(videoTypeOptions([{ type: "Bloopers" }], EN).map((option) => option.label), ["Bloopers"]);
  assert.equal(videoPublishedDate({ published_at: "2026-03-05T12:00:00Z" }, EN), "3/5/2026");
});
