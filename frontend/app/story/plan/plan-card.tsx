"use client";

import type { AgeRange, CatalogMoment, LifePeriod } from "@sffl/shared";

import { useMessages } from "../../components/messages-provider";
import { format } from "../../lib/messages";
import { momentIcon, momentTile } from "../../lib/moment-art";
import type { SceneOption } from "../../lib/story";
import styles from "./plan.module.css";

type PlanCardProps = {
  period: LifePeriod;
  moment: CatalogMoment;
  /** Null when the period has nothing to offer; `note` says why. */
  age: number | null;
  year: number | null;
  /** Ages the user may choose; a fixed age has no arrows. */
  range: AgeRange | null;
  scene: SceneOption | null;
  note: string;
  onAge: (age: number) => void;
  /** Next (1) or previous (-1) scene of the moment; left out when there is only one. */
  onScene?: (step: 1 | -1) => void;
};

/** One period of the proposal: the age and its year, the Smoki object of the moment and the scene. */
export function PlanCard({ period, moment, age, year, range, scene, note, onAge, onScene }: PlanCardProps) {
  const { messages } = useMessages();
  const s = messages.story;
  const label = s.periods[period];
  const icon = momentIcon(moment);

  return (
    <li className={scene ? styles.card : `${styles.card} ${styles.unavailable}`}>
      {age !== null ? (
        <div className={styles.top}>
          <p className={styles.age} aria-live="polite" aria-atomic="true">
            <span className={styles.tag}>{s.planAge}</span>
            <strong>{age}</strong>
            <span className={styles.tag}>{s.planYears}</span>
          </p>
          <div className={styles.cell} role="group" aria-label={format(s.ageLabel, { period: label })}>
            {range && range.min < range.max ? (
              <>
                <button type="button" aria-label={s.ageUp} disabled={age >= range.max} onClick={() => onAge(age + 1)} />
                <button type="button" aria-label={s.ageDown} disabled={age <= range.min} onClick={() => onAge(age - 1)} />
              </>
            ) : null}
            <p className={styles.year}>
              <span className={styles.tag}>{s.planDate}</span>
              <strong>{year}.</strong>
            </p>
          </div>
          <div className={styles.cell}>
            {onScene ? (
              <>
                <button type="button" aria-label={format(s.previousScene, { period: label })} onClick={() => onScene(-1)} />
                <button type="button" aria-label={format(s.nextScene, { period: label })} onClick={() => onScene(1)} />
              </>
            ) : null}
            {/* eslint-disable-next-line @next/next/no-img-element -- static picture from the design */}
            <img className={icon ? styles.icon : styles.iconTile} src={icon ?? momentTile(moment)} alt="" />
          </div>
        </div>
      ) : null}
      <div className={styles.scene} aria-live="polite">
        <h2 className={styles.tag}>{label}</h2>
        {scene ? <strong>{scene.title}</strong> : null}
        <p>{scene ? scene.description : note}</p>
      </div>
    </li>
  );
}
