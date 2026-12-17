import { momentYear, type MomentDto, type StoryDto, type StoryResponse } from "@sffl/shared";

/**
 * What the home screen can show of a story. READY: the film can be played (also while a newer version is made);
 * MAKING: photos or the first film are being made; PHOTOS: photos, but no film (it failed or does not exist yet);
 * FAILED: not one photo succeeded.
 */
export type StoryState = "READY" | "MAKING" | "PHOTOS" | "FAILED";

export function storyState(story: StoryDto): StoryState {
  if (story.film?.videoUrl) return "READY";
  if (story.film?.pending || story.moments.some((moment) => moment.pending)) return "MAKING";
  return storyPhoto(story) ? "PHOTOS" : "FAILED";
}

/** The photo that stands for a story: Danas, otherwise the first one there is. */
export function storyPhoto(story: StoryDto): string | null {
  const photos = story.moments.filter((moment) => moment.photoUrl);
  return (photos.find((moment) => moment.period === "TODAY") ?? photos[0])?.photoUrl ?? null;
}

/** The story on top of the home screen: the one being made, otherwise the newest. */
export function featuredStory(stories: readonly StoryDto[]): StoryDto | null {
  return stories.find((story) => storyState(story) === "MAKING") ?? stories[0] ?? null;
}

/**
 * Calendar year of a frame, the same one as in the proposal and in the prompt (the Danas frame keeps the age at the
 * time the story was made). Null when it cannot be shown: no Danas frame, or a film made by a friend, whose years
 * would give away how old the friend is.
 */
export function frameYear(story: StoryDto, moment: MomentDto): number | null {
  const madeAt = new Date(story.createdAt);
  if (moment.period === "TODAY") return madeAt.getUTCFullYear();
  const today = story.moments.find((item) => item.period === "TODAY");
  return today && story.isAuthor ? momentYear(moment.targetAge, today.targetAge, madeAt) : null;
}

/** Photos in the Galerija: every finished frame and shared photo. */
export function countPhotos(data: Pick<StoryResponse, "stories" | "shared">): number {
  const frames = data.stories.flatMap((story) => story.moments).filter((moment) => moment.photoUrl).length;
  return frames + [data.shared.mine, ...data.shared.joined].filter((moment) => moment?.photoUrl).length;
}

/** Everyone on a film with friends except the user, "@marko, @ana". */
export function otherPeople(story: StoryDto): string {
  return story.people
    .filter((person) => !person.isMe)
    .map((person) => person.name)
    .join(", ");
}
