"use client";

import {
  getPeriodAgeRange,
  lifePeriods,
  type LifePeriod,
  type MomentDto,
  type StoryDto,
  type StoryResponse,
  type StoryStatusResponse,
  type Territory
} from "@sffl/shared";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useMessages } from "../components/messages-provider";
import { apiFetch, ApiError } from "./api";
import { pollInterval } from "./polling";

export { frameHref, periodSlug, storyHref } from "./story-links";

export type SceneOption = {
  id: string;
  territory: Territory;
  minAge: number;
  maxAge: number;
  title: string;
  description: string;
};

/** True while a frame of this story is being made. */
export function isStoryPending(story: StoryDto): boolean {
  return story.moments.some((moment) => moment.pending);
}

/** True while any solo or shared photo or any film is being made (the story is polled until it finishes). */
export function isGenerating(data: StoryResponse | undefined): boolean {
  if (!data) return false;
  const shared = [data.shared.mine, ...data.shared.joined];
  return (
    data.stories.some((story) => isStoryPending(story) || story.film?.pending) ||
    shared.some((moment) => moment?.pending || moment?.film?.pending) ||
    data.masterFilms.some((film) => film.pending)
  );
}

export const storyQueryKey = ["story"] as const;
export const newsQueryKey = ["news"] as const;

export function fetchStory(): Promise<StoryResponse> {
  return apiFetch<StoryResponse>("/story");
}

export const storyStatusQueryKey = ["story", "status"] as const;

/**
 * GET /story for the signed-in user; sends a signed-out visitor to the login page and back. While something is being
 * made, only the small GET /story/status is polled, and the story is loaded again when its version changes or nothing
 * is pending any more (a full story every few seconds per waiting user would be the heaviest load at launch).
 */
export function useStory() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const story = useQuery({ queryKey: storyQueryKey, queryFn: fetchStory, retry: false });
  const generating = isGenerating(story.data);

  // When the current wait began (a new story or "Napravi ponovo" starts a new one), and the last version seen.
  const pendingSince = useRef<number | null>(null);
  const lastVersion = useRef<string | null>(null);
  useEffect(() => {
    if (generating) return;
    pendingSince.current = null;
    lastVersion.current = null;
  }, [generating]);
  const status = useQuery({
    queryKey: storyStatusQueryKey,
    queryFn: () => apiFetch<StoryStatusResponse>("/story/status"),
    enabled: generating,
    refetchInterval: () => {
      pendingSince.current ??= Date.now();
      return pollInterval(true, Date.now() - pendingSince.current);
    }
  });

  const { data: statusData, dataUpdatedAt } = status;
  useEffect(() => {
    if (!statusData) return;
    const changed = lastVersion.current !== null && lastVersion.current !== statusData.version;
    lastVersion.current = statusData.version;
    if (!changed && statusData.pending > 0) return;
    void queryClient.invalidateQueries({ queryKey: storyQueryKey, exact: true });
  }, [statusData, dataUpdatedAt, queryClient]);

  useEffect(() => {
    if (story.error instanceof ApiError && story.error.status === 401) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [story.error, router, pathname]);

  return story;
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/**
 * Scenes the user can get in each period (GET /scenes), or null for a period that is not possible at this age.
 * `loading` stays true until every possible period has answered.
 */
export function useAvailableScenes(currentAge: number | undefined) {
  const { locale } = useMessages();
  const periods = lifePeriods.filter((period) => currentAge !== undefined && getPeriodAgeRange(period, currentAge));
  const results = useQueries({
    queries: periods.map((period) => ({
      queryKey: ["scenes", period, currentAge, locale],
      queryFn: () => apiFetch<{ scenes: SceneOption[] }>(`/scenes?period=${period}&currentAge=${currentAge}&locale=${locale}`),
      staleTime: 5 * 60 * 1000
    }))
  });

  const scenes = {} as Record<LifePeriod, SceneOption[] | null>;
  for (const period of lifePeriods) {
    const index = periods.indexOf(period);
    scenes[period] = index === -1 ? null : (results[index]?.data?.scenes ?? []);
  }
  return {
    scenes,
    loading: currentAge === undefined || results.some((result) => result.isPending),
    error: results.find((result) => result.error)?.error ?? null
  };
}

/** The story with this id, or the newest story when no id is given. */
export function findStory(data: StoryResponse, storyId: string | null | undefined): StoryDto | null {
  if (!storyId) return data.stories[0] ?? null;
  return data.stories.find((story) => story.id === storyId) ?? null;
}

export function momentFor(story: StoryDto | null | undefined, period: LifePeriod): MomentDto | null {
  return story?.moments.find((moment) => moment.period === period) ?? null;
}


/** Date of a story in the user's timezone, e.g. "1. 12. 2026." */
export function storyDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}.`;
}
