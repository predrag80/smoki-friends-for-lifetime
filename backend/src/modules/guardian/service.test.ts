import assert from "node:assert/strict";
import { test } from "node:test";

import { checkGuardianConfirmation } from "./service.js";

const now = new Date("2026-12-07T10:00:00Z");
const ok = { declaredBirthYear: 1985, guardianAccountAge: null, confirmedChildren: 0, now };

test("an adult with a new address may confirm", () => {
  assert.equal(checkGuardianConfirmation(ok), "OK");
  assert.equal(checkGuardianConfirmation({ ...ok, guardianAccountAge: 41, confirmedChildren: 4 }), "OK");
});

test("the declared birth year must make an adult, counting the birthday as not yet passed", () => {
  assert.equal(checkGuardianConfirmation({ ...ok, declaredBirthYear: 2007 }), "OK");
  assert.equal(checkGuardianConfirmation({ ...ok, declaredBirthYear: 2008 }), "GUARDIAN_NOT_ADULT");
  assert.equal(checkGuardianConfirmation({ ...ok, declaredBirthYear: 2013 }), "GUARDIAN_NOT_ADULT");
});

test("an address that belongs to a minor's account cannot confirm", () => {
  assert.equal(checkGuardianConfirmation({ ...ok, guardianAccountAge: 14 }), "GUARDIAN_EMAIL_NOT_ALLOWED");
});

test("one address confirms at most five children", () => {
  assert.equal(checkGuardianConfirmation({ ...ok, confirmedChildren: 5 }), "GUARDIAN_LIMIT_REACHED");
});
