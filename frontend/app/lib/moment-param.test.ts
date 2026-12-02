import assert from "node:assert/strict";
import { test } from "node:test";

import { parseMomentParam } from "./moment-param";
import { momentFrameImage, momentImage, sceneFrameImage } from "./placeholders";
import { seededRandom } from "./random";
import { initial } from "./shared";

test("only known moments are read from the URL", () => {
  assert.equal(parseMomentParam("MUSIC"), "MUSIC");
  assert.equal(parseMomentParam("music"), null);
  assert.equal(parseMomentParam(undefined), null);
  assert.equal(parseMomentParam("../etc"), null);
});

test("placeholder paths follow the prototype asset names", () => {
  assert.equal(momentImage("CHEERING"), "/placeholders/moments/match.webp");
  assert.equal(momentFrameImage("MUSIC", "YESTERDAY"), "/placeholders/frames/music-past.webp");
  assert.equal(sceneFrameImage("cheering-today-stands", "TODAY"), "/placeholders/frames/match-today.webp");
  assert.equal(sceneFrameImage("neighborhood-bench", "SOMEDAY"), "/placeholders/frames/surprise-future.webp");
});

test("the seeded random source repeats for the same seed and stays in [0, 1)", () => {
  const a = seededRandom(0.42);
  const b = seededRandom(0.42);
  const values = Array.from({ length: 20 }, () => a());
  assert.deepEqual(values, Array.from({ length: 20 }, () => b()));
  assert.ok(values.every((value) => value >= 0 && value < 1));
});

test("avatar initials", () => {
  assert.equal(initial("marko"), "M");
  assert.equal(initial("  ana"), "A");
  assert.equal(initial("@marko"), "M");
  assert.equal(initial("@"), "?");
  assert.equal(initial(null), "?");
  assert.equal(initial(""), "?");
});
