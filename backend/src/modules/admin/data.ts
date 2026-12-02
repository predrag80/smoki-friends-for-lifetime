import { addDays, adminFunnelSteps, getAge, zonedDayStart, type AdminFunnelStep, type StatsRange } from "@sffl/shared";

import { prisma } from "../../lib/prisma.js";
import { DAILY_METRICS, type DailyRow, type ReportInput, type StatRow } from "./report.js";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Loads the numbers of a report. Daily counters come from DailyStat (they keep deleted accounts); the funnel, languages
 * and ages from the users registered in the range (accounts still there); the queue as it is now. Timestamps are
 * stored in UTC: the range is turned into the instants its first and last day start and end in the time zone.
 */
export async function loadReportInput(range: StatsRange, timeZone: string, now = new Date()): Promise<ReportInput> {
  const start = zonedDayStart(range.from, timeZone).toISOString();
  const end = zonedDayStart(addDays(range.to, 1), timeZone).toISOString();

  const [stats, daily, funnelRows, locales, births, active, wait, queued, inProgress, oldest, failedLast24h] = await Promise.all([
    prisma.$queryRaw<StatRow[]>`
      SELECT "metric", "dimension", SUM("value")::float8 AS "value"
      FROM "DailyStat"
      WHERE "day" BETWEEN ${range.from}::date AND ${range.to}::date
      GROUP BY "metric", "dimension"`,
    prisma.$queryRaw<DailyRow[]>`
      SELECT to_char("day", 'YYYY-MM-DD') AS "day", "metric", SUM("value")::float8 AS "value"
      FROM "DailyStat"
      WHERE "day" BETWEEN ${range.from}::date AND ${range.to}::date AND "metric" = ANY(${DAILY_METRICS})
      GROUP BY "day", "metric"`,
    prisma.$queryRaw<Record<AdminFunnelStep, number>[]>`
      WITH cohort AS (
        SELECT "id", "emailVerifiedAt" FROM "User"
        WHERE "deletedAt" IS NULL
          AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" < (${end}::timestamptz AT TIME ZONE 'UTC')
      )
      SELECT
        COUNT(*)::int AS "REGISTERED",
        COUNT(*) FILTER (WHERE c."emailVerifiedAt" IS NOT NULL)::int AS "VERIFIED",
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM "MediaAsset" a WHERE a."userId" = c."id" AND a."kind" = 'SOURCE_PHOTO'))::int AS "PHOTO",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Story" s WHERE s."userId" = c."id"))::int AS "STORY",
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM "GenerationJob" j WHERE j."userId" = c."id" AND j."type" = 'PHOTO' AND j."status" = 'SUCCEEDED'))::int AS "GENERATED",
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM "Moment" m WHERE m."userId" = c."id" AND m."photoAssetId" IS NOT NULL
          GROUP BY m."storyId" HAVING COUNT(*) >= 3))::int AS "COMPLETE",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Film" f WHERE f."userId" = c."id" AND f."readyAt" IS NOT NULL))::int AS "FILM",
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM "SharedMoment" sm
          WHERE sm."photoAssetId" IS NOT NULL
            AND (sm."ownerId" = c."id" OR EXISTS (
              SELECT 1 FROM "SharedParticipant" p WHERE p."sharedMomentId" = sm."id" AND p."userId" = c."id"))))::int AS "SHARED",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "ShareLink" l WHERE l."userId" = c."id"))::int AS "LINK"
      FROM cohort c`,
    prisma.user.groupBy({
      by: ["locale"],
      where: { deletedAt: null, createdAt: { gte: new Date(start), lt: new Date(end) } },
      _count: { _all: true }
    }),
    prisma.user.groupBy({
      by: ["birthYear", "birthMonth"],
      where: { deletedAt: null, createdAt: { gte: new Date(start), lt: new Date(end) } },
      _count: { _all: true }
    }),
    prisma.$queryRaw<{ users: number }[]>`
      SELECT COUNT(DISTINCT "userId")::int AS "users" FROM "GenerationJob"
      WHERE "type" = 'PHOTO'
        AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND "createdAt" < (${end}::timestamptz AT TIME ZONE 'UTC')`,
    prisma.$queryRaw<{ seconds: number | null }[]>`
      SELECT AVG(EXTRACT(EPOCH FROM ("startedAt" - "createdAt")))::float8 AS "seconds" FROM "GenerationJob"
      WHERE "type" = 'PHOTO'
        AND "startedAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND "startedAt" < (${end}::timestamptz AT TIME ZONE 'UTC')`,
    prisma.generationJob.count({ where: { status: "QUEUED" } }),
    prisma.generationJob.count({ where: { status: "IN_PROGRESS" } }),
    prisma.generationJob.findFirst({ where: { status: "QUEUED", runAfter: { lte: now } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.generationJob.count({ where: { status: "FAILED", finishedAt: { gt: new Date(now.getTime() - 24 * HOUR_MS) } } })
  ]);

  const funnelRow = funnelRows[0];
  const funnel = Object.fromEntries(adminFunnelSteps.map((step) => [step, Number(funnelRow?.[step] ?? 0)])) as Record<AdminFunnelStep, number>;
  const seconds = wait[0]?.seconds;
  return {
    range,
    timeZone,
    now,
    stats: stats.map((row) => ({ metric: row.metric, dimension: row.dimension, value: Number(row.value) })),
    daily: daily.map((row) => ({ day: row.day, metric: row.metric, value: Number(row.value) })),
    funnel,
    cohort: {
      locales: locales.map((row) => ({ key: row.locale, value: row._count._all })),
      ages: births.flatMap((row) => Array.from({ length: row._count._all }, () => getAge({ month: row.birthMonth, year: row.birthYear }, now)))
    },
    activeUsers: Number(active[0]?.users ?? 0),
    queue: {
      queued,
      inProgress,
      oldestQueuedMinutes: oldest ? Math.max(0, Math.round((now.getTime() - oldest.createdAt.getTime()) / 60000)) : null,
      failedLast24h,
      avgWaitSeconds: seconds === null || seconds === undefined ? null : Math.round(Number(seconds))
    }
  };
}
