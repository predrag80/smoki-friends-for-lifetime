import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canShareMoment,
  checkUsername,
  fitsSharedPhoto,
  MAX_SHARED_FRIENDS,
  isSharedMomentUnlocked,
  normalizeUsername,
  sharedPhotoAge
} from "./shared-moment.js";

test("usernames are normalised and validated", () => {
  assert.equal(normalizeUsername("  @Marko.Petrovic "), "marko.petrovic");
  assert.equal(checkUsername("marko_88"), null);
  assert.equal(checkUsername("ab"), "TOO_SHORT");
  assert.equal(checkUsername("a".repeat(21)), "TOO_LONG");
  assert.equal(checkUsername("marko petrović"), "INVALID_CHARACTERS");
  assert.equal(checkUsername(".marko"), "INVALID_CHARACTERS");
  assert.equal(checkUsername("mar..ko"), "INVALID_CHARACTERS");
  assert.equal(checkUsername("Admin"), "RESERVED");
});

test("the shared moment unlocks with all three periods", () => {
  assert.equal(isSharedMomentUnlocked(2), false);
  assert.equal(isSharedMomentUnlocked(3), true);
});

const adult = { age: 40, email: "mama@example.com", confirmedGuardianEmail: null };
const otherAdult = { age: 25, email: "ana@example.com", confirmedGuardianEmail: null };
const child = { age: 13, email: "dete@example.com", confirmedGuardianEmail: "mama@example.com" };
const otherChild = { age: 16, email: "drug@example.com", confirmedGuardianEmail: null };

test("adults with adults and minors with minors may share", () => {
  assert.equal(canShareMoment(adult, otherAdult), true);
  assert.equal(canShareMoment(child, otherChild), true);
});

test("an adult and a minor only when the adult is the confirmed guardian", () => {
  assert.equal(canShareMoment(adult, child), true);
  assert.equal(canShareMoment(child, { ...adult, email: " Mama@Example.com " }), true);
  assert.equal(canShareMoment(otherAdult, child), false);
  assert.equal(canShareMoment(adult, otherChild), false);
});

test("everyone has the same chosen age, except Danas where everyone keeps their own", () => {
  assert.equal(sharedPhotoAge("TODAY", 46, null), 46);
  assert.equal(sharedPhotoAge("YESTERDAY", 46, 9), 9);
  assert.equal(sharedPhotoAge("SOMEDAY", 30, 70), 70);
  assert.equal(sharedPhotoAge("SOMEDAY", 30, null), null);
  assert.equal(MAX_SHARED_FRIENDS, 4);
});

test("a friend fits only when the chosen age is possible for them and for the scene", () => {
  const anyScene = { minAge: 6, maxAge: 90 };
  // Juče at 9: everyone must be at least 14 today.
  assert.equal(fitsSharedPhoto("YESTERDAY", 14, 9, anyScene), true);
  assert.equal(fitsSharedPhoto("YESTERDAY", 13, 9, anyScene), false);
  // Jednog dana at 70: everyone must be at most 60 today.
  assert.equal(fitsSharedPhoto("SOMEDAY", 60, 70, anyScene), true);
  assert.equal(fitsSharedPhoto("SOMEDAY", 61, 70, anyScene), false);
  // Danas: the person's own age must fit the scene.
  assert.equal(fitsSharedPhoto("TODAY", 16, null, { minAge: 18, maxAge: 90 }), false);
  assert.equal(fitsSharedPhoto("TODAY", 30, null, anyScene), true);
  assert.equal(fitsSharedPhoto("YESTERDAY", 30, 8, { minAge: 10, maxAge: 12 }), false);
  assert.equal(fitsSharedPhoto("YESTERDAY", 30, null, anyScene), false);
});
