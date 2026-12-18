import { getPeriodAgeRange, type AgeRange, type LifePeriod } from "./life-periods.js";
import { momentSceneOptions, scenesForAge, type SmokiMoment } from "./moments.js";
import { fitsSharedPhoto } from "./shared-moment.js";

/**
 * "Krug prijatelja" (client document "Odnos i uključivanje prijatelja", 2026-12-09): one accepted invite makes a
 * lasting, mutual friendship; the invite is about connecting accounts, never about one film.
 */

/** Friends plus open invites per account: 50 for now (raised from 20 on 2026-12-18; open client question 2). */
export const MAX_FRIENDS = 50;

/** One row per pair: the smaller user id first. */
export function friendPair(a: string, b: string): { userAId: string; userBId: string } {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

/** Places for new invites: friends and open invites both take one. */
export function friendPlacesLeft(friends: number, openInvites: number, max = MAX_FRIENDS): number {
  return Math.max(0, max - friends - openInvites);
}

/** Friends on one film besides the author: 5 people in all (open client question 8; the same as before). */
export const MAX_FILM_FRIENDS = 4;
/** New films with friends per author in a rolling 24 h (open client question 11; our proposal), apart from solo stories. */
export const DEFAULT_GROUP_STORIES_PER_DAY = 2;

/**
 * Ages everyone on a film with friends can have together in a period: the overlap of each person's range (Juče at
 * most five years before the youngest, Jednog dana at least ten years after the oldest). Danas has no shared age:
 * everyone keeps their own (null).
 */
export function groupAgeRange(period: LifePeriod, ages: readonly number[]): AgeRange | null {
  if (period === "TODAY" || ages.length === 0) return null;
  let min = Number.NEGATIVE_INFINITY;
  let max = Number.POSITIVE_INFINITY;
  for (const age of ages) {
    const range = getPeriodAgeRange(period, age);
    if (!range) return null;
    min = Math.max(min, range.min);
    max = Math.min(max, range.max);
  }
  return min <= max ? { min, max } : null;
}

/** Every person fits the frame: their age on it is possible in the period and allowed by the scene. */
export function groupFrameFits(
  period: LifePeriod,
  ages: readonly number[],
  targetAge: number,
  scene: { minAge: number; maxAge: number }
): boolean {
  return ages.every((age) => fitsSharedPhoto(period, age, targetAge, scene));
}

/** Age the app proposes for a frame with friends: random among the ages in the range that have a scene of the moment. */
export function proposeGroupAge(
  moment: SmokiMoment,
  period: LifePeriod,
  range: AgeRange,
  scenes: readonly { id: string; minAge: number; maxAge: number }[],
  random: () => number = Math.random
): number | null {
  const ages = Array.from({ length: range.max - range.min + 1 }, (_, index) => range.min + index);
  const candidates = ages.filter((age) => momentSceneOptions(moment, period, scenesForAge(scenes, age), () => 0).length > 0);
  return candidates.length ? candidates[Math.floor(random() * candidates.length)]! : null;
}
