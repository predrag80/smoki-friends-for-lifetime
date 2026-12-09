import { hashToken } from "./crypto.js";

/**
 * Routes a visitor uses before or instead of signing in (sign-in, registration, password, email links, public share
 * pages): always limited per IP address, so a made-up session cookie cannot get around their limits.
 */
const PER_IP_PREFIXES = [
  "/auth/login",
  "/auth/register",
  "/auth/password",
  "/auth/verify-email",
  "/auth/google",
  "/auth/ticket",
  "/guardian-consent",
  "/share/",
  "/reminders/",
  "/shared/invite/lookup",
  "/friends/invite/lookup"
];

/** A session token as the API issues it (32 random bytes, base64url). */
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Key of the per-minute request limits. Signed-in requests are counted per session: behind a mobile carrier's shared
 * address (CGNAT) many people have one IP, and they must not use up each other's limit. Everything else is counted
 * per IP; a session-keyed request is also bounded by `limits.ipRequests` (made-up cookies get no extra room).
 */
export function rateLimitKey(request: { url: string; ip: string; sessionToken?: string | undefined }): string {
  const path = request.url.split("?")[0] ?? "";
  const token = request.sessionToken;
  if (token && SESSION_TOKEN.test(token) && !PER_IP_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return `s:${hashToken(token)}`;
  }
  return `ip:${request.ip}`;
}
