import assert from "node:assert/strict";
import test from "node:test";

import {
  actionBadges,
  dayPartOf,
  isQuietDay,
  personMarks,
  personRating,
  pickHeroStory,
  prepareActions,
  storySummaryLines,
  summarize,
  summarizeActions,
  toFeedSections,
  toHighlights,
  ownStoryActions,
  toMostActive,
  toPersonGroups,
  toStoryGroups,
  toTitleStories,
} from "./stories.js";
import { firstUnseenIndex, hasUnseenFrames, pruneSeen } from "./seenStories.js";

const TZ = "Europe/Madrid";
const ANA = { id: "a", username: "ana", displayName: "Ana" };
const LUIS = { id: "l", username: "luis", displayName: "Luis" };
const SHOW = { type: "tv", tmdbId: 1, title: "Serie" };
const MOVIE = { type: "movie", tmdbId: 2, title: "Película" };
const OTHER = { type: "movie", tmdbId: 3, title: "Otra" };

let n = 0;
function action(user, media, at, extra = {}) {
  n += 1;
  return {
    key: `${extra.kind || "watch"}:${n}`,
    kind: "watch",
    target: media.type === "tv" ? "episode" : "movie",
    user,
    media,
    activityAt: at,
    milestone: null,
    ...extra,
  };
}

test("maratón: los episodios de una persona se funden con el hito más fuerte", () => {
  const prepared = prepareActions([
    action(ANA, SHOW, "2026-10-24T20:00:00Z", { season: 1, episode: 7 }),
    action(ANA, SHOW, "2026-10-24T21:00:00Z", { season: 1, episode: 8, milestone: "season_finale" }),
    action(ANA, SHOW, "2026-10-24T19:00:00Z", { season: 1, episode: 1, milestone: "series_premiere" }),
    action(LUIS, SHOW, "2026-10-24T18:00:00Z", { season: 1, episode: 1 }),
  ]);
  const ana = prepared.find((a) => a.user.id === "a");
  assert.equal(prepared.length, 2);
  assert.equal(ana.episodeCount, 3);
  assert.equal(ana.episode, 8, "se queda el más reciente");
  assert.equal(ana.milestone, "series_premiere");
});

test("la nota de un episodio se pega a su visionado, salvo en maratón", () => {
  const prepared = prepareActions([
    action(ANA, SHOW, "2026-10-24T20:00:00Z", { season: 1, episode: 7 }),
    action(ANA, SHOW, "2026-10-24T20:05:00Z", { kind: "rating", target: "episode", season: 1, episode: 7, rating: 9 }),
    action(LUIS, SHOW, "2026-10-24T20:00:00Z", { season: 1, episode: 1 }),
    action(LUIS, SHOW, "2026-10-24T21:00:00Z", { season: 1, episode: 2 }),
    action(LUIS, SHOW, "2026-10-24T21:05:00Z", { kind: "rating", target: "episode", season: 1, episode: 2, rating: 4 }),
  ]);
  assert.equal(prepared.filter((a) => a.kind === "rating").length, 1, "la de Luis queda suelta");
  assert.equal(prepared.find((a) => a.user.id === "a" && a.kind === "watch").rating, 9);
});

test("historias por título, media de notas y destacada", () => {
  const stories = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
    action(ANA, MOVIE, "2026-10-24T20:10:00Z", { kind: "rating", target: "movie", rating: 8 }),
    action(LUIS, MOVIE, "2026-10-24T19:10:00Z", { kind: "rating", target: "movie", rating: 6 }),
    action(LUIS, OTHER, "2026-10-24T22:00:00Z"),
  ]));
  assert.deepEqual(stories.map((s) => s.key), ["movie:3", "movie:2"]);
  const movie = stories.find((s) => s.key === "movie:2");
  assert.equal(movie.users.length, 2);
  assert.equal(movie.averageRating, 7);
  assert.equal(pickHeroStory(stories).key, "movie:2", "sin hitos, la que junta a más gente");

  const withFinale = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
    action(LUIS, MOVIE, "2026-10-24T20:00:00Z"),
    action(ANA, SHOW, "2026-10-24T10:00:00Z", { season: 2, episode: 10, milestone: "series_finale" }),
  ]));
  assert.equal(pickHeroStory(withFinale).key, "tv:1");
  assert.equal(pickHeroStory([]), null);
});

