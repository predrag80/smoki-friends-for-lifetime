import assert from "node:assert/strict";
import { test } from "node:test";

import { deriveProfile, emptyProfile, validateProfile, validateRegistrationPhoto, type ProfileState } from "./profile";

const now = new Date("2026-10-08T10:00:00Z");
const adult: ProfileState = { ...emptyProfile, username: "ana_88", birthMonth: "5", birthYear: "1990", market: "SRB", acceptTerms: true, acceptPrivacy: true };

test("an empty profile reports every missing field", () => {
  assert.deepEqual(validateProfile(emptyProfile, deriveProfile(emptyProfile, now)), {
    username: "usernameRequired",
    birth: "birthRequired",
    market: "marketRequired",
    accept: "acceptRequired"
  });
});

test("a complete adult profile has no errors", () => {
  assert.deepEqual(validateProfile(adult, deriveProfile(adult, now)), {});
});

test("an invalid username is reported on its field", () => {
  const profile = { ...adult, username: "ana marija" };
  assert.equal(validateProfile(profile, deriveProfile(profile, now)).username, "USERNAME_INVALID");
});

test("users younger than 12 are stopped on the birth field", () => {
  const child = { ...adult, birthMonth: "10", birthYear: "2014" };
  assert.equal(validateProfile(child, deriveProfile(child, now)).birth, "UNDER_MIN_AGE");
});

test("a minor needs a valid guardian email that differs from their own", () => {
  const minor = { ...adult, birthMonth: "1", birthYear: "2013" };
  assert.equal(validateProfile(minor, deriveProfile(minor, now)).guardianEmail, "GUARDIAN_EMAIL_REQUIRED");

  const invalid = { ...minor, guardianEmail: "roditelj@" };
  assert.equal(validateProfile(invalid, deriveProfile(invalid, now)).guardianEmail, "guardianEmailInvalid");

  const same = { ...minor, guardianEmail: "Dete@Example.com" };
  assert.equal(
    validateProfile(same, deriveProfile(same, now), "dete@example.com").guardianEmail,
    "GUARDIAN_EMAIL_SAME_AS_USER"
  );
});

test("marketing is only offered to adults", () => {
  assert.equal(deriveProfile(adult, now).marketingAllowed, true);
  assert.equal(deriveProfile({ ...adult, birthYear: "2010" }, now).marketingAllowed, false);
});

test("the photo and its consent are required at registration unless a guardian has to consent first", () => {
  const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
  const adultDerived = deriveProfile(adult, now);
  assert.equal(validateRegistrationPhoto(adultDerived, null, false), "photoRequired");
  assert.equal(validateRegistrationPhoto(adultDerived, photo, false), "photoConsentRequired");
  assert.equal(validateRegistrationPhoto(adultDerived, photo, true), undefined);
  const child = deriveProfile({ ...adult, birthMonth: "1", birthYear: "2013" }, now);
  assert.equal(child.photoAllowed, false);
  assert.equal(validateRegistrationPhoto(child, null, false), undefined);
});
