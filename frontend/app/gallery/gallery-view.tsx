"use client";

import { lifePeriods, MASTER_FILM_MAX_FRAMES, type CreateMasterFilmRequest, type StoryResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import styles from "../films/library.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage, format } from "../lib/messages";
import { momentFor, storyDate, storyQueryKey } from "../lib/story";
import { StoryGate } from "../story/story-gate";

type GalleryFrame = { key: string; src: string; label: string; frame: CreateMasterFilmRequest["frames"][number] };

/** "Galerija": every frame the user has; 1–9 of them, in the order picked, become a master film. */
export function GalleryView() {
  return (
    <div className={`${screen.page} ${screen.wide}`}>
      <StoryGate requireCreate={false}>{(data) => <Gallery data={data} />}</StoryGate>
    </div>
  );
}

function Gallery({ data }: { data: StoryResponse }) {
  const { messages } = useMessages();
  const g = messages.gallery;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const solo: GalleryFrame[] = data.stories.flatMap((story) =>
    lifePeriods.flatMap((period) => {
      const moment = momentFor(story, period);
      if (!moment?.photoUrl) return [];
      const label = `${messages.story.periods[period]} · ${messages.moments[story.moment]} · ${storyDate(story.createdAt)}`;
      return [{ key: `solo:${moment.id}`, src: moment.photoUrl, label, frame: { momentId: moment.id } }];
    })
  );
  const shared: GalleryFrame[] = [data.shared.mine, ...data.shared.joined].flatMap((moment) =>
    moment?.photoUrl
      ? [{ key: `shared:${moment.id}`, src: moment.photoUrl, label: `${g.shared} · ${moment.scene.title}`, frame: { sharedMomentId: moment.id } }]
      : []
  );

  function toggle(key: string) {
    if (selection.includes(key)) {
      setNotice(null);
      setSelection(selection.filter((item) => item !== key));
    } else if (selection.length >= MASTER_FILM_MAX_FRAMES) {
      setNotice(g.max);
    } else {
      setNotice(null);
      setSelection([...selection, key]);
    }
  }

  const all = [...solo, ...shared];
  const limitReached = data.masterFilmsLeft <= 0;
  const create = useMutation({
    mutationFn: () => {
      const frames = selection.flatMap((key) => all.find((item) => item.key === key)?.frame ?? []);
      return apiFetch("/films/master", { method: "POST", body: { frames } satisfies CreateMasterFilmRequest });
    },
    onMutate: () => setError(null),
    onSuccess: async () => {
      setSelection([]);
      await queryClient.invalidateQueries({ queryKey: storyQueryKey });
      router.push("/films");
    },
    onError: (failure) => setError(errorCode(failure))
  });

  const group = (title: string, frames: GalleryFrame[]) => (
    <section className={screen.section}>
      <h2 className={styles.heading}>
        {title} <span className={styles.count}>{frames.length}</span>
      </h2>
      {frames.length ? (
        <ul className={styles.grid}>
          {frames.map((frame) => {
            const position = selection.indexOf(frame.key);
            const selected = position >= 0;
            return (
              <li key={frame.key}>
                <button
                  type="button"
                  className={selected ? `${styles.choice} ${styles.selected}` : styles.choice}
                  aria-pressed={selected}
                  aria-label={format(selected ? g.deselect : g.select, { label: frame.label })}
                  onClick={() => toggle(frame.key)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies */}
                  <img src={frame.src} alt="" loading="lazy" decoding="async" />
                  <span>{frame.label}</span>
                  <b aria-hidden="true">{selected ? position + 1 : "+"}</b>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={screen.note}>{g.empty}</p>
      )}
    </section>
  );

  return (
    <>
      <span className={screen.eyebrow}>{g.eyebrow}</span>
      <h1 className={screen.title}>{g.title}</h1>
      <p className={screen.description}>{g.intro}</p>

      <div className={styles.tools}>
        <strong aria-live="polite">{format(g.selected, { count: selection.length })}</strong>
        <p className={screen.mini}>{g.order}</p>
        {notice ? (
          <p className={screen.note} role="status">
            {notice}
          </p>
        ) : null}
        <button
          className={screen.primary}
          type="button"
          disabled={selection.length === 0 || create.isPending || limitReached}
          onClick={() => create.mutate()}
        >
          {create.isPending ? g.creating : g.create}
        </button>
        <p className={screen.mini}>
          {limitReached
            ? format(g.limit, { count: data.limits.masterFilmsPerDay })
            : format(g.left, { count: data.masterFilmsLeft })}
        </p>
        {error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, error)}
          </p>
        ) : null}
        {selection.length ? (
          <button className={screen.textButton} type="button" onClick={() => setSelection([])}>
            {g.clear}
          </button>
        ) : null}
      </div>

      {group(g.soloTitle, solo)}
      {group(g.sharedTitle, shared)}
    </>
  );
}
