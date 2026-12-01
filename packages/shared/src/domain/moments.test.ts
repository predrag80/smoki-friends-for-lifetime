import assert from "node:assert/strict";
import { test } from "node:test";

import { getSceneAgeRange, lifePeriods, type LifePeriod } from "./life-periods.js";
import {
  momentOfScene,
  momentScenePreferences,
  momentSceneOptions,
  nextMomentScene,
  proposeFrameAge,
  proposeMoment,
  scenesForAge,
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

test("next scene cycles within the story's moment and skips the current one", () => {
  const available = ["movie-night-couch", "evening-for-two", "weekend-terrace"];
  assert.equal(nextMomentScene("MOVIE", "movie-night-couch", "TODAY", available), "evening-for-two");
  assert.equal(nextMomentScene("MOVIE", "weekend-terrace", "TODAY", available), "movie-night-couch");
  assert.equal(nextMomentScene("GAMING", "home-gaming", "TODAY", ["home-gaming"]), null);
  // A scene that is no longer available (e.g. another age) is replaced by the first option.
  assert.equal(nextMomentScene("MOVIE", "house-birthday", "TODAY", available), "movie-night-couch");
  // A surprise story continues with another surprise scene.
  assert.notEqual(nextMomentScene("SURPRISE", "neighborhood-bench", "TODAY", [...surpriseScenePool], () => 0), "neighborhood-bench");
});

test("scenes for an age keep only the scenes whose range contains it", () => {
  const scenes = [
    { id: "a", minAge: 6, maxAge: 90 },
    { id: "b", minAge: 10, maxAge: 19 },
    { id: "c", minAge: 18, maxAge: 90 }
  ];
  assert.deepEqual(scenesForAge(scenes, 8), ["a"]);
  assert.deepEqual(scenesForAge(scenes, 18), ["a", "b", "c"]);
  assert.deepEqual(scenesForAge(scenes, 91), []);
});

test("the proposed frame age is inside the proposal range and has a scene of the moment", () => {
  const scenes = sceneCatalog.map(({ id, minAge, maxAge }) => ({ id, minAge, maxAge }));
  for (const moment of smokiMoments) {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const yesterday = proposeFrameAge(moment, "YESTERDAY", 36, scenes, random);
      assert.ok(yesterday !== null && yesterday >= 6 && yesterday <= 12, `${moment} ${yesterday}`);
      assert.equal(proposeFrameAge(moment, "TODAY", 36, scenes, random), 36);
      const someday = proposeFrameAge(moment, "SOMEDAY", 36, scenes, random);
      assert.ok(someday !== null && someday >= 46 && someday <= 66, `${moment} ${someday}`);
    }
  }
  // Gaming scenes start at 8, so a child of 6 or 7 is never proposed.
  assert.equal(proposeFrameAge("GAMING", "YESTERDAY", 36, scenes, () => 0), 8);
});

test("a period without any fitting scene gets no proposal", () => {
  const scenes = [{ id: "movie-night-couch", minAge: 30, maxAge: 40 }];
  assert.equal(proposeFrameAge("MOVIE", "YESTERDAY", 36, scenes), null);
  assert.equal(proposeFrameAge("MOVIE", "SOMEDAY", 85, scenes), null);
  // Outside the proposal range, but still inside the period: used as a fallback.
  assert.equal(proposeFrameAge("MOVIE", "SOMEDAY", 20, [{ id: "movie-night-couch", minAge: 70, maxAge: 90 }], () => 0), 70);
});
