import { dayInZone } from "@sffl/shared";

import { getEnv } from "../config/env.js";
import { prisma } from "./prisma.js";

/**
 * Daily counters for the admin statistics (phase 8). Each is counted when it happens and stays after accounts are
 * deleted; the dimension splits a counter (market, moment, period, error code, job type...). No personal data.
 */
export const statMetrics = [
  "user.registered", // dimension: market
  "user.verified",
  "user.deleted",
  "photo.uploaded",
  "photo.rejected", // dimension: reason
  "story.created", // dimension: Smoki moment
  "story.deleted",
  "story.group_created", // dimension: Smoki moment
  "story.participant_left",
  "photo.regenerated", // dimension: SAME | SCENE | OTHER_AGE
  "photo.generated", // dimension: period
  "photo.failed", // dimension: error code
  "photo.qa_failed", // dimension: problem (one photo may have several)
  "photo.second_candidate",
  "photo.duration_ms", // sum of processing time of generated photos; dimension: period
  "limit.reached", // dimension: error code
  "shared.created", // dimension: period
  "invite.sent", // dimension: EMAIL | USERNAME
  "invite.accepted",
  "friend.invited", // dimension: EMAIL | USERNAME | LINK
  "friend.connected",
  "friend.removed",
  "shared_photo.generated",
  "shared_photo.failed", // dimension: error code
  "shared_photo.qa_failed", // dimension: problem
  "shared_photo.second_candidate",
  "film.rendered", // dimension: film kind
  "film.vertical",
  "film.failed", // dimension: film kind
  "master.created",
  "share_link.created",
  "share_link.view",
  "reminder.sent", // dimension: reminder kind
  "reminder.unsubscribed",
  "email.film_ready",
  "cost.micro_usd" // dimension: job type or UPLOAD
] as const;

export type StatMetric = (typeof statMetrics)[number];

/**
 * Adds to a daily counter. Never throws: statistics must not break the flow they count. Call it after the change it
 * counts was saved (not inside a transaction that may still roll back).
 */
export async function recordStat(
  metric: StatMetric,
  options: { dimension?: string | null; by?: number; at?: Date } = {}
): Promise<void> {
  const by = Math.round(options.by ?? 1);
  if (!Number.isFinite(by) || by === 0) return;
  try {
    const day = dayInZone(options.at ?? new Date(), getEnv().STATS_TIME_ZONE);
    const dimension = (options.dimension ?? "").slice(0, 64);
    await prisma.$executeRaw`
      INSERT INTO "DailyStat" ("day", "metric", "dimension", "value")
      VALUES (${day}::date, ${metric}, ${dimension}, ${BigInt(by)})
      ON CONFLICT ("day", "metric", "dimension") DO UPDATE SET "value" = "DailyStat"."value" + EXCLUDED."value"`;
  } catch (error) {
    console.warn(`Statistic ${metric} not recorded: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Error codes that mean a user hit a limit (counted as limit.reached). */
export function isLimitCode(code: string): boolean {
  return /(_LIMIT_REACHED|_CAP_REACHED)$/.test(code);
}

/** Counts a rejected request when it was a limit (the `fail` helpers of the routes call this). */
export function recordRejection(code: string): void {
  if (isLimitCode(code)) void recordStat("limit.reached", { dimension: code });
}
