import assert from "node:assert/strict";
import test from "node:test";

import {
  addDismissed,
  alertsTimeline,
  countUnread,
  episodeCode,
  normalizeAlerts,
  platformLabel,
  relativeTime,
  upcomingRelease,
} from "./alerts.js";
import { setActiveLanguage } from "../language/activeLanguage.js";
import { SPANISH } from "../language/spanish.js";

const alerts = normalizeAlerts({
  reminders: [
    { id: "r1", createdAt: "2026-09-20T10:00:00Z" },
    { id: "r2", createdAt: "2026-09-18T10:00:00Z" },
  ],
  events: [{ id: "a1", createdAt: "2026-09-21T10:00:00Z" }],
  actions: [{ id: "x1", createdAt: "2026-09-19T10:00:00Z" }],
});

test("no leídas: solo lo posterior a la última apertura", () => {
  assert.equal(countUnread(alerts, null), 4);
  assert.equal(countUnread(alerts, "2026-09-19T12:00:00Z"), 2);
  assert.equal(countUnread(alerts, "2026-09-22T00:00:00Z"), 0);
});

test("los recordatorios descartados no se muestran", () => {
  const out = normalizeAlerts({ reminders: [{ id: "r1" }, { id: "r2" }] }, new Set(["r1"]));
  assert.deepEqual(out.reminders.map((r) => r.id), ["r2"]);
  assert.deepEqual(out.actions, []);
  assert.deepEqual(normalizeAlerts(null).events, []);
});

test("descartados: sin duplicados y con tope", () => {
  assert.deepEqual(addDismissed(["a", "b"], "a"), ["b", "a"]);
  const many = Array.from({ length: 250 }, (_, i) => `id${i}`);
  const out = addDismissed(many, "nuevo");
  assert.equal(out.length, 200);
  assert.equal(out.at(-1), "nuevo");
});

test("código de episodio y tiempo relativo como en el perfil", () => {
  assert.equal(episodeCode({ season: 1, episode: 3 }), "S01E03 de ");
  assert.equal(episodeCode({ season: 2, episode: null }), "");
  const now = Date.parse("2026-09-24T12:00:00Z");
  assert.equal(relativeTime("2026-09-24T11:59:40Z", now), "Ahora");
  assert.equal(relativeTime("2026-09-24T09:00:00Z", now), "hace 3 h");
  assert.equal(relativeTime("2026-09-21T12:00:00Z", now), "hace 3 d");
  assert.match(relativeTime("2026-09-01T12:00:00Z", now), /1 sept/);
});

test("plataforma legible y estreno futuro", () => {
  assert.equal(platformLabel("primevideo"), "Prime Video");
  assert.equal(platformLabel("Netflix"), "Netflix");
  assert.equal(platformLabel("com.desconocida"), null);
  const now = Date.parse("2026-09-24T12:00:00Z");
  assert.equal(upcomingRelease("2020-01-01", now), null);
  assert.match(upcomingRelease("2027-12-12", now), /12 dic 2027/);
  assert.equal(upcomingRelease("", now), null);
});

test("una sola lista, de lo más reciente a lo más antiguo", () => {
  const out = alertsTimeline({
    reminders: [{ id: "r", createdAt: "2026-09-20T10:00:00Z" }],
    events: [{ id: "e-old", createdAt: "2026-09-01T10:00:00Z" }, { id: "e", createdAt: "2026-09-20T10:00:00Z" }],
    actions: [{ id: "a-new", createdAt: "2026-09-24T09:00:00Z" }, { id: "a", createdAt: "2026-09-20T10:00:00Z" }],
  });
  // Lo último que ha pasado va primero aunque sea "actividad"; a igualdad de
  // hora: lo automático, lo que hiciste y lo pendiente.
  assert.deepEqual(out.map((r) => r.item.id), ["a-new", "e", "a", "r", "e-old"]);
  assert.deepEqual(out.map((r) => r.kind), ["action", "event", "action", "reminder", "event"]);
  assert.deepEqual(alertsTimeline(null), []);
});

import { freshAlertGroups } from "./alerts.js";

