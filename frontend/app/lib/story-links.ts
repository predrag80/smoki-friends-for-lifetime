import type { LifePeriod } from "@sffl/shared";

/** URL slug of a period: /story/frame/yesterday. */
export function periodSlug(period: LifePeriod): string {
  return period.toLowerCase();
}

/** Result screen of one story. */
export function storyHref(storyId: string): string {
  return `/story/result?story=${encodeURIComponent(storyId)}`;
}

/** One frame of one story. */
export function frameHref(storyId: string, period: LifePeriod): string {
  return `/story/frame/${periodSlug(period)}?story=${encodeURIComponent(storyId)}`;
}
