import assert from "node:assert/strict";
import { test } from "node:test";

import { isAllowedOrigin } from "./origin.js";

const app = new Set(["https://app.example.com"]);

test("changes are accepted only from the app's pages", () => {
  assert.equal(isAllowedOrigin("POST", "https://app.example.com", app), true);
  assert.equal(isAllowedOrigin("DELETE", "https://app.example.com", app), true);
  assert.equal(isAllowedOrigin("POST", "https://other.example.com", app), false);
  assert.equal(isAllowedOrigin("PUT", "https://evil.test", app), false);
  assert.equal(isAllowedOrigin("POST", "null", app), false, "sandboxed frames and data: pages send Origin null");
});

test("reading and requests without Origin are not checked", () => {
  assert.equal(isAllowedOrigin("GET", "https://evil.test", app), true);
  assert.equal(isAllowedOrigin("OPTIONS", "https://evil.test", app), true);
  assert.equal(isAllowedOrigin("POST", undefined, app), true);
  assert.equal(isAllowedOrigin("POST", "https://evil.test", new Set()), true);
});
