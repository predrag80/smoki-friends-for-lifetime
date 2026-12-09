import { z } from "zod";

import { lifePeriods } from "../domain/life-periods.js";
import { smokiMoments } from "../domain/moments.js";
import { territories } from "../domain/scenes.js";
import { filmDtoSchema } from "./films.js";
import { sharedSectionSchema } from "./shared.js";

/** Reasons a photo can be rejected (technical check or AI face check). */
export const photoRejectionCodes = [
  "PHOTO_MISSING",
  "PHOTO_TOO_LARGE",
  "PHOTO_UNSUPPORTED_FORMAT",
  "PHOTO_TOO_SMALL",
  "PHOTO_DIMENSIONS_TOO_LARGE",
  "PHOTO_UNREADABLE",
  "NO_FACE",
  "MULTIPLE_FACES",
  "FACE_NOT_CLEAR",
  "FACE_OBSTRUCTED",
  "NOT_A_PHOTO"
] as const;
export type PhotoRejectionCode = (typeof photoRejectionCodes)[number];

export const storyErrorCodes = [
  ...photoRejectionCodes,
  "NOT_READY",
  "NO_SOURCE_PHOTO",
  "SCENE_NOT_AVAILABLE",
  "AGE_OUT_OF_PERIOD_RANGE",
  "PERIOD_NOT_AVAILABLE",
  "GENERATION_IN_PROGRESS",
  "DAILY_LIMIT_REACHED",
  "STORY_LIMIT_REACHED",
  "FACE_CHECK_UNAVAILABLE",
  "AI_NOT_ALLOWED",
  "FACE_CHECK_REFUSED",
  "RATE_LIMITED",
  "AI_DAILY_CAP_REACHED",
  /** PHOTO_UPLOADS_PER_DAY face photos in 24 h (fewer before the email is verified). */
  "UPLOAD_LIMIT_REACHED"
] as const;
export type StoryErrorCode = (typeof storyErrorCodes)[number];

export const momentStatuses = ["PHOTO_PENDING", "PHOTO_READY", "VIDEO_PENDING", "VIDEO_READY", "FAILED"] as const;

const targetAgeSchema = z.number().int().min(0).max(120);

/** One frame of a new story: the age is proposed by the app and may be changed by the user (V2, 2026-11-30). */
export const storyFrameRequestSchema = z.object({
  period: z.enum(lifePeriods),
  sceneId: z.string().min(1).max(64),
  targetAge: targetAgeSchema
});
export type StoryFrameRequest = z.infer<typeof storyFrameRequestSchema>;

/** POST /stories: the whole story in one request, one frame per period (periods without a scene are left out). */
export const createStoryRequestSchema = z.object({
  moment: z.enum(smokiMoments),
  frames: z
    .array(storyFrameRequestSchema)
    .min(1)
    .max(lifePeriods.length)
    .refine((frames) => new Set(frames.map((frame) => frame.period)).size === frames.length, {
      message: "Each period may appear only once"
    })
});
export type CreateStoryRequest = z.infer<typeof createStoryRequestSchema>;

export const createStoryResponseSchema = z.object({ id: z.string() });
export type CreateStoryResponse = z.infer<typeof createStoryResponseSchema>;

/**
 * New photo for one frame ("Napravi ponovo", "Zameni kadar", another age). Without `targetAge` the age is kept;
 * another scene keeps it too when it fits, otherwise a new age is picked.
 */
export const regenerateMomentRequestSchema = z.object({
  sceneId: z.string().min(1).max(64).optional(),
  targetAge: targetAgeSchema.optional()
});
export type RegenerateMomentRequest = z.infer<typeof regenerateMomentRequestSchema>;

export const momentDtoSchema = z.object({
  id: z.string(),
  period: z.enum(lifePeriods),
  targetAge: z.number(),
  scene: z.object({ id: z.string(), title: z.string(), territory: z.enum(territories) }),
  status: z.enum(momentStatuses),
  /** True while a photo job is queued or running. */
  pending: z.boolean(),
  photoUrl: z.string().nullable(),
  /** Error code of the last failed job, if the moment has no photo yet. */
  error: z.string().nullable(),
  generationsLeft: z.number(),
  createdAt: z.string()
});
export type MomentDto = z.infer<typeof momentDtoSchema>;

/** One story: the Smoki moment the user picked and its frames (Juče, Danas, Jednog dana). */
export const storyDtoSchema = z.object({
  id: z.string(),
  moment: z.enum(smokiMoments),
  createdAt: z.string(),
  /** Ordered Juče, Danas, Jednog dana; a period without a scene has no frame. */
  moments: z.array(momentDtoSchema),
  /** The story's film; made automatically once its frames are done. */
  film: filmDtoSchema.nullable()
});
export type StoryDto = z.infer<typeof storyDtoSchema>;

export const storyResponseSchema = z.object({
  canCreate: z.boolean(),
  /** False when AI is limited to test accounts (AI_ALLOWED_EMAILS) and this account is not one of them. */
  aiAllowed: z.boolean(),
  currentAge: z.number(),
  sourcePhoto: z.object({ id: z.string(), url: z.string() }).nullable(),
  /** Newest first. */
  stories: z.array(storyDtoSchema),
  /** New stories the user may still start in the rolling 24-hour window. */
  storiesLeft: z.number(),
  /** Master films from the Galerija, newest first. */
  masterFilms: z.array(filmDtoSchema),
  masterFilmsLeft: z.number(),
  limits: z.object({ generationsPerPeriodPerDay: z.number(), storiesPerDay: z.number(), masterFilmsPerDay: z.number() }),
  shared: sharedSectionSchema
});
export type StoryResponse = z.infer<typeof storyResponseSchema>;

/**
 * GET /story/status: polled while something is being made, instead of the whole story. `version` changes whenever a
 * job of the user (or of a shared photo or group film they are on) starts, finishes or goes away.
 */
export const storyStatusResponseSchema = z.object({ pending: z.number(), version: z.string() });
export type StoryStatusResponse = z.infer<typeof storyStatusResponseSchema>;

export const photoUploadResponseSchema = z.object({ id: z.string(), url: z.string() });
export type PhotoUploadResponse = z.infer<typeof photoUploadResponseSchema>;