test("destacados: reseña sin spoiler y nota de obra, fuera de la destacada", () => {
  const stories = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z", { kind: "comment", target: "movie", comment: { body: "Genial" } }),
    action(LUIS, OTHER, "2026-10-24T21:00:00Z", { kind: "comment", target: "movie", comment: { body: "Muere al final", spoiler: true } }),
    action(LUIS, OTHER, "2026-10-24T21:01:00Z", { kind: "rating", target: "movie", rating: 7 }),
  ]));
  const hero = stories.find((s) => s.key === "movie:2");
  const highlights = toHighlights(stories, hero);
  assert.deepEqual(highlights.map((a) => a.kind), ["rating"]);
  assert.equal(toHighlights(stories, null).length, 2);
});

test("personas y más activos", () => {
  const prepared = prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
    action(ANA, OTHER, "2026-10-24T21:00:00Z"),
    action(LUIS, MOVIE, "2026-10-24T22:00:00Z"),
  ]);
  const groups = toPersonGroups(prepared);
  assert.equal(groups[0].user.id, "l", "orden por lo más reciente");
  const ranking = toMostActive(groups);
  assert.equal(ranking[0].user.id, "a");
  assert.equal(ranking[0].share, 1);
  assert.equal(ranking[1].share, 0.5);
  assert.equal(ranking[0].titles, 2);
});

test("más activos: cuentan historias (títulos), no acciones sueltas", () => {
  const groups = toPersonGroups([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
    action(ANA, MOVIE, "2026-10-24T20:05:00Z", { kind: "rating", rating: 9 }),
    action(ANA, MOVIE, "2026-10-24T20:10:00Z", { kind: "comment", comment: { body: "Bien" } }),
    action(LUIS, MOVIE, "2026-10-24T21:00:00Z"),
    action(LUIS, OTHER, "2026-10-24T22:00:00Z"),
  ]);
  const ranking = toMostActive(groups);
  assert.deepEqual(ranking.map((r) => [r.user.id, r.count, r.share]), [["l", 2, 1], ["a", 1, 0.5]]);
});

test("franjas: la madrugada cuenta como la noche anterior", () => {
  // 01:30 en Madrid del 25 → madrugada del 24.
  const late = dayPartOf("2026-10-24T23:30:00Z", TZ);
  assert.equal(late.day, "2026-10-24");
  assert.equal(late.part.key, "night");
  assert.equal(dayPartOf("2026-10-24T08:00:00Z", TZ).part.key, "morning");
  const sections = toFeedSections([
    action(ANA, MOVIE, "2026-10-24T08:00:00Z"),
    action(ANA, OTHER, "2026-10-24T17:00:00Z"),
    action(LUIS, OTHER, "2026-10-23T17:00:00Z"),
  ], TZ);
  assert.deepEqual(sections.map((s) => s.part), ["evening", "morning", "evening"]);
  assert.equal(sections[0].showDay, true);
});

test("historias del reproductor y vistos", () => {
  const stories = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
    action(LUIS, MOVIE, "2026-10-24T20:00:00Z"),
    action(LUIS, OTHER, "2026-10-24T21:00:00Z"),
  ]));
  const groups = toStoryGroups(stories, [{ key: "for-you:tv:9", media: SHOW }]);
  assert.deepEqual(groups.map((g) => g.kind), ["for-you", "title", "title"]);
  const movie = groups.find((g) => g.key === "movie:2");
  assert.equal(movie.frames[0].type, "summary");
  assert.equal(movie.frames.length, 3);
  assert.equal(groups.find((g) => g.key === "movie:3").frames.length, 1);

  const seen = { [movie.frames[0].key]: Date.now() };
  assert.equal(hasUnseenFrames(movie, seen), true);
  assert.equal(firstUnseenIndex(movie, seen), 1);
  assert.equal(firstUnseenIndex({ frames: [{ key: "x" }] }, { x: 1 }), 0);
  assert.deepEqual(pruneSeen({ a: 1000, b: 90_000_000 }, 90_000_100), { b: 90_000_000 });
});

test("resumen y día tranquilo", () => {
  assert.deepEqual(summarize([{ user: ANA }, { user: ANA }, { user: LUIS }]), { actions: 3, people: 2 });
  assert.equal(isQuietDay("today", 2), true);
  assert.equal(isQuietDay("today", 0), false);
  assert.equal(isQuietDay("week", 2), false);
});

