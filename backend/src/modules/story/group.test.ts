import assert from "node:assert/strict";
import test from "node:test";

import { checkGroupFrames } from "./group.js";

const scenes = new Map([
  ["music-past-hairbrush-concert", { minAge: 6, maxAge: 12, isActive: true, moment: "MUSIC", period: "YESTERDAY" }],
  ["music-today-backstage", { minAge: 16, maxAge: 90, isActive: true, moment: "MUSIC", period: "TODAY" }],
  ["music-future-jam", { minAge: 22, maxAge: 90, isActive: true, moment: "MUSIC", period: "SOMEDAY" }]
]);

test("a film with friends: every frame must fit everyone", () => {
  const frames = [
    { period: "YESTERDAY" as const, sceneId: "music-past-hairbrush-concert", targetAge: 9 },
    { period: "TODAY" as const, sceneId: "music-today-backstage", targetAge: 36 },
    { period: "SOMEDAY" as const, sceneId: "music-future-jam", targetAge: 60 }
  ];
  assert.equal(checkGroupFrames("MUSIC", frames, [36, 41], scenes), null);
});

test("Juče too close to the youngest, Jednog dana too close to the oldest, or a Danas scene not for everyone", () => {
  const yesterday = [{ period: "YESTERDAY" as const, sceneId: "music-past-hairbrush-concert", targetAge: 12 }];
  assert.equal(checkGroupFrames("MUSIC", yesterday, [36, 15], scenes), "GROUP_AGE_NOT_POSSIBLE");
  const someday = [{ period: "SOMEDAY" as const, sceneId: "music-future-jam", targetAge: 50 }];
  assert.equal(checkGroupFrames("MUSIC", someday, [36, 41], scenes), "GROUP_AGE_NOT_POSSIBLE");
  const today = [{ period: "TODAY" as const, sceneId: "music-today-backstage", targetAge: 36 }];
  assert.equal(checkGroupFrames("MUSIC", today, [36, 15], scenes), "GROUP_AGE_NOT_POSSIBLE");
});

test("Danas is the author's own age, and the scene must be of the moment and period", () => {
  const today = [{ period: "TODAY" as const, sceneId: "music-today-backstage", targetAge: 40 }];
  assert.equal(checkGroupFrames("MUSIC", today, [36, 41], scenes), "AGE_OUT_OF_PERIOD_RANGE");
  const wrongPeriod = [{ period: "TODAY" as const, sceneId: "music-future-jam", targetAge: 36 }];
  assert.equal(checkGroupFrames("MUSIC", wrongPeriod, [36, 41], scenes), "SCENE_NOT_AVAILABLE");
  assert.equal(checkGroupFrames("MOVIE", today, [36, 41], scenes), "SCENE_NOT_AVAILABLE");
});
