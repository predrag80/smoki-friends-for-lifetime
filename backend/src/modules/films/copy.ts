import type { AppLocale, LifePeriod } from "@sffl/shared";

/** Text burned into the films. Final translations are client-provided; every locale uses Serbian until then. */
const sr = {
  periods: { YESTERDAY: "JUČE", TODAY: "DANAS", SOMEDAY: "JEDNOG DANA" } as Record<LifePeriod, string>,
  shared: "ZAJEDNIČKI TRENUTAK",
  age: "{age} godina",
  sharedAge: "svi sa {age} godina",
  claim: "I dalje meni savršeno.",
  tagline: "FRIEND FOR A LIFETIME",
  credits: "Na fotografiji: {names}"
};

type FilmCopy = typeof sr;

const copyByLocale: Record<AppLocale, FilmCopy> = { sr, bs: sr, hr: sr, mk: sr, de: sr };

export function filmCopy(locale: AppLocale): FilmCopy {
  return copyByLocale[locale] ?? sr;
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
}

export type FrameText = { kicker: string; caption: string };

/** "JUČE" / "Bioskop od ćebadi · 9 godina" for a solo frame. */
/** A frame of a story; `age` null for Danas of a film with friends, where everyone keeps their own age. */
export function soloFrameText(copy: FilmCopy, frame: { period: LifePeriod; sceneTitle: string; age: number | null }): FrameText {
  return {
    kicker: copy.periods[frame.period],
    caption: frame.age === null ? frame.sceneTitle : `${frame.sceneTitle} · ${fill(copy.age, { age: frame.age })}`
  };
}

/** The age shown on a story frame: none for Danas of a film with friends (everyone their own age). */
export function frameAge(group: boolean, period: LifePeriod, targetAge: number): number | null {
  return group && period === "TODAY" ? null : targetAge;
}

/** "ZAJEDNIČKI TRENUTAK" / "Loža budućnosti · svi sa 70 godina" (Danas: only the scene). */
export function sharedFrameText(copy: FilmCopy, frame: { sceneTitle: string; targetAge: number | null }): FrameText {
  return {
    kicker: copy.shared,
    caption: frame.targetAge === null ? frame.sceneTitle : `${frame.sceneTitle} · ${fill(copy.sharedAge, { age: frame.targetAge })}`
  };
}

/** "Na fotografiji: @marko · @ana" for the closing card of a group film. */
export function creditsLine(copy: FilmCopy, names: string[]): string {
  return fill(copy.credits, { names: names.join(" · ") });
}
