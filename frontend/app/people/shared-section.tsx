"use client";

import type {
  IncomingInvite,
  InviteFriendResponse,
  SharedMomentDto,
  SharedSection as SharedSectionData
} from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2, Mail, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { FilmPlayer, FilmStatus } from "../components/film-player";
import { FilmShare } from "../components/film-share";
import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { TextField } from "../components/text-field";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage, format } from "../lib/messages";
import { formatShortDateTime, initial, parseInviteTarget, sharedWhen } from "../lib/shared";
import { storyQueryKey } from "../lib/story";
import styles from "./people.module.css";

/** Targets of the crew card's empty places (see PeopleView): the invite form, or the note on what is still missing. */
export const INVITE_FORM_ID = "invite-friend";
export const SHARED_NEXT_STEP_ID = "shared-next-step";

/** Runs an action against the API, refreshes the story and keeps the last error code. */
function useStoryAction<T = void>(run: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: run,
    onMutate: () => setError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: storyQueryKey }),
    onError: (failure) => setError(errorCode(failure))
  });
  return { ...mutation, error };
}

/** Button that asks once more before an action that cannot be undone. */
function ConfirmAction(props: { label: string; confirmLabel: string; text: string; pending: boolean; onConfirm: () => void }) {
  const { messages } = useMessages();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button className={screen.textButton} type="button" onClick={() => setAsking(true)}>
        {props.label}
      </button>
    );
  }
  return (
    <div className={styles.confirmBox}>
      <p>{props.text}</p>
      <button className={styles.danger} type="button" disabled={props.pending} onClick={props.onConfirm}>
        {props.confirmLabel}
      </button>
      <button className={screen.textButton} type="button" onClick={() => setAsking(false)}>
        {messages.shared.cancel}
      </button>
    </div>
  );
}

/**
 * The owner sees the generation progress; friends only see finished photos (the previous photo stays while a new
 * version is made, or a calm note before the first one).
 */
function SharedPhoto({ moment }: { moment: SharedMomentDto }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  const showProgress = moment.isOwner && moment.pending;
  return (
    <>
      <div className={styles.photo}>
        {moment.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
          <img src={moment.photoUrl} alt={format(sh.photoAlt, { scene: moment.scene.title })} />
        ) : null}
        {showProgress ? (
          <div className={styles.overlay} role="status">
            <span className={screen.spinner} aria-hidden="true" />
            <p>{sh.pending}</p>
            <p className={screen.mini}>{sh.pendingHint}</p>
          </div>
        ) : null}
        {!showProgress && !moment.photoUrl ? (
          <div className={styles.overlay}>
            <p>{moment.isOwner ? (moment.error ? errorMessage(messages, moment.error) : sh.waiting) : sh.friendComing}</p>
          </div>
        ) : null}
      </div>
      {/* The group film (phase 5) under the photo, for everyone on it. */}
      {moment.film ? (
        <div className={styles.groupFilm}>
          {moment.film.videoUrl ? (
            <FilmPlayer film={moment.film} label={format(messages.film.player, { title: messages.film.groupTitle })} />
          ) : null}
          <FilmStatus film={moment.film} canRetry={moment.isOwner} />
          <FilmShare film={moment.film} filename="smoki-zajednicki-film" owner={moment.isOwner} />
        </div>
      ) : null}
    </>
  );
}

function SceneHeading({ moment }: { moment: SharedMomentDto }) {
  const { messages } = useMessages();
  return (
    <div>
      <h3 className={styles.scene}>{moment.scene.title}</h3>
      <p className={screen.mini}>
        {messages.story.periods[moment.period]} · {sharedWhen(messages, moment.period, moment.targetAge)}
      </p>
    </div>
  );
}

