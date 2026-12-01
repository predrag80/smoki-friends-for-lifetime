"use client";

import type { StoryDto, StoryResponse } from "@sffl/shared";
import { Clapperboard, UserPlus, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import styles from "../films/library.module.css";
import { format } from "../lib/messages";
import { isStoryPending, storyDate, storyHref } from "../lib/story";
import { StoryGate } from "../story/story-gate";

type NewsItem = { key: string; icon: LucideIcon; text: string; cta: string; href: string };

/** Finished stories shown as news (newest first). */
const READY_STORIES_SHOWN = 3;

function isStoryReady(story: StoryDto): boolean {
  return !isStoryPending(story) && story.moments.some((moment) => moment.photoUrl);
}

/** "Novosti": what needs the user's attention, derived from the story (no push or read state yet). */
export function NewsView() {
  return (
    <div className={screen.page}>
      <StoryGate requireCreate={false}>{(data) => <News data={data} />}</StoryGate>
    </div>
  );
}

function News({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const n = messages.news;
  const readyStories = data.stories.filter(isStoryReady).slice(0, READY_STORIES_SHOWN);

  const items: NewsItem[] = [
    ...data.shared.incoming.map((invite) => ({
      key: `invite:${invite.id}`,
      icon: UserPlus,
      text: format(n.invite, { from: invite.from, scene: invite.sceneTitle }),
      cta: n.inviteCta,
      href: "/people"
    })),
    ...[data.shared.mine, ...data.shared.joined].flatMap((moment) =>
      moment?.photoUrl && !moment.pending
        ? [{ key: `shared:${moment.id}`, icon: Users, text: format(n.sharedReady, { scene: moment.scene.title }), cta: n.sharedReadyCta, href: "/people" }]
        : []
    ),
    ...readyStories.map((story) => ({
      key: `story:${story.id}`,
      icon: Clapperboard,
      text: format(n.storyReady, { moment: messages.moments[story.moment], date: storyDate(story.createdAt) }),
      cta: n.storyReadyCta,
      href: storyHref(story.id)
    }))
  ];

  return (
    <>
      <span className={screen.eyebrow}>{n.eyebrow}</span>
      <h1 className={screen.title}>{n.title}</h1>
      <p className={screen.description}>{n.intro}</p>
      {items.length ? (
        <ul className={styles.news}>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.key}>
                <Link className={styles.newsItem} href={item.href}>
                  <span className={styles.newsIcon}>
                    <Icon aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{item.text}</strong>
                    <span className={styles.newsCta}>{item.cta}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${screen.note} ${screen.section}`}>{n.empty}</p>
      )}
    </>
  );
}
