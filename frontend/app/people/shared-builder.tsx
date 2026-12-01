"use client";

import {
  getPeriodAgeRange,
  lifePeriods,
  momentSceneOptions,
  proposeFrameAge,
  scenesForAge,
  type CreateSharedMomentRequest,
  type LifePeriod,
  type SmokiMoment
} from "@sffl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { useMessages } from "../components/messages-provider";
import { MomentPicker } from "../components/moment-picker";
import screen from "../components/screen.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { seededRandom } from "../lib/random";
import { storyQueryKey, type SceneOption } from "../lib/story";
import { AgeStepper } from "../story/age-stepper";
import styles from "./people.module.css";

/**
 * Sheet for the shared moment: period, Smoki moment, the age everyone has on the photo (Juče and Jednog dana; Danas
 * keeps everyone's own age) and the proposed scene.
 */
export function SharedBuilder({ currentAge, onClose }: { currentAge: number; onClose: () => void }) {
  const { locale, messages } = useMessages();
  const s = messages.story;
  const sh = messages.shared;
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const periods = lifePeriods.filter((item) => getPeriodAgeRange(item, currentAge) !== null);
  const [period, setPeriod] = useState<LifePeriod>("TODAY");
  const [moment, setMoment] = useState<SmokiMoment | null>(null);
  const [choice, setChoice] = useState(0);
  // Only the ages the owner changed; otherwise the proposal for the period and moment.
  const [ages, setAges] = useState<Partial<Record<LifePeriod, number>>>({});
  const [seed] = useState(() => Math.random());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const scenes = useQuery({
    queryKey: ["scenes", period, currentAge, locale],
    queryFn: () => apiFetch<{ scenes: SceneOption[] }>(`/scenes?period=${period}&currentAge=${currentAge}&locale=${locale}`),
    staleTime: 5 * 60 * 1000
  });
  const periodScenes = scenes.data?.scenes ?? [];
  const range = getPeriodAgeRange(period, currentAge);
  const proposedAge =
    period === "TODAY" ? currentAge : moment ? proposeFrameAge(moment, period, currentAge, periodScenes, seededRandom(seed)) : null;
  const age = period === "TODAY" ? currentAge : (ages[period] ?? proposedAge);
  const options =
    moment && age !== null ? momentSceneOptions(moment, period, scenesForAge(periodScenes, age), seededRandom(seed)) : [];
  const sceneId = options.length ? options[choice % options.length] : null;
  const scene = scenes.data?.scenes.find((item) => item.id === sceneId) ?? null;

  const submit = useMutation({
    mutationFn: (body: CreateSharedMomentRequest) => apiFetch("/shared", { method: "POST", body }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
      onClose();
    },
    onError: (failure) => setError(errorCode(failure))
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!scene || age === null) return setError("SCENE_NOT_AVAILABLE");
    submit.mutate({ period, sceneId: scene.id, ...(period === "TODAY" ? {} : { targetAge: age }) });
  }

  return (
    <div className={styles.backdrop} onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialog} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className={styles.dialogHead}>
          <h2 id={titleId} className={styles.dialogTitle}>
            {sh.builderTitle}
          </h2>
          <button className={styles.close} type="button" onClick={onClose} aria-label={s.close}>
            ×
          </button>
        </div>

        <form className={screen.stack} onSubmit={onSubmit}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{sh.periodLabel}</legend>
            <div className={styles.choices}>
              {periods.map((item) => (
                <label key={item} className={item === period ? `${styles.choice} ${styles.choiceActive}` : styles.choice}>
                  <input
                    type="radio"
                    name="period"
                    value={item}
                    checked={item === period}
                    onChange={() => {
                      setPeriod(item);
                      setChoice(0);
                    }}
                  />
                  {s.periods[item]}
                </label>
              ))}
            </div>
            <p className={screen.mini}>{sh.periodHints[period]}</p>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{sh.momentLabel}</legend>
            <MomentPicker
              value={moment}
              onChange={(next) => {
                setMoment(next);
                setChoice(0);
              }}
            />
          </fieldset>

          {moment && range && age !== null && period !== "TODAY" ? (
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>{sh.ageLabel}</legend>
              <AgeStepper
                value={age}
                min={range.min}
                max={range.max}
                label={sh.ageLabel}
                onChange={(value) => {
                  setAges((current) => ({ ...current, [period]: value }));
                  setChoice(0);
                }}
              />
            </fieldset>
          ) : null}

          {moment ? (
            <div className={styles.proposal} aria-live="polite">
              {scenes.isPending ? <p className={screen.mini}>{s.scenesLoading}</p> : null}
              {scenes.isError ? <p className={screen.error}>{errorMessage(messages, errorCode(scenes.error))}</p> : null}
              {scenes.data && !scene ? <p className={screen.mini}>{sh.noScene}</p> : null}
              {scene ? (
                <>
                  <span className={screen.eyebrow}>{sh.sceneLabel}</span>
                  <strong>{scene.title}</strong>
                  <p className={screen.mini}>{scene.description}</p>
                  {options.length > 1 ? (
                    <button type="button" className={styles.linkButton} onClick={() => setChoice((value) => value + 1)}>
                      {sh.swap}
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <p className={screen.error} role="alert">
              {errorMessage(messages, error)}
            </p>
          ) : null}

          <button className={screen.primary} type="submit" disabled={submit.isPending || !scene}>
            {submit.isPending ? s.generating : sh.confirm}
          </button>
        </form>
      </div>
    </div>
  );
}
