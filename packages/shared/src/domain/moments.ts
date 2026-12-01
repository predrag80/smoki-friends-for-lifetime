import { getPeriodAgeRange, getProposalAgeRange, lifePeriods, type AgeRange, type LifePeriod } from "./life-periods.js";

/**
 * "Smoki momenti" (V2 prototype, agreed 2026-11-30): the user picks one moment and gets a proposal for all three
 * periods at once. Until the moment-based scene catalog exists (step 2), each moment points to scenes of the current
 * catalog; the first available scene per period is the proposal, the next ones are the "Zameni kadar" alternatives.
 */
export const smokiMoments = ["MOVIE", "MUSIC", "GAMING", "CHEERING", "SURPRISE"] as const;
export type SmokiMoment = (typeof smokiMoments)[number];

type PeriodScenes = Record<LifePeriod, readonly string[]>;

export const momentScenePreferences: Record<Exclude<SmokiMoment, "SURPRISE">, PeriodScenes> = {
  MOVIE: {
    YESTERDAY: ["movie-night-couch", "house-birthday", "weekend-terrace"],
    TODAY: ["movie-night-couch", "evening-for-two", "weekend-terrace"],
    SOMEDAY: ["movie-night-couch", "evening-for-two", "weekend-terrace"]
  },
  MUSIC: {
    YESTERDAY: ["music-afternoon", "house-birthday", "crew-in-front-of-school"],
    TODAY: ["music-afternoon", "house-birthday", "weekend-terrace"],
    SOMEDAY: ["music-afternoon", "weekend-terrace", "house-birthday"]
  },
  GAMING: {
    YESTERDAY: ["home-gaming", "card-games-at-home"],
    TODAY: ["home-gaming", "card-games-at-home"],
    SOMEDAY: ["home-gaming", "card-games-at-home"]
  },
  CHEERING: {
    YESTERDAY: ["match-in-living-room", "local-stands", "neighborhood-court"],
    TODAY: ["local-stands", "match-in-cafe", "match-in-living-room"],
    SOMEDAY: ["post-match-celebration", "match-in-living-room", "local-stands"]
  }
};

/** "Iznenadi me": any of these, in random order. */
export const surpriseScenePool: readonly string[] = [
  "weekend-terrace",
  "house-birthday",
  "neighborhood-bench",
  "break-from-duties",
  "crew-in-front-of-school",
  "card-games-at-home",
  "evening-for-two",
  "neighborhood-court"
];

/** Fisher–Yates shuffle with an injectable random source (returns a new array). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Scene ids for one period, best first, limited to the scenes that are available for this user and period
 * (`available` comes from GET /scenes). Empty when the period has nothing to offer.
 */
export function momentSceneOptions(
  moment: SmokiMoment,
  period: LifePeriod,
  available: readonly string[],
  random: () => number = Math.random
): string[] {
  const allowed = new Set(available);
  const preferred = moment === "SURPRISE" ? shuffled(surpriseScenePool, random) : momentScenePreferences[moment][period];
  return preferred.filter((id) => allowed.has(id));
}

export type MomentProposal = Record<LifePeriod, string[]>;

/** Options for all three periods; `available[period]` is null when the period is not possible for this user. */
export function proposeMoment(
  moment: SmokiMoment,
  available: Record<LifePeriod, readonly string[] | null>,
  random: () => number = Math.random
): MomentProposal {
  const proposal = {} as MomentProposal;
  for (const period of lifePeriods) {
    const ids = available[period];
    proposal[period] = ids ? momentSceneOptions(moment, period, ids, random) : [];
  }
  return proposal;
}

/** The moment a scene belongs to for this period (first match), or null for scenes only reachable by surprise. */
export function momentOfScene(sceneId: string, period: LifePeriod): SmokiMoment | null {
  for (const moment of smokiMoments) {
    if (moment === "SURPRISE") continue;
    if (momentScenePreferences[moment][period].includes(sceneId)) return moment;
  }
  return null;
}

/**
 * Another scene of the story's moment for an existing frame ("Zameni kadar"): the next option, wrapping around;
 * the first option when the current scene is not available (e.g. it does not fit a new age). Null when nothing
 * else is available.
 */
export function nextMomentScene(
  moment: SmokiMoment,
  currentSceneId: string,
  period: LifePeriod,
  available: readonly string[],
  random: () => number = Math.random
): string | null {
  const options = momentSceneOptions(moment, period, available, random);
  const others = options.filter((id) => id !== currentSceneId);
  if (others.length === 0) return null;
  const index = options.indexOf(currentSceneId);
  return index === -1 ? others[0] : options[(index + 1) % options.length];
}

/** A scene with its age range, as GET /scenes returns it. */
export type SceneAges = { id: string; minAge: number; maxAge: number };

/** Ids of the scenes that fit the age. */
export function scenesForAge(scenes: readonly SceneAges[], age: number): string[] {
  return scenes.filter((scene) => age >= scene.minAge && age <= scene.maxAge).map((scene) => scene.id);
}

function agesIn(range: AgeRange): number[] {
  return Array.from({ length: range.max - range.min + 1 }, (_, index) => range.min + index);
}

/**
 * Age the app proposes for a frame of a new story (V2, agreed 2026-11-30): random inside the proposal range among
 * the ages for which the moment has a scene; when none of them has one, any such age of the period. Null when the
 * period is not possible or no age of it has a scene of this moment.
 */
export function proposeFrameAge(
  moment: SmokiMoment,
  period: LifePeriod,
  currentAge: number,
  scenes: readonly SceneAges[],
  random: () => number = Math.random
): number | null {
  const periodRange = getPeriodAgeRange(period, currentAge);
  const proposal = getProposalAgeRange(period, currentAge);
  if (!periodRange || !proposal) return null;
  const hasScene = (age: number) => momentSceneOptions(moment, period, scenesForAge(scenes, age), () => 0).length > 0;
  const preferred = agesIn(proposal).filter(hasScene);
  const candidates = preferred.length ? preferred : agesIn(periodRange).filter(hasScene);
  return candidates.length ? candidates[Math.floor(random() * candidates.length)] : null;
}
