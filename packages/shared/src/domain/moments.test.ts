import assert from "node:assert/strict";
import { test } from "node:test";

import { getSceneAgeRange, lifePeriods, type LifePeriod } from "./life-periods.js";
import {
  momentOfScene,
  momentScenePreferences,
  momentSceneOptions,
  nextMomentScene,
  proposeMoment,
  smokiMoments,
  surpriseScenePool
} from "./moments.js";
import { sceneCatalog } from "./scenes.js";

const catalogIds = new Set(sceneCatalog.map((scene) => scene.id));

/** What GET /scenes returns: scenes whose age range overlaps the period for this user. */
function availableFor(currentAge: number): Record<LifePeriod, string[] | null> {
  const result = {} as Record<LifePeriod, string[] | null>;
  for (const period of lifePeriods) {
    const ids = sceneCatalog.filter((scene) => getSceneAgeRange(period, currentAge, scene) !== null).map((scene) => scene.id);
    result[period] = ids.length ? ids : null;
  }
  return result;
}

test("every moment scene exists in the catalog", () => {
  for (const periods of Object.values(momentScenePreferences)) {
    for (const ids of Object.values(periods)) {
      for (const id of ids) assert.ok(catalogIds.has(id), id);
    }
  }
  for (const id of surpriseScenePool) assert.ok(catalogIds.has(id), id);
});

test("every moment offers a scene for every possible period at typical ages", () => {
  for (const age of [18, 30, 45, 60]) {
    const available = availableFor(age);
    for (const moment of smokiMoments) {
      const proposal = proposeMoment(moment, available, () => 0.5);
      for (const period of lifePeriods) {
        if (available[period]) assert.ok(proposal[period].length > 0, `${moment} ${period} at ${age}`);
        else assert.deepEqual(proposal[period], []);
      }
    }
  }
});

test("options keep the preferred order and drop unavailable scenes", () => {
  assert.deepEqual(momentSceneOptions("MUSIC", "YESTERDAY", ["house-birthday", "music-afternoon"]), [
    "music-afternoon",
    "house-birthday"
  ]);
  assert.deepEqual(momentSceneOptions("GAMING", "SOMEDAY", ["card-games-at-home"]), ["card-games-at-home"]);
  assert.deepEqual(momentSceneOptions("GAMING", "SOMEDAY", []), []);
});

test("surprise shuffles the pool with the given random source", () => {
  const all = [...surpriseScenePool];
  const first = momentSceneOptions("SURPRISE", "TODAY", all, () => 0);
  const second = momentSceneOptions("SURPRISE", "TODAY", all, () => 0.99);
  assert.equal(first.length, all.length);
  assert.deepEqual([...first].sort(), [...all].sort());
  assert.notDeepEqual(first, second);
});

test("unavailable periods get no options", () => {
  const proposal = proposeMoment("MOVIE", { YESTERDAY: null, TODAY: ["movie-night-couch"], SOMEDAY: null });
  assert.deepEqual(proposal, { YESTERDAY: [], TODAY: ["movie-night-couch"], SOMEDAY: [] });
});

test("a scene maps back to its moment", () => {
  assert.equal(momentOfScene("local-stands", "TODAY"), "CHEERING");
  assert.equal(momentOfScene("movie-night-couch", "SOMEDAY"), "MOVIE");
  assert.equal(momentOfScene("neighborhood-bench", "TODAY"), null);
});

test("next scene cycles within the moment and skips the current one", () => {
  const available = ["movie-night-couch", "evening-for-two", "weekend-terrace"];
  assert.equal(nextMomentScene("movie-night-couch", "TODAY", available), "evening-for-two");
  assert.equal(nextMomentScene("weekend-terrace", "TODAY", available), "movie-night-couch");
  assert.equal(nextMomentScene("home-gaming", "TODAY", ["home-gaming"]), null);
  // A surprise scene continues with another surprise scene.
  assert.notEqual(nextMomentScene("neighborhood-bench", "TODAY", [...surpriseScenePool], () => 0), "neighborhood-bench");
});
