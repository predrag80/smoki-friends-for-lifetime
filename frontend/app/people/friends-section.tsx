"use client";

import { MAX_FRIENDS, type FriendDto, type FriendsResponse, type InviteFriendResponse, type MeResponse } from "@sffl/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link2, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { TextField } from "../components/text-field";
import { apiFetch, errorCode } from "../lib/api";
import { filmWithHref, useFriends, useFriendsAction } from "../lib/friends";
import { errorMessage, format } from "../lib/messages";
import { formatShortDateTime, initial, parseInviteTarget } from "../lib/shared";
import { FriendSlots, IncomingInvites } from "./friend-cards";
import styles from "./people.module.css";

/** "Moj krug prijatelja" (client document of 2026-12-09): friends, invites and the consent for films with friends. */
export function FriendsSection() {
  const { messages } = useMessages();
  const f = messages.friends;
  const friends = useFriends();

  if (friends.isError && !friends.data) {
    return (
      <p className={screen.error} role="alert">
        {errorMessage(messages, errorCode(friends.error))}
      </p>
    );
  }
  if (!friends.data) return <p className={screen.mini}>{f.loading}</p>;
  const data = friends.data;

  return (
    <section className={`${screen.section} ${styles.friends}`} aria-labelledby="friends-title">
      <h2 id="friends-title" className={screen.sectionTitle}>
        {f.title}
      </h2>
      <p className={screen.description}>{f.intro}</p>
      {data.filmsAllowed ? null : <FilmsConsent />}
      <IncomingInvites invites={data.incoming} />
      {data.friends.length === 0 ? (
        <>
          <FriendSlots friends={[]} invites={data.invites} />
          <p className={screen.mini}>{f.empty}</p>
        </>
      ) : (
        <div className={styles.circle}>
          <p className={styles.circleCount}>{format(f.circleCount, { count: data.friends.length, max: MAX_FRIENDS })}</p>
          <ul className={styles.people}>
            {data.friends.map((friend) => (
              <FriendRow key={friend.userId} friend={friend} filmsAllowed={data.filmsAllowed} />
            ))}
          </ul>
        </div>
      )}
      {data.placesLeft > 0 ? (
        <>
          <FriendInviteForm />
          <FriendLinkInvite />
          <p className={screen.mini}>{format(f.placesLeft, { count: data.placesLeft })}</p>
        </>
      ) : (
        <p className={screen.mini}>{errorMessage(messages, "FRIENDS_LIMIT_REACHED")}</p>
      )}
      {data.invites.length > 0 ? <SentInvites invites={data.invites} /> : null}
    </section>
  );
}

export function FilmsConsent() {
  const { messages } = useMessages();
  const f = messages.friends;
  const queryClient = useQueryClient();
  const grant = useFriendsAction(
    () => apiFetch<MeResponse>("/me/consents", { method: "POST", body: { type: "FRIENDS_AI", granted: true } }),
    (me) => queryClient.setQueryData(["me"], me)
  );
  return (
    <div className={screen.card}>
      <p className={styles.label}>{f.consentTitle}</p>
      <p className={screen.mini}>{f.consentText}</p>
      <button
        className={screen.primary}
        type="button"
        disabled={grant.isPending}
        onClick={() => grant.mutate()}
      >
        {f.consentGrant}
      </button>
      {grant.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, grant.error)}
        </p>
      ) : null}
    </div>
  );
}

