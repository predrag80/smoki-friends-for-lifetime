import assert from "node:assert/strict";
import test from "node:test";

import { pauseProviderCalls, providerPausedFor } from "./provider-gate.js";

test("a 429 pauses AI work for the given time, and a shorter pause never shortens a longer one", () => {
  const now = 1_000_000;
  pauseProviderCalls(30_000, now);
  assert.equal(providerPausedFor(now + 10_000), 20_000);
  pauseProviderCalls(5_000, now + 10_000);
  assert.equal(providerPausedFor(now + 10_000), 20_000);
  assert.equal(providerPausedFor(now + 31_000), 0);
});
