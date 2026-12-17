"use client";

import {
  frameMoment,
  getPeriodAgeRange,
  momentSceneOptions,
  nextMomentScene,
  scenesForAge,
  type GroupOptionsResponse,
  type LifePeriod,
  type RegenerateMomentRequest,
  type StoryResponse
} from "@sffl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useMessages } from "../../../components/messages-provider";
import screen from "../../../components/screen.module.css";
import { apiFetch, errorCode } from "../../../lib/api";
import { downloadMedia } from "../../../lib/download";
import { errorMessage, format } from "../../../lib/messages";
import { seededRandom, seedFromText } from "../../../lib/random";
import { findStory, momentFor, storyHref, storyQueryKey, useAvailableScenes } from "../../../lib/story";
import { newStoryHref } from "../../../lib/story-links";
import { AgeStepper } from "../../age-stepper";
import { StoryGate } from "../../story-gate";
import styles from "../../story.module.css";

/** One frame of a story full size: download it, make it again, swap its scene or change its age. */
export function FrameView({ period, storyId }: { period: LifePeriod; storyId: string | null }) {
  return (
    <div className={screen.page}>
      <StoryGate requireCreate={false}>{(data) => <Frame data={data} period={period} storyId={storyId} />}</StoryGate>
    </div>
  );
}

