import { ADULT_AGE } from "./age.js";

/**
 * Films (phase 5, agreed 2026-12-01): montages of the generated photos, rendered with ffmpeg in the worker (no AI
 * video). Format and timing follow the client's V2 prototype: 16:9, 1280×720, 24 fps, 4.2 s per frame with a slow
 * zoom and a 0.45 s crossfade, then a closing card (longer with the names for a group film). No music until the
 * client sends a licensed track.
 */
export const filmKinds = ["STORY", "SHARED", "MASTER"] as const;
export type FilmKind = (typeof filmKinds)[number];

export const filmStatuses = ["PENDING", "READY", "FAILED"] as const;
export type FilmStatus = (typeof filmStatuses)[number];

export const FILM_FORMAT = { width: 1280, height: 720, fps: 24 } as const;
/** 9:16 version for Instagram and TikTok stories (phase 7), made on request. */
export const FILM_FORMAT_VERTICAL = { width: 1080, height: 1920, fps: 24 } as const;
export type FilmOrientation = "landscape" | "portrait";

export const FILM_TIMING = {
  frameMs: 4200,
  crossfadeMs: 450,
  closingMs: 1800,
  /** Closing card of a group film, with everyone's name. */
  creditsMs: 3200
} as const;

/** A master film combines 1–9 frames (solo and shared) in the order the user picked them. */
export const MASTER_FILM_MIN_FRAMES = 1;
export const MASTER_FILM_MAX_FRAMES = 9;
export const DEFAULT_MASTER_FILMS_PER_DAY = 5;

export type FilmSegment = { kind: "frame" | "closing"; startMs: number; durationMs: number };

/**
 * Where each frame and the closing card start in the film. Crossfades overlap the start of the next segment, so the
 * film lasts exactly frames × frameMs + the closing card.
 */
export function filmTimeline(frameCount: number, options: { credits?: boolean } = {}): FilmSegment[] {
  const segments: FilmSegment[] = [];
  for (let index = 0; index < frameCount; index += 1) {
    segments.push({ kind: "frame", startMs: index * FILM_TIMING.frameMs, durationMs: FILM_TIMING.frameMs });
  }
  segments.push({
    kind: "closing",
    startMs: frameCount * FILM_TIMING.frameMs,
    durationMs: options.credits ? FILM_TIMING.creditsMs : FILM_TIMING.closingMs
  });
  return segments;
}

export function filmDurationMs(frameCount: number, options: { credits?: boolean } = {}): number {
  const last = filmTimeline(frameCount, options).at(-1);
  return last ? last.startMs + last.durationMs : 0;
}

/**
 * A public link (phase 7, agreed 2026-12-02) shows a film to anyone who has it, so it is only offered for solo films
 * (a story film, or a master film without shared photos: the friends on them did not agree) of adult users.
 */
export function canSharePublicly(film: { kind: FilmKind; hasSharedFrames: boolean; ownerAge: number }): boolean {
  if (film.ownerAge < ADULT_AGE) return false;
  if (film.kind === "SHARED") return false;
  // Frames with other people (a shared photo, a film with friends) are never public.
  return !film.hasSharedFrames;
}

/** How many more master films the user may start in the rolling 24-hour window (deleted ones still count). */
export function masterFilmsLeft(startedInWindow: number, limit = DEFAULT_MASTER_FILMS_PER_DAY): number {
  return Math.max(0, limit - startedInWindow);
}
