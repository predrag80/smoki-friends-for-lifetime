import {
  canOfferMarketing,
  checkUsername,
  getAge,
  isValidBirth,
  MIN_USER_AGE,
  requiresGuardianConsent,
  type MarketCode
} from "@sffl/shared";

export type RegistrationInput = {
  email: string;
  username: string;
  birthMonth: number;
  birthYear: number;
  market: MarketCode;
  marketingOptIn: boolean;
  guardianEmail?: string | undefined;
};

export type RegistrationError =
  | "INVALID_BIRTH_DATE"
  | "UNDER_MIN_AGE"
  | "GUARDIAN_EMAIL_REQUIRED"
  | "GUARDIAN_EMAIL_SAME_AS_USER"
  | "USERNAME_INVALID";

export type RegistrationDecision =
  | { ok: true; age: number; guardianEmail: string | null; marketing: boolean }
  | { ok: false; error: RegistrationError };

/** Age gate, guardian requirement and marketing eligibility for a new account. */
export function evaluateRegistration(input: RegistrationInput, now: Date = new Date()): RegistrationDecision {
  const birth = { month: input.birthMonth, year: input.birthYear };

  if (checkUsername(input.username)) {
    return { ok: false, error: "USERNAME_INVALID" };
  }

  if (!isValidBirth(birth, now)) {
    return { ok: false, error: "INVALID_BIRTH_DATE" };
  }

  const age = getAge(birth, now);

  if (age < MIN_USER_AGE) {
    return { ok: false, error: "UNDER_MIN_AGE" };
  }

  const guardianRequired = requiresGuardianConsent(age, input.market);

  if (guardianRequired && !input.guardianEmail) {
    return { ok: false, error: "GUARDIAN_EMAIL_REQUIRED" };
  }

  if (guardianRequired && input.guardianEmail === input.email) {
    return { ok: false, error: "GUARDIAN_EMAIL_SAME_AS_USER" };
  }

  return {
    ok: true,
    age,
    guardianEmail: guardianRequired ? (input.guardianEmail ?? null) : null,
    marketing: canOfferMarketing(age) && input.marketingOptIn
  };
}

/**
 * What a Google sign-in does with an account that has its (Google-verified) email but is not linked to Google yet.
 * An unverified account may have been registered by someone without access to the mailbox (account pre-hijacking):
 * linking it would keep their session, profile and consents, so it is closed and the Google user registers afresh.
 */
export function googleSignInFor(existing: { emailVerifiedAt: Date | null } | null): "LINK" | "REPLACE" | "NEW" {
  if (!existing) return "NEW";
  return existing.emailVerifiedAt ? "LINK" : "REPLACE";
}