test("línea de cada título, como en Trakt", () => {
  const ep = { kind: "watch", target: "episode", season: 1, episode: 2, episodeCount: 1 };
  assert.equal(summarizeActions([ep]), "Visto T1 · E2");
  assert.equal(summarizeActions([{ ...ep, episodeCount: 3 }]), "Vistos 3 episodios");
  assert.equal(summarizeActions([{ kind: "watch", target: "movie" }, { kind: "rating", rating: 8 }]), "Visto y puntuado");
  assert.equal(summarizeActions([{ ...ep, rating: 7 }]), "Visto y puntuado");
  assert.equal(summarizeActions([{ kind: "rating", rating: 8 }]), "Puntuado");
  assert.equal(summarizeActions([{ kind: "comment" }, { kind: "rating" }]), "Puntuado y con reseña");
  assert.equal(summarizeActions([{ kind: "comment" }]), "Con reseña");
  assert.equal(summarizeActions([{ kind: "watch", target: "movie", rating: 9 }, { kind: "comment" }]), "Visto, puntuado y con reseña");
  assert.equal(summarizeActions([{ ...ep, episodeCount: 3 }, { kind: "comment" }]), "Vistos 3 episodios y con reseña");
  assert.equal(summarizeActions([ep], { people: 3 }), "3 personas");
});

test("pie de iconos de la rejilla: acciones, episodio o número de episodios", () => {
  const ep = { kind: "watch", target: "episode", season: 1, episode: 2, episodeCount: 1 };
  assert.deepEqual(actionBadges([ep]), { watched: true, rated: false, reviewed: false, episode: { season: 1, episode: 2 }, episodes: 0 });
  assert.deepEqual(actionBadges([{ ...ep, episodeCount: 3 }, { kind: "comment" }]), { watched: true, rated: false, reviewed: true, episode: null, episodes: 3 });
  // Dos personas con un episodio cada una: dos episodios, sin uno concreto.
  assert.equal(actionBadges([ep, { ...ep, episode: 3 }]).episodes, 2);
  assert.deepEqual(actionBadges([{ kind: "watch", target: "movie", rating: 8 }]), { watched: true, rated: true, reviewed: false, episode: null, episodes: 0 });
  assert.deepEqual(actionBadges([{ kind: "rating", rating: 8 }]), { watched: false, rated: true, reviewed: false, episode: null, episodes: 0 });
});

test("resumen de una historia con varias personas: qué han hecho", () => {
  const story = (actions) => toTitleStories(prepareActions(actions))[0];
  // Las dos han visto la película y una la ha puntuado.
  assert.deepEqual(
    storySummaryLines(story([
      action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
      action(LUIS, MOVIE, "2026-10-24T20:00:00Z"),
      action(LUIS, MOVIE, "2026-10-24T20:05:00Z", { kind: "rating", rating: 6 }),
    ])),
    { headline: "2 personas la han visto", details: ["1 la ha puntuado"] },
  );
  // Las dos solo la han puntuado.
  assert.deepEqual(
    storySummaryLines(story([
      action(ANA, MOVIE, "2026-10-24T20:00:00Z", { kind: "rating", rating: 6 }),
      action(LUIS, MOVIE, "2026-10-24T20:00:00Z", { kind: "rating", rating: 6 }),
    ])),
    { headline: "2 personas la han puntuado", details: [] },
  );
  // Serie: episodios vistos por las dos y una reseña.
  assert.deepEqual(
    storySummaryLines(story([
      action(ANA, SHOW, "2026-10-24T20:00:00Z", { season: 1, episode: 1 }),
      action(LUIS, SHOW, "2026-10-24T20:00:00Z", { season: 1, episode: 2 }),
      action(ANA, SHOW, "2026-10-24T21:00:00Z", { kind: "comment", target: "show", comment: { body: "x" } }),
    ])),
    { headline: "2 personas han visto episodios", details: ["1 ha escrito reseña"] },
  );
  // Nada en común: el titular solo cuenta a la gente.
  assert.deepEqual(
    storySummaryLines(story([
      action(ANA, MOVIE, "2026-10-24T20:00:00Z"),
      action(LUIS, MOVIE, "2026-10-24T20:00:00Z", { kind: "comment", target: "movie", comment: { body: "x" } }),
    ])),
    { headline: "2 personas", details: ["1 la ha visto", "1 ha escrito reseña"] },
  );
});

test('ownStoryActions: lo de esa persona con ese título, no lo de otras', () => {
  const ana = { id: 'ana' };
  const stories = [
    { key: 'x', actions: [{ key: '1', user: ana }, { key: '2', user: { id: 'leo' } }, { key: '3', user: ana }] },
    { key: 'y', actions: [{ key: '4', user: ana }] },
  ];
  const action = stories[0].actions[2];
  assert.deepEqual(ownStoryActions(stories, action).map((a) => a.key), ['1', '3']);
  // Sin historia que la contenga, queda la propia acción.
  const orphan = { key: '9', user: ana };
  assert.deepEqual(ownStoryActions(stories, orphan), [orphan]);
});

