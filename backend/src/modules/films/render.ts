import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Resvg } from "@resvg/resvg-js";
import { FILM_FORMAT, FILM_FORMAT_VERTICAL, FILM_TIMING, type FilmOrientation } from "@sffl/shared";
import sharp from "sharp";

import { buildFfmpegArgs, type FilmClip } from "./ffmpeg.js";

/** Brand assets shipped with the backend (fonts: SIL Open Font License, see assets/fonts/OFL.txt). */
const ASSETS = fileURLToPath(new URL("../../../assets/", import.meta.url));
const FONT_FILES = [join(ASSETS, "fonts/Nunito-ExtraBold.ttf"), join(ASSETS, "fonts/Nunito-Black.ttf")];
const LOGO = join(ASSETS, "film/smoki-logo.png");
const LOGO_RATIO = 207 / 480;

const COLORS = { red: "#d91120", deepRed: "#8f0814", yellow: "#ffcd4d", white: "#ffffff" };

export type RenderFrame = { image: Buffer; kicker: string; caption: string };
export type RenderClosing = { claim: string; tagline: string; credits?: string };

/**
 * Layout of the two formats. 16:9: the photo in the middle over a blurred copy, caption at the bottom left. 9:16:
 * the photo across the full width, caption above the bottom area where Instagram and TikTok draw their buttons.
 */
const LAYOUTS = {
  landscape: {
    ...FILM_FORMAT,
    photo: { maxWidth: FILM_FORMAT.width - 80, maxHeight: FILM_FORMAT.height - 40, top: 20 },
    caption: { shadeTop: FILM_FORMAT.height - 280, x: 64, kickerY: FILM_FORMAT.height - 146, captionY: FILM_FORMAT.height - 100, kickerSize: 30, captionSize: 40, maxChars: 52, anchor: "start" },
    closing: { logoWidth: 360, top: 180, creditsTop: 150, claimSize: 58, taglineSize: 24, creditsSize: 30, creditsChars: 70 }
  },
  portrait: {
    ...FILM_FORMAT_VERTICAL,
    photo: { maxWidth: FILM_FORMAT_VERTICAL.width, maxHeight: 1440, top: 200 },
    caption: { shadeTop: 1240, x: FILM_FORMAT_VERTICAL.width / 2, kickerY: 1520, captionY: 1584, kickerSize: 36, captionSize: 46, maxChars: 38, anchor: "middle" },
    closing: { logoWidth: 600, top: 520, creditsTop: 480, claimSize: 72, taglineSize: 30, creditsSize: 38, creditsChars: 40 }
  }
} as const;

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

