import assert from "node:assert/strict";
import test from "node:test";

import { pollInterval } from "./polling";

test("polls every 3 s for the first minute, then every 10 s, and not at all when nothing is pending", () => {
  assert.equal(pollInterval(true, 0), 3000);
  assert.equal(pollInterval(true, 59_000), 3000);
  assert.equal(pollInterval(true, 60_000), 10000);
  assert.equal(pollInterval(false, 0), false);
});
