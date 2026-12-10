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
  friendInvites: [],
  friendsConnected: [],
  groupFilms: [],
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

test("a friend made a film with me: told when it starts and again when its film is ready", () => {
  const news = buildNews({
    ...base,
    invites: [],
    joined: [],
    storyFilms: [],
    masterFilms: [],
    inviteFriendAt: null,
    friendInvites: [{ id: "fi1", from: "@ana", createdAt: new Date("2026-12-09T08:00:00Z") }],
    friendsConnected: [{ id: "fi2", name: "@marko", at: new Date("2026-12-09T07:00:00Z") }],
    groupFilms: [
      {
        storyId: "s9",
        author: "@marjan",
        moment: "MUSIC",
        startedAt: new Date("2026-12-09T09:00:00Z"),
        filmId: "f9",
        readyAt: new Date("2026-12-09T09:05:00Z")
      },
      { storyId: "s8", author: "@ana", moment: "MOVIE", startedAt: new Date("2026-12-09T11:00:00Z"), filmId: null, readyAt: null }
    ]
  });
  const kinds = news.items.filter((item) => item.kind !== "INSPIRATION").map((item) => `${item.kind}:${item.href}`);
  assert.deepEqual(kinds, [
    "GROUP_FILM_STARTED:/story/result?story=s8",
    "GROUP_FILM_READY:/story/result?story=s9",
    "GROUP_FILM_STARTED:/story/result?story=s9",
    "FRIEND_INVITE:/people",
    "FRIEND_CONNECTED:/people"
  ]);
});
