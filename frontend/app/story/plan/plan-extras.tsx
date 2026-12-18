"use client";

import { MAX_FILM_FRIENDS } from "@sffl/shared";
import { RefreshCw, UserRound } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { useMessages } from "../../components/messages-provider";
import { useFriends } from "../../lib/friends";
import { format } from "../../lib/messages";
import { PHOTO_ACCEPT } from "../../lib/photo-upload";
import { initial } from "../../lib/shared";
import styles from "./plan.module.css";

type PlanPhotoProps = { image: string; pending: boolean; onFile: (file: File | undefined) => void };

/** The photo of the story; another one is uploaded right here, so the chosen years and scenes stay. */
export function PlanPhoto({ image, pending, onFile }: PlanPhotoProps) {
  const { messages } = useMessages();
  const s = messages.story;
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={styles.photo} disabled={pending} onClick={() => input.current?.click()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
        <img src={image} alt={s.photoAlt} />
        <span role="status">{pending ? s.uploading : s.replacePhoto}</span>
        <RefreshCw aria-hidden="true" strokeWidth={2.6} />
      </button>
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        accept={PHOTO_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          onFile(file);
        }}
      />
    </>
  );
}

/**
 * Who is on the film besides the author; choosing friends has its own screen. Without friends on the film the text
 * says whether the user has none at all or has not chosen any (nothing until the circle is known).
 */
export function PlanFriends({ names, href }: { names: string[]; href: string }) {
  const { messages } = useMessages();
  const s = messages.story;
  const circle = useFriends();
  const empty = !circle.data ? " " : circle.data.friends.length ? s.planNoFriendsChosen : s.planNoFriends;
  return (
    <Link className={styles.friends} href={href}>
      <span className={styles.tag}>{format(s.planFriends, { count: names.length, max: MAX_FILM_FRIENDS })}</span>
      <span className={styles.slots} aria-hidden="true">
        {Array.from({ length: MAX_FILM_FRIENDS }, (_, index) =>
          names[index] ? (
            <span key={index} className={styles.slotTaken}>
              {initial(names[index])}
            </span>
          ) : (
            <span key={index} className={styles.slot}>
              <UserRound strokeWidth={2} />
            </span>
          )
        )}
      </span>
      <span className={styles.friendNames}>
        {names.length ? format(messages.together.withNames, { names: names.join(", ") }) : empty}
      </span>
    </Link>
  );
}
