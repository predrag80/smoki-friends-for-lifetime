"use client";

import type { FriendsResponse } from "@sffl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, errorCode } from "./api";

export const friendsQueryKey = ["friends"] as const;

/** The circle of friends with sent and received invites (GET /friends). */
export function useFriends() {
  return useQuery({ queryKey: friendsQueryKey, queryFn: () => apiFetch<FriendsResponse>("/friends") });
}

/** Where "Kreiraj film sa …" leads: choosing who is on the film, with that friend already chosen. */
export function filmWithHref(userId: string): string {
  return `/story/together?with=${encodeURIComponent(userId)}`;
}

/** Runs an action against the API, refreshes the circle and keeps the last error code. */
export function useFriendsAction<T = void, R = unknown>(run: (input: T) => Promise<R>, onDone?: (result: R) => void) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      // Before the refresh: the part of the screen that asked may be gone afterwards (e.g. the last invite).
      onDone?.(result);
      return queryClient.invalidateQueries({ queryKey: friendsQueryKey });
    }
  });
  return { ...mutation, error: mutation.error ? errorCode(mutation.error) : null };
}