test("historias: lo que una persona hace con un título va en un solo fotograma", () => {
  const review = { body: "Genial" };
  const stories = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z", { key: "watch:ana" }),
    action(ANA, MOVIE, "2026-10-24T20:10:00Z", { key: "rating:ana", kind: "rating", rating: 8 }),
    action(ANA, MOVIE, "2026-10-24T20:20:00Z", { key: "comment:ana", kind: "comment", comment: review }),
    action(LUIS, MOVIE, "2026-10-24T20:15:00Z", { key: "watch:luis" }),
  ]));
  const [group] = toStoryGroups(stories);
  // La clave es la de lo último que hizo: si añade algo, vuelve a salir sin ver.
  assert.deepEqual(group.frames.map((f) => f.key), ["summary:movie:2", "friend:comment:ana", "friend:watch:luis"]);
  assert.deepEqual(group.frames[1].actions.map((a) => a.kind), ["comment", "rating", "watch"]);
  assert.equal(group.frames[1].user.id, "a");
});

test("nota de una persona: la del título, la de lo que hizo o la que ya tenía", () => {
  const watch = { kind: "watch", target: "movie" };
  assert.equal(personRating([{ ...watch, titleRating: 8 }]), 8, "ya la tenía puntuada de antes");
  assert.equal(personRating([{ kind: "comment", target: "show", titleRating: 6.5 }]), 6.5);
  assert.equal(personRating([{ kind: "watch", target: "episode", rating: 9, titleRating: 7 }]), 9, "manda la del episodio visto");
  assert.equal(personRating([
    { kind: "rating", target: "episode", rating: 4, titleRating: 8 },
    { kind: "rating", target: "show", rating: 8, titleRating: 8 },
  ]), 8, "la del título no se mezcla con la de un episodio");
  assert.equal(personRating([{ ...watch, titleRating: null }]), null);
  assert.equal(personRating([watch]), null);
});

test("por hora: cada persona y título sale una vez, en la franja de lo último", () => {
  const sections = toFeedSections([
    action(ANA, MOVIE, "2026-10-24T08:00:00Z"),
    action(ANA, MOVIE, "2026-10-24T17:00:00Z", { kind: "comment", comment: { body: "Genial" } }),
    action(ANA, OTHER, "2026-10-24T16:00:00Z"),
    action(LUIS, MOVIE, "2026-10-24T07:00:00Z"),
  ], TZ);
  assert.deepEqual(
    sections.map((s) => [s.part, s.entries.map((e) => [e.user.id, e.media.tmdbId, e.actions.length])]),
    [["evening", [["a", 2, 2], ["a", 3, 1]]], ["morning", [["l", 2, 1]]]],
  );
});

test("destacados: la reseña y la nota de una persona al mismo título no salen dos veces", () => {
  const stories = toTitleStories(prepareActions([
    action(ANA, MOVIE, "2026-10-24T20:00:00Z", { kind: "comment", target: "movie", comment: { body: "Genial" } }),
    action(ANA, MOVIE, "2026-10-24T20:01:00Z", { kind: "rating", target: "movie", rating: 9 }),
    action(LUIS, MOVIE, "2026-10-24T19:00:00Z", { kind: "rating", target: "movie", rating: 7 }),
  ]));
  assert.deepEqual(toHighlights(stories, null).map((a) => [a.kind, a.user.id]), [["comment", "a"], ["rating", "l"]]);
});

test("marcas de una persona: lo visto no sale en pendientes, como en el modal de la ficha", () => {
  const marks = (...actions) => personMarks(actions);
  // Puntúa y reseña hoy algo que vio otro día y que sigue en su lista.
  assert.deepEqual(
    marks({ kind: "rating", watchlist: true, titleWatched: true }, { kind: "comment", watchlist: true, titleWatched: true }),
    { watched: true, favorite: false, watchlist: false },
  );
  // Lo ha visto en la ventana del día.
  assert.deepEqual(marks({ kind: "watch", watchlist: true, favorite: true }), { watched: true, favorite: true, watchlist: false });
  // Sin verlo, sigue pendiente.
  assert.deepEqual(marks({ kind: "comment", watchlist: true, titleWatched: false }), { watched: false, favorite: false, watchlist: true });
  assert.deepEqual(marks({ kind: "comment" }), { watched: false, favorite: false, watchlist: false });
});
