"use client";

import type { StoryDto, StoryResponse } from "@sffl/shared";
import { Clapperboard, Images, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";

import { FilmPlayer, FilmStatus } from "../components/film-player";
import { FilmButtons } from "../components/film-share";
import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { SmokiLoader } from "../components/smoki-loader";
import { useFriends } from "../lib/friends";
import { format } from "../lib/messages";
import { isGenerating, isStoryPending, storyDate, storyHref } from "../lib/story";
import { NEW_STORY_ID, newStoryHref } from "../lib/story-links";
import { countPhotos, featuredStory, otherPeople, storyPhoto, storyState } from "../lib/story-view";
import { FriendSlots, IncomingInvites, MissingFriendCard } from "../people/friend-cards";
import styles from "./home.module.css";
import { NewStory } from "./new-story";
import { StoryFrames } from "./story-frames";
import { StoryGate } from "./story-gate";

/**
 * "Moja priča": the first story starts with the choice of a moment (client design 01.04); afterwards the newest story
 * is on top (01.08 while it is made, 01.09 when it is ready), then friends, gallery, stories and a new story.
 */
export function StoryHome() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate>{(data) => <Home data={data} />}</StoryGate>
    </div>
  );
}

function Home({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const s = messages.story;
  const story = featuredStory(data.stories);
  const hasStory = story !== null;

  // A link to the choice of a moment from another screen: the section exists only once the stories are loaded.
  useEffect(() => {
    if (hasStory && window.location.hash === `#${NEW_STORY_ID}`) document.getElementById(NEW_STORY_ID)?.scrollIntoView();
  }, [hasStory]);

  if (!story) {
    return (
      <>
        <OtherWork data={data} story={null} />
        <NewStory data={data} first />
        <div className={styles.shelf}>
          <SourcePhoto data={data} />
        </div>
      </>
    );
  }
  return (
    <>
      <OtherWork data={data} story={story} />
      <div className={styles.columns}>
        <StoryHero data={data} story={story} />
        <Friends />
        <Shelf title={`${s.galleryTitle} (${countPhotos(data)})`} href="/gallery" link={s.galleryLink} icon={<Images aria-hidden="true" strokeWidth={1.8} />}>
          <StoryFrames story={story} />
        </Shelf>
        <Shelf title={s.storiesTitle} href="/films" link={s.storiesLink} icon={<Clapperboard aria-hidden="true" strokeWidth={1.8} />}>
          <StoryTiles stories={data.stories} />
        </Shelf>
      </div>
      <NewStory data={data} first={false} />
      <div className={styles.shelf}>
        <SourcePhoto data={data} />
      </div>
    </>
  );
}

/** Says that something is being made when the story on top does not show it (a frame again, a shared photo…). */
function OtherWork({ data, story }: { data: StoryResponse; story: StoryDto | null }) {
  const s = useMessages().messages.story;
  const pendingStory = data.stories.find(isStoryPending);
  if (!isGenerating(data) || (story && (storyState(story) === "MAKING" || (story.film?.pending && !pendingStory)))) return null;
  return (
    <div className={styles.banner} role="status">
      <span className={screen.spinner} aria-hidden="true" />
      <span>{pendingStory && storyState(pendingStory) === "READY" ? s.frameAgain : s.inProgress}</span>
      {pendingStory ? <Link href={storyHref(pendingStory.id)}>{s.inProgressCta}</Link> : null}
    </div>
  );
}

/** The story on top: its film, or what there is of it so far. */
function StoryHero({ data, story }: { data: StoryResponse; story: StoryDto }) {
  const { messages } = useMessages();
  const s = messages.story;
  const state = storyState(story);
  const photo = storyPhoto(story);
  const name = data.shared.username;

  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <span className={screen.eyebrow}>{name ? format(s.helloName, { name }) : s.hello}</span>
      <h1 id="hero-title" className={screen.title}>
        {(story.group ? s.groupStates : s.states)[state]}
      </h1>
      {story.group ? <p className={screen.mini}>{format(s.withFriends, { names: otherPeople(story) })}</p> : null}

      {state === "READY" && story.film ? (
        <FilmPlayer film={story.film} label={format(messages.film.player, { title: messages.moments[story.moment] })} />
      ) : (
        <Link className={styles.box} href={storyHref(story.id)}>
          {state === "MAKING" ? <SmokiLoader /> : null}
          {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
          {state === "PHOTOS" && photo ? <img src={photo} alt="" /> : null}
          <span className={state === "MAKING" ? styles.boxNote : `${screen.primary} ${styles.boxButton}`}>
            {state === "MAKING" ? s.inProgressCta : s.openStory}
          </span>
        </Link>
      )}
      {state === "MAKING" ? null : <FilmStatus film={story.film} canRetry={story.isAuthor} />}
      <FilmButtons film={story.film} filename={`smoki-${story.moment.toLowerCase()}`} />
      <Link className={styles.more} href={newStoryHref}>
        <Clapperboard aria-hidden="true" strokeWidth={1.8} />
        {s.newMoment}
      </Link>
    </section>
  );
}

/** Invites waiting for an answer, or an invitation to invite, above the circle. The rest of the screen never waits. */
function Friends() {
  const { messages } = useMessages();
  const friends = useFriends();
  const incoming = friends.data?.incoming ?? [];
  return (
    <section className={styles.shelf} aria-labelledby="home-friends">
      <h2 id="home-friends" className={`${styles.kicker} ${styles.friendsKicker}`}>
        {messages.story.friendsTitle}
        {incoming.length ? <span className={styles.badge}>{incoming.length}</span> : null}
      </h2>
      {friends.data ? (
        <>
          <IncomingInvites invites={incoming} fallback={<MissingFriendCard />} max={1} />
          <FriendSlots friends={friends.data.friends} invites={friends.data.invites} href="/people" />
        </>
      ) : friends.isError ? (
        <MissingFriendCard />
      ) : (
        <p className={`${screen.mini} ${styles.friendsLoading}`}>{messages.friends.loading}</p>
      )}
    </section>
  );
}

type ShelfProps = { title: string; href: string; link: string; icon: ReactNode; children: ReactNode };

function Shelf({ title, href, link, icon, children }: ShelfProps) {
  return (
    <section className={styles.shelf}>
      <h2 className={styles.kicker}>{title}</h2>
      {children}
      <Link className={styles.more} href={href}>
        {icon}
        {link}
      </Link>
    </section>
  );
}

/** The three newest stories; a story with friends carries their names. Empty places keep the row of three. */
function StoryTiles({ stories }: { stories: StoryDto[] }) {
  const { messages } = useMessages();
  const s = messages.story;
  const shown = stories.slice(0, 3);
  return (
    <ul className={screen.frames}>
      {shown.map((story) => {
        const state = storyState(story);
        const photo = state === "MAKING" ? null : storyPhoto(story);
        const title = story.group ? otherPeople(story) : messages.moments[story.moment];
        return (
          <li key={story.id}>
            <Link className={screen.frame} href={storyHref(story.id)} aria-label={`${title}, ${storyDate(story.createdAt)}`}>
              {photo ? (
                <span className={styles.still}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
                  <img src={photo} alt="" />
                  {state === "READY" ? (
                    <span className={styles.play}>
                      <Play aria-hidden="true" strokeWidth={1.8} />
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className={screen.frameEmpty}>
                  {state === "MAKING" ? <SmokiLoader className={screen.frameLoader} /> : s.statusFailed}
                </span>
              )}
              <span className={screen.frameLabel}>{title}</span>
            </Link>
          </li>
        );
      })}
      {Array.from({ length: 3 - shown.length }, (_, index) => (
        <li key={index} className={styles.blank} aria-hidden="true" />
      ))}
    </ul>
  );
}

function SourcePhoto({ data }: { data: StoryResponse }) {
  const s = useMessages().messages.story;
  return (
    <section className={styles.source} aria-labelledby="photo-title">
      <h2 id="photo-title" className={styles.kicker}>
        {s.photoCardTitle}
      </h2>
      <div className={`${screen.card} ${styles.photoCard}`}>
        {data.sourcePhoto ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
          <img src={data.sourcePhoto.url} alt={s.photoAlt} />
        ) : null}
        <div className={screen.stack}>
          {data.sourcePhoto ? null : <p className={screen.mini}>{s.photoCardMissing}</p>}
          <Link className={screen.secondary} href="/story/photo">
            {data.sourcePhoto ? s.changePhoto : s.photoCardAdd}
          </Link>
        </div>
      </div>
    </section>
  );
}
