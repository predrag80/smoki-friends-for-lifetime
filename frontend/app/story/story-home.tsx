"use client";

import type { SmokiMoment, StoryResponse } from "@sffl/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useMessages } from "../components/messages-provider";
import { MomentPicker } from "../components/moment-picker";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { isGenerating, isStoryPending, storyDate, storyHref } from "../lib/story";
import { planHref } from "../lib/story-links";
import { StoryFrames } from "./story-frames";
import { StepBars, StoryGate } from "./story-gate";
import styles from "./story.module.css";

/** "Moja priča": pick a Smoki moment for a new story, see the photo and the stories so far. */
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
  const pendingStory = data.stories.find(isStoryPending);
  const limitReached = data.storiesLeft <= 0;
  // Without a photo the moment comes first and the photo step follows it.
  const step = data.sourcePhoto ? 2 : 1;

  function start() {
    if (!moment) return;
    router.push(data.sourcePhoto ? planHref(moment) : `/story/photo?moment=${moment}`);
  }

  return (
    <>
      <StepBars step={step} />
      {isGenerating(data) ? (
        <div className={styles.banner} role="status">
          <span className={screen.spinner} aria-hidden="true" />
          <span>{s.inProgress}</span>
          {pendingStory ? <Link href={storyHref(pendingStory.id)}>{s.inProgressCta}</Link> : null}
        </div>
      ) : null}

      <section aria-labelledby="moment-title">
        <span className={screen.eyebrow}>
          {step}/3 — {s.homeEyebrow}
        </span>
        <h1 id="moment-title" className={screen.title}>
          {s.homeTitle}
        </h1>
        <p className={screen.description}>{s.homeIntro}</p>
        <MomentPicker value={moment} onChange={setMoment} />
        <div className={`${styles.narrowAction} ${screen.stack}`}>
          {limitReached ? (
            <p className={screen.note}>{format(s.storyLimit, { count: data.limits.storiesPerDay })}</p>
          ) : null}
          <button className={screen.primary} type="button" disabled={!moment || limitReached} onClick={start}>
            {s.continue}
          </button>
          <Link className={screen.secondary} href="/story/together">
            {s.togetherCta}
          </Link>
        </div>
      </section>

      <div className={styles.homeColumns}>
        <section className={screen.section} aria-labelledby="so-far-title">
          <span className={screen.eyebrow}>{s.soFarEyebrow}</span>
          <h2 id="so-far-title" className={screen.sectionTitle}>
            {s.soFarTitle}
          </h2>
          {data.stories.length ? (
            <ul className={styles.storyList}>
              {data.stories.map((story) => (
                <li key={story.id} className={styles.storyCard}>
                  <div className={styles.storyHead}>
                    <h3>{messages.moments[story.moment]}</h3>
                    <span>{storyDate(story.createdAt)}</span>
                  </div>
                  {story.group ? (
                    <p className={screen.mini}>
                      {format(s.withFriends, {
                        names: story.people.filter((person) => !person.isMe).map((person) => person.name).join(", ")
                      })}
                    </p>
                  ) : null}
                  <StoryFrames story={story} />
                  <Link className={screen.secondary} href={storyHref(story.id)}>
                    {s.openStory}
                  </Link>
                </li>
              ))}
            </ul>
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
