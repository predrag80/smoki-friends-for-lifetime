"use client";

import { nextMomentScene, type LifePeriod, type RegenerateMomentRequest, type StoryResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useMessages } from "../../../components/messages-provider";
import screen from "../../../components/screen.module.css";
import { apiFetch, errorCode } from "../../../lib/api";
import { downloadMedia } from "../../../lib/download";
import { errorMessage, format } from "../../../lib/messages";
import { momentFor, storyQueryKey, useAvailableScenes } from "../../../lib/story";
import { StoryGate } from "../../story-gate";
import styles from "../../story.module.css";

/** One frame full size: download it, make it again, or swap its scene. */
export function FrameView({ period }: { period: LifePeriod }) {
  return (
    <div className={screen.page}>
      <StoryGate requireCreate={false}>{(data) => <Frame data={data} period={period} />}</StoryGate>
    </div>
  );
}

function Frame({ data, period }: { data: StoryResponse; period: LifePeriod }) {
  const { messages } = useMessages();
  const s = messages.story;
  const queryClient = useQueryClient();
  const moment = momentFor(data, period);
  const available = useAvailableScenes(data.currentAge);
  const [error, setError] = useState<string | null>(null);

  const regenerate = useMutation({
    mutationFn: (body: RegenerateMomentRequest) =>
      apiFetch(`/moments/${moment?.id}/regenerate`, { method: "POST", body }),
    onMutate: () => setError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: storyQueryKey }),
    onError: (failure) => setError(errorCode(failure))
  });

  const download = useMutation({
    mutationFn: () => downloadMedia(moment?.photoUrl ?? "", `smoki-${period.toLowerCase()}`),
    onMutate: () => setError(null),
    onError: () => setError("UNKNOWN")
  });

  if (!moment) {
    return (
      <div className={screen.stack}>
        <span className={screen.eyebrow}>{s.periods[period]}</span>
        <p className={screen.note}>{s.frameMissing}</p>
        <Link className={screen.primary} href="/story">
          {s.newMoment}
        </Link>
      </div>
    );
  }

  const otherScene = nextMomentScene(
    moment.scene.id,
    period,
    available.scenes[period]?.map((scene) => scene.id) ?? []
  );
  const canAct = data.canCreate && data.aiAllowed && !moment.pending && moment.generationsLeft > 0;

  return (
    <>
      <span className={screen.eyebrow}>{s.periods[period]}</span>
      <h1 className={screen.title}>{s.frameTitle}</h1>
      <p className={screen.description}>{format(s.frameCaption, { scene: moment.scene.title, age: moment.targetAge })}</p>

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

        {moment.generationsLeft > 0 ? (
          <>
            <button
              className={screen.primary}
              type="button"
              disabled={!canAct || regenerate.isPending}
              onClick={() => regenerate.mutate({})}
            >
              {moment.photoUrl ? s.regenerateFrame : s.retry} ({format(s.left, { count: moment.generationsLeft })})
            </button>
            {otherScene ? (
              <button
                className={screen.secondary}
                type="button"
                disabled={!canAct || regenerate.isPending}
                onClick={() => regenerate.mutate({ sceneId: otherScene })}
              >
                {s.replaceScene}
              </button>
            ) : null}
          </>
        ) : (
          <p className={screen.note}>{s.limitReached}</p>
        )}

        <Link className={screen.textButton} href="/story/result">
          {s.backToStory}
        </Link>
      </div>
    </>
  );
}
