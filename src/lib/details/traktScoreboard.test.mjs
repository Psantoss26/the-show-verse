import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultScoreboard,
  hasUsefulScoreboardData,
  initialCommentsStateFrom,
  initialListsStateFrom,
  initialScoreboardStateFrom,
  initialSentimentStateFrom,
  isPrefetchedScoreboardComplete,
  mergeScoreboardState,
  parseScoreboardData,
} from "./traktScoreboard.js";

const fullResponse = {
  found: true,
  traktUrl: "https://trakt.tv/movies/dune",
  community: { rating: 82, votes: 1200 },
  stats: { watchers: 10, plays: 20, collectors: 3, comments: 4, lists: 5, favorited: 6 },
  external: { rtAudience: 90, justwatchRank: 2, justwatchDelta: -1 },
};

test("parse: sin `found` no hay scoreboard; con él, números o null", () => {
  assert.equal(parseScoreboardData(null), null);
  assert.equal(parseScoreboardData({ found: false }), null);

  const parsed = parseScoreboardData(fullResponse);
  assert.equal(parsed.rating, 82);
  assert.equal(parsed.votes, 1200);
  assert.equal(parsed.stats.favorited, 6);
  assert.equal(parsed.external.justwatchCountry, "ES");

  const partial = parseScoreboardData({ found: true, stats: { watchers: "10" } });
  assert.equal(partial.stats.watchers, null);
  assert.equal(partial.rating, null);
  assert.equal(partial.traktUrl, null);
});

test("datos útiles: estadísticas, comunidad o fuentes externas", () => {
  assert.equal(hasUsefulScoreboardData(defaultScoreboard), false);
  assert.equal(hasUsefulScoreboardData({ stats: { plays: 0 } }), true);
  assert.equal(hasUsefulScoreboardData({ votes: 3 }), true);
  assert.equal(hasUsefulScoreboardData({ external: { justwatchRank: 1 } }), true);
});

test("combinar: una respuesta vacía no borra lo que ya se ve", () => {
  const current = parseScoreboardData(fullResponse);
  const empty = { ...defaultScoreboard, error: "HTTP 500" };
  const merged = mergeScoreboardState(current, empty);
  assert.equal(merged.found, true);
  assert.equal(merged.rating, 82);
  assert.equal(merged.stats.watchers, 10);
  assert.equal(merged.external.rtAudience, 90);
  assert.equal(merged.traktUrl, fullResponse.traktUrl);
  assert.equal(merged.error, "");
});

test("combinar: lo nuevo gana cuando trae datos", () => {
  const current = parseScoreboardData(fullResponse);
  const incoming = parseScoreboardData({
    found: true,
    community: { rating: 85, votes: 1300 },
    stats: { watchers: 11 },
  });
  const merged = mergeScoreboardState(current, incoming);
  assert.equal(merged.rating, 85);
  assert.equal(merged.votes, 1300);
  assert.equal(merged.stats.watchers, 11);
  // Las fuentes externas de antes se quedan si la respuesta no trae ninguna.
  assert.equal(merged.external.rtAudience, 90);
});

test("combinar: sin uno de los dos lados", () => {
  assert.equal(mergeScoreboardState(null, null), defaultScoreboard);
  const only = parseScoreboardData(fullResponse);
  assert.equal(mergeScoreboardState(null, only), only);
  assert.equal(mergeScoreboardState(only, null), only);
});

test("estado inicial del scoreboard: cargando hasta tener estadísticas", () => {
  const empty = initialScoreboardStateFrom(null);
  assert.equal(empty.loading, true);
  assert.equal(empty.found, false);
  assert.equal(isPrefetchedScoreboardComplete(null), false);

  const complete = parseScoreboardData(fullResponse);
  assert.equal(initialScoreboardStateFrom(complete).loading, false);
  assert.equal(isPrefetchedScoreboardComplete(complete), true);

  const noStats = parseScoreboardData({ found: true, community: { rating: 70 } });
  assert.equal(initialScoreboardStateFrom(noStats).loading, true);
  assert.equal(initialScoreboardStateFrom(noStats).rating, 70);
  assert.equal(isPrefetchedScoreboardComplete(noStats), false);
});

test("semillas de sentimiento, comentarios y listas", () => {
  assert.deepEqual(initialSentimentStateFrom(null), {
    loading: false,
    error: "",
    pros: [],
    cons: [],
    sourceCount: 0,
  });
  const sentiment = initialSentimentStateFrom({ good: [], bad: [], comment_count: "7" });
  assert.equal(sentiment.sourceCount, 7);

  assert.equal(initialCommentsStateFrom(null).items.length, 0);
  const comments = initialCommentsStateFrom({
    items: [{ id: 1 }],
    pagination: { pageCount: 3, itemCount: 14 },
  });
  assert.equal(comments.hasMore, true);
  assert.equal(comments.pageCount, 3);
  assert.equal(comments.total, 14);
  assert.equal(
    initialCommentsStateFrom({ items: [], pagination: { page: 3, pageCount: 3 } }).hasMore,
    false,
  );

  assert.equal(initialListsStateFrom(null).total, 0);
  assert.equal(initialListsStateFrom([{}, {}]).total, 2);
});
