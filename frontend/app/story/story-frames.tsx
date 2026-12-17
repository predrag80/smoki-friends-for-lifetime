"use client";

import { lifePeriods, type StoryDto } from "@sffl/shared";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { SmokiLoader } from "../components/smoki-loader";
import { format } from "../lib/messages";
import { frameHref, momentFor } from "../lib/story";
import { frameYear } from "../lib/story-view";

/** The three frames of one story with their years (client design); each opens its own frame screen. */
export function StoryFrames({ story }: { story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;

  return (
    <ol className={screen.frames} aria-label={s.framesLabel}>
      {lifePeriods.map((period) => {
        const moment = momentFor(story, period);
        const label = s.periods[period];
        const year = moment ? frameYear(story, moment) : null;
        return (
          <li key={period}>
            <Link className={screen.frame} href={frameHref(story.id, period)}>
              {moment?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                <img
                  src={moment.photoUrl}
                  alt={format(s.momentAlt, { period: label, scene: moment.scene.title, age: moment.targetAge })}
                />
              ) : moment?.pending ? (
                <span className={screen.frameEmpty}>
                  <SmokiLoader className={screen.frameLoader} />
                  <span className="visually-hidden">
                    {label}: {s.statusWorking}
                  </span>
                </span>
              ) : (
                <span className={screen.frameEmpty}>{moment?.error ? s.statusFailed : s.statusEmpty}</span>
              )}
              <span className={screen.frameLabel}>{year ? `${year}.` : label}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