function Frame({ data, period, storyId }: { data: StoryResponse; period: LifePeriod; storyId: string | null }) {
  const { messages } = useMessages();
  const s = messages.story;
  const queryClient = useQueryClient();
  const story = findStory(data, storyId);
  const moment = momentFor(story, period);
  const available = useAvailableScenes(data.currentAge);
  const [age, setAge] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A film with friends: its author picks ages and scenes that fit everyone on it.
  const friendIds = story?.isAuthor ? story.people.flatMap((person) => (person.userId ? [person.userId] : [])) : [];
  const group = useQuery({
    queryKey: ["group-options", friendIds.join(",")],
    queryFn: () => apiFetch<GroupOptionsResponse>(`/stories/group-options?friends=${encodeURIComponent(friendIds.join(","))}`),
    enabled: Boolean(story?.group && story.isAuthor && friendIds.length > 0),
    retry: false
  });

  const regenerate = useMutation({
    mutationFn: (body: RegenerateMomentRequest) =>
      apiFetch(`/moments/${encodeURIComponent(moment?.id ?? "")}/regenerate`, { method: "POST", body }),
    onMutate: () => setError(null),
    onSuccess: async () => {
      setAge(null);
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
    },
    onError: (failure) => setError(errorCode(failure))
  });

  const download = useMutation({
    mutationFn: () => downloadMedia(moment?.photoUrl ?? "", `smoki-${period.toLowerCase()}`),
    onMutate: () => setError(null),
    onError: () => setError("UNKNOWN")
  });

  if (!story || !moment) {
    return (
      <div className={screen.stack}>
        <span className={screen.eyebrow}>{s.periods[period]}</span>
        <p className={screen.note}>{story ? s.frameMissing : s.storyMissing}</p>
        <Link className={screen.primary} href={newStoryHref}>
          {s.newMoment}
        </Link>
      </div>
    );
  }

  const groupOptions = story.group ? (group.data ?? null) : null;
  const range =
    story.group && period !== "TODAY"
      ? (groupOptions?.ranges[period] ?? null)
      : getPeriodAgeRange(period, data.currentAge);
  const chosenAge = age ?? moment.targetAge;
  const ageChanged = chosenAge !== moment.targetAge;
  const fitting = scenesForAge(available.scenes[period] ?? [], chosenAge).filter(
    (id) => !(story.group && period === "TODAY") || (groupOptions?.todaySceneIds.includes(id) ?? false)
  );
  // "Iznenadi me" swaps within the moment of the frame's scene; the seed keeps the order stable per story.
  const swapMoment = frameMoment(story.moment, moment.scene.id);
  const random = () => seededRandom(seedFromText(story.id));
  const otherScene = nextMomentScene(swapMoment, moment.scene.id, period, fitting, random());
  // With another age the scene stays when it fits, otherwise the first scene of the same moment that does.
  const sceneForAge = fitting.includes(moment.scene.id)
    ? moment.scene.id
    : (momentSceneOptions(swapMoment, period, fitting, random())[0] ?? null);
  // A v1 scene (before the moment catalog) can no longer be made again, only swapped for a scene of the moment.
  const sceneActive = available.loading || (available.scenes[period] ?? []).some((scene) => scene.id === moment.scene.id);
  const canAct = data.canCreate && data.aiAllowed && !moment.pending && moment.generationsLeft > 0;
  const left = format(s.left, { count: moment.generationsLeft });

  return (
    <>
      <span className={screen.eyebrow}>
        {s.periods[period]} · {messages.moments[story.moment]}
      </span>
      <h1 className={screen.title}>{s.frameTitle}</h1>
      <p className={screen.description}>
        {story.group && period === "TODAY"
          ? moment.scene.title
          : format(s.frameCaption, { scene: moment.scene.title, age: moment.targetAge })}
      </p>

      <div className={styles.bigImage}>
        {moment.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
          <img
            src={moment.photoUrl}
            alt={format(s.momentAlt, { period: s.periods[period], scene: moment.scene.title, age: moment.targetAge })}
          />
        ) : (
          <div className={styles.placeholderBox}>
            {moment.pending ? null : <p>{moment.error ? errorMessage(messages, moment.error) : s.statusEmpty}</p>}
          </div>
        )}
        {moment.pending ? (
          <div className={styles.overlay} role="status">
            <span className={screen.spinner} aria-hidden="true" />
            <strong>{s.pending}</strong>
            <span className={screen.mini}>{period === "YESTERDAY" ? s.pendingPastHint : s.pendingHint}</span>
          </div>
        ) : null}
      </div>

      {moment.photoUrl && moment.error && !moment.pending ? (
        <p className={screen.note}>{errorMessage(messages, moment.error)}</p>
      ) : null}
      {error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, error)}
        </p>
      ) : null}

      <div className={screen.stack}>
        {moment.photoUrl ? (
          <button className={screen.secondary} type="button" disabled={download.isPending} onClick={() => download.mutate()}>
            <Download aria-hidden="true" />
            {s.downloadFrame}
          </button>
        ) : null}

        {!story.isAuthor ? (
          <p className={screen.note}>
            {format(s.onlyAuthor, { name: story.people.find((person) => person.role === "AUTHOR")?.name ?? "" })}
          </p>
        ) : moment.generationsLeft <= 0 ? (
          <p className={screen.note}>{s.limitReached}</p>
        ) : (
          <>
            {range && period !== "TODAY" ? (
              <AgeStepper
                value={chosenAge}
                min={range.min}
                max={range.max}
                label={format(s.ageLabel, { period: s.periods[period] })}
                disabled={!canAct || regenerate.isPending}
                onChange={setAge}
              />
            ) : null}

            {ageChanged ? (
              <>
                {sceneForAge ? null : <p className={screen.note}>{s.noSceneForAge}</p>}
                <button
                  className={screen.primary}
                  type="button"
                  disabled={!canAct || regenerate.isPending || !sceneForAge || available.loading}
                  onClick={() => sceneForAge && regenerate.mutate({ sceneId: sceneForAge, targetAge: chosenAge })}
                >
                  {format(s.makeWithAge, { age: chosenAge })} ({left})
                </button>
                <button className={screen.textButton} type="button" onClick={() => setAge(null)}>
                  {messages.shared.cancel}
                </button>
              </>
            ) : (
              <>
                {sceneActive ? (
                  <button
                    className={screen.primary}
                    type="button"
                    disabled={!canAct || regenerate.isPending}
                    onClick={() => regenerate.mutate({})}
                  >
                    {moment.photoUrl ? s.regenerateFrame : s.retry} ({left})
                  </button>
                ) : (
                  <p className={screen.note}>{s.oldScene}</p>
                )}
                {otherScene ? (
                  <button
                    className={screen.secondary}
                    type="button"
                    disabled={!canAct || regenerate.isPending}
                    onClick={() => regenerate.mutate({ sceneId: otherScene })}
                  >
                    {s.swap}
                  </button>
                ) : null}
              </>
            )}
          </>
        )}

        <Link className={screen.textButton} href={storyHref(story.id)}>
          {s.backToStory}
        </Link>
      </div>
    </>
  );
}
