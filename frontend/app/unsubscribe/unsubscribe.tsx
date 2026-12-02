"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";

export function Unsubscribe({ token }: { token: string }) {
  const { messages } = useMessages();
  const u = messages.unsubscribe;
  const unsubscribe = useMutation({
    mutationFn: () => apiFetch("/reminders/unsubscribe", { method: "POST", body: { token } })
  });

  if (unsubscribe.isSuccess) {
    return (
      <div className={screen.stack}>
        <p role="status">{u.done}</p>
        <Link className={screen.secondary} href="/">
          {u.home}
        </Link>
      </div>
    );
  }
  return (
    <div className={screen.stack}>
      <p>{u.text}</p>
      {unsubscribe.isError ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, errorCode(unsubscribe.error))}
        </p>
      ) : null}
      <button className={screen.primary} type="button" disabled={!token || unsubscribe.isPending} onClick={() => unsubscribe.mutate()}>
        {u.confirm}
      </button>
    </div>
  );
}
