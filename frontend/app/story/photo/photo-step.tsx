"use client";

import type { SmokiMoment, StoryResponse } from "@sffl/shared";
import { Camera, Images, ScanFace } from "lucide-react";
import Link from "next/link";
import { useRef, type ChangeEvent } from "react";

import { useMessages } from "../../components/messages-provider";
import screen from "../../components/screen.module.css";
import { errorMessage, format } from "../../lib/messages";
import { usePhotoUpload } from "../../lib/photo-upload";
import { StepBars, StoryGate } from "../story-gate";
import styles from "../story.module.css";

const ACCEPT = "image/jpeg,image/png,image/webp";

/** Step "Jedna fotografija": upload or take the one face photo used for every frame. */
export function PhotoStep({ moment }: { moment: SmokiMoment | null }) {
  return (
    <div className={screen.page}>
      <StepBars step={moment ? 2 : 1} />
      <StoryGate>{(data) => <PhotoForm data={data} moment={moment} />}</StoryGate>
    </div>
  );
}

function PhotoForm({ data, moment }: { data: StoryResponse; moment: SmokiMoment | null }) {
  const { messages } = useMessages();
  const s = messages.story;
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const upload = usePhotoUpload();
  const photo = data.sourcePhoto;

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    upload.pick(file);
  }

  return (
    <>
      <span className={screen.eyebrow}>{s.photoEyebrow}</span>
      <h1 className={screen.title}>{s.photoTitle}</h1>
      <p className={screen.description}>{s.photoIntro}</p>

      <div className={styles.uploadFrame}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image served by the API with cookies
          <img src={photo.url} alt={s.photoAlt} />
        ) : (
          <span className={styles.uploadPlaceholder}>
            <ScanFace aria-hidden="true" />
            {s.photoPlaceholder}
          </span>
        )}
      </div>

      <input ref={camera} className="visually-hidden" type="file" accept={ACCEPT} capture="user" onChange={onFile} tabIndex={-1} />
      <input ref={gallery} className="visually-hidden" type="file" accept={ACCEPT} onChange={onFile} tabIndex={-1} />

      <div className={screen.two}>
        <button className={screen.secondary} type="button" disabled={upload.pending} onClick={() => camera.current?.click()}>
          <Camera aria-hidden="true" />
          {s.takeSelfie}
        </button>
        <button className={screen.secondary} type="button" disabled={upload.pending} onClick={() => gallery.current?.click()}>
          <Images aria-hidden="true" />
          {photo ? s.changePhoto : s.chooseFromGallery}
        </button>
      </div>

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
        <Link className={screen.primary} href={moment ? `/story/plan?moment=${moment}` : "/story"}>
          {s.continue}
        </Link>
      ) : (
        <button className={screen.primary} type="button" disabled>
          {s.continue}
        </button>
      )}
    </>
  );
}
