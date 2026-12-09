"use client";

import type { GuardianConfirmRequest, GuardianLookupResponse, GuardianRevokeResponse } from "@sffl/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { useMessages } from "../components/messages-provider";
import ui from "../components/ui.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage, format } from "../lib/messages";
import styles from "./guardian-form.module.css";

export function GuardianConsentForm({ token }: { token: string }) {
  const { messages } = useMessages();
  const g = messages.guardian;
  const [accepted, setAccepted] = useState(false);
  const [birthYear, setBirthYear] = useState("");
  const [error, setError] = useState<string | null>(null);
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 100 }, (_, index) => currentYear - index);

  const lookup = useQuery({
    queryKey: ["guardian-consent", token],
    queryFn: () => apiFetch<GuardianLookupResponse>("/guardian-consent/lookup", { method: "POST", body: { token } }),
    enabled: token.length > 0,
    retry: false
  });

  const confirm = useMutation({
    mutationFn: (body: GuardianConfirmRequest) =>
      apiFetch<{ status: "CONFIRMED" }>("/guardian-consent/confirm", { method: "POST", body }),
    onError: (failure) => setError(errorCode(failure))
  });

  if (!token || lookup.isError) {
    return <p className={ui.error}>{errorMessage(messages, token ? errorCode(lookup.error) : "INVALID_TOKEN")}</p>;
  }
  if (!lookup.data) return <p className={ui.hint}>{g.loading}</p>;
  const data = lookup.data;
  const parent = data.purpose === "PARENT_LINK";
  const revoke = data.canRevoke ? <RevokeConsent token={token} parent={parent} child={data.childEmail} /> : null;

  if (data.status === "CONFIRMED" || confirm.isSuccess) {
    return (
      <div className={ui.stack}>
        <p className={ui.notice}>{parent ? g.parentConfirmedText : g.confirmed}</p>
        {revoke}
      </div>
    );
  }
  if (data.expired) return <p className={ui.error}>{errorMessage(messages, "TOKEN_EXPIRED")}</p>;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!birthYear) return setError("guardianBirthYearRequired");
    if (!accepted) return setError("required");
    confirm.mutate({ token, accept: true, guardianBirthYear: Number(birthYear) });
  }

  return (
    <div className={ui.stack}>
      <form className={ui.form} onSubmit={onSubmit} noValidate>
        {parent ? <h2 className={styles.subtitle}>{g.parentTitle}</h2> : null}
        <p>{format(parent ? g.parentIntro : g.intro, { child: data.childEmail })}</p>
        <ul className={styles.points}>
          {(parent ? g.parentExplain : g.explain).map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <label className={ui.field}>
          <span className={ui.label}>{g.birthYear}</span>
          <select className={ui.select} value={birthYear} onChange={(event) => setBirthYear(event.target.value)}>
            <option value="">{messages.form.year}</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.check}>
          <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
          <span>{parent ? g.parentAccept : g.accept}</span>
        </label>
        <p className={ui.hint}>{g.declarationWarning}</p>
        {error ? (
          <p className={ui.error} role="alert">
            {errorMessage(messages, error)}
          </p>
        ) : null}
        <button className={ui.primary} type="submit" disabled={confirm.isPending}>
          {confirm.isPending ? g.submitting : parent ? g.parentSubmit : g.submit}
        </button>
      </form>
      {revoke}
    </div>
  );
}

/**
 * "Nisam roditelj ovog korisnika" (decided 2026-12-07): a young child's account is closed, a teenager's parent link
 * removed. Asked twice on the page itself (no browser dialog), because closing an account cannot be undone.
 */
function RevokeConsent({ token, parent, child }: { token: string; parent: boolean; child: string }) {
  const { messages } = useMessages();
  const g = messages.guardian;
  const [asking, setAsking] = useState(false);
  const revoke = useMutation({
    mutationFn: () => apiFetch<GuardianRevokeResponse>("/guardian-consent/revoke", { method: "POST", body: { token } })
  });

  if (revoke.isSuccess) {
    return (
      <p className={ui.notice} role="status">
        {revoke.data.purpose === "PARENT_LINK" ? g.parentRevoked : g.revoked}
      </p>
    );
  }
  if (!asking) {
    return (
      <button className={styles.notMe} type="button" onClick={() => setAsking(true)}>
        {g.notMe}
      </button>
    );
  }
  return (
    <div className={styles.revokeBox}>
      <p>{format(parent ? g.parentRevokeConfirm : g.revokeConfirm, { child })}</p>
      {revoke.isError ? (
        <p className={ui.error} role="alert">
          {errorMessage(messages, errorCode(revoke.error))}
        </p>
      ) : null}
      <button className={ui.primary} type="button" disabled={revoke.isPending} onClick={() => revoke.mutate()}>
        {revoke.isPending ? g.submitting : parent ? g.parentRevokeSubmit : g.revokeSubmit}
      </button>
      <button className={ui.secondary} type="button" disabled={revoke.isPending} onClick={() => setAsking(false)}>
        {g.revokeCancel}
      </button>
    </div>
  );
}
