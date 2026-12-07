import { linkTokenPattern } from "@sffl/shared";

/**
 * The invite a person opened before having an account (decided 2026-12-07): kept in this browser through registration,
 * Google sign-in and email verification, so the app leads back to it instead of the person searching for the link
 * again. The verification email carries it too, for an email opened in another browser.
 */
const KEY = "sffl.pendingInvite";
/** As long as an invite link is valid by default (INVITE_TTL_HOURS). */
const TTL_MS = 48 * 60 * 60 * 1000;

export function isInviteToken(value: string | null | undefined): value is string {
  return typeof value === "string" && linkTokenPattern.test(value);
}

export function inviteHref(token: string): string {
  return `/invite?token=${encodeURIComponent(token)}`;
}

export function rememberInvite(token: string): void {
  if (!isInviteToken(token)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    // Storage blocked (private mode): the verification link still carries the invite.
  }
}

export function pendingInvite(now = Date.now()): string | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { token?: string; at?: number } | null;
    if (saved && isInviteToken(saved.token) && typeof saved.at === "number" && now - saved.at < TTL_MS) return saved.token;
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing usable stored.
  }
  return null;
}

/** Done with the invite (accepted, declined, closed or expired). */
export function forgetInvite(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to remove.
  }
}
