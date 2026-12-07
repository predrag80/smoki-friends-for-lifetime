import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checkSharedChoice,
  displayName,
  addressedToFilter,
  fitsGroup,
  inviteLinkAnswer,
  isAddressedTo,
  isOpenInvite,
  slotsLeft,
  toSharedMomentDto,
  type SharedRow
} from "./service.js";

const now = new Date("2026-10-13T12:00:00Z");
const later = new Date("2026-10-14T12:00:00Z");
const earlier = new Date("2026-10-12T12:00:00Z");

const row: SharedRow = {
  id: "s1",
  ownerId: "u1",
  period: "TODAY",
  targetAge: null,
  status: "PHOTO_READY",
  photoAssetId: "a1",
  scene: { id: "movie-night", territory: "RELAXING", translations: [{ locale: "sr", title: "Filmsko veče" }] },
  owner: { id: "u1", username: "marko", email: "marko@example.com" },
  participants: [{ id: "p2", user: { id: "u2", username: null, email: "ana@example.com" } }],
  invites: [
    { id: "i1", channel: "USERNAME", email: null, status: "PENDING", expiresAt: later, problem: null, invitee: { username: "jovan" } },
    { id: "i2", channel: "EMAIL", email: "petar@example.com", status: "PENDING", expiresAt: earlier, problem: "INVITE_PERIOD_AGE", invitee: null },
    { id: "i3", channel: "EMAIL", email: null, status: "ACCEPTED", expiresAt: later, problem: null, invitee: null }
  ],
  latestJob: { status: "SUCCEEDED", errorCode: null },
  manualJobs: 1,
  film: null
};

test("display names use the username or a masked email", () => {
  assert.equal(displayName({ username: "marko", email: "marko@example.com" }), "@marko");
  assert.equal(displayName({ username: null, email: "ana@example.com" }), "a***@example.com");
});

test("slots count friends and open invites (up to four), never below zero", () => {
  assert.equal(slotsLeft(0, 0), 4);
  assert.equal(slotsLeft(1, 1), 2);
  assert.equal(slotsLeft(2, 2), 0);
  assert.equal(slotsLeft(3, 2), 0);
  assert.equal(isOpenInvite({ status: "PENDING", expiresAt: later }, now), true);
  assert.equal(isOpenInvite({ status: "PENDING", expiresAt: earlier }, now), false);
  assert.equal(isOpenInvite({ status: "DECLINED", expiresAt: later }, now), false);
});

test("the owner sees invites, slots and generations left", () => {
  const dto = toSharedMomentDto(row, { viewerId: "u1", apiUrl: "http://api/", locale: "sr", now });
  assert.equal(dto.isOwner, true);
  assert.equal(dto.photoUrl, "http://api/media/a1");
  assert.deepEqual(
    dto.participants.map((p) => [p.id, p.name, p.role, p.isMe]),
    [
      [null, "@marko", "OWNER", true],
      ["p2", "a***@example.com", "FRIEND", false]
    ]
  );
  assert.deepEqual(
    dto.invites.map((invite) => [invite.label, invite.status, invite.problem]),
    [
      ["@jovan", "PENDING", null],
      ["p****@example.com", "EXPIRED", "INVITE_PERIOD_AGE"]
    ]
  );
  assert.equal(dto.slotsLeft, 2);
  assert.equal(dto.targetAge, null);
  assert.equal(dto.generationsLeft, 2);
});

test("a link invite shows no address; the app labels it by its channel", () => {
  const link = { id: "i4", channel: "LINK" as const, email: null, status: "PENDING" as const, expiresAt: later, problem: null, invitee: null };
  const dto = toSharedMomentDto({ ...row, invites: [link] }, { viewerId: "u1", apiUrl: "http://api", locale: "sr", now });
  assert.deepEqual(
    dto.invites.map((invite) => [invite.channel, invite.label, invite.status]),
    [["LINK", "", "PENDING"]]
  );
});

test("a friend sees the photo and people but no invites", () => {
  const dto = toSharedMomentDto(row, { viewerId: "u2", apiUrl: "http://api", locale: "sr", now });
  assert.equal(dto.isOwner, false);
  assert.equal(dto.participants[1]?.isMe, true);
  assert.equal(dto.participants[1]?.id, null, "only the owner gets the ids to remove friends");
  assert.deepEqual(dto.invites, []);
  assert.equal(dto.slotsLeft, 0);
});

test("a failed generation shows an error, a running one does not", () => {
  const failed = toSharedMomentDto(
    { ...row, latestJob: { status: "FAILED", errorCode: "BLOCKED" } },
    { viewerId: "u1", apiUrl: "http://api", locale: "sr", now }
  );
  assert.equal(failed.error, "GENERATION_BLOCKED");
  const running = toSharedMomentDto(
    { ...row, latestJob: { status: "IN_PROGRESS", errorCode: null } },
    { viewerId: "u1", apiUrl: "http://api", locale: "sr", now }
  );
  assert.equal(running.pending, true);
  assert.equal(running.error, null);
});

