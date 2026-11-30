"use client";

import {
  getPeriodAgeRange,
  lifePeriods,
  momentSceneOptions,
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
import styles from "./people.module.css";

/** Sheet for the shared moment: period, Smoki moment and the proposed scene (everyone moved by the same years). */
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
  const options = moment
    ? momentSceneOptions(moment, period, (scenes.data?.scenes ?? []).map((scene) => scene.id), seededRandom(seed))
    : [];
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
    if (!scene) return setError("SCENE_NOT_AVAILABLE");
    submit.mutate({ period, sceneId: scene.id });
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
