import type { LifePeriod, SmokiMoment } from "@sffl/shared";

/** URL slug of a period: /story/frame/yesterday. */
export function periodSlug(period: LifePeriod): string {
  return period.toLowerCase();
}

/** A step of a new story; the chosen moment and (for a film with friends) the friends travel in the address. */
function stepHref(path: string, moment: SmokiMoment, friends: readonly string[]): string {
  return `${path}?moment=${moment}${friends.length ? `&with=${friends.map(encodeURIComponent).join(",")}` : ""}`;
}

/** The proposal for all three periods. */
export function planHref(moment: SmokiMoment, friends: readonly string[] = []): string {
  return stepHref("/story/plan", moment, friends);
}

/** Choosing friends for a film, with the moment that is already chosen. */
export function togetherHref(moment: SmokiMoment, friends: readonly string[] = []): string {
  return stepHref("/story/together", moment, friends);
}

/** Where a new story starts: the choice of a moment on "Moja priča" (below the stories once there are some). */
export const NEW_STORY_ID = "novi-momenat";
export const newStoryHref = `/story#${NEW_STORY_ID}`;

/** Result screen of one story. */
export function storyHref(storyId: string): string {
  return `/story/result?story=${encodeURIComponent(storyId)}`;
}

/** One frame of one story. */
export function frameHref(storyId: string, period: LifePeriod): string {
  return `/story/frame/${periodSlug(period)}?story=${encodeURIComponent(storyId)}`;
}
