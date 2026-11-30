"use client";

import type { SmokiMoment, StoryResponse } from "@sffl/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useMessages } from "../components/messages-provider";
import { MomentPicker } from "../components/moment-picker";
import screen from "../components/screen.module.css";
import { isGenerating } from "../lib/story";
import { StoryFrames } from "./story-frames";
import { StoryGate } from "./story-gate";
import styles from "./story.module.css";

/** "Moja priča": pick a Smoki moment, see the photo and the story so far. */
export function StoryHome() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate>{(data) => <Dashboard data={data} />}</StoryGate>
    </div>
  );
}

function Dashboard({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const s = messages.story;
  const router = useRouter();
  const [moment, setMoment] = useState<SmokiMoment | null>(null);
  const hasPhotos = data.moments.some((item) => item.photoUrl);

  function start() {
    if (!moment) return;
    router.push(data.sourcePhoto ? `/story/plan?moment=${moment}` : `/story/photo?moment=${moment}`);
  }

  return (
    <>
      {isGenerating(data) ? (
        <div className={styles.banner} role="status">
          <span className={screen.spinner} aria-hidden="true" />
          <span>{s.inProgress}</span>
          <Link href="/story/result">{s.inProgressCta}</Link>
        </div>
      ) : null}

      <section aria-labelledby="moment-title">
        <span className={screen.eyebrow}>{s.homeEyebrow}</span>
        <h1 id="moment-title" className={screen.title}>
          {s.homeTitle}
        </h1>
        <p className={screen.description}>{s.homeIntro}</p>
        <MomentPicker value={moment} onChange={setMoment} />
        <div className={styles.narrowAction}>
          <button className={screen.primary} type="button" disabled={!moment} onClick={start}>
            {s.createStory}
          </button>
        </div>
      </section>

      <div className={styles.homeColumns}>
        <section className={screen.section} aria-labelledby="so-far-title">
          <span className={screen.eyebrow}>{s.soFarEyebrow}</span>
          <h2 id="so-far-title" className={screen.sectionTitle}>
            {s.soFarTitle}
          </h2>
          {data.moments.length ? (
            <div className={screen.stack}>
              <StoryFrames data={data} />
              {hasPhotos ? (
                <Link className={screen.secondary} href="/story/result">
                  {s.openStory}
                </Link>
              ) : null}
            </div>
          ) : (
            <p className={screen.note}>{s.soFarEmpty}</p>
          )}
        </section>

        <section className={screen.section} aria-labelledby="photo-title">
          <h2 id="photo-title" className={screen.sectionTitle}>
            {s.photoCardTitle}
          </h2>
          <div className={`${screen.card} ${styles.photoCard}`}>
            {data.sourcePhoto ? (
              // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
              <img src={data.sourcePhoto.url} alt={s.photoAlt} />
            ) : null}
            <div className={screen.stack}>
              {data.sourcePhoto ? null : <p className={screen.mini}>{s.photoCardMissing}</p>}
              <Link className={screen.secondary} href="/story/photo">
                {data.sourcePhoto ? s.changePhoto : s.photoCardAdd}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
