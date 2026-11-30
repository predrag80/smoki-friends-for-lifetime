"use client";

import { MAX_SHARED_FRIENDS, type StoryResponse } from "@sffl/shared";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { initial } from "../lib/shared";
import { StoryGate } from "../story/story-gate";
import styles from "./people.module.css";
import { SharedSection } from "./shared-section";

/** "Moji ljudi": the crew of the shared moment, invites and photos with friends. */
export function PeopleView() {
  return (
    <div className={screen.page}>
      <StoryGate requireCreate={false}>{(data) => <People data={data} />}</StoryGate>
    </div>
  );
}

function People({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const p = messages.people;
  const friends = data.shared.mine?.participants.filter((person) => person.role === "FRIEND") ?? [];
  const me = data.shared.username ?? p.you;

  return (
    <>
      <span className={screen.eyebrow}>{p.eyebrow}</span>
      <h1 className={screen.title}>{p.title}</h1>
      <p className={screen.description}>{p.intro}</p>

      <section className={styles.crew} aria-labelledby="crew-title">
        <h2 id="crew-title">{p.crewTitle}</h2>
        <ul className={styles.crewAvatars}>
          <li className={`${styles.avatar} ${styles.avatarSelf}`} title={me}>
            {initial(me)}
          </li>
          {friends.map((person, index) => (
            <li key={`${person.name}-${index}`} className={styles.avatar} title={person.name ?? undefined}>
              {initial(person.name)}
            </li>
          ))}
          {Array.from({ length: Math.max(0, MAX_SHARED_FRIENDS - friends.length) }, (_, index) => (
            <li key={`empty-${index}`} className={`${styles.avatar} ${styles.avatarEmpty}`} aria-hidden="true">
              +
            </li>
          ))}
        </ul>
        <p>{format(p.crewText, { count: MAX_SHARED_FRIENDS })}</p>
      </section>

      <SharedSection shared={data.shared} currentAge={data.currentAge} />
    </>
  );
}
