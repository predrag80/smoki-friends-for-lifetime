import {
  canOfferMarketing,
  checkUsername,
  normalizeUsername,
  digitalConsentAgeByMarket,
  getAge,
  isValidBirth,
  isValidEmail,
  MIN_USER_AGE,
  requiresGuardianConsent,
  type AppLocale,
  type MarketCode
} from "@sffl/shared";

/** Registration profile state and validation, shared by the email and Google sign-up forms. */

export type ProfileState = {
  username: string;
  birthMonth: string;
  birthYear: string;
  market: MarketCode | "";
  guardianEmail: string;
  acceptTerms: boolean;
  acceptPrivacy: boolean;
  marketingOptIn: boolean;
  /** Photo processing consent, given with the photo at registration. */
  photoConsent: boolean;
};

export const emptyProfile: ProfileState = {
  username: "",
  birthMonth: "",
  birthYear: "",
  market: "",
  guardianEmail: "",
  acceptTerms: false,
  acceptPrivacy: false,
  marketingOptIn: false,
  photoConsent: false
};

export type DerivedProfile = {
  age: number | null;
  underAge: boolean;
  guardianRequired: boolean;
  consentAge: number | null;
  marketingAllowed: boolean;
  /** The photo is part of registration unless a guardian has to consent first (or the user is too young). */
  photoAllowed: boolean;
};

/** Same rules as the backend (shared package), so the form reacts while the user types. */
export function deriveProfile(state: ProfileState, now: Date = new Date()): DerivedProfile {
  const birth = { month: Number(state.birthMonth), year: Number(state.birthYear) };
  const age = state.birthMonth && state.birthYear && isValidBirth(birth, now) ? getAge(birth, now) : null;
  const market = state.market || null;
  const underAge = age !== null && age < MIN_USER_AGE;
  const guardianRequired = age !== null && market !== null && !underAge && requiresGuardianConsent(age, market);

  return {
    age,
    underAge,
    guardianRequired,
    consentAge: market ? digitalConsentAgeByMarket[market] : null,
    marketingAllowed: age !== null && canOfferMarketing(age),
    photoAllowed: !underAge && !guardianRequired
  };
}

/** The photo is required at registration (with its consent) whenever it is allowed; values are keys of messages.errors. */
export function validateRegistrationPhoto(derived: DerivedProfile, photo: File | null, consent: boolean): string | undefined {
  if (!derived.photoAllowed) return undefined;
  if (!photo) return "photoRequired";
  return consent ? undefined : "photoConsentRequired";
}

/** Inline errors per field; values are keys of messages.errors. */
export type ProfileErrors = Partial<Record<"username" | "birth" | "market" | "guardianEmail" | "accept", string>>;

/** Inline username check; values are keys of messages.errors. */
export function validateUsername(value: string): string | undefined {
  if (!value.trim()) return "usernameRequired";
  return checkUsername(value) ? "USERNAME_INVALID" : undefined;
}

/** Mirrors the API checks (zod contract + evaluateRegistration) so most errors never reach the server. */
export function validateProfile(state: ProfileState, derived: DerivedProfile, userEmail?: string): ProfileErrors {
  const errors: ProfileErrors = {};

  const usernameError = validateUsername(state.username);
  if (usernameError) errors.username = usernameError;

  if (!state.birthMonth || !state.birthYear) errors.birth = "birthRequired";
  else if (derived.age === null) errors.birth = "INVALID_BIRTH_DATE";
  else if (derived.underAge) errors.birth = "UNDER_MIN_AGE";

  if (!state.market) errors.market = "marketRequired";

  if (derived.guardianRequired) {
    const guardianEmail = state.guardianEmail.trim().toLowerCase();
    if (!guardianEmail) errors.guardianEmail = "GUARDIAN_EMAIL_REQUIRED";
    else if (!isValidEmail(guardianEmail)) errors.guardianEmail = "guardianEmailInvalid";
    else if (userEmail && guardianEmail === userEmail.trim().toLowerCase()) {
      errors.guardianEmail = "GUARDIAN_EMAIL_SAME_AS_USER";
    }
  }

  if (!state.acceptTerms || !state.acceptPrivacy) errors.accept = "acceptRequired";

  return errors;
}

/** Server error codes that belong to a profile field. */
export const profileFieldByServerError: Record<string, keyof ProfileErrors> = {
  USERNAME_INVALID: "username",
  USERNAME_TAKEN: "username",
  INVALID_BIRTH_DATE: "birth",
  UNDER_MIN_AGE: "birth",
  GUARDIAN_EMAIL_REQUIRED: "guardianEmail",
  GUARDIAN_EMAIL_SAME_AS_USER: "guardianEmail"
};

export function toProfilePayload(state: ProfileState, derived: DerivedProfile, locale: AppLocale) {
  return {
    username: normalizeUsername(state.username),
    birthMonth: Number(state.birthMonth),
    birthYear: Number(state.birthYear),
    market: state.market as MarketCode,
    locale,
    acceptTerms: true as const,
    acceptPrivacy: true as const,
    marketingOptIn: derived.marketingAllowed && state.marketingOptIn,
    photoConsent: derived.photoAllowed && state.photoConsent,
    guardianEmail: derived.guardianRequired ? state.guardianEmail.trim() : undefined
  };
}
