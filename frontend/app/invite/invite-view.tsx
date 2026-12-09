"use client";

import type { FriendAcceptResponse, FriendDto, FriendInvitePreview, InvitePreview, MeResponse } from "@sffl/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useMessages } from "../components/messages-provider";
import ui from "../components/ui.module.css";
import { apiFetch, ApiError, errorCode } from "../lib/api";
import { errorMessage, format } from "../lib/messages";
import { forgetInvite, rememberInvite } from "../lib/pending-invite";
import { formatShortDateTime, sharedWhen } from "../lib/shared";
import { FriendBridge } from "../people/friends-section";

type Preview = { kind: "FRIEND"; data: FriendInvitePreview } | { kind: "SHARED"; data: InvitePreview };

/**
 * An invite link: a friend invite (client document of 2026-12-09), or, until the old shared moment is removed, an
 * invite to a shared photo. Tried in that order.
 */
async function lookup(token: string): Promise<Preview> {
  try {
    const data = await apiFetch<FriendInvitePreview>("/friends/invite/lookup", { method: "POST", body: { token } });
    return { kind: "FRIEND", data };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    const data = await apiFetch<InvitePreview>("/shared/invite/lookup", { method: "POST", body: { token } });
    return { kind: "SHARED", data };
  }
}

/** Page opened from the invite email or link: preview, then accept or decline after signing in. */
export function InviteView({ token }: { token: string }) {
  const { messages } = useMessages();
  const t = messages.invite;
  const [error, setError] = useState<string | null>(null);
  const [filmsAllowed, setFilmsAllowed] = useState(false);
  const [connected, setConnected] = useState<FriendDto | null>(null);

  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => lookup(token),
    enabled: token.length > 0,
    retry: false
  });
  const me = useQuery({ queryKey: ["me"], queryFn: () => apiFetch<MeResponse>("/auth/me"), retry: false });
  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const kind = preview.data?.kind;

  const respond = useMutation({
    mutationFn: async (action: "accept" | "decline") => {
      if (kind === "FRIEND") {
        // The consent for films with friends, when asked for together with the acceptance.
        if (action === "accept" && filmsAllowed && !me.data?.consents.FRIENDS_AI) {
          await apiFetch("/me/consents", { method: "POST", body: { type: "FRIENDS_AI", granted: true } });
        }
        const answer = await apiFetch<FriendAcceptResponse | undefined>(`/friends/invite/${action}`, {
          method: "POST",
          body: { token }
        });
        if (answer) setConnected(answer.friend);
        return action;
      }
      await apiFetch(`/shared/invite/${action}`, { method: "POST", body: { token } });
      return action;
    },
    onMutate: () => setError(null),
    onSuccess: () => forgetInvite(),
    onError: (failure) => setError(errorCode(failure))
  });

  // An open invite is kept through registration, Google sign-in and email verification; a closed one is forgotten.
  const inviteStatus = preview.data?.data.status;
  useEffect(() => {
    if (!inviteStatus) return;
    if (inviteStatus === "PENDING") rememberInvite(token);
    else forgetInvite();
  }, [inviteStatus, token]);

  if (!token || preview.isError) {
    return <p className={ui.error}>{errorMessage(messages, token ? errorCode(preview.error) : "INVITE_NOT_FOUND")}</p>;
  }
  if (!preview.data || me.isPending) return <p className={ui.hint}>{t.loading}</p>;

  // Friends, shared photos and group films are on "Moji ljudi".
  const peopleLink = (
    <Link className={ui.primary} href="/people">
      {t.toPeople}
    </Link>
  );
  if (connected) return <FriendBridge friend={connected} />;
  if (respond.data === "accept") {
    return (
      <div className={ui.stack}>
        <p className={ui.notice}>{t.accepted}</p>
        {peopleLink}
      </div>
    );
  }
  if (respond.data === "decline") return <p className={ui.notice}>{t.declined}</p>;

  const { status, expiresAt, sentTo } = preview.data.data;
  if (status === "EXPIRED") return <p className={ui.error}>{errorMessage(messages, "INVITE_EXPIRED")}</p>;
  if (status !== "PENDING") {
    return (
      <div className={ui.stack}>
        <p className={ui.notice}>{t.closed}</p>
        {signedOut ? null : peopleLink}
      </div>
    );
  }

  const here = `/invite?token=${encodeURIComponent(token)}`;
  const friend = preview.data.kind === "FRIEND";
  // A friend invite needs a verified email; a shared photo needs a ready account (its photo is made at once).
  const notReady = me.data && (friend ? !me.data.user.emailVerified : !me.data.readiness.canCreate);
  return (
    <div className={ui.stack}>
      {preview.data.kind === "FRIEND" ? (
        <>
          <p>{format(t.friendText, { from: preview.data.data.from })}</p>
          <p className={ui.hint}>{t.friendExplain}</p>
        </>
      ) : (
        <>
          <p>
            {format(t.text, {
              from: preview.data.data.from,
              scene: preview.data.data.sceneTitle,
              when: sharedWhen(messages, preview.data.data.period, preview.data.data.targetAge)
            })}
          </p>
          <p className={ui.hint}>{t.explain}</p>
        </>
      )}
      <p className={ui.hint}>{format(t.validUntil, { date: formatShortDateTime(expiresAt) })}</p>
      {sentTo ? <p className={ui.hint}>{format(t.sentTo, { email: sentTo })}</p> : null}

      {signedOut ? (
        <>
          <p>{t.needAccount}</p>
          <Link className={ui.primary} href={`/login?redirect=${encodeURIComponent(here)}`}>
            {t.login}
          </Link>
          <Link className={ui.secondary} href={`/register?invite=${encodeURIComponent(token)}`}>
            {t.register}
          </Link>
        </>
      ) : notReady && me.data ? (
        <NotReady missing={friend ? ["EMAIL_VERIFICATION"] : me.data.readiness.missing} />
      ) : (
        <>
          {friend && !me.data?.consents.FRIENDS_AI ? (
            <label className={ui.check}>
              <input type="checkbox" checked={filmsAllowed} onChange={(event) => setFilmsAllowed(event.target.checked)} />
              <span>{t.friendConsent}</span>
            </label>
          ) : null}
          {error ? (
            <p className={ui.error} role="alert">
              {errorMessage(messages, error)}
            </p>
          ) : null}
          <button className={ui.primary} type="button" disabled={respond.isPending} onClick={() => respond.mutate("accept")}>
            {respond.isPending ? t.accepting : t.accept}
          </button>
          <button className={ui.ghost} type="button" disabled={respond.isPending} onClick={() => respond.mutate("decline")}>
            {t.decline}
          </button>
        </>
      )}
    </div>
  );
}

/** Signed in, but the account cannot accept yet: what is missing, and where to finish it. */
function NotReady({ missing }: { missing: MeResponse["readiness"]["missing"] }) {
  const { messages } = useMessages();
  const a = messages.account;
  const labels = { EMAIL_VERIFICATION: a.emailStep, GUARDIAN_CONSENT: a.guardianStep, PHOTO_CONSENT: a.photoStep };

  return (
    <div className={ui.stack}>
      <p>{messages.invite.notReady}</p>
      <ul>
        {missing.map((step) => (
          <li key={step}>{labels[step]}</li>
        ))}
      </ul>
      <p className={ui.hint}>{messages.invite.notReadyHint}</p>
      <Link className={ui.primary} href="/account">
        {messages.invite.toAccount}
      </Link>
    </div>
  );
}
