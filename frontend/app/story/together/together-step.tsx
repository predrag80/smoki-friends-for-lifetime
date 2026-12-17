"use client";

import { MAX_FILM_FRIENDS, type FriendsResponse, type SmokiMoment, type StoryResponse } from "@sffl/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useMessages } from "../../components/messages-provider";
import { MomentPicker } from "../../components/moment-picker";
import screen from "../../components/screen.module.css";
import { apiFetch, errorCode } from "../../lib/api";
import { errorMessage, format } from "../../lib/messages";
import { initial } from "../../lib/shared";
import { planHref } from "../../lib/story-links";
import { FilmsConsent, friendsQueryKey } from "../../people/friends-section";
import peopleStyles from "../../people/people.module.css";
import { StoryGate } from "../story-gate";
import styles from "../story.module.css";

type TogetherProps = { chosen: string[]; initialMoment: SmokiMoment | null };

/** The author chooses up to MAX_FILM_FRIENDS ready friends and a moment; the plan with the frames follows. */
export function TogetherStep({ chosen, initialMoment }: TogetherProps) {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate>{(data) => <Together data={data} chosen={chosen} initialMoment={initialMoment} />}</StoryGate>
    </div>
  );
}

function Together({ data, chosen, initialMoment }: TogetherProps & { data: StoryResponse }) {
  const { messages } = useMessages();
  const t = messages.together;
  const router = useRouter();
  const friends = useQuery({ queryKey: friendsQueryKey, queryFn: () => apiFetch<FriendsResponse>("/friends") });
  const [picked, setPicked] = useState<string[]>(chosen.slice(0, MAX_FILM_FRIENDS));
  const [moment, setMoment] = useState<SmokiMoment | null>(initialMoment);

  if (friends.isError) {
    return (
      <p className={screen.error} role="alert">
        {errorMessage(messages, errorCode(friends.error))}
      </p>
    );
  }
  if (!friends.data) return <p className={screen.mini}>{t.loading}</p>;
  const ready = friends.data.friends.filter((friend) => friend.ready);
  const selected = picked.filter((id) => ready.some((friend) => friend.userId === id));
  const limitReached = data.groupStoriesLeft <= 0;

  function toggle(userId: string) {
    setPicked((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : current.length < MAX_FILM_FRIENDS
          ? [...current, userId]
          : current
    );
  }

  return (
    <>
      <span className={screen.eyebrow}>{t.eyebrow}</span>
      <h1 className={screen.title}>{t.title}</h1>
      <p className={screen.description}>{format(t.intro, { count: MAX_FILM_FRIENDS })}</p>

      {friends.data.filmsAllowed ? null : <FilmsConsent />}

      {ready.length === 0 ? (
        <div className={screen.stack}>
          <p className={screen.note}>{t.noReady}</p>
          <Link className={screen.secondary} href="/people">
            {t.toPeople}
          </Link>
        </div>
      ) : (
        <fieldset className={screen.stack}>
          <legend className={peopleStyles.label}>{format(t.max, { count: MAX_FILM_FRIENDS })}</legend>
          <ul className={peopleStyles.people}>
            {ready.map((friend) => {
              const checked = selected.includes(friend.userId);
              return (
                <li key={friend.userId}>
                  <label className={styles.friendChoice}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && selected.length >= MAX_FILM_FRIENDS}
                      onChange={() => toggle(friend.userId)}
                    />
                    <span className={peopleStyles.avatar} aria-hidden="true">
                      {initial(friend.name)}
                    </span>
                    <span className={peopleStyles.personName}>{friend.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <section className={screen.section} aria-labelledby="together-moment">
        <h2 id="together-moment" className={screen.sectionTitle}>
          {t.momentTitle}
        </h2>
        <MomentPicker value={moment} onChange={setMoment} />
      </section>

      <div className={`${styles.narrowAction} ${screen.stack}`}>
        {data.sourcePhoto ? null : (
          <Link className={screen.secondary} href="/story/photo">
            {t.needPhoto}
          </Link>
        )}
        {limitReached ? (
          <p className={screen.note}>{format(t.limit, { count: data.limits.groupStoriesPerDay })}</p>
        ) : (
          <p className={screen.mini}>{format(t.left, { count: data.groupStoriesLeft })}</p>
        )}
        <button
          className={screen.primary}
          type="button"
          disabled={!moment || selected.length === 0 || limitReached || !data.sourcePhoto || !friends.data.filmsAllowed}
          onClick={() => moment && router.push(planHref(moment, selected))}
        >
          {t.next}
        </button>
      </div>
    </>
  );
}
