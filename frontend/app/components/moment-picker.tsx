"use client";

import { smokiMoments, type SmokiMoment } from "@sffl/shared";
import { Clapperboard, Flag, Gamepad2, Headphones, Sparkles, type LucideIcon } from "lucide-react";

import { momentImage } from "../lib/placeholders";
import { useMessages } from "./messages-provider";
import styles from "./moment-picker.module.css";

const icons: Record<SmokiMoment, LucideIcon> = {
  MOVIE: Clapperboard,
  MUSIC: Headphones,
  GAMING: Gamepad2,
  CHEERING: Flag,
  SURPRISE: Sparkles
};

type MomentPickerProps = {
  value: SmokiMoment | null;
  onChange: (moment: SmokiMoment) => void;
};

/** The five Smoki moments as picture cards; one can be selected. The layout follows the space it gets (see CSS). */
export function MomentPicker({ value, onChange }: MomentPickerProps) {
  const { messages } = useMessages();
  return (
    <div className={styles.picker}>
      <div className={styles.grid} role="group" aria-label={messages.story.momentsLabel}>
        {smokiMoments.map((moment) => {
          const Icon = icons[moment];
          const selected = value === moment;
          return (
            <button
              key={moment}
              type="button"
              className={selected ? `${styles.card} ${styles.selected}` : styles.card}
              aria-pressed={selected}
              onClick={() => onChange(moment)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static placeholder illustration */}
              <img src={momentImage(moment)} alt="" />
              <span className={styles.label}>
                <Icon aria-hidden="true" />
                {messages.moments[moment]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
