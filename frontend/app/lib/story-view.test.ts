import type { FilmDto, MomentDto, StoryDto } from "@sffl/shared";
import assert from "node:assert/strict";
import test from "node:test";

import { countPhotos, featuredStory, frameYear, storyPhoto, storyState } from "./story-view";

function frame(period: MomentDto["period"], targetAge: number, over: Partial<MomentDto> = {}): MomentDto {
  return {
    id: period,
    period,
    targetAge,
    scene: { id: "s", title: "Scena", territory: "RELAXING" },
    status: "PHOTO_READY",
    pending: false,
    photoUrl: `/media/${period}`,
    error: null,
    generationsLeft: 3,
    createdAt: "2026-12-17T10:00:00.000Z",
    ...over
  };
}

function story(over: Partial<StoryDto> = {}): StoryDto {
  return {
    id: "a",
    moment: "MUSIC",
    createdAt: "2026-12-17T10:00:00.000Z",
    group: false,
    isAuthor: true,
    people: [],
    moments: [frame("YESTERDAY", 8), frame("TODAY", 42), frame("SOMEDAY", 70)],
    film: null,
    ...over
  };
}

const film = (over: Partial<FilmDto>) => ({ status: "PENDING", pending: false, videoUrl: null, ...over }) as FilmDto;
const noPhoto = { photoUrl: null, error: "TIMEOUT" };

test("a story is being made until its first film can be played", () => {
  const working = [frame("YESTERDAY", 8, { pending: true, photoUrl: null }), frame("TODAY", 42)];
  assert.equal(storyState(story({ moments: working })), "MAKING");
  assert.equal(storyState(story({ film: film({ pending: true }) })), "MAKING");
  assert.equal(storyState(story({ film: film({ videoUrl: "/v", status: "READY" }) })), "READY");
});

test("the film stays playable while a frame or a new version is made", () => {
  const working = [frame("YESTERDAY", 8, { pending: true }), frame("TODAY", 42)];
  assert.equal(storyState(story({ moments: working, film: film({ videoUrl: "/v", pending: true }) })), "READY");
});

test("without a film the photos are shown; without photos the story failed (never an endless wait)", () => {
  assert.equal(storyState(story({ film: film({ status: "FAILED" }) })), "PHOTOS");
  assert.equal(storyState(story()), "PHOTOS");
  assert.equal(storyState(story({ moments: [frame("YESTERDAY", 8, noPhoto), frame("TODAY", 42, noPhoto)] })), "FAILED");
});

test("the story's picture is Danas, otherwise the first photo", () => {
  assert.equal(storyPhoto(story()), "/media/TODAY");
  assert.equal(storyPhoto(story({ moments: [frame("TODAY", 42, noPhoto), frame("SOMEDAY", 70)] })), "/media/SOMEDAY");
});

test("the home screen shows the story being made first, otherwise the newest", () => {
  const ready = story({ id: "new", film: film({ videoUrl: "/v" }) });
  const making = story({ id: "old", film: film({ pending: true }) });
  assert.equal(featuredStory([ready, making])?.id, "old");
  assert.equal(featuredStory([ready, story({ id: "b" })])?.id, "new");
  assert.equal(featuredStory([]), null);
});

test("years follow the age at the time the story was made", () => {
  const item = story();
  assert.deepEqual(item.moments.map((moment) => frameYear(item, moment)), [1992, 2026, 2054]);
});

test("no years that would give away the age of the friend who made the film, or without a Danas frame", () => {
  const friends = story({ group: true, isAuthor: false });
  assert.deepEqual(friends.moments.map((moment) => frameYear(friends, moment)), [null, 2026, null]);
  const partial = story({ moments: [frame("YESTERDAY", 8)] });
  assert.equal(frameYear(partial, partial.moments[0]!), null);
});

test("the gallery counts finished frames and shared photos", () => {
  const mine = { photoUrl: "/media/shared" };
  const data = { stories: [story(), story({ moments: [frame("TODAY", 42, noPhoto)] })], shared: { mine, joined: [{ photoUrl: null }] } };
  assert.equal(countPhotos(data as unknown as Parameters<typeof countPhotos>[0]), 4);
});
