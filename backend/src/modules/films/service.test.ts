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
  posterAssetId: "p1",
  verticalAssetId: null,
  latestVerticalJob: null,
  shareToken: null,
  canShareLink: true
};
const urls = { apiUrl: "https://api.example.rs/", appUrl: "https://app.example.rs" };

test("a ready film links its video and poster through the media endpoint", () => {
  const dto = toFilmDto(row, urls);
  assert.equal(dto.videoUrl, "https://api.example.rs/media/v1");
  assert.equal(dto.posterUrl, "https://api.example.rs/media/p1");
  assert.equal(dto.pending, false);
  assert.equal(dto.createdAt, "2026-12-01T10:00:00.000Z");
});

test("a film being made again keeps the old video and reports that it is pending", () => {
  const dto = toFilmDto({ ...row, latestJob: { status: "QUEUED" } }, urls);
  assert.equal(dto.pending, true);
  assert.equal(dto.videoUrl, "https://api.example.rs/media/v1");
  assert.equal(toFilmDto({ ...row, videoAssetId: null, posterAssetId: null, status: "PENDING" }, urls).videoUrl, null);
});

test("the 9:16 version and the public link are part of the film", () => {
  const dto = toFilmDto({ ...row, verticalAssetId: "vv", latestVerticalJob: { status: "IN_PROGRESS" }, shareToken: "tok" }, urls);
  assert.equal(dto.verticalUrl, "https://api.example.rs/media/vv");
  assert.equal(dto.verticalPending, true);
  assert.equal(dto.shareUrl, "https://app.example.rs/s/tok");
  assert.equal(dto.canShareLink, true);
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
