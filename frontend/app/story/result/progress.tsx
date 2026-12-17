"use client";

import { lifePeriods, type StoryDto } from "@sffl/shared";
import { TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { useMessages } from "../../components/messages-provider";
import screen from "../../components/screen.module.css";
import { SmokiLoader } from "../../components/smoki-loader";
import { errorMessage } from "../../lib/messages";
import { momentFor } from "../../lib/story";
import { frameYear } from "../../lib/story-view";
import styles from "./progress.module.css";

const LINE_MS = 2600;

/** "Pokrenuli smo vremeplov!" (client design 01.07): the whole screen while the photos of a story are made. */
export function Progress({ story }: { story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;
  const failed = story.moments.filter((moment) => !moment.pending && !moment.photoUrl && moment.error);

  return (
    <div className={styles.progress} data-progress>
      <div className={styles.inner}>
        <div className={styles.art} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img className={styles.left} src="/landing/smoki.webp" alt="" />
          <SmokiLoader />
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img className={styles.right} src="/landing/smoki.webp" alt="" />
        </div>
        <span className={`${screen.eyebrow} ${styles.eyebrow}`}>{s.progressEyebrow}</span>
        <h1 className={`${screen.title} ${styles.title}`}>{s.progressTitle}</h1>
        <p className={styles.text}>
          {s.progressIntro}
          <br />
          {s.progressText}
        </p>
        <p className={styles.strong}>{s.progressNow}</p>
        <Lines lines={s.progressLines} />

        <ul className={`${screen.frames} ${styles.frames}`} aria-live="polite">
          {lifePeriods.map((period) => {
            const moment = momentFor(story, period);
            const year = moment ? frameYear(story, moment) : null;
            const label = s.periods[period];
            const state = !moment
              ? s.statusEmpty
              : moment.pending
                ? s.statusWorking
                : moment.photoUrl
                  ? s.statusReady
                  : moment.error
                    ? s.statusFailed
                    : s.statusWaiting;
            return (
              <li key={period} className={screen.frame}>
                {moment?.photoUrl && !moment.pending ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                  <img src={moment.photoUrl} alt={`${label}: ${state}`} />
                ) : (
                  <span className={screen.frameEmpty}>
                    {moment?.pending ? <SmokiLoader className={screen.frameLoader} /> : null}
                    {moment?.error && !moment.pending ? <TriangleAlert aria-hidden="true" strokeWidth={1.8} /> : null}
                    <span className={moment?.pending ? "visually-hidden" : undefined}>
                      <span className="visually-hidden">{label}: </span>
                      {state}
                    </span>
                  </span>
                )}
                <span className={`${screen.frameLabel} ${styles.year}`}>{year ? `${year}.` : label}</span>
              </li>
            );
          })}
        </ul>
        {failed.map((moment) => (
          <p key={moment.id} className={styles.failure}>
            {s.periods[moment.period]}: {errorMessage(messages, moment.error ?? "")}
          </p>
        ))}

        <p className={styles.hint}>
          {s.progressLeave}
          <br />
          {s.progressNotify}
        </p>
      </div>
    </div>
  );
}

/** Three lines that take turns in the middle; decoration, the frames below say what is really being made. */
function Lines({ lines }: { lines: string[] }) {
  const [middle, setMiddle] = useState(1);
  useEffect(() => {
    const timer = setInterval(() => setMiddle((value) => (value + 1) % lines.length), LINE_MS);
    return () => clearInterval(timer);
  }, [lines.length]);

  return (
    <div className={styles.lines} aria-hidden="true">
      <span className={styles.ring} />
      <div>
        {[-1, 0, 1].map((offset) => (
          <span key={offset} className={offset === 0 ? styles.now : undefined}>
            {lines[(middle + offset + lines.length) % lines.length]}
          </span>
        ))}
      </div>
    </div>
  );
}
