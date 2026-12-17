"use client";

import type { MeResponse } from "@sffl/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { checkPhotoFile, uploadSourcePhoto } from "../lib/photo-upload";
import type { DerivedProfile } from "../lib/profile";
import { useMessages } from "./messages-provider";
import { PhotoPicker } from "./photo-picker";
import ui from "./ui.module.css";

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

  function onFile(file: File) {
    const problem = checkPhotoFile(file);
    setFileError(problem);
    onPhoto(problem ? null : file);
  }

  const shownError = fileError ?? error;

  return (
    <fieldset className={ui.fieldset} aria-describedby={shownError ? "photo-error" : "photo-hint"}>
      <legend className={ui.label}>{f.photo} *</legend>
      <p id="photo-hint" className={ui.hint}>
        {f.photoHint}
      </p>
      <PhotoPicker image={preview} onFile={onFile} onRemove={() => onPhoto(null)} disabled={disabled} />
      {consent ? (
        <label className={`${ui.check} ${ui.checkApart}`}>
          <input
            type="checkbox"
            checked={consent.checked}
            aria-invalid={error === "photoConsentRequired" ? true : undefined}
            onChange={(event) => consent.onChange(event.target.checked)}
          />
          <span>
            * {f.photoConsent} <span className={ui.hint}>{messages.account.photoText}</span>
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
