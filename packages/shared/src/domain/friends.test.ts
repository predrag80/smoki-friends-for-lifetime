import assert from "node:assert/strict";
import { test } from "node:test";

import { friendPair, friendPlacesLeft, MAX_FRIENDS } from "./friends.js";

test("a friendship is stored once per pair, whoever invited whom", () => {
  assert.deepEqual(friendPair("b", "a"), { userAId: "a", userBId: "b" });
  assert.deepEqual(friendPair("a", "b"), friendPair("b", "a"));
});

test("friends and open invites both take a place in the circle", () => {
  assert.equal(friendPlacesLeft(0, 0), MAX_FRIENDS);
  assert.equal(friendPlacesLeft(15, 5), 0);
  assert.equal(friendPlacesLeft(19, 5), 0);
});