function People({ moment }: { moment: SharedMomentDto }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  // The owner may remove a friend (e.g. someone else accepted a link invite); asked once more on the page itself.
  const [asking, setAsking] = useState<string | null>(null);
  const remove = useStoryAction((id: string) => apiFetch(`/shared/participants/${id}`, { method: "DELETE" }));

  return (
    <div>
      <p className={styles.label}>{sh.people}</p>
      <ul className={styles.people}>
        {moment.participants.map((person, index) => (
          <li key={`${person.name}-${index}`}>
            <span className={person.isMe ? `${styles.avatar} ${styles.avatarSelf}` : styles.avatar} aria-hidden="true">
              {initial(person.name)}
            </span>
            <span className={styles.personName}>
              {person.name}
              {person.role === "OWNER" ? ` · ${sh.owner}` : ""}
              {person.isMe ? ` (${sh.me})` : ""}
            </span>
            {person.id && asking !== person.id ? (
              <button className={styles.linkButton} type="button" onClick={() => setAsking(person.id)}>
                {sh.removeFriend}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {asking ? (
        <div className={styles.removeBox} role="alertdialog" aria-label={sh.removeFriend}>
          <p>
            {format(sh.removeFriendConfirm, {
              name: moment.participants.find((person) => person.id === asking)?.name ?? ""
            })}
          </p>
          <div className={screen.two}>
            <button
              className={screen.primary}
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate(asking, { onSuccess: () => setAsking(null) })}
            >
              {sh.removeFriendYes}
            </button>
            <button className={screen.secondary} type="button" disabled={remove.isPending} onClick={() => setAsking(null)}>
              {sh.removeFriendCancel}
            </button>
          </div>
          {remove.error ? (
            <p className={screen.error} role="alert">
              {errorMessage(messages, remove.error)}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function InviteForm() {
  const { messages } = useMessages();
  const sh = messages.shared;
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [sent, setSent] = useState(false);
  const send = useStoryAction((body: NonNullable<ReturnType<typeof parseInviteTarget>>) =>
    apiFetch("/shared/invites", { method: "POST", body })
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
    <form id={INVITE_FORM_ID} className={screen.stack} onSubmit={onSubmit} noValidate>
      <TextField
        label={sh.inviteLabel}
        value={value}
        onChange={(next) => {
          setValue(next);
          setSent(false);
        }}
        hint={sh.inviteHint}
        error={fieldError ?? send.error ?? undefined}
        maxLength={254}
      />
      {sent ? <p className={screen.mini}>{sh.inviteSent}</p> : null}
      <button className={screen.primary} type="submit" disabled={send.isPending}>
        <UserPlus aria-hidden="true" />
        {send.isPending ? sh.inviteSending : sh.inviteSend}
      </button>
    </form>
  );
}

/**
 * Invite through Viber, WhatsApp, SMS… (decided 2026-12-07): a one-time link, accepted by the first account that opens
 * it; the age rules are checked then, as for an email invite. The link is shown only once.
 */
function LinkInvite({ canCreate }: { canCreate: boolean }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const create = useStoryAction(() =>
    apiFetch<InviteFriendResponse>("/shared/invites", { method: "POST", body: { link: true } })
  );

  function onCreate() {
    setCopied(false);
    create.mutate(undefined, { onSuccess: (answer) => setUrl((answer as InviteFriendResponse).url) });
  }

  if (!url) {
    if (!canCreate) return null;
    return (
      <div className={screen.stack}>
        <p className={screen.mini}>{sh.linkInviteHint}</p>
        <button className={screen.secondary} type="button" disabled={create.isPending} onClick={onCreate}>
          <Link2 aria-hidden="true" />
          {create.isPending ? sh.linkInviteCreating : sh.linkInviteButton}
        </button>
        {create.error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, create.error)}
          </p>
        ) : null}
      </div>
    );
  }

  const message = `${sh.linkInviteText} ${url}`;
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
      <p className={styles.label}>{sh.linkInviteTitle}</p>
      <input className={styles.linkField} readOnly value={url} aria-label={sh.linkInviteTitle} onFocus={(event) => event.target.select()} />
      <p className={screen.mini}>{sh.linkInviteNote}</p>
      {canShare ? (
        <button
          className={screen.primary}
          type="button"
          onClick={() => void navigator.share({ title: sh.linkInviteTitle, text: sh.linkInviteText, url }).catch(() => undefined)}
        >
          <Share2 aria-hidden="true" />
          {sh.linkInviteShare}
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
        {copied ? sh.linkInviteCopied : sh.linkInviteCopy}
      </button>
      <button className={styles.linkButton} type="button" onClick={() => setUrl(null)}>
        {sh.linkInviteDone}
      </button>
    </div>
  );
}

function MyMoment({ moment }: { moment: SharedMomentDto }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  const cancel = useStoryAction((id: string) => apiFetch(`/shared/invites/${id}`, { method: "DELETE" }));
  const regenerate = useStoryAction(() => apiFetch("/shared/regenerate", { method: "POST" }));
  const remove = useStoryAction(() => apiFetch("/shared", { method: "DELETE" }));
  const friends = moment.participants.filter((person) => person.role === "FRIEND").length;
  const error = cancel.error ?? regenerate.error ?? remove.error;

  return (
    <article className={styles.momentCard}>
      <SharedPhoto moment={moment} />
      <div className={styles.momentBody}>
        <SceneHeading moment={moment} />
        <People moment={moment} />

        {friends > 0 && !moment.pending ? (
          moment.generationsLeft > 0 ? (
            <button className={screen.secondary} type="button" disabled={regenerate.isPending} onClick={() => regenerate.mutate()}>
              {sh.regenerate} ({format(sh.left, { count: moment.generationsLeft })})
            </button>
          ) : (
            <p className={screen.mini}>{messages.story.limitReached}</p>
          )
        ) : null}

        {moment.invites.length > 0 ? (
          <div>
            <p className={styles.label}>{sh.invitesTitle}</p>
            <ul className={styles.invites}>
              {moment.invites.map((invite) => (
                <li key={invite.id}>
                  <span className={styles.avatar} aria-hidden="true">
                    {invite.channel === "LINK" ? <Link2 /> : <Mail />}
                  </span>
                  <span className={styles.inviteText}>
                    <strong>{invite.channel === "LINK" ? sh.linkInviteLabel : invite.label}</strong>
                    <span className={screen.mini}>
                      {invite.status === "EXPIRED"
                        ? sh.inviteExpired
                        : format(sh.inviteExpires, { date: formatShortDateTime(invite.expiresAt) })}
                    </span>
                    {invite.problem ? (
                      <span className={styles.problem}>
                        {sh.inviteProblems[invite.problem] ?? errorMessage(messages, invite.problem)}
                      </span>
                    ) : null}
                  </span>
                  <button className={styles.linkButton} type="button" disabled={cancel.isPending} onClick={() => cancel.mutate(invite.id)}>
                    {sh.cancelInvite}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {moment.slotsLeft > 0 ? (
          <>
            <p className={screen.mini}>{format(sh.slotsLeft, { count: moment.slotsLeft })}</p>
            <InviteForm />
          </>
        ) : (
          <p className={screen.mini}>{sh.full}</p>
        )}
        {/* Outside the condition: a link that takes the last place stays visible until the owner has shared it. */}
        <LinkInvite canCreate={moment.slotsLeft > 0} />

        {error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, error)}
          </p>
        ) : null}

        <ConfirmAction
          label={sh.remove}
          confirmLabel={sh.removeConfirm}
          text={sh.removeText}
          pending={remove.isPending}
          onConfirm={() => remove.mutate()}
        />
      </div>
    </article>
  );
}

function JoinedMoment({ moment }: { moment: SharedMomentDto }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  const leave = useStoryAction(() => apiFetch(`/shared/${moment.id}/leave`, { method: "POST" }));
  return (
    <article className={styles.momentCard}>
      <SharedPhoto moment={moment} />
      <div className={styles.momentBody}>
        <SceneHeading moment={moment} />
        <p className={screen.mini}>{format(sh.by, { name: moment.owner ?? "" })}</p>
        <People moment={moment} />
        {leave.error ? <p className={screen.error}>{errorMessage(messages, leave.error)}</p> : null}
        <ConfirmAction
          label={sh.leave}
          confirmLabel={sh.leaveConfirm}
          text={sh.leaveText}
          pending={leave.isPending}
          onConfirm={() => leave.mutate()}
        />
      </div>
    </article>
  );
}

function IncomingInvites({ invites }: { invites: IncomingInvite[] }) {
  const { messages } = useMessages();
  const sh = messages.shared;
  const respond = useStoryAction(({ id, action }: { id: string; action: "accept" | "decline" }) =>
    apiFetch(`/shared/invites/${id}/${action}`, { method: "POST" })
  );
  return (
    <section className={screen.section} aria-labelledby="incoming-title">
      <h2 id="incoming-title" className={screen.sectionTitle}>
        {sh.incomingTitle}
      </h2>
      <ul className={styles.incoming}>
        {invites.map((invite) => (
          <li key={invite.id} className={screen.card}>
            <p>
              {format(sh.incomingText, {
                from: invite.from,
                scene: invite.sceneTitle,
                when: sharedWhen(messages, invite.period, invite.targetAge)
              })}
            </p>
            <div className={screen.two}>
              <button
                className={screen.primary}
                type="button"
                disabled={respond.isPending}
                onClick={() => respond.mutate({ id: invite.id, action: "accept" })}
              >
                {sh.accept}
              </button>
              <button
                className={screen.secondary}
                type="button"
                disabled={respond.isPending}
                onClick={() => respond.mutate({ id: invite.id, action: "decline" })}
              >
                {sh.decline}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {respond.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, respond.error)}
        </p>
      ) : null}
    </section>
  );
}

/**
 * "Zajednički trenutak": the user's own shared photo, photos of friends and invites waiting for an answer.
 * `onStart` opens the shared-moment sheet (rendered by the page, so the crew card can open it too).
 */
export function SharedSection({ shared, onStart }: { shared: SharedSectionData; onStart: () => void }) {
  const { messages } = useMessages();
  const sh = messages.shared;

  return (
    <>
      {shared.incoming.length > 0 ? <IncomingInvites invites={shared.incoming} /> : null}

      <section className={screen.section} aria-labelledby="shared-title">
        <h2 id="shared-title" className={screen.sectionTitle}>
          {sh.title}
        </h2>
        <p className={screen.description}>{sh.intro}</p>

        <div className={styles.sharedBody}>
          {!shared.mine && !shared.unlocked ? (
            <div className={screen.stack}>
              <p id={SHARED_NEXT_STEP_ID} className={`${screen.note} ${styles.nextStep}`} tabIndex={-1}>
                {sh.locked}
              </p>
              <Link className={screen.secondary} href="/story">
                {sh.lockedCta}
              </Link>
            </div>
          ) : null}

          {!shared.mine && shared.unlocked && !shared.username ? (
            <div className={screen.stack}>
              <p id={SHARED_NEXT_STEP_ID} className={`${screen.note} ${styles.nextStep}`} tabIndex={-1}>
                {sh.needUsername}
              </p>
              <Link className={screen.primary} href="/account">
                {sh.needUsernameCta}
              </Link>
            </div>
          ) : null}

          {!shared.mine && shared.unlocked && shared.username ? (
            <button className={screen.primary} type="button" onClick={onStart}>
              <UserPlus aria-hidden="true" />
              {sh.start}
            </button>
          ) : null}

          {shared.mine ? <MyMoment moment={shared.mine} /> : null}
        </div>
      </section>

      {shared.joined.length > 0 ? (
        <section className={screen.section} aria-labelledby="joined-title">
          <h2 id="joined-title" className={screen.sectionTitle}>
            {sh.joinedTitle}
          </h2>
          <div className={screen.stack}>
            {shared.joined.map((moment) => (
              <JoinedMoment key={moment.id} moment={moment} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
