import assert from "node:assert/strict";
import test from "node:test";

import { alertsFor, type AlertState } from "./alerts.js";

const calm: AlertState = { oldestWaitingMs: null, waiting: 0, finished: 20, failed: 1, workerAlive: true };

test("nothing to report on a calm server", () => {
  assert.deepEqual(alertsFor(calm), []);
});

test("a job waiting 10 minutes, a silent worker and many failures are reported", () => {
  const busy: AlertState = { oldestWaitingMs: 11 * 60 * 1000, waiting: 40, finished: 10, failed: 6, workerAlive: false };
  const kinds = alertsFor(busy).map((alert) => alert.kind);
  assert.deepEqual(kinds, ["WORKER_DOWN", "QUEUE_WAITING", "JOBS_FAILING"]);
});

test("a few failures among many jobs, or an unknown worker state, are not reported", () => {
  assert.deepEqual(alertsFor({ ...calm, finished: 100, failed: 6 }), []);
  assert.deepEqual(alertsFor({ ...calm, workerAlive: null }), []);
});
