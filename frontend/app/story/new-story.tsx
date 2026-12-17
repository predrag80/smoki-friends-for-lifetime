"use client";

import type { SmokiMoment, StoryResponse } from "@sffl/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useMessages } from "../components/messages-provider";
import { MomentPicker } from "../components/moment-picker";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { NEW_STORY_ID, planHref } from "../lib/story-links";
import homeStyles from "./home.module.css";
import { StepBars } from "./story-gate";
import styles from "./story.module.css";

/**
 * The choice of a moment, the start of every story (client design 01.04): the whole home screen for the first story,
 * afterwards a section of it.
 */
export function NewStory({ data, first }: { data: StoryResponse; first: boolean }) {
  const { messages } = useMessages();
  const s = messages.story;
  const router = useRouter();
  const [moment, setMoment] = useState<SmokiMoment | null>(null);
  const limitReached = data.storiesLeft <= 0;
  // Without a photo the moment comes first and the photo step follows it.
  const step = data.sourcePhoto ? 2 : 1;
  const Title = first ? "h1" : "h2";

  function start() {
    if (!moment) return;
    router.push(data.sourcePhoto ? planHref(moment) : `/story/photo?moment=${moment}`);
  }

  return (
    <>
      {first ? <StepBars step={step} /> : null}
      <section
        id={first ? undefined : NEW_STORY_ID}
        className={first ? undefined : `${homeStyles.shelf} ${homeStyles.newStory}`}
        aria-labelledby="moment-title"
      >
        <span className={screen.eyebrow}>{first ? `${step}/3 — ${s.homeEyebrow}` : s.moreEyebrow}</span>
        <Title id="moment-title" className={screen.title}>
          {s.homeTitle}
        </Title>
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
    </>
  );
}
