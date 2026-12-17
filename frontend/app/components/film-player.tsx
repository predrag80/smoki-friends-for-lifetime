"use client";

import type { FilmDto } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { apiFetch, errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { storyQueryKey } from "../lib/story";
import styles from "./film-player.module.css";
import { useMessages } from "./messages-provider";
import screen from "./screen.module.css";

/** The rendered film behind its picture and "Pusti film"; nothing until its first version exists. */
export function FilmPlayer({ film, label }: { film: FilmDto; label: string }) {
  const { messages } = useMessages();
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (started) video.current?.focus({ preventScroll: true });
  }, [started]);
  if (!film.videoUrl) return null;

  // The video is in the page from the start, so the tap itself may start it (phones refuse a later start with sound).
  function play() {
    setStarted(true);
    void video.current?.play().catch(() => undefined);
  }

  return (
    <figure className={styles.player}>
      <video
        ref={video}
        controls={started}
        playsInline
        preload="metadata"
        poster={film.posterUrl ?? undefined}
        src={film.videoUrl}
        aria-label={label}
      />
      {started ? null : (
        <button type="button" className={styles.cover} aria-label={`${messages.film.playFilm} (${label})`} onClick={play}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
          {film.posterUrl ? <img src={film.posterUrl} alt="" /> : null}
          <span className={`${screen.primary} ${styles.coverButton}`}>
            <Play aria-hidden="true" strokeWidth={1.8} />
            {messages.film.playFilm}
          </span>
        </button>
      )}
    </figure>
  );
}

/** Retry and delete for a film, with the error of the last action. */
export function useFilmActions(film: FilmDto | null | undefined) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: storyQueryKey });
  const retry = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film?.id ?? "")}/retry`, { method: "POST" }),
    onSuccess: refresh
  });
  const remove = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film?.id ?? "")}`, { method: "DELETE" }),
    onSuccess: refresh
  });
  const failure = retry.error ?? remove.error;
  return { retry, remove, error: failure ? errorCode(failure) : null };
}

/** One line about a film that is not (fully) ready: being made, being made again, or failed with a retry. */
export function FilmStatus({ film, canRetry }: { film: FilmDto | null | undefined; canRetry: boolean }) {
  const { messages } = useMessages();
  const f = messages.film;
  const actions = useFilmActions(film);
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
          <button className={styles.retry} type="button" disabled={actions.retry.isPending} onClick={() => actions.retry.mutate()}>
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
