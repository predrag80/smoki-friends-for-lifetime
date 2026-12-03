import assert from "node:assert/strict";
import { test } from "node:test";

import { isLimitReached, limits, resetLimit, takeLimit, type CounterStore, type Limit } from "./throttle.js";

/** In-memory Valkey with a clock the test moves. */
function fakeStore() {
  const values = new Map<string, { count: number; expiresAt: number | null }>();
  let now = 0;
  const live = (key: string) => {
    const entry = values.get(key);
    if (entry?.expiresAt !== null && entry !== undefined && entry.expiresAt <= now) values.delete(key);
    return values.get(key);
  };
  const store: CounterStore = {
    async incr(key) {
      const entry = live(key) ?? { count: 0, expiresAt: null };
      entry.count += 1;
      values.set(key, entry);
      return entry.count;
    },
    async expire(key, seconds) {
      const entry = live(key);
      if (entry && entry.expiresAt === null) entry.expiresAt = now + seconds * 1000;
      return 1;
    },
    async get(key) {
      const entry = live(key);
      return entry ? String(entry.count) : null;
    },
    async del(key) {
      values.delete(key);
      return 1;
    }
  };
  return { source: async () => store, advance: (ms: number) => (now += ms) };
}

const limit: Limit = { key: "test", max: 3, windowSeconds: 60 };

test("allows uses up to the limit within the window, then again after it", async () => {
  const { source, advance } = fakeStore();
  for (let use = 1; use <= 3; use += 1) assert.equal(await takeLimit(limit, source), true, `use ${use}`);
  assert.equal(await takeLimit(limit, source), false);
  assert.equal(await isLimitReached(limit, source), true);

  advance(59_000);
  assert.equal(await takeLimit(limit, source), false, "the window is not extended by more uses");
  advance(1_000);
  assert.equal(await isLimitReached(limit, source), false);
  assert.equal(await takeLimit(limit, source), true);
});

test("a reset starts the limit over", async () => {
  const { source } = fakeStore();
  for (let use = 1; use <= 3; use += 1) await takeLimit(limit, source);
  await resetLimit(limit, source);
  assert.equal(await isLimitReached(limit, source), false);
});

test("without Valkey, or when it fails, nothing is limited", async () => {
  assert.equal(await takeLimit(limit, async () => null), true);
  assert.equal(await isLimitReached(limit, async () => null), false);
  const broken = {
    incr: () => Promise.reject(new Error("down")),
    expire: () => Promise.reject(new Error("down")),
    get: () => Promise.reject(new Error("down")),
    del: () => Promise.reject(new Error("down"))
  } satisfies CounterStore;
  assert.equal(await takeLimit(limit, async () => broken), true);
  assert.equal(await isLimitReached(limit, async () => broken), false);
  await resetLimit(limit, async () => broken);
});

test("limits per address keep no email address in Valkey", () => {
  for (const make of [limits.loginFailures, limits.passwordResetEmails, limits.verificationEmails, limits.guardianEmails]) {
    const { key } = make("ana@example.com");
    assert.equal(key.includes("ana"), false, key);
    assert.equal(make("ana@example.com").key, key, "the same address always has the same key");
    assert.notEqual(make("marko@example.com").key, key);
  }
});
