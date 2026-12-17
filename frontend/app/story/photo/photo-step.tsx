"use client";

import type { SmokiMoment, StoryResponse } from "@sffl/shared";
import Link from "next/link";

import { useMessages } from "../../components/messages-provider";
import { PhotoPicker } from "../../components/photo-picker";
import screen from "../../components/screen.module.css";
import { errorMessage, format } from "../../lib/messages";
import { usePhotoUpload } from "../../lib/photo-upload";
import { planHref } from "../../lib/story-links";
import { StepBars, StoryGate } from "../story-gate";
import styles from "../story.module.css";

/** Step "Jedna fotografija": upload or take the one face photo used for every frame. */
export function PhotoStep({ moment }: { moment: SmokiMoment | null }) {
  const step = moment ? 2 : 1;
  return (
    <div className={screen.page}>
      <StepBars step={step} />
      <StoryGate>{(data) => <PhotoForm data={data} moment={moment} step={step} />}</StoryGate>
    </div>
  );
}

type PhotoFormProps = { data: StoryResponse; moment: SmokiMoment | null; step: number };

function PhotoForm({ data, moment, step }: PhotoFormProps) {
  const { messages } = useMessages();
  const s = messages.story;
  const upload = usePhotoUpload();
  const photo = data.sourcePhoto;

  return (
    <>
      <span className={screen.eyebrow}>
        {step}/3 — {s.photoEyebrow}
      </span>
      <h1 className={screen.title}>{s.photoTitle}</h1>
      <p className={screen.description}>{s.photoIntro}</p>

      <div className={styles.photoForm}>
        <PhotoPicker image={photo?.url ?? null} onFile={upload.pick} disabled={upload.pending} />

        {upload.pending ? (
          <p className={screen.note} role="status">
            {s.uploading}
          </p>
        ) : null}
        {upload.error ? (
          <p className={screen.error} role="alert">
            {errorMessage(messages, upload.error)}
          </p>
        ) : null}

        <ul className={styles.tips}>
          {s.photoTips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>

        <div className={styles.ageBox}>
          <strong>{format(s.yourAge, { age: data.currentAge })}</strong>
          <p className={screen.mini}>{s.yourAgeHint}</p>
        </div>

        {photo && !upload.pending ? (
          <Link className={screen.primary} href={moment ? planHref(moment) : "/story"}>
            {s.continue}
          </Link>
        ) : (
          <button className={screen.primary} type="button" disabled>
            {s.continue}
          </button>
        )}
      </div>
    </>
  );
}
