/**
 * Life periods (JUČE / DANAS / JEDNOG DANA) and the ages each period can show.
 * Agreed with the client on 2026-10-07, ranges changed for V2 on 2026-11-30; keep them here so frontend and
 * backend match.
 */
export const lifePeriods = ["YESTERDAY", "TODAY", "SOMEDAY"] as const;
export type LifePeriod = (typeof lifePeriods)[number];

/** Youngest age a YESTERDAY frame can show. */
export const MIN_SCENE_AGE = 6;
/** Oldest age a YESTERDAY frame can show: childhood (V2, agreed 2026-11-30). */
export const YESTERDAY_MAX_AGE = 12;
/** Oldest age a SOMEDAY frame can show (V2, agreed 2026-11-30). */
export const MAX_SCENE_AGE = 90;
/** YESTERDAY must be at least this many years younger than today, so the difference is visible. */
export const YESTERDAY_MIN_YEARS_BACK = 5;
/** SOMEDAY is at least this many years older than today. */
export const SOMEDAY_MIN_YEARS_AHEAD = 10;
/** The age the app proposes for SOMEDAY is at most this many years ahead; the user may go up to MAX_SCENE_AGE. */
export const SOMEDAY_PROPOSAL_MAX_YEARS_AHEAD = 30;

export type AgeRange = { min: number; max: number };

/**
 * Ages a period can show for this user, or null when the period is not possible (e.g. YESTERDAY for someone who is
 * too young to look visibly younger). V2 (agreed 2026-11-30): the app proposes an age and the user may change it
 * within this range: Juče 6–12 (at most today − 5), Danas fixed, Jednog dana today + 10 up to 90.
 */
export function getPeriodAgeRange(period: LifePeriod, currentAge: number): AgeRange | null {
  switch (period) {
    case "YESTERDAY": {
      const max = Math.min(YESTERDAY_MAX_AGE, currentAge - YESTERDAY_MIN_YEARS_BACK);
      return max >= MIN_SCENE_AGE ? { min: MIN_SCENE_AGE, max } : null;
    }
    case "TODAY":
      return { min: currentAge, max: currentAge };
    case "SOMEDAY": {
      const min = currentAge + SOMEDAY_MIN_YEARS_AHEAD;
      return min <= MAX_SCENE_AGE ? { min, max: MAX_SCENE_AGE } : null;
    }
  }
}

/**
 * Ages the app proposes for a new frame: the whole period range, except SOMEDAY, which stays within
 * SOMEDAY_PROPOSAL_MAX_YEARS_AHEAD so the proposal is a believable older self.
 */
export function getProposalAgeRange(period: LifePeriod, currentAge: number): AgeRange | null {
  const range = getPeriodAgeRange(period, currentAge);
  if (!range || period !== "SOMEDAY") return range;
  return { min: range.min, max: Math.min(range.max, currentAge + SOMEDAY_PROPOSAL_MAX_YEARS_AHEAD) };
}

/** Calendar year in which the person is `targetAge`; the same year goes into the prompt and on the screen. */
export function momentYear(targetAge: number, currentAge: number, now: Date = new Date()): number {
  return now.getUTCFullYear() - (currentAge - targetAge);
}

/** Ages that fit both the period and the scene, or null when the scene cannot be used for this period. */
export function getSceneAgeRange(
  period: LifePeriod,
  currentAge: number,
  scene: { minAge: number; maxAge: number }
): AgeRange | null {
  const range = getPeriodAgeRange(period, currentAge);
  if (!range) return null;
  const min = Math.max(range.min, scene.minAge);
  const max = Math.min(range.max, scene.maxAge);
  return min <= max ? { min, max } : null;
}

/** Random whole age in the range (inclusive). `random` returns a number in [0, 1). */
export function pickRandomAge(range: AgeRange, random: () => number = Math.random): number {
  return range.min + Math.floor(random() * (range.max - range.min + 1));
}

export function isAgeInPeriod(period: LifePeriod, currentAge: number, targetAge: number): boolean {
  const range = getPeriodAgeRange(period, currentAge);
  return range !== null && Number.isInteger(targetAge) && targetAge >= range.min && targetAge <= range.max;
}
