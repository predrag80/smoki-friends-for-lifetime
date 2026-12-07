import { ADULT_AGE, getAge, GUARDIAN_MAX_CHILDREN, requiresGuardianConsent, type MarketCode } from "@sffl/shared";

export type GuardianPurpose = "CONSENT" | "PARENT_LINK";

/** CONSENT: required consent for a child below the consent age; PARENT_LINK: a teenager named a parent for photos. */
export function guardianPurpose(child: { birthMonth: number; birthYear: number; market: MarketCode }, now = new Date()): GuardianPurpose {
  const age = getAge({ month: child.birthMonth, year: child.birthYear }, now);
  return requiresGuardianConsent(age, child.market) ? "CONSENT" : "PARENT_LINK";
}

export type GuardianCheck = "OK" | "GUARDIAN_NOT_ADULT" | "GUARDIAN_EMAIL_NOT_ALLOWED" | "GUARDIAN_LIMIT_REACHED";

/**
 * Checks when a guardian confirms (decided 2026-12-07). An email link cannot prove parenthood; these stop the obvious
 * fakes: the declared birth year must make an adult (only the year is known, so the birthday counts as not yet
 * passed), the address must not belong to a minor's account (a friend of the child), and one address confirms at most
 * GUARDIAN_MAX_CHILDREN children. Done on confirmation, not when the child enters the address, so the child never
 * learns whether an address belongs to a minor; the person confirming owns the mailbox.
 */
export function checkGuardianConfirmation(input: {
  declaredBirthYear: number;
  /** Age of the active account with the guardian's address, if there is one. */
  guardianAccountAge: number | null;
  /** Other children's accounts this address has already confirmed. */
  confirmedChildren: number;
  now?: Date;
}): GuardianCheck {
  const declaredAge = getAge({ month: 12, year: input.declaredBirthYear }, input.now ?? new Date());
  if (declaredAge < ADULT_AGE) return "GUARDIAN_NOT_ADULT";
  if (input.guardianAccountAge !== null && input.guardianAccountAge < ADULT_AGE) return "GUARDIAN_EMAIL_NOT_ALLOWED";
  if (input.confirmedChildren >= GUARDIAN_MAX_CHILDREN) return "GUARDIAN_LIMIT_REACHED";
  return "OK";
}
