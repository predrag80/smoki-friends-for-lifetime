import assert from "node:assert/strict";
import { test } from "node:test";

import { isBetterCandidate, likenessVerdict, qualityVerdict } from "./quality.js";

const good = { likeness: 8, ageMatches: true, handsOk: true, packageCount: 1, packageMatches: true, issues: "" };

test("a photo that meets the checklist passes", () => {
  assert.deepEqual(qualityVerdict(good, { productExpected: true }), { pass: true, problems: [], likeness: 8 });
  assert.equal(qualityVerdict({ ...good, packageCount: 0, packageMatches: null }, { productExpected: false }).pass, true);
});

test("likeness, age, hands, duplicates and the package are each reported", () => {
  const verdict = qualityVerdict(
    { likeness: 4, ageMatches: false, handsOk: false, packageCount: 2, packageMatches: false, issues: "six fingers" },
    { productExpected: true }
  );
  assert.equal(verdict.pass, false);
  assert.deepEqual(verdict.problems, ["LIKENESS", "AGE", "HANDS", "DUPLICATE_PACKAGE", "PACKAGE_DESIGN"]);
  assert.deepEqual(qualityVerdict({ ...good, packageCount: 0 }, { productExpected: true }).problems, ["PACKAGE_MISSING"]);
  // Without a packshot a missing or different package is not a problem, but two packages still are.
  assert.deepEqual(qualityVerdict({ ...good, packageCount: 0, packageMatches: false }, { productExpected: false }).problems, []);
  assert.deepEqual(qualityVerdict({ ...good, packageCount: 2 }, { productExpected: false }).problems, ["DUPLICATE_PACKAGE"]);
});

test("the likeness score alone keeps the Juče rule from before the quality check", () => {
  assert.deepEqual(likenessVerdict(4), { pass: false, problems: ["LIKENESS"], likeness: 4 });
  assert.equal(likenessVerdict(5)?.pass, true);
  assert.equal(likenessVerdict(null), null);
});

test("the better candidate has fewer problems, then a higher likeness", () => {
  const hands = { pass: false, problems: ["HANDS" as const], likeness: 9 };
  const twoProblems = { pass: false, problems: ["HANDS" as const, "AGE" as const], likeness: 9 };
  const clean = { pass: true, problems: [], likeness: 6 };
  assert.equal(isBetterCandidate(clean, hands), true);
  assert.equal(isBetterCandidate(twoProblems, hands), false);
  assert.equal(isBetterCandidate({ ...hands, likeness: 10 }, hands), true);
  assert.equal(isBetterCandidate(null, hands), false);
  assert.equal(isBetterCandidate(hands, null), true);
});
