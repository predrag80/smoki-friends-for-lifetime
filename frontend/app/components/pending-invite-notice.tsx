"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { forgetInvite, inviteHref, pendingInvite } from "../lib/pending-invite";
import styles from "./app-shell.module.css";
import { useMessages } from "./messages-provider";

/**
 * "Imaš poziv": an invite opened before signing in or registering (for example through Google sign-in, which comes back
 * to the story page) stays one tap away until it is answered or dismissed.
 */
export function PendingInviteNotice() {
  const { messages } = useMessages();
  const pathname = usePathname();
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    setToken(pendingInvite());
  }, [pathname]);

  if (!token || pathname.startsWith("/invite")) return null;

  return (
    <div className={styles.inviteNotice} role="status">
      <span>{messages.pendingInvite.text}</span>
      <Link href={inviteHref(token)}>{messages.pendingInvite.open}</Link>
      <button
        type="button"
        aria-label={messages.pendingInvite.dismiss}
        onClick={() => {
          forgetInvite();
          setToken(null);
        }}
      >
        ×
      </button>
    </div>
  );
}
