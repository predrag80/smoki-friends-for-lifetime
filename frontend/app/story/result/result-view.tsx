"use client";

import { lifePeriods, type StoryDto, type StoryResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Share2, TriangleAlert, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FilmPlayer, FilmStatus, useFilmActions } from "../../components/film-player";
import { FilmPreview, type FilmFrame } from "../../components/film-preview";
import { useMessages } from "../../components/messages-provider";
import screen from "../../components/screen.module.css";
import { apiFetch, errorCode } from "../../lib/api";
import { errorMessage, format } from "../../lib/messages";
import { findStory, isStoryPending, momentFor, storyDate, storyQueryKey } from "../../lib/story";
import { StoryFrames } from "../story-frames";
import { StoryGate } from "../story-gate";
import styles from "../story.module.css";

/**
 * One story: progress while its frames are made, then "Tvoja priča je spremna" with the film preview.
 * Without an id it shows the newest story.
 */
export function ResultView({ storyId }: { storyId: string | null }) {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate requireCreate={false}>{(data) => <Result data={data} storyId={storyId} />}</StoryGate>
    </div>
  );
}

function Result({ data, storyId }: { data: StoryResponse; storyId: string | null }) {
  const { messages } = useMessages();
  const s = messages.story;
  const story = findStory(data, storyId);

  if (!story) {
    return (
      <div className={screen.stack}>
        <p className={screen.note}>{storyId ? s.storyMissing : s.noStory}</p>
        <Link className={screen.primary} href="/story">
          {s.newMoment}
        </Link>
      </div>
    );
  }
  if (isStoryPending(story)) return <Progress story={story} />;

  const frames: FilmFrame[] = lifePeriods.flatMap((period) => {
    const moment = momentFor(story, period);
    return moment?.photoUrl
      ? [
          {
            src: moment.photoUrl,
            period: s.periods[period],
            caption: format(s.frameCaption, { scene: moment.scene.title, age: moment.targetAge })
          }
        ]
      : [];
  });

  return (
    <>
      <span className={screen.eyebrow}>
        {messages.moments[story.moment]} · {storyDate(story.createdAt)}
      </span>
      <h1 className={screen.title}>{s.resultTitle}</h1>
      <p className={styles.claim}>{s.resultClaim}</p>

      <div className={styles.resultColumns}>
        <div>
          <StoryFilm story={story} frames={frames} />
        </div>

        <div>
          <section className={styles.missing}>
            <span className={styles.missingIcon}>
              <UserPlus aria-hidden="true" />
            </span>
            <div>
              <h2>{s.missingTitle}</h2>
              <p>{s.missingText}</p>
            </div>
            <Link className={screen.yellow} href="/people">
              {s.missingCta}
            </Link>
          </section>

          <StoryFrames story={story} />

          <div className={`${screen.stack} ${screen.section}`}>
            <Link className={screen.secondary} href="/films">
              {s.myFilms}
            </Link>
            <Link className={screen.textButton} href="/story">
              {s.newMoment}
            </Link>
            <Link className={screen.textButton} href="/story/photo">
              {s.editPhoto}
            </Link>
            <DeleteStory story={story} />
          </div>
        </div>
      </div>
    </>
  );
}

/** The story's film once it exists; until then (or if it failed) the in-app preview of the frames. */
function StoryFilm({ story, frames }: { story: StoryDto; frames: FilmFrame[] }) {
  const { messages } = useMessages();
  const s = messages.story;
  const f = messages.film;
  const film = story.film;
  const actions = useFilmActions(film, `smoki-${story.moment.toLowerCase()}`);

  return (
    <>
      {film?.videoUrl ? (
        <FilmPlayer film={film} label={format(f.player, { title: messages.moments[story.moment] })} />
      ) : (
        <FilmPreview frames={frames} note={film ? f.previewNote : f.soon} />
      )}
      <FilmStatus film={film} canRetry />
      <div className={screen.two}>
        <button
          className={screen.secondary}
          type="button"
          disabled={!film?.videoUrl || actions.download.isPending}
          onClick={() => actions.download.mutate()}
        >
          <Download aria-hidden="true" />
          {s.downloadFilm}
        </button>
        <button className={screen.secondary} type="button" disabled>
          <Share2 aria-hidden="true" />
          {s.shareStory}
        </button>
      </div>
      <p className={`${screen.mini} ${styles.centerNote}`}>{f.shareSoon}</p>
      {actions.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, actions.error)}
        </p>
      ) : null}
    </>
  );
}

/** Deletes the story with its frames, after a confirmation. */
function DeleteStory({ story }: { story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: () => apiFetch(`/stories/${encodeURIComponent(story.id)}`, { method: "DELETE" }),
    onMutate: () => setError(null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
      router.push("/story");
    },
    onError: (failure) => setError(errorCode(failure))
  });

  if (!confirming) {
    return (
      <button className={screen.textButton} type="button" onClick={() => setConfirming(true)}>
        {s.deleteStory}
      </button>
    );
  }
  return (
    <div className={styles.confirmBox}>
      <p>{s.deleteStoryText}</p>
      {error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, error)}
        </p>
      ) : null}
      <button className={screen.primary} type="button" disabled={remove.isPending} onClick={() => remove.mutate()}>
        {s.deleteStoryConfirm}
      </button>
      <button className={screen.textButton} type="button" onClick={() => setConfirming(false)}>
        {messages.shared.cancel}
      </button>
    </div>
  );
}

function Progress({ story }: { story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;
  return (
    <>
      <span className={screen.eyebrow}>{s.progressEyebrow}</span>
      <h1 className={screen.title}>{s.progressTitle}</h1>
      <p className={screen.description}>{s.progressIntro}</p>
      <ul className={styles.statusList} aria-live="polite">
        {lifePeriods.map((period) => {
          const moment = momentFor(story, period);
          const state = !moment
            ? "empty"
            : moment.pending
              ? "working"
              : moment.photoUrl
                ? "ready"
                : moment.error
                  ? "failed"
                  : "waiting";
          return (
            <li key={period} className={styles.status}>
              {state === "ready" && moment?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                <img src={moment.photoUrl} alt="" />
              ) : (
                <span className={styles.statusIcon} aria-hidden="true">
                  {state === "working" ? <span className={screen.spinner} /> : null}
                  {state === "failed" ? <TriangleAlert /> : null}
                  {state === "ready" ? <Check /> : null}
                </span>
              )}
              <span>
                <strong>{s.periods[period]}</strong>
                {state === "working" ? s.statusWorking : null}
                {state === "ready" ? s.statusReady : null}
                {state === "waiting" ? s.statusWaiting : null}
                {state === "empty" ? s.statusEmpty : null}
                {state === "failed" && moment?.error ? errorMessage(messages, moment.error) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className={screen.mini}>{s.pendingPastHint}</p>
    </>
  );
}
