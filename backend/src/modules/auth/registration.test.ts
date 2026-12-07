import assert from "node:assert/strict";
import { test } from "node:test";

import { verificationLink } from "./accounts.js";
import { evaluateRegistration, googleSignInFor, signupPayloadSchema, unverifiedCutoff } from "./registration.js";

const now = new Date("2026-10-08T10:00:00Z");
const base = { email: "dete@example.com", username: "dete_13", market: "SRB" as const, marketingOptIn: true };

test("rejects an invalid username", () => {
  assert.deepEqual(evaluateRegistration({ ...base, username: "a b", birthMonth: 1, birthYear: 1990 }, now), {
    ok: false,
    error: "USERNAME_INVALID"
  });
});

test("rejects users younger than 12", () => {
  assert.deepEqual(evaluateRegistration({ ...base, birthMonth: 10, birthYear: 2014 }, now), {
    ok: false,
    error: "UNDER_MIN_AGE"
  });
});

test("rejects impossible birth dates", () => {
  assert.deepEqual(evaluateRegistration({ ...base, birthMonth: 12, birthYear: 2026 }, now), {
    ok: false,
    error: "INVALID_BIRTH_DATE"
  });
});

test("minors below the market's consent age need a guardian email", () => {
  assert.deepEqual(evaluateRegistration({ ...base, birthMonth: 1, birthYear: 2013 }, now), {
    ok: false,
    error: "GUARDIAN_EMAIL_REQUIRED"
  });
});

test("guardian email must differ from the user's email", () => {
  assert.deepEqual(
    evaluateRegistration({ ...base, birthMonth: 1, birthYear: 2013, guardianEmail: base.email }, now),
    { ok: false, error: "GUARDIAN_EMAIL_SAME_AS_USER" }
  );
});

test("a 13-year-old with a guardian email is accepted without marketing", () => {
  assert.deepEqual(
    evaluateRegistration({ ...base, birthMonth: 1, birthYear: 2013, guardianEmail: "roditelj@example.com" }, now),
    { ok: true, age: 13, guardianEmail: "roditelj@example.com", marketing: false, photoConsent: false }
  );
});

test("the same age can need a guardian in one market and not in another", () => {
  const fourteen = { ...base, birthMonth: 1, birthYear: 2012 };
  assert.equal(evaluateRegistration({ ...fourteen, market: "AUT" }, now).ok, true);
  assert.deepEqual(evaluateRegistration({ ...fourteen, market: "HRV" }, now), {
    ok: false,
    error: "GUARDIAN_EMAIL_REQUIRED"
  });
});

test("the photo consent at registration counts only when no guardian has to consent first", () => {
  const thirteen = { ...base, birthMonth: 1, birthYear: 2013, guardianEmail: "roditelj@example.com", photoConsent: true };
  const sixteen = { ...base, birthMonth: 1, birthYear: 2010, photoConsent: true };
  assert.equal(evaluateRegistration(thirteen, now).ok && evaluateRegistration(thirteen, now).photoConsent, false);
  const decision = evaluateRegistration(sixteen, now);
  assert.equal(decision.ok && decision.photoConsent, true);
});

test("adults keep their marketing choice and never get a guardian", () => {
  assert.deepEqual(
    evaluateRegistration({ ...base, birthMonth: 5, birthYear: 1990, guardianEmail: "x@example.com" }, now),
    { ok: true, age: 36, guardianEmail: null, marketing: true, photoConsent: false }
  );
});

test("Google sign-in links only accounts that verified the address, and replaces unverified ones", () => {
  assert.equal(googleSignInFor(null), "NEW");
  assert.equal(googleSignInFor({ emailVerifiedAt: now }), "LINK");
  // Possibly registered by someone without the mailbox: their session must not stay on the account.
  assert.equal(googleSignInFor({ emailVerifiedAt: null }), "REPLACE");
});

test("unverified accounts are closed after the configured number of days, never with 0", () => {
  assert.equal(unverifiedCutoff(now, 7)?.toISOString(), "2026-10-01T10:00:00.000Z");
  assert.equal(unverifiedCutoff(now, 0), null);
});

test("a signup token carries a Google account or the new password of a mailbox owner, nothing else", () => {
  const google = { provider: "GOOGLE", providerAccountId: "123", email: "a@example.com" };
  const email = { provider: "EMAIL", passwordHash: "scrypt$x", email: "a@example.com" };
  assert.deepEqual(signupPayloadSchema.parse(google), google);
  assert.deepEqual(signupPayloadSchema.parse(email), email);
  assert.equal(signupPayloadSchema.safeParse({ provider: "EMAIL", email: "a@example.com" }).success, false);
  assert.equal(signupPayloadSchema.safeParse({ provider: "FACEBOOK", email: "a@example.com" }).success, false);
});

test("the verification link leads back to the invite the person came from", () => {
  assert.equal(verificationLink("https://app", "abc"), "https://app/verify-email?token=abc");
  assert.equal(verificationLink("https://app", "abc", "inv-1_X"), "https://app/verify-email?token=abc&invite=inv-1_X");
  assert.equal(verificationLink("https://app", "abc", null), "https://app/verify-email?token=abc");
});
