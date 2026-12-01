import { getPeriodAgeRange, getProposalAgeRange, type AgeRange, type LifePeriod } from "./life-periods.js";
import { catalogMoments, findScene, sceneCatalog, type CatalogMoment } from "./scenes.js";

/**
 * "Smoki momenti" (V2 prototype, agreed 2026-11-30): the user picks one moment and gets a proposal for all three
 * periods at once. Since V2 step 2b every moment has its own scenes in the catalog (three per period, in sortOrder:
 * the first is the proposal, the others are the "Zameni kadar" options). "Iznenadi me" picks one of the four
 * moments at random for the whole story.
 */
export const smokiMoments = [...catalogMoments, "SURPRISE"] as const;
export type SmokiMoment = (typeof smokiMoments)[number];

/** Fisher–Yates shuffle with an injectable random source (returns a new array). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Scene ids of a moment for one period, proposal first. */
export function momentScenes(moment: CatalogMoment, period: LifePeriod): string[] {
  return sceneCatalog
    .filter((scene) => scene.moment === moment && scene.period === period)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((scene) => scene.id);
}

/**
 * Scene ids for one period, best first, limited to the scenes that are available for this user and period
 * (`available` comes from GET /scenes). "Iznenadi me" without a resolved moment (e.g. the shared moment) offers the
 * scenes of every moment in random order. Empty when the period has nothing to offer.
 */
export function momentSceneOptions(
  moment: SmokiMoment,
  period: LifePeriod,
  available: readonly string[],
  random: () => number = Math.random
): string[] {
  const allowed = new Set(available);
  const preferred =
    moment === "SURPRISE"
      ? shuffled(
          catalogMoments.flatMap((item) => momentScenes(item, period)),
          random
        )
      : momentScenes(moment, period);
  return preferred.filter((id) => allowed.has(id));
}

/** "Iznenadi me": one random moment for all three periods of the story. */
export function pickSurpriseMoment(random: () => number = Math.random): CatalogMoment {
  return catalogMoments[Math.floor(random() * catalogMoments.length)] ?? catalogMoments[0];
}

/** The moment a scene belongs to, or null for v1 scenes. */
export function momentOfScene(sceneId: string): CatalogMoment | null {
  return findScene(sceneId)?.moment ?? null;
}

/**
 * Moment whose scenes a frame may swap to: the story's moment, or for "Iznenadi me" the moment of the frame's
 * current scene (so the three periods stay in one moment). "SURPRISE" when that is unknown (v1 scene).
 */
export function frameMoment(storyMoment: SmokiMoment, sceneId: string): SmokiMoment {
  return storyMoment === "SURPRISE" ? (momentOfScene(sceneId) ?? "SURPRISE") : storyMoment;
}

/** True when a scene may be used for this period of a story with this moment. */
export function sceneFitsFrame(
  scene: { moment: string | null; period: string | null },
  storyMoment: SmokiMoment,
  period: LifePeriod
): boolean {
  if (scene.moment === null || scene.period !== period) return false;
  return storyMoment === "SURPRISE" || scene.moment === storyMoment;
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