test("a new person must fit the age rule with everyone already in the photo", () => {
  const parent = { age: 42, email: "mama@example.com", confirmedGuardianEmail: null };
  const otherAdult = { age: 40, email: "tata@example.com", confirmedGuardianEmail: null };
  const child = { age: 13, email: "dete@example.com", confirmedGuardianEmail: "mama@example.com" };
  assert.equal(fitsGroup(child, [parent]), true);
  assert.equal(fitsGroup(child, [parent, otherAdult]), false);
  assert.equal(fitsGroup(otherAdult, [parent]), true);
});

test("the owner picks one age for everyone in Juče and Jednog dana; Danas keeps everyone's own age", () => {
  const scene = (period: "YESTERDAY" | "TODAY" | "SOMEDAY", minAge = 6, maxAge = 90) => ({ minAge, maxAge, isActive: true, period });
  assert.deepEqual(checkSharedChoice({ period: "TODAY", ownerAge: 36, targetAge: 50, scene: scene("TODAY") }), { targetAge: null });
  assert.deepEqual(checkSharedChoice({ period: "YESTERDAY", ownerAge: 36, targetAge: 9, scene: scene("YESTERDAY", 6, 12) }), {
    targetAge: 9
  });
  assert.deepEqual(checkSharedChoice({ period: "SOMEDAY", ownerAge: 36, targetAge: 88, scene: scene("SOMEDAY", 22) }), {
    targetAge: 88
  });
  assert.deepEqual(checkSharedChoice({ period: "YESTERDAY", ownerAge: 36, scene: scene("YESTERDAY") }), {
    error: "AGE_OUT_OF_PERIOD_RANGE"
  });
  assert.deepEqual(checkSharedChoice({ period: "YESTERDAY", ownerAge: 36, targetAge: 13, scene: scene("YESTERDAY") }), {
    error: "AGE_OUT_OF_PERIOD_RANGE"
  });
  assert.deepEqual(checkSharedChoice({ period: "SOMEDAY", ownerAge: 36, targetAge: 50, scene: scene("SOMEDAY", 60) }), {
    error: "SCENE_NOT_AVAILABLE"
  });
  assert.deepEqual(checkSharedChoice({ period: "TODAY", ownerAge: 16, scene: scene("TODAY", 18) }), { error: "SCENE_NOT_AVAILABLE" });
  assert.deepEqual(checkSharedChoice({ period: "TODAY", ownerAge: 36, scene: scene("SOMEDAY") }), { error: "SCENE_NOT_AVAILABLE" });
  assert.deepEqual(checkSharedChoice({ period: "TODAY", ownerAge: 36, scene: { ...scene("TODAY"), isActive: false } }), {
    error: "SCENE_NOT_AVAILABLE"
  });
  assert.deepEqual(checkSharedChoice({ period: "TODAY", ownerAge: 36, scene: null }), { error: "SCENE_NOT_AVAILABLE" });
});

test("invites by email reach an account only once its address is verified", () => {
  const viewer = { id: "u2", email: "ana@example.com", emailVerifiedAt: now };
  const unverified = { ...viewer, emailVerifiedAt: null };
  const byEmail = { inviteeUserId: null, email: "ana@example.com" };
  const byAccount = { inviteeUserId: "u2", email: null };

  assert.equal(isAddressedTo(byEmail, viewer), true);
  assert.equal(isAddressedTo(byEmail, unverified), false);
  assert.equal(isAddressedTo(byAccount, unverified), true);
  assert.equal(isAddressedTo({ inviteeUserId: "u3", email: null }, viewer), false);
  assert.equal(isAddressedTo({ inviteeUserId: null, email: "marko@example.com" }, viewer), false);

  assert.deepEqual(addressedToFilter(viewer), { OR: [{ inviteeUserId: "u2" }, { email: "ana@example.com" }] });
  assert.deepEqual(addressedToFilter(unverified), { OR: [{ inviteeUserId: "u2" }] });
});

test("an email invite link is answered only from the invited, verified address; a link invite by anyone", () => {
  const verified = { id: "u5", email: "petar@example.com", emailVerifiedAt: now };
  const other = { id: "u6", email: "neko@example.com", emailVerifiedAt: now };
  const email = { channel: "EMAIL" as const, status: "PENDING", email: "petar@example.com", inviteeUserId: null };
  assert.equal(inviteLinkAnswer(email, verified), "OK");
  assert.equal(inviteLinkAnswer(email, { ...verified, email: "Petar@Example.com" }), "OK");
  assert.equal(inviteLinkAnswer(email, other), "INVITE_OTHER_ADDRESS");
  assert.equal(inviteLinkAnswer(email, { ...verified, emailVerifiedAt: null }), "INVITE_NEEDS_READY");
  const link = { channel: "LINK" as const, status: "PENDING", email: null, inviteeUserId: null };
  assert.equal(inviteLinkAnswer(link, other), "OK");
  const username = { channel: "USERNAME" as const, status: "PENDING", email: null, inviteeUserId: "u5" };
  assert.equal(inviteLinkAnswer(username, verified), "OK");
  assert.equal(inviteLinkAnswer(username, other), "INVITE_NOT_FOUND");
  // Closed or expired: the acceptance itself answers that.
  assert.equal(inviteLinkAnswer({ ...email, status: "EXPIRED", email: null }, other), "OK");
});
