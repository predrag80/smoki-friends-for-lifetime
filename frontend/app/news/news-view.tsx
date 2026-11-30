"use client";

import { lifePeriods, type StoryResponse } from "@sffl/shared";
import { Clapperboard, UserPlus, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import styles from "../films/library.module.css";
import { format } from "../lib/messages";
import { momentFor } from "../lib/story";
import { StoryGate } from "../story/story-gate";

type NewsItem = { key: string; icon: LucideIcon; text: string; cta: string; href: string };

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
  const storyReady = lifePeriods.every((period) => {
    const moment = momentFor(data, period);
    return !moment || (moment.photoUrl && !moment.pending);
  }) && data.moments.some((moment) => moment.photoUrl);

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
    ...(storyReady ? [{ key: "story", icon: Clapperboard, text: n.storyReady, cta: n.storyReadyCta, href: "/story/result" }] : [])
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
