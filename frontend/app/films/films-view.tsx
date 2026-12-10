"use client";

import type { FilmDto, SharedMomentDto, StoryResponse } from "@sffl/shared";
import { Download, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { FilmPlayer, FilmStatus, useFilmActions } from "../components/film-player";
import { FilmShare } from "../components/film-share";
import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { errorMessage, format } from "../lib/messages";
import { momentFor, storyDate, storyHref } from "../lib/story";
import { StoryFrames } from "../story/story-frames";
import { StoryGate } from "../story/story-gate";
import styles from "./library.module.css";

/** "Moji filmovi": the film of every story, group films and master films. */
export function FilmsView() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate requireCreate={false}>{(data) => <Films data={data} />}</StoryGate>
    </div>
  );
}

function Films({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const f = messages.films;
  const stories = data.stories.flatMap((story) => {
    const poster = momentFor(story, "TODAY")?.photoUrl ?? story.moments.find((moment) => moment.photoUrl)?.photoUrl;
    return poster ? [{ story, poster }] : [];
  });
  const shared = [data.shared.mine, ...data.shared.joined].filter(
    (moment): moment is SharedMomentDto => Boolean(moment?.photoUrl)
  );

  return (
    <>
      <span className={screen.eyebrow}>{f.eyebrow}</span>
      <h1 className={screen.title}>{f.title}</h1>
      <p className={screen.description}>{f.intro}</p>
      <div className={styles.topAction}>
        <Link className={screen.primary} href="/story">
          {f.newMoment}
        </Link>
      </div>

      <div className={styles.columns}>
        <section className={screen.section} aria-labelledby="solo-title">
          <h2 id="solo-title" className={styles.heading}>
            {f.soloTitle} <span className={styles.count}>{stories.length}</span>
          </h2>
          {stories.length ? (
            <div className={screen.stack}>
              {stories.map(({ story, poster }) => {
                const title = `${messages.moments[story.moment]} · ${storyDate(story.createdAt)}`;
                return (
                  <article key={story.id} className={styles.card}>
                    {story.film?.videoUrl ? (
                      <FilmPlayer film={story.film} label={format(messages.film.player, { title })} />
                    ) : (
                      <Link className={styles.poster} href={storyHref(story.id)} aria-label={f.open}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
                        <img src={poster} alt="" loading="lazy" decoding="async" />
                        <span>
                          <Play aria-hidden="true" />
                        </span>
                      </Link>
                    )}
                    <FilmStatus film={story.film} canRetry={story.isAuthor} />
                    {story.film ? (
                      <FilmShare film={story.film} filename={`smoki-${story.moment.toLowerCase()}`} owner={story.isAuthor} />
                    ) : null}
                    <h3>{title}</h3>
                    {story.group ? (
                      <p className={screen.mini}>
                        {format(messages.story.withFriends, {
                          names: story.people.filter((person) => !person.isMe).map((person) => person.name).join(", ")
                        })}
                      </p>
                    ) : null}
                    <StoryFrames story={story} />
                    <Link className={screen.secondary} href={storyHref(story.id)}>
                      {f.open}
                    </Link>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className={screen.note}>{f.soloEmpty}</p>
          )}
        </section>

        <section className={screen.section} aria-labelledby="shared-films-title">
          <h2 id="shared-films-title" className={styles.heading}>
            {f.sharedTitle} <span className={styles.count}>{shared.length}</span>
          </h2>
          {shared.length ? (
            <div className={screen.stack}>
              {shared.map((moment) => (
                <article key={moment.id} className={styles.card}>
                  {moment.film?.videoUrl ? (
                    <FilmPlayer film={moment.film} label={format(messages.film.player, { title: moment.scene.title })} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
                    <img className={styles.sharedImage} src={moment.photoUrl ?? ""} alt={format(messages.shared.photoAlt, { scene: moment.scene.title })} />
                  )}
                  <FilmStatus film={moment.film} canRetry={moment.isOwner} />
                  {moment.film ? <FilmShare film={moment.film} filename="smoki-zajednicki-film" owner={moment.isOwner} /> : null}
                  <h3>{moment.scene.title}</h3>
                  <p className={screen.mini}>{moment.participants.map((person) => person.name).join(" · ")}</p>
                  <Link className={screen.secondary} href="/people">
                    {f.openPeople}
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p className={screen.note}>{f.sharedEmpty}</p>
          )}

          <h2 className={`${styles.heading} ${screen.section}`}>
            {f.masterTitle} <span className={styles.count}>{data.masterFilms.length}</span>
          </h2>
          {data.masterFilms.length ? (
            <div className={screen.stack}>
              {data.masterFilms.map((film) => (
                <MasterFilm key={film.id} film={film} />
              ))}
            </div>
          ) : (
            <div className={screen.stack}>
              <p className={screen.note}>{f.masterEmpty}</p>
              <Link className={screen.secondary} href="/gallery">
                {f.openGallery}
              </Link>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function MasterFilm({ film }: { film: FilmDto }) {
  const { messages } = useMessages();
  const f = messages.films;
  const actions = useFilmActions(film, "smoki-master-film");
  const [confirming, setConfirming] = useState(false);
  const title = format(f.masterItem, { date: storyDate(film.createdAt) });

  return (
    <article className={styles.card}>
      {film.videoUrl ? (
        <FilmPlayer film={film} label={format(messages.film.player, { title })} />
      ) : film.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
        <img className={styles.sharedImage} src={film.posterUrl} alt="" loading="lazy" decoding="async" />
      ) : null}
      <FilmStatus film={film} canRetry />
      <FilmShare film={film} filename="smoki-master-film" owner />
      <h3>{title}</h3>
      <p className={screen.mini}>{format(f.masterFrames, { count: film.frameCount })}</p>
      {film.videoUrl ? (
        <button className={screen.secondary} type="button" disabled={actions.download.isPending} onClick={() => actions.download.mutate()}>
          <Download aria-hidden="true" />
          {messages.film.download}
        </button>
      ) : null}
      {confirming ? (
        <div className={screen.stack}>
          <p className={screen.mini}>{messages.film.deleteText}</p>
          <button className={screen.primary} type="button" disabled={actions.remove.isPending} onClick={() => actions.remove.mutate()}>
            {messages.film.deleteConfirm}
          </button>
          <button className={screen.textButton} type="button" onClick={() => setConfirming(false)}>
            {messages.shared.cancel}
          </button>
        </div>
      ) : (
        <button className={screen.textButton} type="button" onClick={() => setConfirming(true)}>
          {messages.film.delete}
        </button>
      )}
      {actions.error ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, actions.error)}
        </p>
      ) : null}
    </article>
  );
}
