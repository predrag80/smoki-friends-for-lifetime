"use client";

import type { SharedMomentDto, StoryResponse } from "@sffl/shared";
import { Play } from "lucide-react";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { momentFor, storyDate, storyHref } from "../lib/story";
import { StoryFrames } from "../story/story-frames";
import { StoryGate } from "../story/story-gate";
import styles from "./library.module.css";

/** "Moji filmovi": every solo story, shared photos and (later) master films. */
export function FilmsView() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate requireCreate={false}>{(data) => <Films data={data} />}</StoryGate>
    </div>
  );
}

function Films({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const f = messages.films;
  const stories = data.stories.flatMap((story) => {
    const poster = momentFor(story, "TODAY")?.photoUrl ?? story.moments.find((moment) => moment.photoUrl)?.photoUrl;
    return poster ? [{ story, poster }] : [];
  });
  const shared = [data.shared.mine, ...data.shared.joined].filter(
    (moment): moment is SharedMomentDto => Boolean(moment?.photoUrl)
  );

  return (
    <>
      <span className={screen.eyebrow}>{f.eyebrow}</span>
      <h1 className={screen.title}>{f.title}</h1>
      <p className={screen.description}>{f.intro}</p>
      <div className={styles.topAction}>
        <Link className={screen.primary} href="/story">
          {f.newMoment}
        </Link>
      </div>

      <div className={styles.columns}>
        <section className={screen.section} aria-labelledby="solo-title">
          <h2 id="solo-title" className={styles.heading}>
            {f.soloTitle} <span className={styles.count}>{stories.length}</span>
          </h2>
          {stories.length ? (
            <div className={screen.stack}>
              {stories.map(({ story, poster }) => (
                <article key={story.id} className={styles.card}>
                  <Link className={styles.poster} href={storyHref(story.id)} aria-label={f.open}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
                    <img src={poster} alt="" />
                    <span>
                      <Play aria-hidden="true" />
                    </span>
                  </Link>
                  <h3>
                    {messages.moments[story.moment]} · {storyDate(story.createdAt)}
                  </h3>
                  <StoryFrames story={story} />
                  <Link className={screen.secondary} href={storyHref(story.id)}>
                    {f.open}
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p className={screen.note}>{f.soloEmpty}</p>
          )}
        </section>

        <section className={screen.section} aria-labelledby="shared-films-title">
          <h2 id="shared-films-title" className={styles.heading}>
            {f.sharedTitle} <span className={styles.count}>{shared.length}</span>
          </h2>
          {shared.length ? (
            <div className={screen.stack}>
              {shared.map((moment) => (
                <article key={moment.id} className={styles.card}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
                  <img className={styles.sharedImage} src={moment.photoUrl ?? ""} alt={format(messages.shared.photoAlt, { scene: moment.scene.title })} />
                  <h3>{moment.scene.title}</h3>
                  <p className={screen.mini}>{moment.participants.map((person) => person.name).join(" · ")}</p>
                  <Link className={screen.secondary} href="/people">
                    {f.openPeople}
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p className={screen.note}>{f.sharedEmpty}</p>
          )}

          <h2 className={`${styles.heading} ${screen.section}`}>
            {f.masterTitle} <span className={styles.count}>0</span>
          </h2>
          <p className={screen.note}>{f.masterEmpty}</p>
        </section>
      </div>
    </>
  );
}
