import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Resvg } from "@resvg/resvg-js";
import { FILM_FORMAT, FILM_TIMING } from "@sffl/shared";
import sharp from "sharp";

import { buildFfmpegArgs, type FilmClip } from "./ffmpeg.js";

const { width: WIDTH, height: HEIGHT } = FILM_FORMAT;

/** Brand assets shipped with the backend (fonts: SIL Open Font License, see assets/fonts/OFL.txt). */
const ASSETS = fileURLToPath(new URL("../../../assets/", import.meta.url));
const FONT_FILES = [join(ASSETS, "fonts/Nunito-ExtraBold.ttf"), join(ASSETS, "fonts/Nunito-Black.ttf")];
const LOGO = join(ASSETS, "film/smoki-logo.png");

const COLORS = { red: "#d91120", deepRed: "#8f0814", yellow: "#ffcd4d", white: "#ffffff" };

export type RenderFrame = { image: Buffer; kicker: string; caption: string };
export type RenderClosing = { claim: string; tagline: string; credits?: string };

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** SVG to PNG with the bundled Nunito font only, so the films look the same on every machine. */
function svgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Nunito" },
    fitTo: { mode: "original" }
  });
  return resvg.render().asPng();
}

/** Long captions are shortened so they never run off the frame. */
function fit(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** 16:9 still: the photo (3:4) in the middle over a blurred, darkened copy of itself. */
export async function frameStill(image: Buffer): Promise<Buffer> {
  const background = await sharp(image)
    .resize(WIDTH, HEIGHT, { fit: "cover" })
    .blur(28)
    .modulate({ brightness: 0.55 })
    .toBuffer();
  const photoHeight = HEIGHT - 40;
  const photo = await sharp(image).resize({ height: photoHeight, width: WIDTH - 80, fit: "inside" }).toBuffer();
  const meta = await sharp(photo).metadata();
  return sharp(background)
    .composite([{ input: photo, left: Math.round((WIDTH - (meta.width ?? 0)) / 2), top: 20 }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

/** Transparent overlay with the period (yellow) and the scene and age (white) at the bottom left. */
export function captionOverlay(kicker: string, caption: string): Buffer {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
    `<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.72"/>` +
    `</linearGradient></defs>` +
    `<rect x="0" y="${HEIGHT - 280}" width="${WIDTH}" height="280" fill="url(#shade)"/>` +
    // Kept above the bottom ~80 px, where video players draw their controls.
    `<text x="64" y="${HEIGHT - 146}" font-family="Nunito" font-weight="900" font-size="30" letter-spacing="4" fill="${COLORS.yellow}">${escapeXml(fit(kicker, 40))}</text>` +
    `<text x="64" y="${HEIGHT - 100}" font-family="Nunito" font-weight="800" font-size="40" fill="${COLORS.white}">${escapeXml(fit(caption, 52))}</text>` +
    `</svg>`;
  return svgToPng(svg);
}

/** Closing card: red background, the Smoki logo, the claim, the campaign line and, for group films, the names. */
export async function closingCard(closing: RenderClosing): Promise<Buffer> {
  const logo = await readFile(LOGO);
  const logoWidth = 360;
  const logoHeight = Math.round((logoWidth * 207) / 480);
  const top = closing.credits ? 150 : 180;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}">` +
    `<defs><radialGradient id="glow" cx="0.5" cy="0.4" r="0.8">` +
    `<stop offset="0" stop-color="${COLORS.red}"/><stop offset="1" stop-color="${COLORS.deepRed}"/></radialGradient></defs>` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow)"/>` +
    `<image x="${(WIDTH - logoWidth) / 2}" y="${top}" width="${logoWidth}" height="${logoHeight}" xlink:href="data:image/png;base64,${logo.toString("base64")}"/>` +
    `<text x="${WIDTH / 2}" y="${top + logoHeight + 90}" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="58" fill="${COLORS.white}">${escapeXml(closing.claim)}</text>` +
    `<text x="${WIDTH / 2}" y="${top + logoHeight + 145}" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="24" letter-spacing="6" fill="${COLORS.yellow}">${escapeXml(closing.tagline)}</text>` +
    (closing.credits
      ? `<text x="${WIDTH / 2}" y="${top + logoHeight + 215}" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="30" fill="${COLORS.white}">${escapeXml(fit(closing.credits, 70))}</text>`
      : "") +
    `</svg>`;
  return svgToPng(svg);
}

function runFfmpeg(ffmpegPath: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (${signal ?? code}): ${stderr.trim()}`));
    });
  });
}

/**
 * Renders a film: one clip per frame (photo with a slow zoom and its caption), then the closing card, joined with
 * crossfades. Works in a temporary folder that is always removed.
 */
export async function renderFilm(input: {
  frames: RenderFrame[];
  closing: RenderClosing;
  ffmpegPath: string;
  musicFile?: string;
  timeoutMs?: number;
}): Promise<{ video: Buffer; durationMs: number }> {
  if (input.frames.length === 0) throw new Error("A film needs at least one frame");
  const dir = await mkdtemp(join(tmpdir(), "sffl-film-"));
  try {
    const clips: FilmClip[] = [];
    for (const [index, frame] of input.frames.entries()) {
      const still = join(dir, `frame-${index}.jpg`);
      const overlay = join(dir, `caption-${index}.png`);
      await writeFile(still, await frameStill(frame.image));
      await writeFile(overlay, captionOverlay(frame.kicker, frame.caption));
      clips.push({ still, overlay, durationMs: FILM_TIMING.frameMs, zoom: true });
    }
    const closing = join(dir, "closing.png");
    await writeFile(closing, await closingCard(input.closing));
    clips.push({
      still: closing,
      durationMs: input.closing.credits ? FILM_TIMING.creditsMs : FILM_TIMING.closingMs,
      zoom: false
    });

    const output = join(dir, "film.mp4");
    await runFfmpeg(input.ffmpegPath, buildFfmpegArgs({ clips, output, music: input.musicFile }), input.timeoutMs ?? 180_000);
    return {
      video: await readFile(output),
      durationMs: clips.reduce((sum, clip) => sum + clip.durationMs, 0)
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