/** Still for one frame: the photo (3:4) over a blurred, darkened copy of itself. */
export async function frameStill(image: Buffer, orientation: FilmOrientation = "landscape"): Promise<Buffer> {
  const layout = LAYOUTS[orientation];
  const background = await sharp(image)
    .resize(layout.width, layout.height, { fit: "cover" })
    .blur(28)
    .modulate({ brightness: 0.55 })
    .toBuffer();
  const photo = await sharp(image)
    .resize({ width: layout.photo.maxWidth, height: layout.photo.maxHeight, fit: "inside" })
    .toBuffer();
  const meta = await sharp(photo).metadata();
  return sharp(background)
    .composite([{ input: photo, left: Math.round((layout.width - (meta.width ?? 0)) / 2), top: layout.photo.top }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

/** Transparent overlay with the period (yellow) and the scene and age (white). */
export function captionOverlay(kicker: string, caption: string, orientation: FilmOrientation = "landscape"): Buffer {
  const { width, height, caption: c } = LAYOUTS[orientation];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="0.6" stop-color="#000" stop-opacity="0.72"/>` +
    `<stop offset="1" stop-color="#000" stop-opacity="0.72"/></linearGradient></defs>` +
    `<rect x="0" y="${c.shadeTop}" width="${width}" height="${height - c.shadeTop}" fill="url(#shade)"/>` +
    // Kept above the bottom area, where video players and social apps draw their controls.
    `<text x="${c.x}" y="${c.kickerY}" text-anchor="${c.anchor}" font-family="Nunito" font-weight="900" font-size="${c.kickerSize}" letter-spacing="4" fill="${COLORS.yellow}">${escapeXml(fit(kicker, 40))}</text>` +
    `<text x="${c.x}" y="${c.captionY}" text-anchor="${c.anchor}" font-family="Nunito" font-weight="800" font-size="${c.captionSize}" fill="${COLORS.white}">${escapeXml(fit(caption, c.maxChars))}</text>` +
    `</svg>`;
  return svgToPng(svg);
}

/** Closing card: red background, the Smoki logo, the claim, the campaign line and, for group films, the names. */
export async function closingCard(closing: RenderClosing, orientation: FilmOrientation = "landscape"): Promise<Buffer> {
  const { width, height, closing: c } = LAYOUTS[orientation];
  const logo = await readFile(LOGO);
  const logoHeight = Math.round(c.logoWidth * LOGO_RATIO);
  const top = closing.credits ? c.creditsTop : c.top;
  const claimY = top + logoHeight + Math.round(c.claimSize * 1.55);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}">` +
    `<defs><radialGradient id="glow" cx="0.5" cy="0.4" r="0.8">` +
    `<stop offset="0" stop-color="${COLORS.red}"/><stop offset="1" stop-color="${COLORS.deepRed}"/></radialGradient></defs>` +
    `<rect width="${width}" height="${height}" fill="url(#glow)"/>` +
    `<image x="${(width - c.logoWidth) / 2}" y="${top}" width="${c.logoWidth}" height="${logoHeight}" xlink:href="data:image/png;base64,${logo.toString("base64")}"/>` +
    `<text x="${width / 2}" y="${claimY}" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="${c.claimSize}" fill="${COLORS.white}">${escapeXml(closing.claim)}</text>` +
    `<text x="${width / 2}" y="${claimY + Math.round(c.claimSize * 0.95)}" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="${c.taglineSize}" letter-spacing="6" fill="${COLORS.yellow}">${escapeXml(closing.tagline)}</text>` +
    (closing.credits
      ? `<text x="${width / 2}" y="${claimY + Math.round(c.claimSize * 2.2)}" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="${c.creditsSize}" fill="${COLORS.white}">${escapeXml(fit(closing.credits, c.creditsChars))}</text>`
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
  orientation?: FilmOrientation;
}): Promise<{ video: Buffer; durationMs: number }> {
  const orientation = input.orientation ?? "landscape";
  if (input.frames.length === 0) throw new Error("A film needs at least one frame");
  const dir = await mkdtemp(join(tmpdir(), "sffl-film-"));
  try {
    const clips: FilmClip[] = [];
    for (const [index, frame] of input.frames.entries()) {
      const still = join(dir, `frame-${index}.jpg`);
      const overlay = join(dir, `caption-${index}.png`);
      await writeFile(still, await frameStill(frame.image, orientation));
      await writeFile(overlay, captionOverlay(frame.kicker, frame.caption, orientation));
      clips.push({ still, overlay, durationMs: FILM_TIMING.frameMs, zoom: true });
    }
    const closing = join(dir, "closing.png");
    await writeFile(closing, await closingCard(input.closing, orientation));
    clips.push({
      still: closing,
      durationMs: input.closing.credits ? FILM_TIMING.creditsMs : FILM_TIMING.closingMs,
      zoom: false
    });

    const output = join(dir, "film.mp4");
    const format = orientation === "portrait" ? FILM_FORMAT_VERTICAL : FILM_FORMAT;
    await runFfmpeg(input.ffmpegPath, buildFfmpegArgs({ clips, output, music: input.musicFile, format }), input.timeoutMs ?? 300_000);
    return {
      video: await readFile(output),
      durationMs: clips.reduce((sum, clip) => sum + clip.durationMs, 0)
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
