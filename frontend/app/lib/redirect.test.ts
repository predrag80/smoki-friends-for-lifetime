import assert from "node:assert/strict";
import { test } from "node:test";

import { safeRedirect } from "./redirect";

test("keeps same-site paths", () => {
  assert.equal(safeRedirect("/account"), "/account");
});

test("rejects external and protocol-relative URLs", () => {
  assert.equal(safeRedirect("https://evil.example"), "/story");
  assert.equal(safeRedirect("//evil.example"), "/story");
  assert.equal(safeRedirect(undefined), "/story");
});

test("rejects paths that browsers turn into another site", () => {
  assert.equal(safeRedirect("/\\evil.example"), "/story");
  assert.equal(safeRedirect("/\\/evil.example"), "/story");
  assert.equal(safeRedirect("/\t/evil.example"), "/story");
  assert.equal(safeRedirect("/\n/evil.example"), "/story");
});

test("keeps query strings and hashes of same-site paths", () => {
  assert.equal(safeRedirect("/story/result?story=abc#film"), "/story/result?story=abc#film");
});
