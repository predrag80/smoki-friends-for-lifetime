import assert from "node:assert/strict";
import test from "node:test";

import { isReadyForFilms } from "./data.js";

const now = new Date("2026-12-09T12:00:00Z");
const adult = {
  emailVerifiedAt: now,
  birthMonth: 1,
  birthYear: 1990,
  market: "SRB" as const,
  guardianConsent: null,
  consents: [{ type: "PHOTO_PROCESSING" }, { type: "FRIENDS_AI" }],
  mediaAssets: [{}]
};

test("a friend can be chosen for a film with a ready account, a face photo and the consent for films with friends", () => {
  assert.equal(isReadyForFilms(adult, now), true);
  assert.equal(isReadyForFilms({ ...adult, consents: [{ type: "PHOTO_PROCESSING" }] }, now), false);
  assert.equal(isReadyForFilms({ ...adult, mediaAssets: [] }, now), false);
  assert.equal(isReadyForFilms({ ...adult, emailVerifiedAt: null }, now), false);
});

test("a child below the consent age is not ready until the parent confirmed", () => {
  const child = { ...adult, birthYear: 2013 };
  assert.equal(isReadyForFilms(child, now), false);
  assert.equal(isReadyForFilms({ ...child, guardianConsent: { confirmedAt: now } }, now), true);
});
