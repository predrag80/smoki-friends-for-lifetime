import assert from "node:assert/strict";
import { test } from "node:test";

import { filmReadyMessage, reminderMessage } from "./emails.js";

test("the film email names the moment and links to the story", () => {
  const message = filmReadyMessage("sr", "a@example.com", "http://app/story/result?story=s1", "Muzika");
  assert.equal(message.subject, "Tvoj Smoki film je spreman");
  assert.ok(message.text.includes("„Muzika”"));
  assert.ok(message.text.includes("http://app/story/result?story=s1"));
  assert.equal(message.headers, undefined);
});

test("reminders carry a one-click unsubscribe link and headers; other locales fall back to Serbian", () => {
  const message = reminderMessage("INVITE_FRIEND", "de", "a@example.com", "http://app/people", {
    pageUrl: "http://app/unsubscribe?token=t",
    oneClickUrl: "http://api/reminders/unsubscribe?token=t"
  });
  assert.equal(message.subject, "Neko ti nedostaje?");
  assert.ok(message.text.includes("Odjavi se od ovih poruka: http://app/unsubscribe?token=t"));
  assert.ok(message.html.includes('href="http://app/unsubscribe?token=t"'));
  assert.deepEqual(message.headers, {
    "List-Unsubscribe": "<http://api/reminders/unsubscribe?token=t>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
  });
});
