"use client";

import {
  lifePeriods,
  proposeMoment,
  type CreateMomentRequest,
  type LifePeriod,
  type RegenerateMomentRequest,
  type SmokiMoment,
  type StoryResponse
} from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useMessages } from "../../components/messages-provider";
import screen from "../../components/screen.module.css";
import { apiFetch, errorCode } from "../../lib/api";
import { errorMessage, format } from "../../lib/messages";
import { momentFrameImage } from "../../lib/placeholders";
import { seededRandom } from "../../lib/random";
import { isGenerating, momentFor, storyQueryKey, useAvailableScenes, type SceneOption } from "../../lib/story";
import { StepBars, StoryGate } from "../story-gate";
import styles from "../story.module.css";

/** Step 3: one moment, a proposal for all three periods, then one tap creates the whole story. */
export function PlanStep({ moment }: { moment: SmokiMoment | null }) {
  const { messages } = useMessages();
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StepBars step={3} />
      {moment ? (
        <StoryGate>{(data) => <Plan data={data} moment={moment} />}</StoryGate>
      ) : (
        <div className={screen.stack}>
          <p className={screen.note}>{messages.story.chooseMoment}</p>
          <Link className={screen.primary} href="/story">
            {messages.story.newMoment}
          </Link>
        </div>
      )}
    </div>
  );
}

function Plan({ data, moment }: { data: StoryResponse; moment: SmokiMoment }) {
  const { messages } = useMessages();
  const s = messages.story;
  const router = useRouter();
  const queryClient = useQueryClient();
  const available = useAvailableScenes(data.currentAge);
  const [seed] = useState(() => Math.random());
  const [choice, setChoice] = useState<Record<LifePeriod, number>>({ YESTERDAY: 0, TODAY: 0, SOMEDAY: 0 });
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data.sourcePhoto) router.replace(`/story/photo?moment=${moment}`);
  }, [data.sourcePhoto, moment, router]);

  const scenesById = useMemo(() => {
    const map = new Map<string, SceneOption>();
    for (const period of lifePeriods) for (const scene of available.scenes[period] ?? []) map.set(scene.id, scene);
    return map;
  }, [available.scenes]);

  const options = useMemo(() => {
    const ids = {} as Record<LifePeriod, string[] | null>;
    for (const period of lifePeriods) ids[period] = available.scenes[period]?.map((scene) => scene.id) ?? null;
    return proposeMoment(moment, ids, seededRandom(seed));
  }, [available.scenes, moment, seed]);

  const selected = {} as Record<LifePeriod, string | null>;
  for (const period of lifePeriods) {
    const list = options[period];
    selected[period] = list.length ? list[choice[period] % list.length] : null;
  }

  const blockedPeriod = lifePeriods.find((period) => {
    const existing = momentFor(data, period);
    return selected[period] && existing && existing.generationsLeft <= 0;
  });
  const generating = isGenerating(data);
  const replacing = data.moments.length > 0;
  const nothingToMake = lifePeriods.every((period) => !selected[period]);

  const submit = useMutation({
    mutationFn: async () => {
      const failures: string[] = [];
      let started = 0;
      for (const period of lifePeriods) {
        const sceneId = selected[period];
        if (!sceneId) continue;
        const existing = momentFor(data, period);
        try {
          if (existing) {
            await apiFetch(`/moments/${existing.id}/regenerate`, {
              method: "POST",
              body: { sceneId } satisfies RegenerateMomentRequest
            });
          } else {
            await apiFetch("/moments", { method: "POST", body: { period, sceneId } satisfies CreateMomentRequest });
          }
          started++;
        } catch (failure) {
          failures.push(errorCode(failure));
        }
      }
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
      if (started === 0) throw new Error(failures[0] ?? "UNKNOWN");
    },
    onMutate: () => setError(null),
    onSuccess: () => router.push("/story/result"),
    onError: (failure) => setError(failure instanceof Error ? failure.message : "UNKNOWN")
  });

  function onGenerate() {
    if (replacing && !confirming) return setConfirming(true);
    submit.mutate();
  }

  function ageLabel(period: LifePeriod): string {
    if (period === "TODAY") return format(s.ageToday, { age: data.currentAge });
    const existing = momentFor(data, period);
    return existing ? format(s.ageKept, { age: existing.targetAge }) : s.ageSurprise;
  }

  return (
    <>
      <span className={screen.eyebrow}>{s.planEyebrow}</span>
      <h1 className={screen.title}>{s.planTitle}</h1>
      <p className={screen.description}>{s.planIntro}</p>

      {available.loading ? (
        <p className={screen.mini} role="status">
          {s.scenesLoading}
        </p>
      ) : null}
      {available.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, errorCode(available.error))}
        </p>
      ) : null}

      {!available.loading ? (
        <ol className={styles.plan}>
          {lifePeriods.map((period) => {
            const sceneId = selected[period];
            const scene = sceneId ? scenesById.get(sceneId) : null;
            const possible = available.scenes[period] !== null;
            return (
              <li key={period} className={scene ? styles.planCard : `${styles.planCard} ${styles.planUnavailable}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static placeholder illustration */}
                <img src={momentFrameImage(moment, period)} alt="" />
                <div className={styles.planBody}>
                  <div className={styles.planHead}>
                    <h2>{s.periods[period]}</h2>
                    {scene ? <span>{ageLabel(period)}</span> : null}
                  </div>
                  {scene ? (
                    <>
                      <p className={styles.sceneTitle}>{scene.title}</p>
                      <p className={styles.sceneText}>{scene.description}</p>
                      {options[period].length > 1 ? (
                        <button
                          type="button"
                          className={styles.swap}
                          onClick={() => setChoice((current) => ({ ...current, [period]: current[period] + 1 }))}
                        >
                          {s.swap}
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <p className={styles.sceneText}>{possible ? s.noScene : s.unavailable}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      <p className={screen.mini}>{s.planNote}</p>

      <div className={`${screen.stack} ${screen.section}`}>
        {generating ? (
          <p className={screen.note} role="status">
            {s.inProgress} <Link href="/story/result">{s.inProgressCta}</Link>
          </p>
        ) : null}
        {blockedPeriod ? (
          <p className={screen.note}>{format(s.periodLimit, { period: s.periods[blockedPeriod] })}</p>
        ) : null}
        {error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, error)}
          </p>
        ) : null}

        {confirming ? (
          <div className={styles.confirmBox}>
            <p>{s.replaceWarning}</p>
            <button className={screen.primary} type="button" disabled={submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? s.generating : s.replaceConfirm}
            </button>
            <button className={screen.textButton} type="button" onClick={() => setConfirming(false)}>
              {messages.shared.cancel}
            </button>
          </div>
        ) : (
          <div className={styles.narrowAction}>
            <button
              className={screen.primary}
              type="button"
              disabled={available.loading || submit.isPending || generating || Boolean(blockedPeriod) || nothingToMake}
              onClick={onGenerate}
            >
              {submit.isPending ? s.generating : s.generate}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
