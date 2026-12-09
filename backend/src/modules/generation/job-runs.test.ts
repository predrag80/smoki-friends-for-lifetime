import assert from "node:assert/strict";
import test from "node:test";

import { FREE_FAILURE_CODES, isOutOfAttempts, workerLostError } from "./job-runs.js";

test("only a run past maxAttempts (a worker lost on every attempt) is out of attempts", () => {
  assert.equal(isOutOfAttempts({ attempts: 3, maxAttempts: 3 }), false);
  assert.equal(isOutOfAttempts({ attempts: 4, maxAttempts: 3 }), true);
});

test("a lost worker fails the job for good and does not use one of the user's tries", () => {
  const error = workerLostError();
  assert.equal(error.code, "WORKER_LOST");
  assert.equal(error.retryable, false);
  assert.ok(FREE_FAILURE_CODES.includes("WORKER_LOST"));
  assert.ok(FREE_FAILURE_CODES.includes("RATE_LIMITED"));
  assert.ok(!FREE_FAILURE_CODES.includes("TIMEOUT"));
});
