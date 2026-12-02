import {
  adminBreakdownKeys,
  adminFunnelSteps,
  ageGroupOf,
  ageGroups,
  listDays,
  rate,
  type AdminBreakdownKey,
  type AdminDay,
  type AdminFunnelStep,
  type AdminReport,
  type AdminTotalKey,
  type StatsCount,
  type StatsRange
} from "@sffl/shared";

import type { StatMetric } from "../../lib/stats.js";

/** Daily counter summed over the range, per dimension. */
export type StatRow = { metric: string; dimension: string; value: number };
/** Daily counter per day (all dimensions together). */
export type DailyRow = { day: string; metric: string; value: number };

export type ReportInput = {
  range: StatsRange;
  timeZone: string;
  now: Date;
  stats: StatRow[];
  daily: DailyRow[];
  funnel: Record<AdminFunnelStep, number>;
  /** Users registered in the range whose account is still there. */
  cohort: { locales: StatsCount[]; ages: number[] };
  activeUsers: number;
  queue: AdminReport["queue"];
};

const totalMetrics: Record<AdminTotalKey, StatMetric> = {
  registered: "user.registered",
  verified: "user.verified",
  deleted: "user.deleted",
  photosUploaded: "photo.uploaded",
  photosRejected: "photo.rejected",
  storiesCreated: "story.created",
  storiesDeleted: "story.deleted",
  photosGenerated: "photo.generated",
  photosFailed: "photo.failed",
  photosRegenerated: "photo.regenerated",
  secondCandidates: "photo.second_candidate",
  sharedCreated: "shared.created",
  invitesSent: "invite.sent",
  invitesAccepted: "invite.accepted",
  sharedPhotosGenerated: "shared_photo.generated",
  sharedPhotosFailed: "shared_photo.failed",
  filmsRendered: "film.rendered",
  filmsFailed: "film.failed",
  verticalFilms: "film.vertical",
  masterFilms: "master.created",
  shareLinks: "share_link.created",
  shareViews: "share_link.view",
  filmEmails: "email.film_ready",
  remindersSent: "reminder.sent",
  unsubscribes: "reminder.unsubscribed",
  limitsReached: "limit.reached",
  costMicroUsd: "cost.micro_usd"
};

const breakdownMetrics: Partial<Record<AdminBreakdownKey, StatMetric>> = {
  markets: "user.registered",
  moments: "story.created",
  periods: "photo.generated",
  regenerations: "photo.regenerated",
  photoFailures: "photo.failed",
  qaProblems: "photo.qa_failed",
  sharedQaProblems: "shared_photo.qa_failed",
  rejections: "photo.rejected",
  limits: "limit.reached",
  filmKinds: "film.rendered",
  reminders: "reminder.sent"
};

const dailyMetrics: Record<Exclude<keyof AdminDay, "day">, StatMetric> = {
  registered: "user.registered",
  stories: "story.created",
  photos: "photo.generated",
  photosFailed: "photo.failed",
  films: "film.rendered",
  costMicroUsd: "cost.micro_usd"
};

/** Metrics the daily table needs (the data layer loads only these per day). */
export const DAILY_METRICS: StatMetric[] = [...new Set(Object.values(dailyMetrics))];

/** Biggest first; ties by name so reports are stable. */
function sorted(counts: Map<string, number>): StatsCount[] {
  return [...counts]
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
}

/** Turns loaded numbers into the report shown on the admin page and in the Excel and PDF files. */
export function buildAdminReport(input: ReportInput): AdminReport {
  const byMetric = new Map<string, Map<string, number>>();
  for (const row of input.stats) {
    const dimensions = byMetric.get(row.metric) ?? new Map<string, number>();
    dimensions.set(row.dimension, (dimensions.get(row.dimension) ?? 0) + row.value);
    byMetric.set(row.metric, dimensions);
  }
  const total = (metric: StatMetric) => [...(byMetric.get(metric)?.values() ?? [])].reduce((sum, value) => sum + value, 0);
  const dimension = (metric: StatMetric, key: string) => byMetric.get(metric)?.get(key) ?? 0;

  const totals = Object.fromEntries(
    Object.entries(totalMetrics).map(([key, metric]) => [key, total(metric)])
  ) as Record<AdminTotalKey, number>;

  const filmsFailed = totals.filmsFailed - dimension("film.failed", "VERTICAL");
  const rates = {
    photoSuccess: rate(totals.photosGenerated, totals.photosGenerated + totals.photosFailed),
    sharedPhotoSuccess: rate(totals.sharedPhotosGenerated, totals.sharedPhotosGenerated + totals.sharedPhotosFailed),
    filmSuccess: rate(totals.filmsRendered, totals.filmsRendered + filmsFailed),
    qaFirstPass: rate(Math.max(0, totals.photosGenerated - totals.secondCandidates), totals.photosGenerated),
    inviteAcceptance: rate(totals.invitesAccepted, totals.invitesSent)
  };

  const photoCost = dimension("cost.micro_usd", "PHOTO");
  const costs = {
    totalMicroUsd: totals.costMicroUsd,
    byType: sorted(byMetric.get("cost.micro_usd") ?? new Map()),
    perPhotoMicroUsd: totals.photosGenerated > 0 ? Math.round(photoCost / totals.photosGenerated) : null,
    activeUsers: input.activeUsers,
    perActiveUserMicroUsd: input.activeUsers > 0 ? Math.round(totals.costMicroUsd / input.activeUsers) : null
  };

  const perDay = new Map<string, Map<string, number>>();
  for (const row of input.daily) {
    const metrics = perDay.get(row.day) ?? new Map<string, number>();
    metrics.set(row.metric, (metrics.get(row.metric) ?? 0) + row.value);
    perDay.set(row.day, metrics);
  }
  const daily = listDays(input.range).map((day) => {
    const metrics = perDay.get(day);
    const value = (metric: StatMetric) => metrics?.get(metric) ?? 0;
    return {
      day,
      ...(Object.fromEntries(Object.entries(dailyMetrics).map(([key, metric]) => [key, value(metric)])) as Omit<AdminDay, "day">)
    };
  });

  const ageCounts = new Map<string, number>(ageGroups.map((group) => [group, 0]));
  for (const age of input.cohort.ages) {
    const group = ageGroupOf(age);
    ageCounts.set(group, (ageCounts.get(group) ?? 0) + 1);
  }
  const breakdowns = Object.fromEntries(
    adminBreakdownKeys.map((key) => {
      if (key === "locales") return [key, [...input.cohort.locales].sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))];
      // Age groups keep their natural order (youngest first), empty groups included.
      if (key === "ageGroups") return [key, ageGroups.map((group) => ({ key: group, value: ageCounts.get(group) ?? 0 }))];
      const metric = breakdownMetrics[key];
      return [key, metric ? sorted(byMetric.get(metric) ?? new Map()) : []];
    })
  ) as Record<AdminBreakdownKey, StatsCount[]>;

  const duration = total("photo.duration_ms");
  return {
    range: input.range,
    timeZone: input.timeZone,
    generatedAt: input.now.toISOString(),
    totals,
    rates,
    costs,
    photoDurationMs: totals.photosGenerated > 0 ? Math.round(duration / totals.photosGenerated) : null,
    daily,
    funnel: adminFunnelSteps.map((step) => ({ step, users: input.funnel[step] ?? 0 })),
    breakdowns,
    queue: input.queue
  };
}
