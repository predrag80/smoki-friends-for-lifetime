"use client";

import { smokiMoments, type SmokiMoment } from "@sffl/shared";
import { Check } from "lucide-react";

import { momentTile } from "../lib/moment-art";
import { useMessages } from "./messages-provider";
import styles from "./moment-picker.module.css";

type MomentPickerProps = {
  value: SmokiMoment | null;
  onChange: (moment: SmokiMoment) => void;
};

/** The five Smoki moments as picture tiles; one can be selected. The layout follows the space it gets (see CSS). */
export function MomentPicker({ value, onChange }: MomentPickerProps) {
  const { messages } = useMessages();
  return (
    <div className={styles.picker}>
      <div className={styles.grid} role="group" aria-label={messages.story.momentsLabel}>
        {smokiMoments.map((moment) => {
          const selected = value === moment;
          return (
            <button
              key={moment}
              type="button"
              className={selected ? `${styles.tile} ${styles.selected}` : styles.tile}
              aria-pressed={selected}
              onClick={() => onChange(moment)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static picture from the design */}
              <img src={momentTile(moment)} alt="" />
              <span className={styles.label}>{messages.story.momentTiles[moment]}</span>
              {selected ? (
                <span className={styles.badge} aria-hidden="true">
                  <Check strokeWidth={4} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
