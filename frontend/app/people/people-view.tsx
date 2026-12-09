"use client";

import { MAX_SHARED_FRIENDS, type StoryResponse } from "@sffl/shared";
import { Mail } from "lucide-react";
import { useState } from "react";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { format } from "../lib/messages";
import { initial } from "../lib/shared";
import { StoryGate } from "../story/story-gate";
import { FriendsSection } from "./friends-section";
import styles from "./people.module.css";
import { SharedBuilder } from "./shared-builder";
import { INVITE_FORM_ID, SHARED_NEXT_STEP_ID, SharedSection } from "./shared-section";

/** "Moji ljudi": the crew of the shared moment, invites and photos with friends. */
export function PeopleView() {
  return (
    <div className={screen.page}>
      <StoryGate requireCreate={false}>{(data) => <People data={data} />}</StoryGate>
    </div>
  );
}

/**
 * Scrolls an element into view, moves the focus to it (to its first field for a form) and marks it for a moment
 * (`data-attention`), so the tap visibly does something even when the element is already on screen.
 */
function reveal(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
  (target.querySelector("input") ?? target).focus({ preventScroll: true });
  delete target.dataset.attention;
  void target.offsetWidth; // restart the highlight when tapped again
  target.dataset.attention = "";
  window.setTimeout(() => delete target.dataset.attention, ATTENTION_MS);
}

const ATTENTION_MS = 1600;

function People({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const p = messages.people;
  const [building, setBuilding] = useState(false);
  const mine = data.shared.mine;
  const friends = mine?.participants.filter((person) => person.role === "FRIEND") ?? [];
  const invited = mine?.invites.filter((invite) => invite.status === "PENDING") ?? [];
  const freeSlots = mine ? mine.slotsLeft : MAX_SHARED_FRIENDS - friends.length;
  const me = data.shared.username ?? p.you;

  /**
   * An empty place in the crew leads to the next step: the invite field, the shared-moment sheet, or the section that
   * says what is still missing (a story with all three frames, a username).
   */
  function addFriend() {
    if (mine) reveal(INVITE_FORM_ID);
    else if (data.shared.unlocked && data.shared.username) setBuilding(true);
    else reveal(SHARED_NEXT_STEP_ID);
  }

  return (
    <>
      <span className={screen.eyebrow}>{p.eyebrow}</span>
      <h1 className={screen.title}>{p.title}</h1>
      <p className={screen.description}>{p.intro}</p>

      <FriendsSection />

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
          {invited.map((invite) => {
            const label = format(p.invited, { name: invite.label });
            return (
              <li key={invite.id} className={`${styles.avatar} ${styles.avatarInvited}`} title={label}>
                <Mail aria-hidden="true" />
                <span className="visually-hidden">{label}</span>
              </li>
            );
          })}
          {Array.from({ length: Math.max(0, freeSlots) }, (_, index) => (
            <li key={`empty-${index}`}>
              <button
                className={`${styles.avatar} ${styles.avatarEmpty} ${styles.avatarAdd}`}
                type="button"
                aria-label={messages.shared.inviteLabel}
                title={messages.shared.inviteLabel}
                onClick={addFriend}
              >
                +
              </button>
            </li>
          ))}
        </ul>
        <p>{format(p.crewText, { count: MAX_SHARED_FRIENDS })}</p>
      </section>

      <SharedSection shared={data.shared} onStart={() => setBuilding(true)} />

      {building ? <SharedBuilder currentAge={data.currentAge} onClose={() => setBuilding(false)} /> : null}
    </>
  );
}
