import { getEnv } from "../config/env.js";
import { connectRedisClient } from "./redis.js";

/** After a 429 from the provider this process starts no AI work for a while (the quota needs time to recover). */
let pausedUntil = 0;

export function pauseProviderCalls(ms: number, now = Date.now()): void {
  pausedUntil = Math.max(pausedUntil, now + ms);
}

export function providerPausedFor(now = Date.now()): number {
  return Math.max(0, pausedUntil - now);
}

/**
 * Shared per-minute budget for AI work across all API and worker processes: one face check, or one AI job in the
 * worker (taken only once a job was claimed, so an idle worker uses nothing). Without Valkey, or when it fails, every
 * call is allowed (like the other limits); the provider's own 429 then pauses the worker.
 */
export async function acquireProviderSlot(): Promise<boolean> {
  if (providerPausedFor() > 0) return false;
  const redis = await connectRedisClient().catch(() => null);
  if (!redis) return true;

  try {
    const key = `sffl:ai-calls:${Math.floor(Date.now() / 60000)}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, 70);
    if (count > getEnv().AI_REQUESTS_PER_MINUTE) {
      await redis.decr(key);
      return false;
    }
    return true;
  } catch {
    return true;
  }
}
