"use client";

import type { MeResponse, RegisterRequest } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { GoogleButton } from "../components/google-button";
import { useMessages } from "../components/messages-provider";
import { RegistrationPhotoField, RegistrationPhotoRetry, useRegistrationPhoto } from "../components/registration-photo";
import {
  deriveProfile,
  emptyProfile,
  ProfileFields,
  profileFieldByServerError,
  toProfilePayload,
  validateProfile,
  type ProfileErrors
} from "../components/profile-fields";
import { TextField } from "../components/text-field";
import ui from "../components/ui.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { inviteHref, isInviteToken, pendingInvite, rememberInvite } from "../lib/pending-invite";
import { validateRegistrationPhoto } from "../lib/profile";
import { hasErrors, validateEmailField, validateNewPassword, validatePasswordConfirm } from "../lib/validation";

type AccountErrors = Partial<Record<"email" | "password" | "passwordConfirm", string>>;

const accountFieldByServerError: Record<string, keyof AccountErrors> = {
  EMAIL_TAKEN: "email",
  WEAK_PASSWORD: "password"
};

/** `invite`: the invite the person came from; after registration the app leads back to it. */
export function RegisterForm({ invite }: { invite: string | null }) {
  const { locale, messages } = useMessages();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [accountErrors, setAccountErrors] = useState<AccountErrors>({});
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const inviteToken = isInviteToken(invite) ? invite : null;
  // Kept for the Google button too: that sign-up comes back through another page.
  useEffect(() => {
    if (inviteToken) rememberInvite(inviteToken);
  }, [inviteToken]);
  const toAccount = () => {
    const back = inviteToken ?? pendingInvite();
    router.push(back ? inviteHref(back) : "/account");
    router.refresh();
  };
  const photo = useRegistrationPhoto(toAccount);

  const register = useMutation({
    mutationFn: (body: RegisterRequest) => apiFetch<MeResponse>("/auth/register", { method: "POST", body }),
    onSuccess: (me) => {
      queryClient.setQueryData(["me"], me);
      photo.afterSignup(me);
    },
    onError: (failure) => {
      const code = errorCode(failure);
      const accountField = accountFieldByServerError[code];
      const profileField = profileFieldByServerError[code];
      if (accountField) setAccountErrors({ [accountField]: code });
      else if (profileField) setProfileErrors({ [profileField]: code });
      else setFormError(code);
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const derived = deriveProfile(profile);
    const nextAccountErrors: AccountErrors = {
      email: validateEmailField(email),
      password: validateNewPassword(password, email),
      passwordConfirm: validatePasswordConfirm(password, passwordConfirm)
    };
    const nextProfileErrors = validateProfile(profile, derived, email);
    const nextPhotoError = validateRegistrationPhoto(derived, photo.photo, profile.photoConsent);
    setAccountErrors(nextAccountErrors);
    setProfileErrors(nextProfileErrors);
    photo.setError(nextPhotoError);

    if (hasErrors(nextAccountErrors) || hasErrors(nextProfileErrors) || nextPhotoError) {
      setFormError("formHasErrors");
      return;
    }

    register.mutate({
      email: email.trim(),
      password,
      ...toProfilePayload(profile, derived, locale),
      ...(inviteToken ? { inviteToken } : {})
    });
  }

  if (photo.retrying) return <RegistrationPhotoRetry state={photo} onSkip={toAccount} />;

  const derivedNow = deriveProfile(profile);
  const busy = register.isPending || photo.pending;

  return (
    <div className={ui.stack}>
      <form className={ui.form} onSubmit={onSubmit} noValidate>
        <TextField
          label={messages.form.email}
          type="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={setEmail}
          error={accountErrors.email}
          required
        />
        <TextField
          label={messages.form.password}
          type="password"
          autoComplete="new-password"
          maxLength={200}
          value={password}
          onChange={setPassword}
          hint={messages.form.passwordHint}
          error={accountErrors.password}
          required
        />
        <TextField
          label={messages.form.passwordConfirm}
          type="password"
          autoComplete="new-password"
          maxLength={200}
          value={passwordConfirm}
          onChange={setPasswordConfirm}
          error={accountErrors.passwordConfirm}
          required
        />

        <ProfileFields
          value={profile}
          onChange={setProfile}
          errors={profileErrors}
          beforeConsents={
            <RegistrationPhotoField
              derived={derivedNow}
              photo={photo.photo}
              onPhoto={photo.setPhoto}
              consent={{ checked: profile.photoConsent, onChange: (checked) => setProfile({ ...profile, photoConsent: checked }) }}
              error={photo.error}
              disabled={busy}
            />
          }
        />

        {formError ? (
          <p className={ui.error} role="alert">
            {errorMessage(messages, formError)}
          </p>
        ) : null}

        <button className={ui.primary} type="submit" disabled={busy}>
          {photo.pending
            ? messages.register.uploadingPhoto
            : register.isPending
              ? messages.register.submitting
              : messages.register.submit}
        </button>
        <p className={ui.required}>{messages.form.required}</p>
      </form>

      <GoogleButton />

      <p className={ui.footnote}>
        {messages.register.haveAccount} <Link href="/login">{messages.register.login}</Link>
      </p>
    </div>
  );
}
