import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import sharp from "sharp";

import { getPackshotFor } from "./product-reference.js";

let dir: string;
let current: string;
let past: string;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "sffl-packshot-"));
  current = join(dir, "current.png");
  past = join(dir, "past.png");
  await sharp({ create: { width: 40, height: 60, channels: 3, background: "#d00000" } }).png().toFile(current);
  await sharp({ create: { width: 40, height: 60, channels: 3, background: "#ffcc00" } }).png().toFile(past);
});

after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const color = async (image: { data: Buffer } | undefined) => (await sharp(image?.data).stats()).channels[1]?.mean;

test("Juče uses the old package when its packshot exists", async () => {
  const packshot = await getPackshotFor("YESTERDAY", { current, past });
  assert.equal(packshot.past, true);
  assert.ok((await color(packshot.image))! > 150, "the yellow test image is the old package");
});

test("Danas and Jednog dana use today's package", async () => {
  for (const period of ["TODAY", "SOMEDAY"] as const) {
    const packshot = await getPackshotFor(period, { current, past });
    assert.equal(packshot.past, false);
    assert.ok((await color(packshot.image))! < 50, period);
  }
});

test("without the old packshot Juče falls back to today's package; no files means no package", async () => {
  assert.equal((await getPackshotFor("YESTERDAY", { current, past: undefined })).past, false);
  const missingPast = await getPackshotFor("YESTERDAY", { current, past: join(dir, "missing.png") });
  assert.equal(missingPast.past, false);
  assert.ok(missingPast.image);
  assert.deepEqual(await getPackshotFor("TODAY", { current: undefined, past: undefined }), { image: undefined, past: false });
});
