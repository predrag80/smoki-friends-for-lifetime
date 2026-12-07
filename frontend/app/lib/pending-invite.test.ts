import assert from "node:assert/strict";
import { test } from "node:test";

import { inviteHref, isInviteToken } from "./pending-invite";

test("only link tokens are kept and put into links", () => {
  assert.equal(isInviteToken("IlLKGR0MRMrD9abcdefghijk_-12"), true);
  assert.equal(isInviteToken("short"), false);
  assert.equal(isInviteToken("javascript:alert(1)//aaaaaaaaaaaa"), false);
  assert.equal(isInviteToken(null), false);
  assert.equal(inviteHref("IlLKGR0MRMrD9abcdefghijk"), "/invite?token=IlLKGR0MRMrD9abcdefghijk");
});
