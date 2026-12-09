import {
  defaultLocale,
  generationsLeft,
  sceneFitsFrame,
  type AppLocale,
  type LifePeriod,
  type MomentDto,
  type SmokiMoment,
  type StoryDto,
  type StoryPerson,
  type StoryFrameRequest,
  type Territory
} from "@sffl/shared";

import { toFilmDto, type FilmRow } from "../films/service.js";
import { checkMomentChoice, type MomentChoiceError } from "../generation/rules.js";

/** Absolute URL of a stored file; served only to its owner by GET /media/:id. */
export function mediaUrl(apiUrl: string, assetId: string): string {
  return `${apiUrl.replace(/\/$/, "")}/media/${assetId}`;
}

export type MomentRow = {
  id: string;
  period: LifePeriod;
  targetAge: number;
  status: MomentDto["status"];
  photoAssetId: string | null;
  createdAt: Date;
  scene: { id: string; territory: Territory; translations: { locale: AppLocale; title: string }[] };
  latestJob: { status: string; errorCode: string | null } | null;
  recentJobs: number;
};

const periodOrder: Record<LifePeriod, number> = { YESTERDAY: 0, TODAY: 1, SOMEDAY: 2 };

export function toMomentDto(row: MomentRow, options: { apiUrl: string; locale: AppLocale; dailyLimit: number }): MomentDto {
  const title =
    row.scene.translations.find((translation) => translation.locale === options.locale)?.title ??
    row.scene.translations.find((translation) => translation.locale === defaultLocale)?.title ??
    row.scene.id;
  const pending = row.latestJob?.status === "QUEUED" || row.latestJob?.status === "IN_PROGRESS";

  return {
    id: row.id,
    period: row.period,
    targetAge: row.targetAge,
    scene: { id: row.scene.id, title, territory: row.scene.territory },
    status: row.status,
    pending,
    photoUrl: row.photoAssetId ? mediaUrl(options.apiUrl, row.photoAssetId) : null,
    error: momentError(row, pending),
    generationsLeft: generationsLeft(row.recentJobs, options.dailyLimit),
    createdAt: row.createdAt.toISOString()
  };
}

/**
 * Error shown on the moment: the latest generation failed (a failed regenerate keeps the previous photo).
 * A refusal by the model gets its own code so the user can pick another scene or age.
 */
function momentError(row: MomentRow, pending: boolean): string | null {
  if (pending) return null;
  const failed = row.latestJob?.status === "FAILED" || row.status === "FAILED";
  if (!failed) return null;
  return row.latestJob?.errorCode === "BLOCKED" ? "GENERATION_BLOCKED" : "GENERATION_FAILED";
}

export function sortMoments<T extends { period: LifePeriod }>(moments: T[]): T[] {
  return [...moments].sort((a, b) => periodOrder[a.period] - periodOrder[b.period]);
}

export type StoryRow = {
  id: string;
  moment: SmokiMoment;
  createdAt: Date;
  group: boolean;
  isAuthor: boolean;
  people: StoryPerson[];
  moments: MomentRow[];
  film: FilmRow | null;
};

type DtoOptions = { apiUrl: string; appUrl: string; locale: AppLocale; dailyLimit: number };

/** A story with its frames ordered Juče, Danas, Jednog dana. */
export function toStoryDto(row: StoryRow, options: DtoOptions): StoryDto {
  return {
    id: row.id,
    moment: row.moment,
    createdAt: row.createdAt.toISOString(),
    group: row.group,
    isAuthor: row.isAuthor,
    people: row.people,
    // Only the author makes frames again; a friend on the film sees no tries.
    moments: sortMoments(row.moments).map((moment) =>
      toMomentDto(moment, row.isAuthor ? options : { ...options, dailyLimit: 0 })
    ),
    film: row.film ? toFilmDto(row.film, { apiUrl: options.apiUrl, appUrl: options.appUrl }) : null
  };
}

export type FrameScene = {
  minAge: number;
  maxAge: number;
  isActive: boolean;
  moment: string | null;
  period: string | null;
};

/**
 * First rule a frame of a new story breaks (age outside the period; scene missing, inactive, not meant for the age,
 * or from another moment or period), or null when every frame can be made.
 */
export function checkStoryFrames(
  moment: SmokiMoment,
  frames: readonly StoryFrameRequest[],
  currentAge: number,
  scenes: ReadonlyMap<string, FrameScene>
): { period: LifePeriod; error: MomentChoiceError } | null {
  for (const frame of frames) {
    const scene = scenes.get(frame.sceneId);
    if (scene && !sceneFitsFrame(scene, moment, frame.period)) return { period: frame.period, error: "SCENE_NOT_AVAILABLE" };
    const error = checkMomentChoice({
      period: frame.period,
      targetAge: frame.targetAge,
      currentAge,
      scene: scenes.get(frame.sceneId) ?? null
    });
    if (error) return { period: frame.period, error };
  }
  return null;
}

/**
 * One byte range from a Range header ("bytes=0-1023", "bytes=500-", "bytes=-200"). Null without a usable single
 * range (the whole file is sent); "invalid" when the range starts beyond the file (416).
 */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | "invalid" {
  const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!match || (match[1] === "" && match[2] === "")) return null;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (suffix === 0) return "invalid";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  // A last byte before the first is not a valid range: ignored, the whole file is sent (RFC 9110).
  if (match[2] !== "" && Number(match[2]) < start) return null;
  if (start >= size) return "invalid";
  const end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  return { start, end };
}