test("ventanas emergentes: lo nuevo desde que se abrió, por título y sin repetir", () => {
  const alerts = {
    events: [
      { id: "auto:1", type: "auto_watched", tmdbId: 1, mediaType: "tv", createdAt: "2026-09-28T10:05:00Z" },
      { id: "old", type: "cw_added", tmdbId: 2, mediaType: "tv", createdAt: "2026-09-28T09:00:00Z" },
    ],
    reminders: [
      { id: "r1", tmdbId: 1, mediaType: "tv", createdAt: "2026-09-28T10:05:00Z" },
      { id: "r2", tmdbId: 3, mediaType: "movie", createdAt: "2026-09-28T10:01:00Z" },
    ],
    actions: [{ id: "a", type: "watched", tmdbId: 4, mediaType: "movie", createdAt: "2026-09-28T10:06:00Z" }],
  };
  const groups = freshAlertGroups(alerts, { since: "2026-09-28T10:00:00Z", shown: new Set(["r2"]) });
  assert.deepEqual(
    groups.map((g) => [g.key, g.rows.map((r) => r.item.id)]),
    [["tv:1", ["auto:1", "r1"]], ["movie:4", ["a"]]],
  );

  // Lo hecho en este dispositivo ya se avisó al hacerlo.
  const withoutLocal = freshAlertGroups(alerts, {
    since: "2026-09-28T10:00:00Z",
    shown: new Set(["r2"]),
    skip: (item) => item.tmdbId === 4,
  });
  assert.deepEqual(withoutLocal.map((g) => g.key), ["tv:1"]);
});

import { describeAlertGroup } from "./alerts.js";

test("ventanas emergentes: texto del grupo sin el título", () => {
  const content = describeAlertGroup([
    { kind: "event", item: { id: "e", type: "auto_watched", tmdbId: 1, mediaType: "tv", season: 1, episode: 3, title: "Dark", posterPath: "/d.jpg" } },
    { kind: "reminder", item: { id: "r", tmdbId: 1, mediaType: "tv", season: 1, episode: 3, needsRating: true, needsReview: false } },
  ]);
  assert.equal(content.icon, "autoWatched");
  assert.equal(content.label, "Visto");
  assert.equal(content.title, "Dark");
  assert.equal(content.text, "Has terminado S01E03. Puntúa el episodio S01E03");
  assert.equal(content.posterPath, "/d.jpg");
  assert.equal(content.target.id, "r");
  assert.equal(content.rating, null);
});

test("ventanas emergentes: la nota va como icono, no en el texto", () => {
  const content = describeAlertGroup([
    { kind: "activity", item: { id: "a", type: "rating", rating: 8, tmdbId: 603, mediaType: "movie", title: "Matrix" } },
  ]);
  assert.equal(content.icon, "rate");
  assert.equal(content.title, "Matrix");
  assert.equal(content.text, "Has puntuado");
  assert.equal(content.rating, 8);
  assert.equal(content.ratingTarget, null);

  const episode = describeAlertGroup([
    { kind: "activity", item: { id: "b", type: "rating", rating: 9, tmdbId: 1, mediaType: "tv", season: 1, episode: 3, title: "Dark" } },
  ]);
  assert.equal(episode.ratingTarget, "S01E03");
});

test("nuevo seguidor: enlace al perfil, aviso propio y avatar", async () => {
  const { alertHref, describeAlertGroup, freshAlertGroups } = await import("./alerts.js");
  const item = {
    id: "follower:1",
    type: "new_follower",
    follower: { username: "ana", displayName: "Ana", avatarUrl: "https://x/a.png" },
    createdAt: "2026-10-29T10:00:00.000Z",
  };
  assert.equal(alertHref(item, () => "/nope"), "/u/ana");
  assert.equal(alertHref({ type: "watched" }, () => "/details/movie/1"), "/details/movie/1");
  const groups = freshAlertGroups(
    { events: [item, { id: "c1", type: "cw_added", mediaType: "tv", tmdbId: 1, createdAt: "2026-10-29T10:00:00.000Z" }] },
    { since: "2026-10-29T09:00:00.000Z" },
  );
  assert.deepEqual(groups.map((g) => g.key).sort(), ["follower:ana", "tv:1"]);
  const content = describeAlertGroup(groups.find((g) => g.key === "follower:ana").rows);
  assert.equal(content.title, "Ana");
  assert.equal(content.text, "Ha empezado a seguirte");
  assert.equal(content.image, "https://x/a.png");
  assert.equal(content.icon, "follow");
});

