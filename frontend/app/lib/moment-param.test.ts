import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { catalogMoments, smokiMoments } from "@sffl/shared";

import { momentIcon, momentTile } from "./moment-art";
import { parseMomentParam } from "./moment-param";
import { momentFrameImage, sceneFrameImage } from "./placeholders";
import { seededRandom } from "./random";
import { initial } from "./shared";
import { planHref, togetherHref } from "./story-links";

test("only known moments are read from the URL", () => {
  assert.equal(parseMomentParam("MUSIC"), "MUSIC");
  assert.equal(parseMomentParam("music"), null);
  assert.equal(parseMomentParam(undefined), null);
  assert.equal(parseMomentParam("../etc"), null);
});

test("placeholder paths follow the prototype asset names", () => {
  assert.equal(momentFrameImage("MUSIC", "YESTERDAY"), "/placeholders/frames/music-past.webp");
  assert.equal(sceneFrameImage("cheering-today-stands", "TODAY"), "/placeholders/frames/match-today.webp");
  assert.equal(sceneFrameImage("neighborhood-bench", "SOMEDAY"), "/placeholders/frames/surprise-future.webp");
});

test("every moment has its picture from the design, and its object except the ball", () => {
  const file = (path: string) => new URL(`../../public${path}`, import.meta.url);
  for (const moment of smokiMoments) assert.ok(existsSync(file(momentTile(moment))), momentTile(moment));
  for (const moment of catalogMoments) {
    const icon = momentIcon(moment);
    if (moment === "CHEERING") assert.equal(icon, null);
    else assert.ok(icon && existsSync(file(icon)), moment);
  }
});

test("links between the steps keep the moment and the friends", () => {
  assert.equal(planHref("MUSIC"), "/story/plan?moment=MUSIC");
  assert.equal(planHref("MUSIC", ["a", "b"]), "/story/plan?moment=MUSIC&with=a,b");
  assert.equal(togetherHref("SURPRISE", []), "/story/together?moment=SURPRISE");
  assert.equal(togetherHref("GAMING", ["a"]), "/story/together?moment=GAMING&with=a");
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
