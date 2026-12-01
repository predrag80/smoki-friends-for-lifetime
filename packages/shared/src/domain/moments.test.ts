import assert from "node:assert/strict";
import { test } from "node:test";

import { lifePeriods } from "./life-periods.js";
import {
  frameMoment,
  momentOfScene,
  momentSceneOptions,
  momentScenes,
  nextMomentScene,
  pickSurpriseMoment,
  proposeFrameAge,
  sceneFitsFrame,
  scenesForAge,
  smokiMoments
} from "./moments.js";
import { catalogMoments, sceneCatalog } from "./scenes.js";

const scenes = sceneCatalog.map(({ id, minAge, maxAge }) => ({ id, minAge, maxAge }));
const allIds = sceneCatalog.map((scene) => scene.id);

test("every moment has three scenes per period, proposal first", () => {
  assert.deepEqual(momentScenes("MOVIE", "YESTERDAY"), [
    "movie-past-blanket-fort",
    "movie-past-sleepover",
    "movie-past-scary-scene"
  ]);
  for (const moment of catalogMoments) {
    for (const period of lifePeriods) assert.equal(momentScenes(moment, period).length, 3, `${moment} ${period}`);
  }
  assert.deepEqual([...smokiMoments], ["MOVIE", "MUSIC", "GAMING", "CHEERING", "SURPRISE"]);
});

test("options keep the catalog order and drop unavailable scenes", () => {
  assert.deepEqual(momentSceneOptions("GAMING", "TODAY", ["gaming-today-old-console", "gaming-today-couch-coop"]), [
    "gaming-today-couch-coop",
    "gaming-today-old-console"
  ]);
  assert.deepEqual(momentSceneOptions("GAMING", "TODAY", ["movie-today-open-air"]), []);
  assert.deepEqual(momentSceneOptions("GAMING", "SOMEDAY", []), []);
});

test("surprise without a resolved moment shuffles the scenes of every moment for that period", () => {
  const first = momentSceneOptions("SURPRISE", "TODAY", allIds, () => 0);
  const second = momentSceneOptions("SURPRISE", "TODAY", allIds, () => 0.99);
  assert.equal(first.length, 12);
  assert.ok(first.every((id) => sceneCatalog.find((scene) => scene.id === id)?.period === "TODAY"));
  assert.notDeepEqual(first, second);
});

test("surprise picks one of the four moments", () => {
  assert.equal(pickSurpriseMoment(() => 0), "MOVIE");
  assert.equal(pickSurpriseMoment(() => 0.999), "CHEERING");
});

test("a surprise story swaps within the moment of its scene", () => {
  assert.equal(momentOfScene("music-today-karaoke"), "MUSIC");
  assert.equal(momentOfScene("movie-night-couch"), null);
  assert.equal(frameMoment("SURPRISE", "music-today-karaoke"), "MUSIC");
  assert.equal(frameMoment("SURPRISE", "movie-night-couch"), "SURPRISE");
  assert.equal(frameMoment("GAMING", "music-today-karaoke"), "GAMING");
});

test("a scene fits a frame of its own period and moment; surprise accepts any moment", () => {
  const karaoke = { moment: "MUSIC", period: "TODAY" };
  assert.equal(sceneFitsFrame(karaoke, "MUSIC", "TODAY"), true);
  assert.equal(sceneFitsFrame(karaoke, "SURPRISE", "TODAY"), true);
  assert.equal(sceneFitsFrame(karaoke, "MOVIE", "TODAY"), false);
  assert.equal(sceneFitsFrame(karaoke, "MUSIC", "SOMEDAY"), false);
  assert.equal(sceneFitsFrame({ moment: null, period: null }, "SURPRISE", "TODAY"), false);
});

test("next scene cycles within the story's moment and skips the current one", () => {
  const available = momentScenes("MOVIE", "TODAY");
  assert.equal(nextMomentScene("MOVIE", available[0]!, "TODAY", available), available[1]);
  assert.equal(nextMomentScene("MOVIE", available[2]!, "TODAY", available), available[0]);
  assert.equal(nextMomentScene("GAMING", "gaming-today-couch-coop", "TODAY", ["gaming-today-couch-coop"]), null);
  // A scene that is no longer available (another age, or a v1 scene) is replaced by the first option.
  assert.equal(nextMomentScene("MOVIE", "movie-night-couch", "TODAY", available), available[0]);
});

test("scenes for an age keep only the scenes whose range contains it", () => {
  const ranges = [
    { id: "a", minAge: 6, maxAge: 90 },
    { id: "b", minAge: 10, maxAge: 19 },
    { id: "c", minAge: 18, maxAge: 90 }
  ];
  assert.deepEqual(scenesForAge(ranges, 8), ["a"]);
  assert.deepEqual(scenesForAge(ranges, 18), ["a", "b", "c"]);
  assert.deepEqual(scenesForAge(ranges, 91), []);
});

test("the proposed frame age is inside the proposal range and has a scene of the moment", () => {
  for (const moment of catalogMoments) {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const yesterday = proposeFrameAge(moment, "YESTERDAY", 36, scenes, random);
      assert.ok(yesterday !== null && yesterday >= 6 && yesterday <= 12, `${moment} ${yesterday}`);
      assert.equal(proposeFrameAge(moment, "TODAY", 36, scenes, random), 36);
      const someday = proposeFrameAge(moment, "SOMEDAY", 36, scenes, random);
      assert.ok(someday !== null && someday >= 46 && someday <= 66, `${moment} ${someday}`);
    }
  }
  // Every Juče gaming scene but the board game starts at 8, so 6 is still possible through the board game.
  assert.equal(proposeFrameAge("GAMING", "YESTERDAY", 36, scenes, () => 0), 6);
});

test("a period without any fitting scene gets no proposal", () => {
  const only = [{ id: "movie-today-open-air", minAge: 30, maxAge: 40 }];
  assert.equal(proposeFrameAge("MOVIE", "YESTERDAY", 36, only), null);
  assert.equal(proposeFrameAge("MOVIE", "SOMEDAY", 85, only), null);
  // Outside the proposal range, but still inside the period: used as a fallback.
  assert.equal(proposeFrameAge("MOVIE", "SOMEDAY", 20, [{ id: "movie-future-film-club", minAge: 70, maxAge: 90 }], () => 0), 70);
});
