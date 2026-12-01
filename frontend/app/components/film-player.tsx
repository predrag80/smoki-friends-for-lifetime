"use client";

import type { FilmDto } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch, errorCode } from "../lib/api";
import { downloadMedia } from "../lib/download";
import { errorMessage } from "../lib/messages";
import { storyQueryKey } from "../lib/story";
import styles from "./film-player.module.css";
import { useMessages } from "./messages-provider";
import screen from "./screen.module.css";

/** The rendered film; nothing until its first version exists. */
export function FilmPlayer({ film, label }: { film: FilmDto; label: string }) {
  if (!film.videoUrl) return null;
  return (
    <figure className={styles.player}>
      <video
        controls
        playsInline
        preload="metadata"
        poster={film.posterUrl ?? undefined}
        src={film.videoUrl}
        aria-label={label}
      />
    </figure>
  );
}

/** Download, retry and delete for a film, with the error of the last action. */
export function useFilmActions(film: FilmDto | null | undefined, filename: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: storyQueryKey });
  const download = useMutation({ mutationFn: () => downloadMedia(film?.videoUrl ?? "", filename) });
  const retry = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film?.id ?? "")}/retry`, { method: "POST" }),
    onSuccess: refresh
  });
  const remove = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film?.id ?? "")}`, { method: "DELETE" }),
    onSuccess: refresh
  });
  const failure = download.error ?? retry.error ?? remove.error;
  return { download, retry, remove, error: failure ? errorCode(failure) : null };
}

/** One line about a film that is not (fully) ready: being made, being made again, or failed with a retry. */
export function FilmStatus({ film, canRetry }: { film: FilmDto | null | undefined; canRetry: boolean }) {
  const { messages } = useMessages();
  const f = messages.film;
  const actions = useFilmActions(film, "smoki-film");
  if (!film) return null;

  if (film.pending) {
    return (
      <p className={styles.status} role="status">
        <span className={screen.spinner} aria-hidden="true" />
        {film.videoUrl ? f.updating : f.pending}
      </p>
    );
  }
  if (film.status === "FAILED" && !film.videoUrl) {
    return (
      <div className={styles.status} role="alert">
        <span>{f.failed}</span>
        {canRetry ? (
          <button className={screen.textButton} type="button" disabled={actions.retry.isPending} onClick={() => actions.retry.mutate()}>
            {f.retry}
          </button>
        ) : null}
        {actions.error ? <span>{errorMessage(messages, actions.error)}</span> : null}
      </div>
    );
  }
  if (film.status === "PENDING" && !film.videoUrl) {
    // e.g. a master film whose only photo is being made again after someone left it
    return <p className={styles.status}>{f.waiting}</p>;
  }
  return null;
}
