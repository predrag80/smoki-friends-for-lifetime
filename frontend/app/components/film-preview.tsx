"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";

import styles from "./film-preview.module.css";
import { useMessages } from "./messages-provider";

export type FilmFrame = { src: string; period: string; caption: string };

const FRAME_MS = 3600;
const CLOSING_MS = 2400;
const TICK_MS = 100;

type FilmPreviewProps = {
  frames: FilmFrame[];
  /** Line under the player (e.g. that the real film is coming, or that this is an example). */
  note: string;
};

/**
 * Placeholder for the film (step 1): a 16:9 slideshow of the ready frames with a slow zoom, crossfades and a closing
 * card. The real montage is rendered by the worker later; this only previews the story in the browser.
 */
export function FilmPreview({ frames, note }: FilmPreviewProps) {
  const { messages } = useMessages();
  const total = frames.length * FRAME_MS + CLOSING_MS;
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const timer = setInterval(() => setElapsed((value) => (value + TICK_MS) % total), TICK_MS);
    return () => clearInterval(timer);
  }, [playing, total, frames.length]);

  if (frames.length === 0) return null;
  const index = Math.min(Math.floor(elapsed / FRAME_MS), frames.length);
  const closing = index >= frames.length;

  return (
    <figure className={styles.film} aria-label={messages.film.label}>
      <div className={styles.stage}>
        {frames.map((frame, i) => (
          <div key={frame.src} className={i === index ? `${styles.slide} ${styles.active}` : styles.slide} aria-hidden={i !== index}>
            {/* eslint-disable-next-line @next/next/no-img-element -- private or placeholder image */}
            <img className={styles.backdrop} src={frame.src} alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element -- private or placeholder image */}
            <img className={styles.photo} src={frame.src} alt={`${frame.period}: ${frame.caption}`} />
            <div className={styles.caption}>
              <strong>{frame.period}</strong>
              <span>{frame.caption}</span>
            </div>
          </div>
        ))}
        <div className={closing ? `${styles.closing} ${styles.active}` : styles.closing} aria-hidden={!closing}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img src="/email/smoki-logo.png" alt="" />
          <strong>{messages.film.closing}</strong>
          <span>{messages.nav.tagline}</span>
        </div>
      </div>

      <div className={styles.controls}>
        <button type="button" className={styles.play} onClick={() => setPlaying((value) => !value)}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? messages.film.pause : messages.film.play}
        </button>
        <div className={styles.segments}>
          {[...frames.map((frame) => frame.period), messages.film.closing].map((label, i) => (
            <button
              key={label}
              type="button"
              className={styles.segment}
              aria-label={label}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setElapsed(i * FRAME_MS)}
            >
              <span
                style={{
                  width: i < index ? "100%" : i === index ? `${((elapsed - i * FRAME_MS) / (closing ? CLOSING_MS : FRAME_MS)) * 100}%` : "0%"
                }}
              />
            </button>
          ))}
        </div>
        <time className={styles.time}>
          {Math.floor(elapsed / 1000)} / {Math.ceil(total / 1000)} s
        </time>
      </div>
      <figcaption className={styles.note}>{note}</figcaption>
    </figure>
  );
}
