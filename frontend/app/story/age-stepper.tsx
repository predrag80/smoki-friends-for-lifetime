"use client";

import { Minus, Plus } from "lucide-react";

import { useMessages } from "../components/messages-provider";
import { format } from "../lib/messages";
import styles from "./story.module.css";

type AgeStepperProps = {
  value: number;
  min: number;
  max: number;
  onChange: (age: number) => void;
  /** Accessible name of the group, e.g. "Uzrast za Juče". */
  label: string;
  disabled?: boolean;
};

/** The age shown on a frame, changed one year at a time within the period range. */
export function AgeStepper({ value, min, max, onChange, label, disabled = false }: AgeStepperProps) {
  const { messages } = useMessages();
  const s = messages.story;
  // An older frame may have an age outside today's range; the first step brings it back inside.
  const clamp = (age: number) => Math.min(max, Math.max(min, age));

  return (
    <div className={styles.age} role="group" aria-label={label}>
      <button
        type="button"
        aria-label={s.ageDown}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
      >
        <Minus aria-hidden="true" />
      </button>
      <output aria-live="polite">{format(s.ageValue, { age: value })}</output>
      <button
        type="button"
        aria-label={s.ageUp}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}
