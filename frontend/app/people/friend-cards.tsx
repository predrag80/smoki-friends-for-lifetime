"use client";

import { MAX_FRIENDS, type FriendAcceptResponse, type FriendDto, type FriendsResponse } from "@sffl/shared";
import { UserPlus, UserRound } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { apiFetch } from "../lib/api";
import { filmWithHref, useFriendsAction } from "../lib/friends";
import { errorMessage, format } from "../lib/messages";
import { initial } from "../lib/shared";
import { newStoryHref } from "../lib/story-links";
import styles from "./friend-cards.module.css";

/** Places shown on the friends card; a larger circle ends with "+N". */
const SLOTS = 4;

function RedCard({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <div className={styles.red}>
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.text}>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div className={styles.actions}>{children}</div>
    </div>
  );
}

/** "Neko ti nedostaje?" (client design): leads to inviting a friend. */
export function MissingFriendCard() {
  const s = useMessages().messages.story;
  return (
    <RedCard icon={<UserPlus strokeWidth={1.8} />} title={s.missingTitle} text={s.missingText}>
      <Link className={screen.yellow} href="/people">
        {s.missingCta}
      </Link>
    </RedCard>
  );
}

type IncomingInvitesProps = {
  invites: FriendsResponse["incoming"];
  /** Shown when nobody is waiting for an answer. */
  fallback?: ReactNode;
  /** The home screen shows one invite at a time. */
  max?: number;
};

/** "Marko te zove" with DA / NE for every invite to this account; after DA, the two ways on. */
export function IncomingInvites({ invites, fallback = null, max = invites.length }: IncomingInvitesProps) {
  const { messages } = useMessages();
  const f = messages.friends;
  const [connected, setConnected] = useState<FriendDto | null>(null);
  const answer = useFriendsAction(
    ({ id, action }: { id: string; action: "accept" | "decline" }) =>
      apiFetch<FriendAcceptResponse | undefined>(`/friends/invites/${id}/${action}`, { method: "POST" }),
    (result) => setConnected(result?.friend ?? null)
  );

  if (connected) return <FriendBridge friend={connected} onClose={() => setConnected(null)} />;
  if (invites.length === 0) return <>{fallback}</>;
  return (
    <div className={screen.stack}>
      {invites.slice(0, max).map((invite) => (
        <RedCard key={invite.id} icon={initial(invite.from)} title={format(f.incomingCall, { from: invite.from })} text={f.incomingText}>
          <div className={screen.two}>
            <button
              className={`${screen.primary} ${styles.yes}`}
              type="button"
              aria-label={`${f.yes}: ${f.accept} (${invite.from})`}
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: invite.id, action: "accept" })}
            >
              {f.yes}
            </button>
            <button
              className={screen.yellow}
              type="button"
              aria-label={`${f.no}: ${f.decline} (${invite.from})`}
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: invite.id, action: "decline" })}
            >
              {f.no}
            </button>
          </div>
        </RedCard>
      ))}
      {answer.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, answer.error)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Tvoji prijatelji 2 / 20" with the first places of the circle: friends by their initial (their photos are private),
 * then people who have not answered yet, then empty places. With `href` the card leads there.
 */
export function FriendSlots({ friends, invites, href }: Pick<FriendsResponse, "friends" | "invites"> & { href?: string }) {
  const { messages } = useMessages();
  const f = messages.friends;
  // An open link has no name yet, and may not have been sent to anyone.
  const open = invites.filter((invite) => invite.status === "PENDING" && invite.channel !== "LINK");
  const people = [
    ...friends.map((friend) => ({ id: friend.userId, name: friend.name, waiting: false })),
    ...open.map((invite) => ({ id: invite.id, name: invite.label, waiting: true }))
  ];
  const shown = people.length > SLOTS ? people.slice(0, SLOTS - 1) : people;
  const more = people.length - shown.length;

  const content = (
    <>
      <span className={styles.tag}>{format(f.circleCount, { count: friends.length, max: MAX_FRIENDS })}</span>
      <span className={styles.slots}>
        {shown.map((person) => (
          <span key={person.id} className={person.waiting ? `${styles.person} ${styles.waiting}` : styles.person}>
            <span className={styles.taken} aria-hidden="true">
              {initial(person.name)}
            </span>
            <span className={styles.name}>
              {person.name.replace(/^@/, "")}
              {person.waiting ? <span className="visually-hidden"> ({f.statuses.PENDING})</span> : null}
            </span>
          </span>
        ))}
        {more > 0 ? (
          <span className={styles.person}>
            <span className={styles.more}>+{more}</span>
          </span>
        ) : null}
        {Array.from({ length: Math.max(0, SLOTS - people.length) }, (_, index) => (
          <span key={index} className={styles.person} aria-hidden="true">
            <span className={styles.empty}>
              <UserRound strokeWidth={2} />
            </span>
          </span>
        ))}
      </span>
      {people.length === 0 ? <span className={styles.none}>{messages.story.planNoFriends}</span> : null}
    </>
  );
  return href ? (
    <Link className={styles.circle} href={href}>
      {content}
    </Link>
  ) : (
    <div className={styles.circle}>{content}</div>
  );
}

/**
 * Right after connecting (client document, page 7): two equal ways on, without waiting for the other to start a film.
 * The film with the new friend is the main one; both stay visible without scrolling. Inside another screen it can be
 * closed (the next invite may be waiting behind it); on the invite page it leads to the home screen.
 */
export function FriendBridge({ friend, onClose }: { friend: FriendDto; onClose?: () => void }) {
  const { messages } = useMessages();
  const f = messages.friends;
  return (
    <div className={screen.stack} role="status">
      <h2 className={screen.sectionTitle}>{f.bridgeTitle}</h2>
      <p className={screen.description}>{format(f.bridgeText, { name: friend.name })}</p>
      <Link className={screen.primary} href={filmWithHref(friend.userId)}>
        {format(f.bridgeTogether, { name: friend.name })}
      </Link>
      <Link className={screen.secondary} href={newStoryHref}>
        {f.bridgeSolo}
      </Link>
      {onClose ? (
        <button className={screen.textButton} type="button" onClick={onClose}>
          {messages.story.close}
        </button>
      ) : (
        <Link className={screen.textButton} href="/">
          {f.bridgeHome}
        </Link>
      )}
    </div>
  );
}
