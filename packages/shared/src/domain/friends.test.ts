import assert from "node:assert/strict";
import { test } from "node:test";

import { friendPair, friendPlacesLeft, groupAgeRange, groupFrameFits, MAX_FRIENDS } from "./friends.js";

test("a friendship is stored once per pair, whoever invited whom", () => {
  assert.deepEqual(friendPair("b", "a"), { userAId: "a", userBId: "b" });
  assert.deepEqual(friendPair("a", "b"), friendPair("b", "a"));
});

test("friends and open invites both take a place in the circle", () => {
  assert.equal(MAX_FRIENDS, 50);
  assert.equal(friendPlacesLeft(0, 0), MAX_FRIENDS);
  assert.equal(friendPlacesLeft(10, 5), MAX_FRIENDS - 15);
  assert.equal(friendPlacesLeft(MAX_FRIENDS - 5, 5), 0);
  assert.equal(friendPlacesLeft(MAX_FRIENDS - 1, 5), 0);
});

test("a film with friends: Juče up to five years before the youngest, Jednog dana from ten years after the oldest", () => {
  assert.deepEqual(groupAgeRange("YESTERDAY", [36, 15]), { min: 6, max: 10 });
  assert.deepEqual(groupAgeRange("SOMEDAY", [36, 15]), { min: 46, max: 90 });
  assert.equal(groupAgeRange("YESTERDAY", [36, 10]), null);
  assert.equal(groupAgeRange("TODAY", [36, 15]), null);
});

test("every person must fit the frame's age and scene", () => {
  assert.equal(groupFrameFits("YESTERDAY", [36, 15], 10, { minAge: 6, maxAge: 12 }), true);
  assert.equal(groupFrameFits("YESTERDAY", [36, 14], 10, { minAge: 6, maxAge: 12 }), false);
  assert.equal(groupFrameFits("TODAY", [36, 15], 36, { minAge: 16, maxAge: 90 }), false);
  assert.equal(groupFrameFits("TODAY", [36, 17], 36, { minAge: 16, maxAge: 90 }), true);
});