function FriendRow({ friend, filmsAllowed }: { friend: FriendDto; filmsAllowed: boolean }) {
  const { messages } = useMessages();
  const f = messages.friends;
  const [asking, setAsking] = useState(false);
  const remove = useFriendsAction(() => apiFetch(`/friends/${encodeURIComponent(friend.userId)}`, { method: "DELETE" }));

  return (
    <li>
      <span className={styles.avatar} aria-hidden="true">
        {initial(friend.name)}
      </span>
      <span className={styles.personName}>
        {friend.name}
        <span className={screen.mini}> · {friend.ready ? f.ready : f.notReady}</span>
      </span>
      {friend.ready && filmsAllowed ? (
        <Link className={styles.linkButton} href={filmWithHref(friend.userId)}>
          {f.makeFilm}
        </Link>
      ) : null}
      {asking ? null : (
        <button className={styles.linkButton} type="button" onClick={() => setAsking(true)}>
          {f.remove}
        </button>
      )}
      {asking ? (
        <div className={styles.removeBox} role="alertdialog" aria-label={f.remove}>
          <p>{format(f.removeConfirm, { name: friend.name })}</p>
          <div className={screen.two}>
            <button className={screen.primary} type="button" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {f.removeYes}
            </button>
            <button className={screen.secondary} type="button" disabled={remove.isPending} onClick={() => setAsking(false)}>
              {f.removeCancel}
            </button>
          </div>
          {remove.error ? (
            <p className={screen.error} role="alert">
              {errorMessage(messages, remove.error)}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function FriendInviteForm() {
  const { messages } = useMessages();
  const f = messages.friends;
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [sent, setSent] = useState(false);
  const send = useFriendsAction((body: NonNullable<ReturnType<typeof parseInviteTarget>>) =>
    apiFetch("/friends/invites", { method: "POST", body })
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSent(false);
    const target = parseInviteTarget(value);
    setFieldError(target ? undefined : "inviteTargetInvalid");
    if (!target) return;
    send.mutate(target, {
      onSuccess: () => {
        setValue("");
        setSent(true);
      }
    });
  }

  return (
    <form className={screen.stack} onSubmit={onSubmit} noValidate>
      <TextField
        label={f.inviteLabel}
        value={value}
        onChange={(next) => {
          setValue(next);
          setSent(false);
        }}
        hint={f.inviteHint}
        error={fieldError ?? send.error ?? undefined}
        maxLength={254}
      />
      {sent ? <p className={screen.mini}>{f.inviteSent}</p> : null}
      <button className={screen.primary} type="submit" disabled={send.isPending}>
        <UserPlus aria-hidden="true" />
        {send.isPending ? f.inviteSending : f.inviteSend}
      </button>
    </form>
  );
}

/** Invite through Viber, WhatsApp, SMS…: a one-time link, connecting the first account that accepts it. */
function FriendLinkInvite() {
  const { messages } = useMessages();
  const f = messages.friends;
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const create = useFriendsAction(() =>
    apiFetch<InviteFriendResponse>("/friends/invites", { method: "POST", body: { link: true } })
  );

  if (!url) {
    return (
      <div className={screen.stack}>
        <p className={screen.mini}>{f.linkInviteHint}</p>
        <button
          className={screen.secondary}
          type="button"
          disabled={create.isPending}
          onClick={() => {
            setCopied(false);
            create.mutate(undefined, { onSuccess: (answer) => setUrl(answer.url) });
          }}
        >
          <Link2 aria-hidden="true" />
          {create.isPending ? f.linkInviteCreating : f.linkInviteButton}
        </button>
        {create.error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, create.error)}
          </p>
        ) : null}
      </div>
    );
  }

  const message = `${f.linkInviteText} ${url}`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.linkPanel} role="status">
      <p className={styles.label}>{f.linkInviteTitle}</p>
      <input
        className={styles.linkField}
        readOnly
        value={url}
        aria-label={f.linkInviteTitle}
        onFocus={(event) => event.target.select()}
      />
      <p className={screen.mini}>{f.linkInviteNote}</p>
      {canShare ? (
        <button
          className={screen.primary}
          type="button"
          onClick={() => void navigator.share({ title: f.linkInviteTitle, text: f.linkInviteText, url }).catch(() => undefined)}
        >
          <Share2 aria-hidden="true" />
          {f.linkInviteShare}
        </button>
      ) : null}
      <div className={styles.linkApps}>
        <a className={screen.secondary} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
        <a className={screen.secondary} href={`viber://forward?text=${encodeURIComponent(message)}`}>
          Viber
        </a>
        <a className={screen.secondary} href={`sms:?&body=${encodeURIComponent(message)}`}>
          SMS
        </a>
      </div>
      <button className={screen.secondary} type="button" onClick={() => void copy()}>
        {copied ? f.linkInviteCopied : f.linkInviteCopy}
      </button>
      <button className={styles.linkButton} type="button" onClick={() => setUrl(null)}>
        {f.linkInviteDone}
      </button>
    </div>
  );
}

/**
 * Invites of this account. A link is listed as soon as it is made; whether it was sent to anyone is not known, so it
 * never says "poslat" or "čeka odgovor".
 */
function SentInvites({ invites }: { invites: FriendsResponse["invites"] }) {
  const { messages } = useMessages();
  const f = messages.friends;
  const cancel = useFriendsAction((id: string) => apiFetch(`/friends/invites/${id}`, { method: "DELETE" }));
  return (
    <div className={screen.stack}>
      <p className={styles.label}>{f.invitesTitle}</p>
      <ul className={styles.people}>
        {invites.map((invite) => (
          <li key={invite.id}>
            <span className={styles.personName}>
              {invite.label || f.inviteLink}
              <span className={screen.mini}>
                {" · "}
                {(invite.problem && f.problems[invite.problem]) ||
                  (invite.channel === "LINK" && invite.status === "PENDING" ? f.inviteLinkOpen : f.statuses[invite.status])}
                {invite.status === "PENDING" ? ` · ${format(f.inviteExpires, { date: formatShortDateTime(invite.expiresAt) })}` : ""}
              </span>
            </span>
            {invite.status === "PENDING" ? (
              <button className={styles.linkButton} type="button" disabled={cancel.isPending} onClick={() => cancel.mutate(invite.id)}>
                {f.cancelInvite}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
