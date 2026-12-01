import assert from "node:assert/strict";
import { test } from "node:test";

import { checkStoryFrames, mediaUrl, sortMoments, toMomentDto, toStoryDto, type MomentRow } from "./service.js";

const row: MomentRow = {
  id: "m1",
  period: "YESTERDAY",
  targetAge: 12,
  status: "PHOTO_PENDING",
  photoAssetId: null,
  createdAt: new Date("2026-10-09T10:00:00Z"),
  scene: { id: "neighborhood-bench", territory: "SOCIALIZING", translations: [{ locale: "sr", title: "Klupa u kraju" }] },
  latestJob: { status: "QUEUED", errorCode: null },
  recentJobs: 1
};
const options = { apiUrl: "https://api.example.rs/", locale: "de" as const, dailyLimit: 3 };

test("a queued moment is pending, uses the Serbian title as fallback and counts the limit", () => {
  const dto = toMomentDto(row, options);
  assert.equal(dto.pending, true);
  assert.equal(dto.scene.title, "Klupa u kraju");
  assert.equal(dto.photoUrl, null);
  assert.equal(dto.generationsLeft, 2);
  assert.equal(dto.error, null);
});

test("a finished moment links its photo through the media endpoint", () => {
  const dto = toMomentDto({ ...row, status: "PHOTO_READY", photoAssetId: "a1", latestJob: { status: "SUCCEEDED", errorCode: null } }, options);
  assert.equal(dto.pending, false);
  assert.equal(dto.photoUrl, "https://api.example.rs/media/a1");
});

test("a failed moment without a photo reports a generic error", () => {
  const dto = toMomentDto({ ...row, status: "FAILED", latestJob: { status: "FAILED", errorCode: "TIMEOUT" } }, options);
  assert.equal(dto.error, "GENERATION_FAILED");
});

test("a refusal by the model is reported separately", () => {
  const dto = toMomentDto({ ...row, status: "FAILED", latestJob: { status: "FAILED", errorCode: "BLOCKED" } }, options);
  assert.equal(dto.error, "GENERATION_BLOCKED");
});

test("a failed regenerate keeps the photo and still reports the failure", () => {
  const dto = toMomentDto({ ...row, status: "PHOTO_READY", photoAssetId: "a1", latestJob: { status: "FAILED", errorCode: "TIMEOUT" } }, options);
  assert.equal(dto.photoUrl, "https://api.example.rs/media/a1");
  assert.equal(dto.error, "GENERATION_FAILED");
});

test("moments are ordered yesterday, today, someday", () => {
  const sorted = sortMoments([{ period: "SOMEDAY" }, { period: "YESTERDAY" }, { period: "TODAY" }] as const satisfies { period: "SOMEDAY" | "YESTERDAY" | "TODAY" }[]);
  assert.deepEqual(sorted.map((moment) => moment.period), ["YESTERDAY", "TODAY", "SOMEDAY"]);
  assert.equal(mediaUrl("http://api", "x"), "http://api/media/x");
});

test("a story lists its frames in period order", () => {
  const story = toStoryDto(
    {
      id: "s1",
      moment: "MUSIC",
      createdAt: new Date("2026-12-01T10:00:00Z"),
      moments: [
        { ...row, id: "m3", period: "SOMEDAY" },
        { ...row, id: "m1", period: "YESTERDAY" },
        { ...row, id: "m2", period: "TODAY" }
      ]
    },
    options
  );
  assert.equal(story.moment, "MUSIC");
  assert.equal(story.createdAt, "2026-12-01T10:00:00.000Z");
  assert.deepEqual(story.moments.map((moment) => moment.id), ["m1", "m2", "m3"]);
});

test("story frames are checked against the period, the age and the scene", () => {
  const scenes = new Map([
    ["movie-night-couch", { minAge: 6, maxAge: 90, isActive: true }],
    ["evening-for-two", { minAge: 18, maxAge: 90, isActive: true }],
    ["old-scene", { minAge: 6, maxAge: 90, isActive: false }]
  ]);
  const ok = [
    { period: "YESTERDAY" as const, sceneId: "movie-night-couch", targetAge: 9 },
    { period: "TODAY" as const, sceneId: "evening-for-two", targetAge: 36 },
    { period: "SOMEDAY" as const, sceneId: "evening-for-two", targetAge: 90 }
  ];
  assert.equal(checkStoryFrames(ok, 36, scenes), null);
  assert.deepEqual(checkStoryFrames([{ ...ok[0], targetAge: 13 }], 36, scenes), {
    period: "YESTERDAY",
    error: "AGE_OUT_OF_PERIOD_RANGE"
  });
  assert.deepEqual(checkStoryFrames([{ ...ok[0], sceneId: "evening-for-two" }], 36, scenes), {
    period: "YESTERDAY",
    error: "SCENE_NOT_AVAILABLE"
  });
  assert.deepEqual(checkStoryFrames([ok[1], { ...ok[2], sceneId: "old-scene" }], 36, scenes), {
    period: "SOMEDAY",
    error: "SCENE_NOT_AVAILABLE"
  });
  assert.deepEqual(checkStoryFrames([{ ...ok[1], sceneId: "missing" }], 36, scenes), {
    period: "TODAY",
    error: "SCENE_NOT_AVAILABLE"
  });
  assert.deepEqual(checkStoryFrames([{ ...ok[2], targetAge: 66 }], 81, scenes), {
    period: "SOMEDAY",
    error: "PERIOD_NOT_AVAILABLE"
  });
});
