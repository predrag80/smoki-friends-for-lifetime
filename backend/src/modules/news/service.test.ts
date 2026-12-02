import assert from "node:assert/strict";
import { test } from "node:test";

import { buildNews, type NewsInput } from "./service.js";

const base: NewsInput = {
  now: new Date("2026-12-10T12:00:00Z"),
  seenAt: new Date("2026-12-05T00:00:00Z"),
  invites: [{ id: "i1", from: "@ana", scene: "Karaoke veče", createdAt: new Date("2026-12-09T10:00:00Z") }],
  joined: [{ id: "p1", name: "@marko", joinedAt: new Date("2026-12-04T10:00:00Z") }],
  storyFilms: [{ id: "f1", storyId: "s1", moment: "Muzika", storyCreatedAt: new Date("2026-12-08T09:00:00Z"), readyAt: new Date("2026-12-08T10:00:00Z") }],
  sharedFilms: [],
  masterFilms: [{ id: "f2", readyAt: new Date("2026-12-07T10:00:00Z") }],
  inviteFriendAt: new Date("2026-12-08T10:00:00Z")
};

test("news is newest first; items after the last visit are unread", () => {
  const news = buildNews(base);
  assert.deepEqual(
    news.items.map((item) => [item.kind, item.unread]),
    [
      ["INVITE", true],
      ["STORY_FILM", true],
      ["INVITE_FRIEND", true],
      ["MASTER_FILM", true],
      ["FRIEND_JOINED", false],
      ["INSPIRATION", false],
      ["INSPIRATION", false]
    ]
  );
  assert.equal(news.unread, 4);
  assert.equal(news.items[1]?.href, "/story/result?story=s1");
  assert.deepEqual(news.items[0]?.values, { from: "@ana", scene: "Karaoke veče" });
});

test("everything is new before the first visit; inspirations wait for their date", () => {
  assert.equal(buildNews({ ...base, seenAt: null }).unread, 7);
  const early = buildNews({ ...base, now: new Date("2026-11-30T12:00:00Z") });
  assert.equal(early.items.filter((item) => item.kind === "INSPIRATION").length, 0);
});
