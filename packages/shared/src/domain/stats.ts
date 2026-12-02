/**
 * Admin statistics (phase 8): date ranges in calendar days of one time zone (Europe/Belgrade by default), age groups
 * and rates. Only aggregated numbers, never single users.
 */

export const DEFAULT_STATS_RANGE_DAYS = 30;
export const MAX_STATS_RANGE_DAYS = 366;

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A calendar day as YYYY-MM-DD (no time zone of its own). */
export type StatsDay = string;
export type StatsRange = { from: StatsDay; to: StatsDay };

export function isStatsDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(day: StatsDay, days: number): StatsDay {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Number of days from `from` to `to`, both included. */
export function rangeLength(range: StatsRange): number {
  return Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / DAY_MS) + 1;
}

export function listDays(range: StatsRange): StatsDay[] {
  return Array.from({ length: Math.max(0, rangeLength(range)) }, (_, index) => addDays(range.from, index));
}

/** Today's calendar day in the time zone. */
export function dayInZone(at: Date, timeZone: string): StatsDay {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The last `days` days up to today (default range of the admin page). */
export function defaultStatsRange(today: StatsDay, days = DEFAULT_STATS_RANGE_DAYS): StatsRange {
  return { from: addDays(today, -(days - 1)), to: today };
}

/** Checks a requested range; a missing end is today, a missing start makes the default range. */
export function parseStatsRange(
  input: { from?: string; to?: string },
  today: StatsDay
): { range: StatsRange } | { error: "INVALID_RANGE" | "RANGE_TOO_LONG" } {
  const to = input.to ?? today;
  const from = input.from ?? defaultStatsRange(to).from;
  if (!isStatsDay(from) || !isStatsDay(to) || from > to) return { error: "INVALID_RANGE" };
  if (rangeLength({ from, to }) > MAX_STATS_RANGE_DAYS) return { error: "RANGE_TOO_LONG" };
  return { range: { from, to } };
}

function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const local = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
  return local - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a calendar day starts in the time zone (for queries on timestamps stored in UTC). */
export function zonedDayStart(day: StatsDay, timeZone: string): Date {
  const guess = Date.parse(`${day}T00:00:00Z`);
  const first = guess - zoneOffsetMs(new Date(guess), timeZone);
  // Around a daylight saving change the offset at the result can differ from the offset at the guess.
  const second = guess - zoneOffsetMs(new Date(first), timeZone);
  return new Date(second);
}

/** Age groups for the reports (aggregated, no single ages). */
export const ageGroups = ["12-14", "15-17", "18-24", "25-34", "35-44", "45-54", "55+"] as const;
export type AgeGroup = (typeof ageGroups)[number];

export function ageGroupOf(age: number): AgeGroup {
  if (age < 15) return "12-14";
  if (age < 18) return "15-17";
  if (age < 25) return "18-24";
  if (age < 35) return "25-34";
  if (age < 45) return "35-44";
  if (age < 55) return "45-54";
  return "55+";
}

/** Share of `part` in `whole` (0..1), or null when there is nothing to compare with. */
export function rate(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}
