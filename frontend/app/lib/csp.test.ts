import assert from "node:assert/strict";
import test from "node:test";

import { contentSecurityPolicy, createNonce } from "./csp";

test("scripts only with the nonce; media and API calls only from the app and the API", () => {
  const csp = contentSecurityPolicy("abc", { apiOrigin: "https://api.example.test", dev: false });
  assert.match(csp, /script-src 'self' 'nonce-abc' 'strict-dynamic';/);
  assert.match(csp, /img-src 'self' blob: data: https:\/\/api\.example\.test;/);
  assert.match(csp, /media-src 'self' blob: https:\/\/api\.example\.test;/);
  assert.match(csp, /connect-src 'self' https:\/\/api\.example\.test;/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /upgrade-insecure-requests$/);
  assert.doesNotMatch(csp, /unsafe-eval/);
});

test("development allows React's eval and the hot-reload socket, and stays on http", () => {
  const csp = contentSecurityPolicy("abc", { apiOrigin: "http://api.smoki.local", dev: true });
  assert.match(csp, /'unsafe-eval'/);
  assert.match(csp, /connect-src 'self' http:\/\/api\.smoki\.local ws:/);
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
});

test("every response gets a different nonce", () => {
  assert.notEqual(createNonce(), createNonce());
});