test("listas colaborativas: la invitación y la aceptación llevan a la lista", async () => {
  const { alertHref, describeAlertGroup, freshAlertGroups } = await import("./alerts.js");
  const actor = { username: "ana", displayName: "Ana", avatarUrl: "https://x/a.png" };
  const at = "2026-10-29T10:00:00.000Z";
  const invite = { id: "list-invite:1", type: "list_invite", actor, list: { id: "l1", name: "Noches de cine" }, createdAt: at };
  const accepted = { id: "list-accepted:2", type: "list_accepted", actor, list: { id: "l2", name: "Terror" }, createdAt: at };
  assert.equal(alertHref(invite, () => "/nope"), "/lists/l1");
  const groups = freshAlertGroups({ events: [invite, accepted] }, { since: "2026-10-29T09:00:00.000Z" });
  assert.equal(groups.length, 2);
  const content = describeAlertGroup(groups.find((g) => g.rows[0].item.id === invite.id).rows);
  assert.equal(content.title, "Ana");
  assert.equal(content.text, "Te invita a colaborar en la lista «Noches de cine»");
  assert.equal(content.image, "https://x/a.png");
  assert.equal(describeAlertGroup(groups.find((g) => g.rows[0].item.id === accepted.id).rows).text, "Ya colabora en tu lista «Terror»");
});

test("en inglés: frases, rótulos y fechas", async () => {
  const { alertPhrase, alertLook } = await import("./alerts.js");
  const { default: en } = await import("../language/en.js");
  const { createTranslator } = await import("../language/translate.js");
  const english = { tmdb: "en-US", t: createTranslator(en) };
  const phrase = (kind, item) => alertPhrase({ kind, item }, english);

  assert.equal(phrase("action", { type: "watched", season: 1, episode: 2 }), "You watched S01E02 of {title}");
  assert.equal(phrase("reminder", { needsRating: true, needsReview: true, mediaType: "tv", season: 2 }), "Rate and review season 2 of {title}");
  assert.equal(phrase("event", { type: "list_invite" }), "{person} invited you to collaborate on the list {list}");
  assert.equal(
    phrase("event", { type: "collection_next", afterTitle: "Dune", releaseDate: "2999-12-18" }),
    "After Dune, continue with {title} · released Dec 18, 2999",
  );
  assert.equal(alertLook("season_completed", english).label, "Season completed");
  assert.equal(relativeTime("2026-09-20T10:00:00Z", Date.parse("2026-09-20T13:00:00Z"), english), "3 h ago");
  assert.equal(
    describeAlertGroup([
      { kind: "event", item: { type: "auto_watched", mediaType: "tv", season: 1, episode: 3, title: "Dark" } },
      { kind: "reminder", item: { mediaType: "tv", season: 1, episode: 3, needsRating: true } },
    ], english).text,
    "You finished S01E03. Rate episode S01E03",
  );
});

test("la frase de la campana en español no cambia", async () => {
  const { alertPhrase } = await import("./alerts.js");
  assert.equal(alertPhrase({ kind: "event", item: { type: "cw_added", platform: "netflix", season: 1, episode: 2 } }), "S01E02 de {title} se ha añadido a Continuar viendo · Netflix");
  assert.equal(alertPhrase({ kind: "action", item: { type: "rating", mediaType: "movie" } }), "Has puntuado la película {title}");
  assert.equal(alertPhrase({ kind: "event", item: { type: "collection_next" } }), "Siguiente de la saga: sigue con {title}");
});

test("relativeTime sin idioma explícito usa el activo", async () => {
  const { default: en } = await import("../language/en.js");
  const { createTranslator } = await import("../language/translate.js");
  const now = Date.parse("2026-09-24T12:00:00Z");
  setActiveLanguage({ tmdb: "en-US", t: createTranslator(en) });
  try {
    assert.equal(relativeTime("2026-09-24T02:00:00Z", now), "10 h ago");
    assert.equal(relativeTime("2026-09-01T12:00:00Z", now), "Sep 1");
  } finally {
    setActiveLanguage(SPANISH);
  }
  assert.equal(relativeTime("2026-09-24T02:00:00Z", now), "hace 10 h");
});
