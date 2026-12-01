import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classifyApiStatus,
  interpretFaceCheck,
  isSafetyStop,
  parseFaceCheckAnswer,
  parseQualityReport,
  qualityQuestion
} from "./gemini.js";

const good = { isPhoto: true, faceCount: 1, clear: true, obstructed: false };

test("face check accepts one clear, uncovered face", () => {
  assert.deepEqual(interpretFaceCheck(good), { ok: true });
});

test("face check explains each rejection", () => {
  assert.deepEqual(interpretFaceCheck({ ...good, isPhoto: false }), { ok: false, reason: "NOT_A_PHOTO" });
  assert.deepEqual(interpretFaceCheck({ ...good, faceCount: 0 }), { ok: false, reason: "NO_FACE" });
  assert.deepEqual(interpretFaceCheck({ ...good, faceCount: 3 }), { ok: false, reason: "MULTIPLE_FACES" });
  assert.deepEqual(interpretFaceCheck({ ...good, obstructed: true }), { ok: false, reason: "FACE_OBSTRUCTED" });
  assert.deepEqual(interpretFaceCheck({ ...good, clear: false }), { ok: false, reason: "FACE_NOT_CLEAR" });
});

test("safety finish reasons are treated as a refusal", () => {
  assert.equal(isSafetyStop("IMAGE_SAFETY"), true);
  assert.equal(isSafetyStop("PROHIBITED_CONTENT"), true);
  assert.equal(isSafetyStop("IMAGE_PROHIBITED_CONTENT"), true);
  assert.equal(isSafetyStop("STOP"), false);
  assert.equal(isSafetyStop("MAX_TOKENS"), false);
});

test("API statuses map to the retry policy", () => {
  assert.deepEqual(classifyApiStatus(429), { code: "RATE_LIMITED", retryable: true, retryAfterMs: 30000 });
  assert.equal(classifyApiStatus(503).retryable, true);
  assert.equal(classifyApiStatus(400).retryable, false);
  assert.equal(classifyApiStatus(403).code, "PROVIDER_REJECTED");
});

test("an empty face check answer is a refusal, not 'not a photo'", () => {
  assert.throws(() => parseFaceCheckAnswer(""), { code: "FACE_CHECK_REFUSED" });
  assert.throws(() => parseFaceCheckAnswer(undefined), { code: "FACE_CHECK_REFUSED" });
  assert.throws(() => parseFaceCheckAnswer("{}"), { code: "FACE_CHECK_INVALID_RESPONSE" });
  assert.deepEqual(parseFaceCheckAnswer('{"isPhoto":true,"faceCount":1,"clear":true,"obstructed":false}'), {
    isPhoto: true, faceCount: 1, clear: true, obstructed: false
  });
});

test("face traits become one prompt sentence and skip empty fields", async () => {
  const { formatFaceTraits } = await import("./gemini.js");
  assert.equal(
    formatFaceTraits({ faceShape: "oval", eyes: "brown, deep-set", ears: " ", distinctiveMarks: "mole on left cheek" }),
    "face shape: oval; eyes: brown, deep-set; distinctive marks: mole on left cheek"
  );
});

test("the quality question covers the checklist and the package rule of the period", () => {
  const future = qualityQuestion({ referenceAge: 36, targetAge: 70, period: "SOMEDAY", product: true });
  assert.match(future, /meant to show this same person at age 70/);
  assert.match(future, /Image 3 is the packshot/);
  assert.match(future, /four fingers and a thumb/);
  assert.match(future, /loose snacks in a bowl or in a hand are not packages/);
  assert.match(future, /modernised future design of the same brand is fine/);
  const past = qualityQuestion({ referenceAge: 9, targetAge: 9, period: "YESTERDAY", product: false });
  assert.match(past, /at the same age/);
  assert.match(past, /packageMatches: null/);
  assert.doesNotMatch(past, /Image 3/);
});

test("the quality answer is parsed and clamped; a broken answer is a retryable error", () => {
  const report = parseQualityReport(
    JSON.stringify({ likeness: 12, ageMatches: true, handsOk: false, packageCount: 2, packageMatches: true, issues: "extra finger" }),
    true
  );
  assert.deepEqual(report, { likeness: 10, ageMatches: true, handsOk: false, packageCount: 2, packageMatches: true, issues: "extra finger" });
  assert.equal(parseQualityReport(JSON.stringify({ ...report, packageMatches: true }), false).packageMatches, null);
  assert.throws(() => parseQualityReport("not json", true), { code: "QUALITY_INVALID_RESPONSE" });
  assert.throws(() => parseQualityReport(JSON.stringify({ likeness: 7 }), true), { code: "QUALITY_INVALID_RESPONSE" });
});
