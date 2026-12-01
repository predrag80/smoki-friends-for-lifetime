import type { FilmDto, FilmKind, FilmStatus, MasterFilmFrame } from "@sffl/shared";

import { mediaUrl } from "../story/service.js";

export type FilmRow = {
  id: string;
  kind: FilmKind;
  status: FilmStatus;
  videoAssetId: string | null;
  durationMs: number | null;
  createdAt: Date;
  latestJob: { status: string } | null;
  frameCount: number;
  /** Photo of the first frame, shown before the film plays. */
  posterAssetId: string | null;
};

export function isRunning(job: { status: string } | null | undefined): boolean {
  return job?.status === "QUEUED" || job?.status === "IN_PROGRESS";
}

export function toFilmDto(row: FilmRow, apiUrl: string): FilmDto {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    pending: isRunning(row.latestJob),
    videoUrl: row.videoAssetId ? mediaUrl(apiUrl, row.videoAssetId) : null,
    posterUrl: row.posterAssetId ? mediaUrl(apiUrl, row.posterAssetId) : null,
    durationMs: row.durationMs,
    frameCount: row.frameCount,
    createdAt: row.createdAt.toISOString()
  };
}

/**
 * A master film may only use the user's own frames that have a photo and shared photos the user is on. Returns the
 * frames in order with their kind, or null when one of them is not available.
 */
export function checkMasterFrames(
  frames: readonly MasterFilmFrame[],
  available: { moments: ReadonlySet<string>; sharedMoments: ReadonlySet<string> }
): { momentId: string | null; sharedMomentId: string | null }[] | null {
  const result: { momentId: string | null; sharedMomentId: string | null }[] = [];
  for (const frame of frames) {
    if ("momentId" in frame) {
      if (!available.moments.has(frame.momentId)) return null;
      result.push({ momentId: frame.momentId, sharedMomentId: null });
    } else {
      if (!available.sharedMoments.has(frame.sharedMomentId)) return null;
      result.push({ momentId: null, sharedMomentId: frame.sharedMomentId });
    }
  }
  return result;
}
