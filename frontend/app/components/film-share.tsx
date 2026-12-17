"use client";

import type { FilmDto, ShareLinkResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Link2, Share2, Smartphone } from "lucide-react";
import { useRef, useState } from "react";

import { apiFetch, errorCode } from "../lib/api";
import { downloadMedia } from "../lib/download";
import { errorMessage } from "../lib/messages";
import { fetchFilmFile, shareFilmFile, type ShareOutcome } from "../lib/share";
import { storyQueryKey } from "../lib/story";
import styles from "./film-player.module.css";
import { useMessages } from "./messages-provider";
import screen from "./screen.module.css";

type FilmFile = { url: string; name: string };

/**
 * Sharing a film file through the phone's share sheet (or a download). `prepare` loads the file as soon as the user
 * points at a button: the share sheet must open right after the tap.
 */
function useFileShare() {
  const { messages } = useMessages();
  const files = useRef(new Map<string, Promise<File>>());
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const load = ({ url, name }: FilmFile) => {
    let file = files.current.get(url);
    if (!file) {
      file = fetchFilmFile(url, name);
      files.current.set(url, file);
      file.catch(() => files.current.delete(url));
    }
    return file;
  };
  const share = useMutation({
    mutationFn: async (input: FilmFile) => shareFilmFile(await load(input), messages.filmShare.text),
    onMutate: () => setOutcome(null),
    onSuccess: setOutcome
  });
  return { prepare: (input: FilmFile) => void load(input), share, outcome };
}

/** "Preuzmi" and "Podeli" side by side (client design); not available until the film exists. */
export function FilmButtons({ film, filename }: { film: FilmDto | null; filename: string }) {
  const { messages } = useMessages();
  const sh = messages.filmShare;
  const { prepare, share, outcome } = useFileShare();
  const main = film?.videoUrl ? { url: film.videoUrl, name: filename } : null;
  const download = useMutation({
    mutationFn: () => downloadMedia(main?.url ?? "", filename),
    onMutate: () => share.reset()
  });
  const failure = share.error ?? download.error;

  return (
    <div className={styles.share}>
      <div className={screen.two}>
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={!main || download.isPending}
          onClick={() => download.mutate()}
        >
          <Download aria-hidden="true" strokeWidth={1.8} />
          {sh.download}
        </button>
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={!main || share.isPending}
          onPointerEnter={() => (main ? prepare(main) : undefined)}
          onFocus={() => (main ? prepare(main) : undefined)}
          onClick={() => (main ? share.mutate(main, { onSuccess: () => download.reset() }) : undefined)}
        >
          <Share2 aria-hidden="true" strokeWidth={1.8} />
          {sh.share}
        </button>
      </div>
      {outcome ? (
        <p className={screen.mini} role="status">
          {sh.outcomes[outcome]}
        </p>
      ) : null}
      {failure ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, errorCode(failure))}
        </p>
      ) : null}
    </div>
  );
}

type FilmShareProps = {
  film: FilmDto;
  /** File name without extension, e.g. "smoki-muzika". */
  filename: string;
  /** Only the owner manages the public link. */
  owner: boolean;
};

/**
 * Everything a finished film can be shared with (phase 7): the file, the 9:16 version for social stories (made on
 * request), and for the owner of a solo film of an adult a public link that can be turned off.
 */
export function FilmShare({ film, filename, owner }: FilmShareProps) {
  const { messages } = useMessages();
  const sh = messages.filmShare;
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: storyQueryKey });
  const { prepare, share, outcome } = useFileShare();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const story = film.verticalUrl ? { url: film.verticalUrl, name: `${filename}-9x16` } : null;

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("UNKNOWN");
    }
  }

  return (
    <div className={styles.share}>
      <FilmButtons film={film} filename={filename} />
      {story ? (
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={share.isPending}
          onPointerEnter={() => prepare(story)}
          onFocus={() => prepare(story)}
          onClick={() => {
            setError(null);
            setCopied(false);
            share.mutate(story, { onError: (failure) => setError(errorCode(failure)) });
          }}
        >
          <Smartphone aria-hidden="true" strokeWidth={1.8} />
          {sh.shareVertical}
        </button>
      ) : (
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={film.verticalPending || vertical.isPending}
          onClick={() => vertical.mutate()}
        >
          <Smartphone aria-hidden="true" strokeWidth={1.8} />
          {film.verticalPending || vertical.isPending ? sh.makingVertical : sh.makeVertical}
        </button>
      )}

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

      {outcome || copied ? (
        <p className={screen.mini} role="status">
          {copied ? sh.outcomes.copied : sh.outcomes[outcome ?? ""]}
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
