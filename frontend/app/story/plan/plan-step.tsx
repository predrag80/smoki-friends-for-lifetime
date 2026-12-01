"use client";

import {
  getPeriodAgeRange,
  lifePeriods,
  momentSceneOptions,
  nextMomentScene,
  pickSurpriseMoment,
  proposeFrameAge,
  scenesForAge,
  type CreateStoryRequest,
  type CreateStoryResponse,
  type LifePeriod,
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
import { storyHref, storyQueryKey, useAvailableScenes, type SceneOption } from "../../lib/story";
import { AgeStepper } from "../age-stepper";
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

type Frame = { age: number | null; sceneId: string | null; options: string[] };

function Plan({ data, moment }: { data: StoryResponse; moment: SmokiMoment }) {
  const { messages } = useMessages();
  const s = messages.story;
  const router = useRouter();
  const queryClient = useQueryClient();
  const available = useAvailableScenes(data.currentAge);
  const [seed] = useState(() => Math.random());
  // "Iznenadi me" picks one moment for all three periods (the story keeps SURPRISE as the user's choice).
  const sceneMoment = useMemo(() => (moment === "SURPRISE" ? pickSurpriseMoment(seededRandom(seed)) : moment), [moment, seed]);
  // Only what the user changed; everything else follows the proposal.
  const [ages, setAges] = useState<Partial<Record<LifePeriod, number>>>({});
  const [picked, setPicked] = useState<Partial<Record<LifePeriod, string>>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data.sourcePhoto) router.replace(`/story/photo?moment=${moment}`);
  }, [data.sourcePhoto, moment, router]);

  const scenesById = useMemo(() => {
    const map = new Map<string, SceneOption>();
    for (const period of lifePeriods) for (const scene of available.scenes[period] ?? []) map.set(scene.id, scene);
    return map;
  }, [available.scenes]);

  const proposedAges = useMemo(() => {
    const result = {} as Record<LifePeriod, number | null>;
    lifePeriods.forEach((period, index) => {
      const scenes = available.scenes[period];
      result[period] = scenes
        ? proposeFrameAge(sceneMoment, period, data.currentAge, scenes, seededRandom((seed + index / 10) % 1))
        : null;
    });
    return result;
  }, [available.scenes, data.currentAge, sceneMoment, seed]);

  // The same seed keeps the "Iznenadi me" order stable while the screen is open.
  const random = () => seededRandom(seed);
  const frames = {} as Record<LifePeriod, Frame>;
  for (const period of lifePeriods) {
    const age = ages[period] ?? proposedAges[period];
    const options =
      age === null ? [] : momentSceneOptions(sceneMoment, period, scenesForAge(available.scenes[period] ?? [], age), random());
    const choice = picked[period];
    // A scene that does not fit a new age is replaced by the first scene of the same moment that does.
    frames[period] = { age, options, sceneId: choice && options.includes(choice) ? choice : (options[0] ?? null) };
  }

  const request: CreateStoryRequest["frames"] = lifePeriods.flatMap((period) => {
    const { age, sceneId } = frames[period];
    return age !== null && sceneId ? [{ period, sceneId, targetAge: age }] : [];
  });
  const limitReached = data.storiesLeft <= 0;

  const submit = useMutation({
    mutationFn: () =>
      apiFetch<CreateStoryResponse>("/stories", {
        method: "POST",
        body: { moment, frames: request } satisfies CreateStoryRequest
      }),
    onMutate: () => setError(null),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
      router.push(storyHref(id));
    },
    onError: (failure) => setError(errorCode(failure))
  });

  function swap(period: LifePeriod) {
    const { age, sceneId } = frames[period];
    if (age === null || !sceneId) return;
    const fitting = scenesForAge(available.scenes[period] ?? [], age);
    const next = nextMomentScene(sceneMoment, sceneId, period, fitting, random());
    if (next) setPicked((current) => ({ ...current, [period]: next }));
  }

  return (
    <>
      <span className={screen.eyebrow}>{s.planEyebrow}</span>
      <h1 className={screen.title}>{s.planTitle}</h1>
      <p className={screen.description}>{s.planIntro}</p>
      {moment === "SURPRISE" ? (
        <p className={screen.note}>{format(s.surpriseMoment, { moment: messages.moments[sceneMoment] })}</p>
      ) : null}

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
            const { age, sceneId, options } = frames[period];
            const scene = sceneId ? scenesById.get(sceneId) : null;
            const range = getPeriodAgeRange(period, data.currentAge);
            return (
              <li key={period} className={scene ? styles.planCard : `${styles.planCard} ${styles.planUnavailable}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static placeholder illustration */}
                <img src={momentFrameImage(sceneMoment, period)} alt="" />
                <div className={styles.planBody}>
                  <div className={styles.planHead}>
                    <h2>{s.periods[period]}</h2>
                    {period === "TODAY" && age !== null ? <span>{format(s.ageToday, { age })}</span> : null}
                  </div>
                  {range && age !== null && period !== "TODAY" ? (
                    <AgeStepper
                      value={age}
                      min={range.min}
                      max={range.max}
                      label={format(s.ageLabel, { period: s.periods[period] })}
                      onChange={(value) => setAges((current) => ({ ...current, [period]: value }))}
                    />
                  ) : null}
                  {scene ? (
                    <>
                      <p className={styles.sceneTitle}>{scene.title}</p>
                      <p className={styles.sceneText}>{scene.description}</p>
                      {options.length > 1 ? (
                        <button type="button" className={styles.swap} onClick={() => swap(period)}>
                          {s.swap}
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <p className={styles.sceneText}>
                      {!range ? s.unavailable : age === null ? s.noScene : s.noSceneForAge}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      <p className={screen.mini}>{s.planNote}</p>

      <div className={`${screen.stack} ${screen.section}`}>
        {limitReached ? (
          <p className={screen.note}>{format(s.storyLimit, { count: data.limits.storiesPerDay })}</p>
        ) : (
          <p className={screen.mini}>{format(s.storiesLeft, { count: data.storiesLeft })}</p>
        )}
        {error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, error)}
          </p>
        ) : null}
        <div className={styles.narrowAction}>
          <button
            className={screen.primary}
            type="button"
            disabled={available.loading || submit.isPending || request.length === 0 || limitReached}
            onClick={() => submit.mutate()}
          >
            {submit.isPending ? s.generating : s.generate}
          </button>
        </div>
      </div>
    </>
  );
}
