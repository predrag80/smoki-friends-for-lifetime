import assert from "node:assert/strict";
import { test } from "node:test";

import { chooseReminder, isCampaignActive, type ReminderState } from "./service.js";

const day = 24 * 60 * 60 * 1000;
const now = new Date("2027-02-01T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * day);
const base: ReminderState = { now, registeredAt: ago(30), sent: [], lastStoryAt: ago(10), hasCompleteStory: true, onSharedPhoto: true };

test("the campaign runs from the start date to the end date included", () => {
  assert.equal(isCampaignActive(new Date("2026-12-31T23:59:59Z"), "2027-01-01", "2027-03-31"), false);
  assert.equal(isCampaignActive(new Date("2027-01-01T00:00:00Z"), "2027-01-01", "2027-03-31"), true);
  assert.equal(isCampaignActive(new Date("2027-03-31T23:59:59Z"), "2027-01-01", "2027-03-31"), true);
  assert.equal(isCampaignActive(new Date("2027-04-01T00:00:00Z"), "2027-01-01", "2027-03-31"), false);
});

test("the reminder fits where the user is", () => {
  assert.equal(chooseReminder({ ...base, lastStoryAt: null }), "FIRST_STORY");
  assert.equal(chooseReminder({ ...base, onSharedPhoto: false }), "INVITE_FRIEND");
  assert.equal(chooseReminder({ ...base, hasCompleteStory: false, onSharedPhoto: false }), "NEW_MOMENT");
  assert.equal(chooseReminder(base), "NEW_MOMENT");
});

test("active users, recent reminders and the limit stop reminders", () => {
  assert.equal(chooseReminder({ ...base, lastStoryAt: ago(3) }), null);
  assert.equal(chooseReminder({ ...base, lastStoryAt: null, registeredAt: ago(2) }), null);
  assert.equal(chooseReminder({ ...base, sent: [{ kind: "NEW_MOMENT", sentAt: ago(5) }] }), null);
  const three = [ago(30), ago(20), ago(10)].map((sentAt) => ({ kind: "NEW_MOMENT" as const, sentAt }));
  assert.equal(chooseReminder({ ...base, sent: three }), null);
});

test("'napravi priču' and 'pozovi prijatelja' are sent only once", () => {
  assert.equal(chooseReminder({ ...base, lastStoryAt: null, sent: [{ kind: "FIRST_STORY", sentAt: ago(8) }] }), null);
  assert.equal(chooseReminder({ ...base, onSharedPhoto: false, sent: [{ kind: "INVITE_FRIEND", sentAt: ago(8) }] }), "NEW_MOMENT");
});
