"use client";

import { lifePeriods, type StoryResponse } from "@sffl/shared";
import { Check, Download, Share2, TriangleAlert, UserPlus } from "lucide-react";
import Link from "next/link";

import { FilmPreview, type FilmFrame } from "../../components/film-preview";
import { useMessages } from "../../components/messages-provider";
import screen from "../../components/screen.module.css";
import { errorMessage, format } from "../../lib/messages";
import { isGenerating, momentFor } from "../../lib/story";
import { StoryFrames } from "../story-frames";
import { StoryGate } from "../story-gate";
import styles from "../story.module.css";

/** Progress while the three frames are made, then "Tvoja priča je spremna" with the film preview. */
export function ResultView() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate requireCreate={false}>{(data) => <Result data={data} />}</StoryGate>
    </div>
  );
}

function Result({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const s = messages.story;

  if (data.moments.length === 0) {
    return (
      <div className={screen.stack}>
        <p className={screen.note}>{s.noStory}</p>
        <Link className={screen.primary} href="/story">
          {s.newMoment}
        </Link>
      </div>
    );
  }
  if (isGenerating(data) && data.moments.some((moment) => moment.pending)) return <Progress data={data} />;

  const frames: FilmFrame[] = lifePeriods.flatMap((period) => {
    const moment = momentFor(data, period);
    return moment?.photoUrl
      ? [
          {
            src: moment.photoUrl,
            period: s.periods[period],
            caption: format(s.frameCaption, { scene: moment.scene.title, age: moment.targetAge })
          }
        ]
      : [];
  });

  return (
    <>
      <span className={screen.eyebrow}>{s.resultEyebrow}</span>
      <h1 className={screen.title}>{s.resultTitle}</h1>
      <p className={styles.claim}>{s.resultClaim}</p>

      <div className={styles.resultColumns}>
        <div>
          <FilmPreview frames={frames} note={messages.film.soon} />
          <div className={screen.two}>
            <button className={screen.secondary} type="button" disabled>
              <Download aria-hidden="true" />
              {s.downloadFilm}
            </button>
            <button className={screen.secondary} type="button" disabled>
              <Share2 aria-hidden="true" />
              {s.shareStory}
            </button>
          </div>
          <p className={`${screen.mini} ${styles.centerNote}`}>{s.filmSoon}</p>
        </div>

        <div>
          <section className={styles.missing}>
            <span className={styles.missingIcon}>
              <UserPlus aria-hidden="true" />
            </span>
            <div>
              <h2>{s.missingTitle}</h2>
              <p>{s.missingText}</p>
            </div>
            <Link className={screen.yellow} href="/people">
              {s.missingCta}
            </Link>
          </section>

          <StoryFrames data={data} />

          <div className={`${screen.stack} ${screen.section}`}>
            <Link className={screen.secondary} href="/films">
              {s.myFilms}
            </Link>
            <Link className={screen.textButton} href="/story">
              {s.newMoment}
            </Link>
            <Link className={screen.textButton} href="/story/photo">
              {s.editPhoto}
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

function Progress({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const s = messages.story;
  return (
    <>
      <span className={screen.eyebrow}>{s.progressEyebrow}</span>
      <h1 className={screen.title}>{s.progressTitle}</h1>
      <p className={screen.description}>{s.progressIntro}</p>
      <ul className={styles.statusList} aria-live="polite">
        {lifePeriods.map((period) => {
          const moment = momentFor(data, period);
          const state = !moment
            ? "empty"
            : moment.pending
              ? "working"
              : moment.photoUrl
                ? "ready"
                : moment.error
                  ? "failed"
                  : "waiting";
          return (
            <li key={period} className={styles.status}>
              {state === "ready" && moment?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                <img src={moment.photoUrl} alt="" />
              ) : (
                <span className={styles.statusIcon} aria-hidden="true">
                  {state === "working" ? <span className={screen.spinner} /> : null}
                  {state === "failed" ? <TriangleAlert /> : null}
                  {state === "ready" ? <Check /> : null}
                </span>
              )}
              <span>
                <strong>{s.periods[period]}</strong>
                {state === "working" ? s.statusWorking : null}
                {state === "ready" ? s.statusReady : null}
                {state === "waiting" ? s.statusWaiting : null}
                {state === "empty" ? s.statusEmpty : null}
                {state === "failed" && moment?.error ? errorMessage(messages, moment.error) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className={screen.mini}>{s.pendingPastHint}</p>
    </>
  );
}
