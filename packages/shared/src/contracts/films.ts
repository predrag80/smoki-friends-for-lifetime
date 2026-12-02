import { z } from "zod";

import { filmKinds, filmStatuses, MASTER_FILM_MAX_FRAMES, MASTER_FILM_MIN_FRAMES } from "../domain/films.js";

export const filmDtoSchema = z.object({
  id: z.string(),
  kind: z.enum(filmKinds),
  status: z.enum(filmStatuses),
  /** True while the film is being made (also when a READY film is being made again). */
  pending: z.boolean(),
  /** MP4 served by GET /media/:id; null until the first render is done. */
  videoUrl: z.string().nullable(),
  /** The first frame's photo, for the player before it starts. */
  posterUrl: z.string().nullable(),
  durationMs: z.number().nullable(),
  frameCount: z.number(),
  createdAt: z.string(),
  /** 9:16 version for social stories (made on request), and whether it is being made. */
  verticalUrl: z.string().nullable(),
  verticalPending: z.boolean(),
  /** Active public link (owner only), and whether the film may get one (solo film of an adult). */
  shareUrl: z.string().nullable(),
  canShareLink: z.boolean()
});
export type FilmDto = z.infer<typeof filmDtoSchema>;

export const shareLinkResponseSchema = z.object({ url: z.string() });
export type ShareLinkResponse = z.infer<typeof shareLinkResponseSchema>;

/** What the public page /s/<token> shows. */
export const publicFilmSchema = z.object({
  kind: z.enum(filmKinds),
  durationMs: z.number().nullable(),
  videoUrl: z.string()
});
export type PublicFilm = z.infer<typeof publicFilmSchema>;

/** One frame of a master film: a solo frame (moment) or a shared photo the user is on. */
export const masterFilmFrameSchema = z.union([
  z.object({ momentId: z.string().min(1).max(64) }).strict(),
  z.object({ sharedMomentId: z.string().min(1).max(64) }).strict()
]);
export type MasterFilmFrame = z.infer<typeof masterFilmFrameSchema>;

export const createMasterFilmRequestSchema = z.object({
  frames: z
    .array(masterFilmFrameSchema)
    .min(MASTER_FILM_MIN_FRAMES)
    .max(MASTER_FILM_MAX_FRAMES)
    .refine(
      (frames) => new Set(frames.map((frame) => ("momentId" in frame ? `m:${frame.momentId}` : `s:${frame.sharedMomentId}`))).size === frames.length,
      { message: "Each frame may appear only once" }
    )
});
export type CreateMasterFilmRequest = z.infer<typeof createMasterFilmRequestSchema>;

export const filmErrorCodes = [
  "MASTER_FILM_LIMIT_REACHED",
  "FRAME_NOT_AVAILABLE",
  "FILM_NOT_FOUND",
  "FILM_NOT_READY",
  "SHARE_NOT_ALLOWED",
  "SHARE_NOT_FOUND"
] as const;
export type FilmErrorCode = (typeof filmErrorCodes)[number];
