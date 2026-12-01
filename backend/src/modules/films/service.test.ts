import assert from "node:assert/strict";
import { test } from "node:test";

import { checkMasterFrames, toFilmDto, type FilmRow } from "./service.js";

const row: FilmRow = {
  id: "f1",
  kind: "STORY",
  status: "READY",
  videoAssetId: "v1",
  durationMs: 14400,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  latestJob: { status: "SUCCEEDED" },
  frameCount: 3,
  posterAssetId: "p1"
};

test("a ready film links its video and poster through the media endpoint", () => {
  const dto = toFilmDto(row, "https://api.example.rs/");
  assert.equal(dto.videoUrl, "https://api.example.rs/media/v1");
  assert.equal(dto.posterUrl, "https://api.example.rs/media/p1");
  assert.equal(dto.pending, false);
  assert.equal(dto.createdAt, "2026-12-01T10:00:00.000Z");
});

test("a film being made again keeps the old video and reports that it is pending", () => {
  const dto = toFilmDto({ ...row, latestJob: { status: "QUEUED" } }, "http://api");
  assert.equal(dto.pending, true);
  assert.equal(dto.videoUrl, "http://api/media/v1");
  assert.equal(toFilmDto({ ...row, videoAssetId: null, posterAssetId: null, status: "PENDING" }, "http://api").videoUrl, null);
});

test("master films use only the user's own frames and shared photos they are on, in the chosen order", () => {
  const available = { moments: new Set(["m1", "m2"]), sharedMoments: new Set(["s1"]) };
  assert.deepEqual(checkMasterFrames([{ momentId: "m2" }, { sharedMomentId: "s1" }, { momentId: "m1" }], available), [
    { momentId: "m2", sharedMomentId: null },
    { momentId: null, sharedMomentId: "s1" },
    { momentId: "m1", sharedMomentId: null }
  ]);
  assert.equal(checkMasterFrames([{ momentId: "someone-else" }], available), null);
  assert.equal(checkMasterFrames([{ sharedMomentId: "s2" }], available), null);
});
