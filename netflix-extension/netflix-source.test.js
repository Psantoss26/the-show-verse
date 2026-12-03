/* eslint @typescript-eslint/no-require-imports: "off" -- Buildless extension modules also run in CommonJS tests. */
// netflix-source.test.js — Netflix desde el reproductor y sus metadatos.
const assert = require("node:assert/strict");
const test = require("node:test");
const N = require("./netflix-source.js");
const D = require("./detection-core.js");
const E = require("./platform-enhancers.js");
const { h, doc } = require("./fake-dom.js");

// `window.netflix` tal y como lo expone el reproductor (solo lo que se lee).
function netflixGlobal(sessions, buildId = "vbd1c2e3f") {
  return {
    appContext: { state: { playerApp: { getState: () => ({ videoPlayer: { playbackStateBySessionId: sessions } }) } } },
    reactContext: { models: { serverDefs: { data: { BUILD_IDENTIFIER: buildId } } } },
  };
}

const SHOW = {
  video: {
    type: "show",
    id: 80057281,
    title: "Stranger Things",
    year: 2016,
    currentEpisode: 81091417,
    hiddenEpisodeNumbers: false,
    seasons: [
      { seq: 1, episodes: [{ id: 80077209, seq: 1, title: "Chapter One: The Vanishing of Will Byers" }] },
      { seq: 4, episodes: [
        { id: 81091416, seq: 4, title: "Chapter Four: Dear Billy" },
        { id: 81091417, seq: 5, title: "Chapter Five: The Nina Project" },
      ] },
    ],
  },
};
const MOVIE = { video: { type: "movie", id: 80175798, title: "The Irishman", year: 2019 } };

test("el estado del reproductor: la sesión que suena, con su id y el BUILD_IDENTIFIER", () => {
  const state = N.readPlayerState(netflixGlobal({
    old: { videoId: 81091416, duration: 3000000, paused: true, playing: false },
    loading: { videoId: 99, duration: 0, playing: true },
    now: { videoId: 81091417, duration: 3100000, paused: false, playing: true },
  }));
  assert.deepEqual(state, { videoId: "81091417", paused: false, buildId: "vbd1c2e3f" });
});

test("sin reproductor, o con datos raros, no hay estado", () => {
  assert.equal(N.readPlayerState(undefined), null);
  assert.equal(N.readPlayerState({}), null);
  assert.equal(N.readPlayerState(netflixGlobal({})), null);
  assert.equal(N.readPlayerState(netflixGlobal({ a: { videoId: "abc", duration: 10 } })), null);
  const throws = { appContext: { state: { playerApp: { getState: () => { throw new Error("x"); } } } } };
  assert.equal(N.readPlayerState(throws), null);
  // Un BUILD_IDENTIFIER con caracteres extraños no se usa en una URL.
  assert.equal(N.readPlayerState(netflixGlobal({ a: { videoId: 1, duration: 9 } }, "../x?y")).buildId, null);
});

test("el mensaje de la página se valida antes de usarlo", () => {
  assert.deepEqual(
    N.parsePlayerMessage({ source: N.PLAYER_MESSAGE, videoId: "81091417", paused: 0, buildId: "v1" }),
    { videoId: "81091417", paused: false, buildId: "v1" },
  );
  assert.equal(N.parsePlayerMessage({ source: "otra-cosa", videoId: "1" }), null);
  assert.equal(N.parsePlayerMessage({ source: N.PLAYER_MESSAGE, videoId: "1; drop" }), null);
  assert.equal(N.parsePlayerMessage(null), null);
});

test("URLs de metadatos: sin BUILD_IDENTIFIER solo las que no lo necesitan", () => {
  assert.equal(N.watchIdFromPath("/watch/81091417"), "81091417");
  assert.equal(N.watchIdFromPath("/title/80057281"), null);
  assert.deepEqual(N.metadataUrls("81091417", null), [
    "https://www.netflix.com/nq/website/memberapi/release/metadata?languages=en-US&movieid=81091417",
    "https://www.netflix.com/api/shakti/mre/metadata?languages=en-US&movieid=81091417",
  ]);
  assert.equal(N.metadataUrls("81091417", "v9").length, 4);
  assert.deepEqual(N.metadataUrls("abc", "v9"), []);
});

test("metadatos de un episodio: serie, temporada y episodio numerados", () => {
  assert.deepEqual(N.parseMetadata(SHOW, "81091417"), {
    type: "show",
    videoId: "81091417",
    showTitle: "Stranger Things",
    year: 2016,
    season: 4,
    episode: 5,
    // Posición contando las temporadas de Netflix en orden: 1 + 2.
    absoluteEpisode: 3,
    // Posición dentro de su temporada.
    seasonEpisodeIndex: 2,
    episodeTitle: "Chapter Five: The Nina Project",
    hiddenEpisodeNumbers: false,
  });
});

