import assert from "node:assert/strict";
import test from "node:test";

import { ApiError, shouldRetry } from "./api";

test("retries network problems and server errors at most twice", () => {
  assert.equal(shouldRetry(0, new ApiError(0, "NETWORK")), true);
  assert.equal(shouldRetry(1, new ApiError(503, "UNKNOWN")), true);
  assert.equal(shouldRetry(2, new ApiError(503, "UNKNOWN")), false);
  assert.equal(shouldRetry(0, new TypeError("fetch failed")), true);
});

test("never retries answers that stay the same", () => {
  assert.equal(shouldRetry(0, new ApiError(401, "UNAUTHENTICATED")), false);
  assert.equal(shouldRetry(0, new ApiError(404, "NOT_FOUND")), false);
  assert.equal(shouldRetry(0, new ApiError(429, "RATE_LIMITED")), false);
});
