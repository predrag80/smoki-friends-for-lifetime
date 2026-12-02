import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getPeriodAgeRange,
  getProposalAgeRange,
  lifePeriods,
  getSceneAgeRange,
  isAgeInPeriod,
  pickRandomAge,
  MAX_SCENE_AGE,
  MIN_SCENE_AGE
} from "./life-periods.js";
import { MIN_USER_AGE } from "./age.js";
import { catalogMoments, filterScenesByAge, findAnyScene, findScene, legacySceneCatalog, sceneCatalog } from "./scenes.js";

test("period age ranges follow the V2 rules: childhood, today, today + 10 up to 90", () => {
  assert.deepEqual(getPeriodAgeRange("YESTERDAY", 46), { min: MIN_SCENE_AGE, max: 12 });
  assert.deepEqual(getPeriodAgeRange("YESTERDAY", 12), { min: MIN_SCENE_AGE, max: 7 });
  assert.deepEqual(getPeriodAgeRange("TODAY", 36), { min: 36, max: 36 });
  assert.deepEqual(getPeriodAgeRange("SOMEDAY", 36), { min: 46, max: MAX_SCENE_AGE });
  assert.deepEqual(getPeriodAgeRange("SOMEDAY", 80), { min: 90, max: 90 });
  assert.equal(MAX_SCENE_AGE, 90);
});

test("periods that cannot show a visible difference are unavailable", () => {
  assert.equal(getPeriodAgeRange("YESTERDAY", 10), null);
  assert.equal(getPeriodAgeRange("SOMEDAY", 81), null);
});

test("the proposed SOMEDAY age stays within 30 years; other periods propose their whole range", () => {
  assert.deepEqual(getProposalAgeRange("SOMEDAY", 36), { min: 46, max: 66 });
  assert.deepEqual(getProposalAgeRange("SOMEDAY", 70), { min: 80, max: 90 });
  assert.deepEqual(getProposalAgeRange("YESTERDAY", 36), { min: MIN_SCENE_AGE, max: 12 });
  assert.deepEqual(getProposalAgeRange("TODAY", 36), { min: 36, max: 36 });
  assert.equal(getProposalAgeRange("SOMEDAY", 85), null);
});

test("target age must be an integer inside the period range", () => {
  assert.equal(isAgeInPeriod("YESTERDAY", 36, 12), true);
  assert.equal(isAgeInPeriod("YESTERDAY", 36, 13), false);
  assert.equal(isAgeInPeriod("TODAY", 36, 37), false);
  assert.equal(isAgeInPeriod("SOMEDAY", 36, 70.5), false);
});

test("scene and period ranges are intersected, and random ages stay inside", () => {
  assert.deepEqual(getSceneAgeRange("YESTERDAY", 46, { minAge: 10, maxAge: 19 }), { min: 10, max: 12 });
  assert.equal(getSceneAgeRange("YESTERDAY", 46, { minAge: 18, maxAge: 90 }), null);
  assert.equal(getSceneAgeRange("SOMEDAY", 46, { minAge: 10, maxAge: 19 }), null);
  assert.equal(pickRandomAge({ min: 10, max: 19 }, () => 0), 10);
  assert.equal(pickRandomAge({ min: 10, max: 19 }, () => 0.9999), 19);
  assert.equal(pickRandomAge({ min: 36, max: 36 }, () => 0.5), 36);
});

