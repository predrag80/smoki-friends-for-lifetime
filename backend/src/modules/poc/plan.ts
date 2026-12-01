import {
  catalogMoments,
  getPeriodAgeRange,
  isSceneAvailableAtAge,
  sceneCatalog,
  type LifePeriod,
  type SceneDefinition
} from "@sffl/shared";

/**
 * Proof-of-concept test plan: which (period, age, scene) combinations to generate for one person, from the v2
 * catalog (V2 step 2b). About 8 images per person: two childhood ages for "Juče" (6–12), two scenes for today and
 * two ages for "Jednog dana", rotating through the four Smoki moments so every moment gets tried.
 */
export type PocCase = {
  period: LifePeriod;
  targetAge: number;
  scene: SceneDefinition;
};

const YESTERDAY_AGES = [8, 12];
const SOMEDAY_EXTRA_YEARS = 25;

/** The proposal scene of the moment at `offset` that fits the age, otherwise its other scenes, then the next moment. */
function sceneFor(period: LifePeriod, age: number, offset: number): SceneDefinition | undefined {
  for (let step = 0; step < catalogMoments.length; step += 1) {
    const moment = catalogMoments[(offset + step) % catalogMoments.length];
    const fitting = sceneCatalog
      .filter((scene) => scene.moment === moment && scene.period === period && isSceneAvailableAtAge(scene, age))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (fitting[0]) return fitting[0];
  }
  return undefined;
}

export function planCases(currentAge: number, personIndex = 0): PocCase[] {
  const cases: PocCase[] = [];
  const add = (period: LifePeriod, targetAge: number, offset: number) => {
    const scene = sceneFor(period, targetAge, offset);
    if (scene) cases.push({ period, targetAge, scene });
  };

  const yesterday = getPeriodAgeRange("YESTERDAY", currentAge);
  if (yesterday) {
    const ages = YESTERDAY_AGES.filter((age) => age >= yesterday.min && age <= yesterday.max);
    ages.forEach((age, index) => {
      add("YESTERDAY", age, personIndex + index * 2);
      add("YESTERDAY", age, personIndex + index * 2 + 1);
    });
  }

  add("TODAY", currentAge, personIndex + 1);
  add("TODAY", currentAge, personIndex + 2);

  const someday = getPeriodAgeRange("SOMEDAY", currentAge);
  if (someday) {
    const ages = [...new Set([someday.min, Math.min(someday.min + SOMEDAY_EXTRA_YEARS, someday.max)])];
    ages.forEach((age, index) => add("SOMEDAY", age, personIndex + index + 2));
  }

  return cases;
}

/** Test photos are named `name__1985.jpg` or `name__1985-06.jpg` (birth year and optional month). */
export function parsePhotoName(fileName: string): { name: string; birthYear: number; birthMonth: number } | null {
  const match = /^(.+?)__(\d{4})(?:-(\d{1,2}))?\.(jpe?g|png|webp)$/i.exec(fileName);
  if (!match) return null;
  const month = match[3] ? Number(match[3]) : 6;
  if (month < 1 || month > 12) return null;
  return { name: match[1], birthYear: Number(match[2]), birthMonth: month };
}
