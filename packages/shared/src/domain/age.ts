import type { MarketCode } from "./markets.js";

/** Youngest user allowed to register (agreed with the client on 2026-10-08). */
export const MIN_USER_AGE = 12;
/** Age from which marketing consent may be offered. */
export const ADULT_AGE = 18;

/**
 * Checks against a fake parent (decided 2026-12-07): one parent address confirms at most this many children's
 * accounts (siblings), and a control email ("Nisam ja") follows the confirmation after this many hours.
 */
export const GUARDIAN_MAX_CHILDREN = 5;
export const GUARDIAN_CONTROL_EMAIL_HOURS = 48;

/**
 * "Nisam roditelj ovog korisnika" works this many days after the last email to the guardian (the consent request or
 * the control email), decided 2026-12-09: an old or forwarded email must not close a child's account months later.
 */
export const GUARDIAN_REVOKE_DAYS = 30;

export function guardianRevokeOpen(consent: { sentAt: Date; controlSentAt: Date | null }, now = new Date()): boolean {
  const lastEmail = Math.max(consent.sentAt.getTime(), consent.controlSentAt?.getTime() ?? 0);
  return now.getTime() < lastEmail + GUARDIAN_REVOKE_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Age below which a parent or guardian must approve the processing of the user's data.
 * TEMPORARY placeholder values (2026-10-08) — must be confirmed by the client's legal team
 * for every market before launch.
 */
export const digitalConsentAgeByMarket: Record<MarketCode, number> = {
  SRB: 15,
  BIH: 16,
  HRV: 16,
  MKD: 14,
  AUT: 14
};

/** Only month and year of birth are stored (data minimisation). Month is 1-12. */
export type BirthMonthYear = { month: number; year: number };

/**
 * Age in full years. The day of birth is unknown, so during the birth month we assume
 * the birthday has not happened yet. This is the conservative choice for every age gate.
 */
export function getAge(birth: BirthMonthYear, now: Date = new Date()): number {
  const years = now.getUTCFullYear() - birth.year;
  const currentMonth = now.getUTCMonth() + 1;
  return currentMonth > birth.month ? years : years - 1;
}

export function isValidBirth(birth: BirthMonthYear, now: Date = new Date()): boolean {
  const { month, year } = birth;
  if (!Number.isInteger(month) || !Number.isInteger(year) || month < 1 || month > 12) {
    return false;
  }
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  const inFuture = year > currentYear || (year === currentYear && month > currentMonth);
  return !inFuture && currentYear - year <= 120;
}

export function requiresGuardianConsent(age: number, market: MarketCode): boolean {
  return age < digitalConsentAgeByMarket[market];
}

/**
 * Minors who no longer need a guardian's consent (e.g. 15–17 in Serbia) may name a parent themselves, so they can
 * be on shared photos with that parent (agreed 2026-10-14, option b). The parent confirms by email.
 */
export function canLinkParent(age: number, market: MarketCode): boolean {
  return age < ADULT_AGE && !requiresGuardianConsent(age, market);
}

export function canOfferMarketing(age: number): boolean {
  return age >= ADULT_AGE;
}
