import { hashToken } from "./crypto.js";
import { connectRedisClient } from "./redis.js";

/** The Valkey commands the limits need (an in-memory fake in tests). */
export type CounterStore = {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number, mode: "NX"): Promise<unknown>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<unknown>;
};

/** At most `max` uses per `windowSeconds` (a fixed window that starts with the first use). */
export type Limit = { key: string; max: number; windowSeconds: number };

type StoreSource = () => Promise<CounterStore | null>;

const valkey: StoreSource = () => connectRedisClient().catch(() => null);

const HOUR = 60 * 60;

/**
 * Limits per address or account, on top of the per-IP limits of the routes (someone with many IP addresses must not be
 * able to guess one password or fill one inbox). Addresses are hashed, so Valkey holds no email addresses.
 */
export const limits = {
  /** Failed sign-ins per email; after that the address is blocked for the rest of the window. */
  loginFailures: (email: string): Limit => ({ key: `login-fail:${hashToken(email)}`, max: 10, windowSeconds: HOUR / 4 }),
  /** "Email already registered" answers per IP: stops checking a list of addresses through the registration. */
  registrationTaken: (ip: string): Limit => ({ key: `register-taken:${hashToken(ip)}`, max: 5, windowSeconds: HOUR }),
  /** "Forgot password" lookups per IP: the form says whether an address has an account, so a list cannot be checked. */
  resetLookups: (ip: string): Limit => ({ key: `reset-lookup:${hashToken(ip)}`, max: 10, windowSeconds: HOUR }),
  /** Password reset emails per address. */
  passwordResetEmails: (email: string): Limit => ({ key: `mail-reset:${hashToken(email)}`, max: 3, windowSeconds: HOUR }),
  /** Verification emails per address (registration and "send again"). */
  verificationEmails: (email: string): Limit => ({ key: `mail-verify:${hashToken(email)}`, max: 5, windowSeconds: 24 * HOUR }),
  /** Guardian consent and parent link emails per parent address. */
  guardianEmails: (email: string): Limit => ({ key: `mail-guardian:${hashToken(email)}`, max: 5, windowSeconds: 24 * HOUR }),
  /**
   * Requests per IP address and minute for signed-in requests (they are limited per session): room for many people
   * behind one mobile carrier address, but a limit for someone sending made-up session cookies.
   */
  ipRequests: (ip: string): Limit => ({ key: `ip:${hashToken(ip)}`, max: 600, windowSeconds: 60 }),
  /** Face photos per account that reach the paid face check (PHOTO_UPLOADS_PER_DAY). */
  photoUploads: (userId: string, max: number): Limit => ({ key: `uploads:${userId}`, max, windowSeconds: 24 * HOUR }),
  /** Invites per owner, also across a deleted and new shared moment (the per-moment count starts again). */
  invites: (userId: string, max: number): Limit => ({ key: `invites:${userId}`, max, windowSeconds: 24 * HOUR })
};

function storeKey(limit: Limit): string {
  return `sffl:limit:${limit.key}`;
}

/**
 * Counts one use and answers whether it was within the limit. Without Valkey, or when it fails, everything is allowed,
 * like the per-IP limits.
 */
export async function takeLimit(limit: Limit, source: StoreSource = valkey): Promise<boolean> {
  const store = await source();
  if (!store) return true;
  try {
    const key = storeKey(limit);
    const count = await store.incr(key);
    // NX: the window starts with the first use and is never extended (and a lost expiry is set again).
    await store.expire(key, limit.windowSeconds, "NX");
    return count <= limit.max;
  } catch {
    return true;
  }
}

/** True when the limit is used up, without counting a use. */
export async function isLimitReached(limit: Limit, source: StoreSource = valkey): Promise<boolean> {
  const store = await source();
  if (!store) return false;
  try {
    return Number((await store.get(storeKey(limit))) ?? 0) >= limit.max;
  } catch {
    return false;
  }
}

/** Starts the limit over (e.g. after a successful sign-in). */
export async function resetLimit(limit: Limit, source: StoreSource = valkey): Promise<void> {
  const store = await source();
  await store?.del(storeKey(limit)).catch(() => undefined);
}
