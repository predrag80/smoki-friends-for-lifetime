"use client";

import { Camera, Images, ScanFace, X } from "lucide-react";
import { useRef, type ChangeEvent } from "react";

import { PHOTO_ACCEPT } from "../lib/photo-upload";
import { useMessages } from "./messages-provider";
import styles from "./photo-picker.module.css";
import screen from "./screen.module.css";

type PhotoPickerProps = {
  /** Address of the chosen photo, or null while there is none. */
  image: string | null;
  onFile: (file: File) => void;
  /** Left out where the photo can only be replaced. */
  onRemove?: () => void;
  disabled?: boolean;
};

/** The face photo: a box with the photo (or an invitation to add it), "Snimi selfi" and "Izaberi iz galerije". */
export function PhotoPicker({ image, onFile, onRemove, disabled }: PhotoPickerProps) {
  const { messages } = useMessages();
  const s = messages.story;
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onFile(file);
  }

  return (
    <div className={styles.picker}>
      {image ? (
        <div className={styles.box}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private image from the API or a local preview */}
          <img src={image} alt={s.photoAlt} />
          {onRemove ? (
            <button className={styles.remove} type="button" disabled={disabled} onClick={onRemove}>
              <X aria-hidden="true" strokeWidth={1.8} />
              {s.removePhoto}
            </button>
          ) : null}
        </div>
      ) : (
        <button className={`${styles.box} ${styles.empty}`} type="button" disabled={disabled} onClick={() => gallery.current?.click()}>
          <ScanFace aria-hidden="true" strokeWidth={1.8} />
          {s.photoPlaceholder}
        </button>
      )}

      <input ref={camera} className="visually-hidden" type="file" accept={PHOTO_ACCEPT} capture="user" onChange={onChange} tabIndex={-1} />
      <input ref={gallery} className="visually-hidden" type="file" accept={PHOTO_ACCEPT} onChange={onChange} tabIndex={-1} />

      <div className={`${screen.two} ${styles.actions}`}>
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={disabled}
          onClick={() => camera.current?.click()}
        >
          <Camera aria-hidden="true" strokeWidth={1.8} />
          {s.takeSelfie}
        </button>
        <button
          className={`${screen.secondary} ${screen.small}`}
          type="button"
          disabled={disabled}
          onClick={() => gallery.current?.click()}
        >
          <Images aria-hidden="true" strokeWidth={1.8} />
          {s.chooseFromGallery}
        </button>
      </div>
    </div>
  );
}
