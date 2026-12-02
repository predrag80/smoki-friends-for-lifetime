import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import sharp from "sharp";

import { captionOverlay, closingCard, frameStill, renderFilm } from "./render.js";

const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
const hasFfmpeg = spawnSync(ffmpeg, ["-version"]).status === 0;

const portrait = (color: string) =>
  sharp({ create: { width: 300, height: 400, channels: 3, background: color } }).jpeg().toBuffer();

test("a frame is a 16:9 still with the portrait photo in the middle", async () => {
  const still = await frameStill(await portrait("#2266aa"));
  const meta = await sharp(still).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [1280, 720, "jpeg"]);
  // The middle shows the photo, the edges its blurred and darkened copy.
  const { data } = await sharp(still).extract({ left: 630, top: 350, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[2]! > 150, "the photo is in the middle");
});

test("captions and the closing card are full-frame PNGs drawn with the bundled font", async () => {
  const caption = await sharp(captionOverlay("JUČE", "Bioskop od ćebadi · 9 godina")).metadata();
  assert.deepEqual([caption.width, caption.height, caption.hasAlpha], [1280, 720, true]);
  const closing = await sharp(await closingCard({ claim: "I dalje meni savršeno.", tagline: "FRIEND FOR A LIFETIME", credits: "Na fotografiji: @a · @b" })).metadata();
  assert.deepEqual([closing.width, closing.height], [1280, 720]);
});

test("the 9:16 version uses the full width for the photo", async () => {
  const still = await sharp(await frameStill(await portrait("#2266aa"), "portrait")).metadata();
  assert.deepEqual([still.width, still.height], [1080, 1920]);
  const caption = await sharp(captionOverlay("JUČE", "Bioskop od ćebadi · 9 godina", "portrait")).metadata();
  assert.deepEqual([caption.width, caption.height], [1080, 1920]);
  const closing = await sharp(await closingCard({ claim: "I dalje meni savršeno.", tagline: "FRIEND FOR A LIFETIME" }, "portrait")).metadata();
  assert.deepEqual([closing.width, closing.height], [1080, 1920]);
});

test("a film is an MP4 with the planned length", { skip: !hasFfmpeg && "ffmpeg is not installed" }, async () => {
  const film = await renderFilm({
    frames: [
      { image: await portrait("#aa3322"), kicker: "DANAS", caption: "Partija u dvoje · 36 godina" },
      { image: await portrait("#22aa55"), kicker: "JEDNOG DANA", caption: "Holografski turnir · 70 godina" }
    ],
    closing: { claim: "I dalje meni savršeno.", tagline: "FRIEND FOR A LIFETIME" },
    ffmpegPath: ffmpeg
  });
  assert.equal(film.durationMs, 2 * 4200 + 1800);
  assert.equal(film.video.subarray(4, 8).toString("latin1"), "ftyp");
  assert.ok(film.video.length > 10_000);
});
