import { ADULT_AGE } from "./age.js";
import { getPeriodAgeRange, lifePeriods, type LifePeriod } from "./life-periods.js";

/** "Zajednički trenutak": one shared photo per user with up to four invited friends (V2, agreed 2026-11-30). */
export const MAX_SHARED_FRIENDS = 4;
export const DEFAULT_INVITE_TTL_HOURS = 48;
export const INVITES_PER_DAY = 10;
/** Manual regenerations of the shared photo per rolling 24 h (acceptances regenerate automatically). */
export const SHARED_GENERATIONS_PER_DAY = 3;

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "root", "system", "support", "help", "smoki", "stark", "moderator", "official", "api", "app",
  "null", "undefined", "me", "you", "info", "kontakt", "contact"
]);

export type UsernameIssue = "TOO_SHORT" | "TOO_LONG" | "INVALID_CHARACTERS" | "RESERVED";

/** Usernames are stored lowercase without a leading "@". */
export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

/** Letters a–z, digits, dot and underscore; must start and end with a letter or digit; no "..". */
export function checkUsername(value: string): UsernameIssue | null {
  const username = normalizeUsername(value);
  if (username.length < USERNAME_MIN_LENGTH) return "TOO_SHORT";
  if (username.length > USERNAME_MAX_LENGTH) return "TOO_LONG";
  if (!USERNAME_PATTERN.test(username) || /[._]{2}/.test(username)) return "INVALID_CHARACTERS";
  if (RESERVED_USERNAMES.has(username)) return "RESERVED";
  return null;
}

/** The shared moment unlocks once every life period has a photo. */
export function isSharedMomentUnlocked(periodsWithPhoto: number): boolean {
  return periodsWithPhoto >= lifePeriods.length;
}

export type SharingPerson = {
  age: number;
  email: string;
  /** Guardian email confirmed for this person's account (minors only), lowercase. */
  confirmedGuardianEmail: string | null;
};

/**
 * Adults with adults and minors with minors may share a photo. An adult and a minor only when the adult is the
 * minor's confirmed parent or guardian (same email as the guardian who confirmed the minor's account).
 */
export function canShareMoment(a: SharingPerson, b: SharingPerson): boolean {
  const aAdult = a.age >= ADULT_AGE;
  const bAdult = b.age >= ADULT_AGE;
  if (aAdult === bAdult) return true;
  const adult = aAdult ? a : b;
  const minor = aAdult ? b : a;
  return minor.confirmedGuardianEmail !== null && minor.confirmedGuardianEmail === adult.email.trim().toLowerCase();
}

type SceneAges = { minAge: number; maxAge: number };

/**
 * Age a person has on the shared photo (V2 step 2c, visual direction: everyone the same age). Danas: everyone at
 * their own age today; Juče and Jednog dana: the age the owner chose, the same for everyone.
 */
export function sharedPhotoAge(period: LifePeriod, personAge: number, targetAge: number | null): number | null {
  return period === "TODAY" ? personAge : targetAge;
}

/**
 * A person fits the shared photo when their age on it is possible for them in this period (e.g. for Juče at least
 * five years younger than today, for Jednog dana at least ten years older) and allowed by the scene.
 */
export function fitsSharedPhoto(period: LifePeriod, personAge: number, targetAge: number | null, scene: SceneAges): boolean {
  const age = sharedPhotoAge(period, personAge, targetAge);
  const range = getPeriodAgeRange(period, personAge);
  return (
    age !== null && range !== null && age >= range.min && age <= range.max && age >= scene.minAge && age <= scene.maxAge
  );
}