test("catalog v2 has 36 scenes with unique ids, three per moment and period", () => {
  assert.equal(sceneCatalog.length, 36);
  const ids = [...sceneCatalog, ...legacySceneCatalog].map((scene) => scene.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique across v1 and v2");
  for (const moment of catalogMoments) {
    for (const period of lifePeriods) {
      const group = sceneCatalog.filter((scene) => scene.moment === moment && scene.period === period);
      assert.deepEqual(group.map((scene) => scene.sortOrder).sort(), [1, 2, 3], `${moment} ${period}`);
    }
  }
  assert.equal(legacySceneCatalog.length, 15);
});

test("every age a period can show has a scene in every moment", () => {
  const periodAges = { YESTERDAY: [MIN_SCENE_AGE, 12], TODAY: [MIN_USER_AGE, MAX_SCENE_AGE], SOMEDAY: [MIN_USER_AGE + 10, MAX_SCENE_AGE] };
  for (const moment of catalogMoments) {
    for (const period of lifePeriods) {
      const [min, max] = periodAges[period];
      const group = sceneCatalog.filter((scene) => scene.moment === moment && scene.period === period);
      for (let age = min!; age <= max!; age += 1) {
        assert.ok(filterScenesByAge(group, age).length > 0, `no ${moment} scene for ${period} at age ${age}`);
      }
    }
  }
});

test("scene ages stay inside what their period can show", () => {
  for (const scene of sceneCatalog) {
    if (scene.period === "YESTERDAY") assert.ok(scene.minAge >= MIN_SCENE_AGE && scene.maxAge <= 12, scene.id);
    if (scene.period === "TODAY") assert.ok(scene.minAge >= MIN_USER_AGE && scene.maxAge <= MAX_SCENE_AGE, scene.id);
    if (scene.period === "SOMEDAY") assert.ok(scene.minAge >= MIN_USER_AGE + 10 && scene.maxAge <= MAX_SCENE_AGE, scene.id);
  }
});

test("every scene has a brand-free prompt, one gag and a real-size package placement", () => {
  for (const scene of sceneCatalog) {
    for (const text of [scene.prompt, scene.gag, scene.productPlacement]) {
      assert.ok(text.length > 20, scene.id);
      assert.doesNotMatch(text, /Smoki/i, scene.id);
    }
    assert.match(scene.productPlacement, /real size/, scene.id);
    assert.ok(scene.title.length > 3 && scene.description.length > 20, scene.id);
  }
  for (const scene of legacySceneCatalog) assert.doesNotMatch(scene.prompt, /Smoki/, scene.id);
});

test("scenes are found by id, v1 scenes only through findAnyScene", () => {
  assert.equal(findScene("music-today-karaoke")?.moment, "MUSIC");
  assert.equal(findScene("movie-night-couch"), undefined);
  assert.equal(findAnyScene("movie-night-couch")?.title, "Filmsko veče na kauču");
});

test("films follow the prototype timing: 4.2 s per frame, then the closing card", async () => {
  const { filmDurationMs, filmTimeline, masterFilmsLeft, FILM_FORMAT } = await import("./films.js");
  assert.deepEqual(FILM_FORMAT, { width: 1280, height: 720, fps: 24 });
  assert.equal(filmDurationMs(3), 3 * 4200 + 1800);
  assert.equal(filmDurationMs(1, { credits: true }), 4200 + 3200);
  assert.deepEqual(
    filmTimeline(2).map((segment) => [segment.kind, segment.startMs, segment.durationMs]),
    [
      ["frame", 0, 4200],
      ["frame", 4200, 4200],
      ["closing", 8400, 1800]
    ]
  );
  assert.equal(filmDurationMs(9), 9 * 4200 + 1800);
  assert.equal(masterFilmsLeft(2, 5), 3);
  assert.equal(masterFilmsLeft(7, 5), 0);
});

test("public links only for solo films of adults", async () => {
  const { canSharePublicly } = await import("./films.js");
  assert.equal(canSharePublicly({ kind: "STORY", hasSharedFrames: false, ownerAge: 18 }), true);
  assert.equal(canSharePublicly({ kind: "STORY", hasSharedFrames: false, ownerAge: 17 }), false);
  assert.equal(canSharePublicly({ kind: "SHARED", hasSharedFrames: true, ownerAge: 40 }), false);
  assert.equal(canSharePublicly({ kind: "MASTER", hasSharedFrames: false, ownerAge: 40 }), true);
  assert.equal(canSharePublicly({ kind: "MASTER", hasSharedFrames: true, ownerAge: 40 }), false);
});
