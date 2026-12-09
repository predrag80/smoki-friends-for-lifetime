import assert from "node:assert/strict";
import test from "node:test";

import { rateLimitKey } from "./rate-limit-key.js";

const token = "a".repeat(43);

test("signed-in requests are limited per session, so people behind one carrier address do not share a limit", () => {
  const first = rateLimitKey({ url: "/story", ip: "10.0.0.1", sessionToken: token });
  assert.ok(first.startsWith("s:"));
  assert.equal(rateLimitKey({ url: "/story?x=1", ip: "10.0.0.2", sessionToken: token }), first);
});

test("sign-in, registration, email links and public pages stay per IP, also with a cookie", () => {
  const urls = ["/auth/login", "/auth/register", "/auth/password/forgot", "/guardian-consent/revoke", "/share/abc"];
  for (const url of urls) {
    assert.equal(rateLimitKey({ url, ip: "10.0.0.1", sessionToken: token }), "ip:10.0.0.1");
  }
});

test("no cookie or a cookie that is not a session token: per IP", () => {
  assert.equal(rateLimitKey({ url: "/story", ip: "10.0.0.1" }), "ip:10.0.0.1");
  assert.equal(rateLimitKey({ url: "/story", ip: "10.0.0.1", sessionToken: "x" }), "ip:10.0.0.1");
});