// «Jujutsu Kaisen»: Netflix tiene dos temporadas (24 + 23) y TMDb, una de 59.
function jujutsuKaisen({ secondStartsAt }) {
  const episodes = (count, firstSeq, firstId) =>
    Array.from({ length: count }, (_, i) => ({ id: firstId + i, seq: firstSeq + i, title: `Ep ${firstSeq + i}` }));
  return {
    video: {
      type: "show", id: 81278456, title: "Jujutsu Kaisen", year: 2020, currentEpisode: 900007, hiddenEpisodeNumbers: false,
      seasons: [
        { seq: 1, episodes: episodes(24, 1, 800000) },
        { seq: 2, episodes: episodes(23, secondStartsAt, 900000) },
      ],
    },
  };
}

test("posición absoluta: igual si Netflix sigue la numeración o empieza cada parte en 1", () => {
  const continued = N.parseMetadata(jujutsuKaisen({ secondStartsAt: 25 }), "900007");
  assert.deepEqual([continued.season, continued.episode, continued.absoluteEpisode], [2, 32, 32]);
  const restarted = N.parseMetadata(jujutsuKaisen({ secondStartsAt: 1 }), "900007");
  assert.deepEqual([restarted.season, restarted.episode, restarted.absoluteEpisode], [2, 8, 32]);
  assert.equal(continued.seasonEpisodeIndex, 8);
  assert.equal(N.applyMetadata({}, restarted).absoluteEpisode, 32);
  // En una colección no hay numeración que valga.
  const hidden = N.parseMetadata({ video: { ...jujutsuKaisen({ secondStartsAt: 1 }).video, hiddenEpisodeNumbers: true } }, "900007");
  assert.equal(hidden.absoluteEpisode, null);
  assert.equal("absoluteEpisode" in N.applyMetadata({ absoluteEpisode: 3 }, hidden), false);
});

test("una colección no usa los números de Netflix, solo el nombre del episodio", () => {
  const meta = N.parseMetadata({ video: { ...SHOW.video, hiddenEpisodeNumbers: true } }, "81091417");
  assert.deepEqual([meta.season, meta.episode, meta.episodeTitle], [null, null, "Chapter Five: The Nina Project"]);
});

test("metadatos de una película, y respuestas que no sirven", () => {
  assert.deepEqual(N.parseMetadata(MOVIE, "80175798"),
    { type: "movie", videoId: "80175798", title: "The Irishman", year: 2019 });
  assert.equal(N.parseMetadata({}, "1"), null);
  assert.equal(N.parseMetadata({ video: { type: "show", title: "X", seasons: [] } }, "1"), null);
  assert.equal(N.parseMetadata({ video: { type: "supplemental", title: "Tráiler" } }, "1"), null);
});

// El overlay del título ya no está en el DOM (Netflix lo retira al reproducir):
// sin metadatos solo queda el título de la pestaña.
function bareNetflixSignal() {
  const document = doc("Netflix", [h("video", {})]);
  const signal = D.composePlaybackSignal({
    host: "www.netflix.com",
    url: "https://www.netflix.com/watch/81091417",
    tabTitle: "Netflix",
    durationSec: 3100,
    positionSec: 600,
    doc: document,
    enhance: E.enhance,
  });
  return D.fillMissingTitles(signal, { doc: document, tabTitle: "Netflix", platformName: "Netflix" });
}

test("con los metadatos, la señal del reproductor sin título queda completa", () => {
  const before = bareNetflixSignal();
  assert.ok(!before.showName && !before.movieTitle, "sin overlay no hay título del DOM");
  const signal = N.applyMetadata(before, N.parseMetadata(SHOW, "81091417"));
  assert.equal(signal.showName, "Stranger Things");
  assert.equal(signal.episodeName, "Chapter Five: The Nina Project");
  assert.deepEqual([signal.season, signal.episode, signal.seasonEpisodeText], [4, 5, "T4:E5"]);
  assert.equal(signal.contentId, "81091417");
  assert.equal(signal.identitySource, "netflix_metadata");
  assert.equal(signal.releaseYear, 2016);
  // Lo que no es identidad se conserva.
  assert.deepEqual([signal.positionSec, signal.durationSec], [600, 3100]);
});

