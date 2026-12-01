import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getPeriodAgeRange,
  getProposalAgeRange,
  getSceneAgeRange,
  isAgeInPeriod,
  pickRandomAge,
  MAX_SCENE_AGE,
  MIN_SCENE_AGE
} from "./life-periods.js";
import { filterScenesByAge, sceneCatalog, territories } from "./scenes.js";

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

test("catalog has 15 scenes, five per territory, with unique ids", () => {
  assert.equal(sceneCatalog.length, 15);
  assert.equal(new Set(sceneCatalog.map((scene) => scene.id)).size, 15);
  for (const territory of territories) {
    assert.equal(sceneCatalog.filter((scene) => scene.territory === territory).length, 5, territory);
  }
});

test("school crew is not offered at 65 and evening for two is not offered to children", () => {
  const atSixtyFive = filterScenesByAge(sceneCatalog, 65).map((scene) => scene.id);
  const atTen = filterScenesByAge(sceneCatalog, 10).map((scene) => scene.id);

  assert.ok(!atSixtyFive.includes("crew-in-front-of-school"));
  assert.ok(!atTen.includes("evening-for-two"));
  assert.ok(!atTen.includes("match-in-cafe"));
  assert.ok(atTen.includes("crew-in-front-of-school"));
});

test("every age a period can offer has at least one scene in every territory", () => {
  for (let age = MIN_SCENE_AGE; age <= MAX_SCENE_AGE; age += 1) {
    const available = filterScenesByAge(sceneCatalog, age);
    for (const territory of territories) {
      assert.ok(
        available.some((scene) => scene.territory === territory),
        `no ${territory} scene at age ${age}`
      );
    }
  }
});

test("every scene has a brand-free AI prompt and a product placement", () => {
  for (const scene of sceneCatalog) {
    assert.ok(scene.prompt.length > 40, scene.id);
    assert.doesNotMatch(scene.prompt, /Smoki/, scene.id);
    assert.ok(scene.productPlacement.length > 5, scene.id);
  }
});
