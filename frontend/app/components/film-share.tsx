"use client";

import type { FilmDto, ShareLinkResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2, Share2, Smartphone } from "lucide-react";
import { useRef, useState } from "react";

import { apiFetch, errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { fetchFilmFile, shareFilmFile, type ShareOutcome } from "../lib/share";
import { storyQueryKey } from "../lib/story";
import styles from "./film-player.module.css";
import { useMessages } from "./messages-provider";
import screen from "./screen.module.css";

type FilmShareProps = {
  film: FilmDto;
  /** File name without extension, e.g. "smoki-muzika". */
  filename: string;
  /** Only the owner manages the public link. */
  owner: boolean;
};

/**
 * Sharing a film (phase 7): the file through the phone's share sheet (or a download), the 9:16 version for social
 * stories (made on request), and for the owner of a solo film of an adult a public link that can be turned off.
 */
export function FilmShare({ film, filename, owner }: FilmShareProps) {
  const { messages } = useMessages();
  const sh = messages.filmShare;
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: storyQueryKey });
  // Files are loaded as soon as the user points at a button: the share sheet must open right after the tap.
  const files = useRef(new Map<string, Promise<File>>());
  const [outcome, setOutcome] = useState<ShareOutcome | "copied" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = (url: string, name: string) => {
    let file = files.current.get(url);
    if (!file) {
      file = fetchFilmFile(url, name);
      files.current.set(url, file);
      file.catch(() => files.current.delete(url));
    }
    return file;
  };

  const share = useMutation({
    mutationFn: async (input: { url: string; name: string }) => shareFilmFile(await load(input.url, input.name), sh.text),
    onMutate: () => {
      setError(null);
      setOutcome(null);
    },
    onSuccess: setOutcome,
    onError: (failure) => setError(errorCode(failure))
  });
  const vertical = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film.id)}/vertical`, { method: "POST" }),
    onMutate: () => setError(null),
    onSuccess: refresh,
    onError: (failure) => setError(errorCode(failure))
  });
  const createLink = useMutation({
    mutationFn: () => apiFetch<ShareLinkResponse>(`/films/${encodeURIComponent(film.id)}/share-link`, { method: "POST" }),
    onMutate: () => setError(null),
    onSuccess: refresh,
    onError: (failure) => setError(errorCode(failure))
  });
  const removeLink = useMutation({
    mutationFn: () => apiFetch(`/films/${encodeURIComponent(film.id)}/share-link`, { method: "DELETE" }),
    onMutate: () => setError(null),
    onSuccess: refresh,
    onError: (failure) => setError(errorCode(failure))
  });

  if (!film.videoUrl) return null;
  const main = { url: film.videoUrl, name: filename };
  const story = film.verticalUrl ? { url: film.verticalUrl, name: `${filename}-9x16` } : null;

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setOutcome("copied");
    } catch {
      setError("UNKNOWN");
    }
  }

  return (
    <div className={styles.share}>
      <div className={screen.two}>
        <button
          className={screen.secondary}
          type="button"
          disabled={share.isPending}
          onPointerEnter={() => void load(main.url, main.name)}
          onFocus={() => void load(main.url, main.name)}
          onClick={() => share.mutate(main)}
        >
          <Share2 aria-hidden="true" />
          {sh.share}
        </button>
        {story ? (
          <button
            className={screen.secondary}
            type="button"
            disabled={share.isPending}
            onPointerEnter={() => void load(story.url, story.name)}
            onFocus={() => void load(story.url, story.name)}
            onClick={() => share.mutate(story)}
          >
            <Smartphone aria-hidden="true" />
            {sh.shareVertical}
          </button>
        ) : (
          <button
            className={screen.secondary}
            type="button"
            disabled={film.verticalPending || vertical.isPending}
            onClick={() => vertical.mutate()}
          >
            <Smartphone aria-hidden="true" />
            {film.verticalPending || vertical.isPending ? sh.makingVertical : sh.makeVertical}
          </button>
        )}
      </div>

      {owner && film.canShareLink ? (
        film.shareUrl ? (
          <div className={styles.link}>
            <label className={screen.mini} htmlFor={`share-${film.id}`}>
              {sh.linkLabel}
            </label>
            <input id={`share-${film.id}`} readOnly value={film.shareUrl} onFocus={(event) => event.currentTarget.select()} />
            <div className={styles.linkActions}>
              <button className={screen.textButton} type="button" onClick={() => void copy(film.shareUrl ?? "")}>
                {sh.copy}
              </button>
              <button className={screen.textButton} type="button" disabled={removeLink.isPending} onClick={() => removeLink.mutate()}>
                {sh.turnOff}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.link}>
            <button className={screen.textButton} type="button" disabled={createLink.isPending} onClick={() => createLink.mutate()}>
              <Link2 aria-hidden="true" />
              {sh.createLink}
            </button>
            <p className={screen.mini}>{sh.linkNote}</p>
          </div>
        )
      ) : null}
      {owner && !film.canShareLink && film.kind !== "SHARED" ? <p className={screen.mini}>{sh.linkNotAllowed}</p> : null}

      {outcome ? (
        <p className={screen.mini} role="status">
          {sh.outcomes[outcome]}
        </p>
      ) : null}
      {error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, error)}
        </p>
      ) : null}
    </div>
  );
}