test("los metadatos mandan sobre un DOM que dice otra cosa", () => {
  const dom = { showName: "Top 10 en España", episodeName: "Fila", season: 1, episode: 1, seasonEpisodeText: "T1:E1", positionSec: 5 };
  const movie = N.applyMetadata(dom, N.parseMetadata(MOVIE, "80175798"));
  assert.equal(movie.movieTitle, "The Irishman");
  assert.equal("showName" in movie || "episodeName" in movie || "seasonEpisodeText" in movie, false);
  assert.deepEqual([movie.season, movie.episode], [null, null]);

  const hidden = N.applyMetadata(dom, N.parseMetadata({ video: { ...SHOW.video, hiddenEpisodeNumbers: true } }, "81091417"));
  assert.deepEqual([hidden.season, hidden.episode, "seasonEpisodeText" in hidden], [null, null, false]);

  assert.equal(N.applyMetadata(dom, null), dom);
});

// ── Fichas de Netflix: id del título y metadatos ──────────────────────────────
test("detailIdFromUrl: ventana de detalle (?jbv=) y página pública (/title/)", () => {
  assert.equal(N.detailIdFromUrl("https://www.netflix.com/browse?jbv=70044687"), "70044687");
  assert.equal(N.detailIdFromUrl("https://www.netflix.com/es/title/70044687"), "70044687");
  assert.equal(N.detailIdFromUrl("https://www.netflix.com/watch/70044687"), null);
  assert.equal(N.detailIdFromUrl("https://www.netflix.com/browse"), null);
  assert.equal(N.detailIdFromUrl("no es una url"), null);
});

test("parseDetailMetadata: una serie vale sin episodio en curso", () => {
  assert.deepEqual(N.parseDetailMetadata({ video: { type: "show", title: "Dark", year: 2020, seasons: [] } }, "80100172"),
    { type: "show", videoId: "80100172", showTitle: "Dark", year: 2020 });
  assert.equal(N.parseDetailMetadata({ video: { type: "movie", title: "The Holiday", year: 2006 } }, "70044687").title, "The Holiday");
  assert.equal(N.parseDetailMetadata({}, "1"), null);
});

test("una serie sin `video.year` lleva el año de su primera temporada", () => {
  // Así responde Netflix para «Orgullo y prejuicio» (2026): el año solo va en la temporada.
  const pride = { video: { type: "show", title: "Orgullo y prejuicio", seasons: [{ title: "Miniserie", year: 2026, episodes: [] }] } };
  const meta = N.parseDetailMetadata(pride, "81737965");
  assert.equal(meta.year, 2026);
  assert.equal(N.applyDetailMetadata({ mainTitle: "Orgullo y prejuicio" }, meta).releaseYear, 2026);
  const long = { video: { type: "show", title: "Dark", seasons: [{ year: 2019 }, { year: 2017 }, { year: 2020 }] } };
  assert.equal(N.parseDetailMetadata(long, "80100172").year, 2017);
  const playing = { video: { ...SHOW.video, year: undefined, seasons: SHOW.video.seasons.map((s, i) => ({ ...s, year: 2016 + i })) } };
  assert.equal(N.parseMetadata(playing, SHOW.video.currentEpisode).year, 2016);
  assert.equal(N.parseDetailMetadata({ video: { type: "show", title: "X", seasons: [{ year: 0 }] } }, "1").year, null);
});

test("applyDetailMetadata: «Vacaciones» lleva el año y el título original «The Holiday»", () => {
  const sig = { mainTitle: "Vacaciones" };
  const out = N.applyDetailMetadata(sig, { type: "movie", title: "The Holiday", year: 2006 });
  assert.deepEqual([out.mainTitle, out.movieTitle, out.mediaTypeHint, out.releaseYear, out.originalTitle],
    ["Vacaciones", "Vacaciones", "movie", 2006, "The Holiday"]);
  assert.equal("originalTitle" in sig, false, "no muta la señal");
  // Mismo título (solo cambia mayúsculas/espacios): sin original aparte.
  assert.equal(N.applyDetailMetadata({ mainTitle: "the  holiday" }, { type: "movie", title: "The Holiday", year: 2006 }).originalTitle, undefined);
  // Serie: tipo, original y año (el servidor lo usa para descartar series de otros años).
  const show = N.applyDetailMetadata({ mainTitle: "La casa de papel", movieTitle: "La casa de papel" },
    { type: "show", showTitle: "Money Heist", year: 2021 });
  assert.deepEqual([show.mediaTypeHint, show.showName, show.movieTitle, show.releaseYear, show.originalTitle],
    ["tv", "La casa de papel", undefined, 2021, "Money Heist"]);
  assert.equal(N.applyDetailMetadata(sig, null), sig);
});
