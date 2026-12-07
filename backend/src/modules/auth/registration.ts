import {
  canOfferMarketing,
  checkUsername,
  getAge,
  isValidBirth,
  MIN_USER_AGE,
  requiresGuardianConsent,
  type MarketCode
} from "@sffl/shared";
import { z } from "zod";

export type RegistrationInput = {
  email: string;
  username: string;
  birthMonth: number;
  birthYear: number;
  market: MarketCode;
  marketingOptIn: boolean;
  photoConsent?: boolean | undefined;
  guardianEmail?: string | undefined;
};

export type RegistrationError =
  | "INVALID_BIRTH_DATE"
  | "UNDER_MIN_AGE"
  | "GUARDIAN_EMAIL_REQUIRED"
  | "GUARDIAN_EMAIL_SAME_AS_USER"
  | "USERNAME_INVALID";

export type RegistrationDecision =
  | { ok: true; age: number; guardianEmail: string | null; marketing: boolean; photoConsent: boolean }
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
    marketing: canOfferMarketing(age) && input.marketingOptIn,
    // Below the consent age the photo waits for the guardian; the user gives this consent later on the account page.
    photoConsent: !guardianRequired && Boolean(input.photoConsent)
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

/**
 * What an OAUTH_SIGNUP token carries until the registration form is sent: the Google account, or (password reset of a
 * never-verified account) the hash of the password the mailbox owner has just chosen.
 */
export const signupPayloadSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("GOOGLE"), providerAccountId: z.string(), email: z.string() }),
  z.object({ provider: z.literal("EMAIL"), passwordHash: z.string(), email: z.string() })
]);
export type SignupPayload = z.infer<typeof signupPayloadSchema>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Accounts created before this moment and still unverified are closed (UNVERIFIED_ACCOUNT_DAYS; 0 turns it off). */
export function unverifiedCutoff(now: Date, days: number): Date | null {
  return days > 0 ? new Date(now.getTime() - days * DAY_MS) : null;
}
