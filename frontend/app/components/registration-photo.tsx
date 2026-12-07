"use client";

import type { MeResponse } from "@sffl/shared";
import { useMutation } from "@tanstack/react-query";
import { Camera, Images, ScanFace } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { checkPhotoFile, uploadSourcePhoto } from "../lib/photo-upload";
import type { DerivedProfile } from "../lib/profile";
import { useMessages } from "./messages-provider";
import styles from "./registration-photo.module.css";
import ui from "./ui.module.css";

const ACCEPT = "image/jpeg,image/png,image/webp";

type FieldProps = {
  derived: Pick<DerivedProfile, "photoAllowed" | "guardianRequired">;
  photo: File | null;
  onPhoto: (file: File | null) => void;
  /** Left out after the account exists: the consent was already given. */
  consent?: { checked: boolean; onChange: (checked: boolean) => void };
  error?: string | undefined;
  disabled?: boolean;
};

/**
 * The face photo at registration (decided 2026-12-07). Below the consent age it waits for the guardian, so the field
 * only says when it comes.
 */
export function RegistrationPhotoField({ derived, photo, onPhoto, consent, error, disabled }: FieldProps) {
  const { messages } = useMessages();
  const f = messages.form;
  const s = messages.story;
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  if (derived.guardianRequired) return <p className={ui.hint}>{f.photoLater}</p>;
  if (!derived.photoAllowed) return null;

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = checkPhotoFile(file);
    setFileError(problem);
    onPhoto(problem ? null : file);
  }

  const shownError = fileError ?? error;

  return (
    <fieldset className={ui.fieldset} aria-describedby={shownError ? "photo-error" : "photo-hint"}>
      <legend className={ui.label}>{f.photo}</legend>
      <p id="photo-hint" className={ui.hint}>
        {f.photoHint}
      </p>
      <div className={styles.frame}>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
          <img src={preview} alt={s.photoAlt} />
        ) : (
          <span className={styles.placeholder}>
            <ScanFace aria-hidden="true" />
            {s.photoPlaceholder}
          </span>
        )}
      </div>
      <input ref={camera} className="visually-hidden" type="file" accept={ACCEPT} capture="user" onChange={onFile} tabIndex={-1} />
      <input ref={gallery} className="visually-hidden" type="file" accept={ACCEPT} onChange={onFile} tabIndex={-1} />
      <div className={styles.buttons}>
        <button className={ui.secondary} type="button" disabled={disabled} onClick={() => camera.current?.click()}>
          <Camera aria-hidden="true" />
          {s.takeSelfie}
        </button>
        <button className={ui.secondary} type="button" disabled={disabled} onClick={() => gallery.current?.click()}>
          <Images aria-hidden="true" />
          {photo ? s.changePhoto : s.chooseFromGallery}
        </button>
      </div>
      {consent ? (
        <label className={ui.check}>
          <input
            type="checkbox"
            checked={consent.checked}
            aria-invalid={error === "photoConsentRequired" ? true : undefined}
            onChange={(event) => consent.onChange(event.target.checked)}
          />
          <span>
            {f.photoConsent} <span className={ui.hint}>{messages.account.photoText}</span>
          </span>
        </label>
      ) : null}
      {shownError ? (
        <p id="photo-error" className={ui.fieldError}>
          {errorMessage(messages, shownError)}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * Sends the photo right after the account was made. When the face check refuses it the account stays, and the form
 * switches to a retry step where the user picks another photo or goes on without one.
 */
export function useRegistrationPhoto(onDone: () => void) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [retrying, setRetrying] = useState(false);
  const upload = useMutation({
    mutationFn: uploadSourcePhoto,
    onMutate: () => setError(undefined),
    onSuccess: onDone,
    onError: (failure) => {
      setError(errorCode(failure));
      setRetrying(true);
    }
  });

  return {
    photo,
    setPhoto: (file: File | null) => {
      setPhoto(file);
      setError(undefined);
    },
    error,
    setError,
    retrying,
    pending: upload.isPending,
    /** After sign-up: upload when the account may already have a photo, otherwise go on. */
    afterSignup(me: MeResponse) {
      if (photo && me.readiness.canUploadPhoto) upload.mutate(photo);
      else onDone();
    },
    retry() {
      if (photo) upload.mutate(photo);
    }
  };
}

type RetryProps = { state: ReturnType<typeof useRegistrationPhoto>; onSkip: () => void };

/** Shown when the account exists but the photo was refused (no clear face, too small, AI not available…). */
export function RegistrationPhotoRetry({ state, onSkip }: RetryProps) {
  const { messages } = useMessages();
  const r = messages.register;

  // The form above is gone; start the retry step at the top of the page.
  useEffect(() => window.scrollTo({ top: 0 }), []);

  return (
    <div className={ui.stack}>
      <p className={ui.notice} role="status">
        {r.photoFailed}
      </p>
      <RegistrationPhotoField
        derived={{ photoAllowed: true, guardianRequired: false }}
        photo={state.photo}
        onPhoto={state.setPhoto}
        error={state.error}
        disabled={state.pending}
      />
      <button className={ui.primary} type="button" disabled={!state.photo || state.pending} onClick={state.retry}>
        {state.pending ? r.uploadingPhoto : r.photoRetry}
      </button>
      <button className={ui.secondary} type="button" disabled={state.pending} onClick={onSkip}>
        {r.photoSkip}
      </button>
    </div>
  );
}
