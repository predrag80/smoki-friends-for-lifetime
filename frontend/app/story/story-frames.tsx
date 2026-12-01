"use client";

import { lifePeriods, type StoryDto } from "@sffl/shared";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { frameHref, momentFor } from "../lib/story";

/** The three frames of one story; each opens its own frame screen. */
export function StoryFrames({ story }: { story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;

  return (
    <ol className={screen.frames} aria-label={s.framesLabel}>
      {lifePeriods.map((period) => {
        const moment = momentFor(story, period);
        const label = s.periods[period];
        return (
          <li key={period}>
            <Link className={screen.frame} href={frameHref(story.id, period)}>
              {moment?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                <img
                  src={moment.photoUrl}
                  alt={format(s.momentAlt, { period: label, scene: moment.scene.title, age: moment.targetAge })}
                />
              ) : (
                <span className={screen.frameEmpty}>
                  {moment?.pending ? s.statusWorking : moment?.error ? s.statusFailed : s.statusEmpty}
                </span>
              )}
              <span className={screen.frameLabel}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
