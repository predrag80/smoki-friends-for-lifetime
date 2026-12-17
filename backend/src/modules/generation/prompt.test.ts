import assert from "node:assert/strict";
import { test } from "node:test";

import { momentYear } from "@sffl/shared";

import { buildAgedPortraitPrompt, buildPhotoPrompt, buildSharedPhotoPrompt } from "./prompt.js";

const now = new Date("2026-10-09T12:00:00Z");
const base = { scenePrompt: "a bench in a park", territory: "SOCIALIZING" as const, period: "YESTERDAY" as const, now };

test("younger and older targets are described relative to the current age", () => {
  assert.match(buildPhotoPrompt({ ...base, targetAge: 12, currentAge: 36 }), /24 years younger/);
  assert.match(buildPhotoPrompt({ ...base, period: "SOMEDAY", targetAge: 70, currentAge: 36 }), /34 years older/);
  assert.match(buildPhotoPrompt({ ...base, period: "TODAY", targetAge: 36, currentAge: 36 }), /current age of 36/);
});

test("the prompt keeps identity, the scene and the safety rules", () => {
  const prompt = buildPhotoPrompt({ ...base, targetAge: 12, currentAge: 36 });
  assert.match(prompt, /Preserve their identity/);
  assert.match(prompt, /a bench in a park/);
  assert.match(prompt, /must not resemble real or famous people/);
  assert.match(prompt, /No logos, labels or brand names/);
  assert.match(prompt, /birthday banner\) is allowed/);
});

test("companions match the target age and teenagers must not look adult", () => {
  const prompt = buildPhotoPrompt({ ...base, targetAge: 15, currentAge: 46 });
  assert.match(prompt, /about the same age as the person \(around 15/);
  assert.match(prompt, /a teenager of 15, not an adult/);
  assert.match(prompt, /do not copy the clothing/);
  assert.match(prompt, /in the centre of the frame/);
});

test("past moments are set in their calendar year with a period photo look", () => {
  assert.equal(momentYear(8, 46, now), 1988);
  const prompt = buildPhotoPrompt({ ...base, targetAge: 8, currentAge: 46 });
  assert.match(prompt, /around 1988/);
  assert.match(prompt, /colour film photograph/);
  assert.match(buildPhotoPrompt({ ...base, targetAge: 22, currentAge: 30 }), /early digital camera/);
  assert.match(buildPhotoPrompt({ ...base, period: "SOMEDAY", targetAge: 60, currentAge: 30 }), /around 2056.*not science fiction/);
});

test("the product appears only with a packshot reference", () => {
  const without = buildPhotoPrompt({ ...base, targetAge: 30, currentAge: 30, productPlacement: "on the bench" });
  assert.doesNotMatch(without, /snack package|Smoki/);
  const withRef = buildPhotoPrompt({ ...base, targetAge: 30, currentAge: 30, productReference: true, productPlacement: "on the bench" });
  assert.match(withRef, /second reference image shows a snack package/);
  assert.match(withRef, /Place it on the bench, at its real size/);
  assert.match(withRef, /Exactly one package in the whole photo/);
  assert.match(withRef, /never held up or presented to the camera/);
});

test("an aged portrait reference shifts the product to the third image", () => {
  const prompt = buildPhotoPrompt({ ...base, targetAge: 8, currentAge: 46, agedPortraitReference: true, productReference: true });
  assert.match(prompt, /second reference image shows this same person at age 8/);
  assert.match(prompt, /third reference image shows a snack package/);
});

test("identity traits and close framing are added on request", () => {
  const prompt = buildPhotoPrompt({ ...base, targetAge: 8, currentAge: 46, identityTraits: "oval face; brown eyes", closeFraming: true });
  assert.match(prompt, /Stable facial traits of this person, to keep at any age: oval face; brown eyes\./);
  assert.match(prompt, /Medium close-up/);
  assert.doesNotMatch(buildPhotoPrompt({ ...base, targetAge: 8, currentAge: 46 }), /Medium close-up|Stable facial traits/);
});

test("the aged portrait prompt is a neutral face study in the right year", () => {
  const prompt = buildAgedPortraitPrompt({ targetAge: 8, currentAge: 46, identityTraits: "oval face", now });
  assert.match(prompt, /head-and-shoulders portrait/);
  assert.match(prompt, /a child of 8, not an adult/);
  assert.match(prompt, /typical for 1988/);
  assert.match(prompt, /plain light grey background/);
});

test("with the portrait as primary reference the photo of today becomes the second image", () => {
  const prompt = buildPhotoPrompt({
    ...base, targetAge: 8, currentAge: 46, agedPortraitReference: true, portraitPrimary: true, calmExpression: true, productReference: true
  });
  assert.match(prompt, /person in the first reference image, who is 8 years old there/);
  assert.match(prompt, /must be identical to that portrait/);
  assert.match(prompt, /second reference image shows the same person today, aged 46/);
  assert.match(prompt, /third reference image shows a snack package/);
  assert.match(prompt, /gentle, natural smile/);
  assert.doesNotMatch(prompt, /reference image shows this same person at age 8/);
});

test("cheering scenes may show joy but keep the face visible; no date stamps", () => {
  const cheering = buildPhotoPrompt({ ...base, territory: "SPORT_CHEERING", targetAge: 15, currentAge: 46, calmExpression: true });
  assert.match(cheering, /may cheer and show joy, but the face stays turned towards the camera/);
  assert.doesNotMatch(cheering, /gentle, natural smile/);
  assert.match(cheering, /No date stamp/);
});

const pair = [
  { currentAge: 36, targetAge: 36 },
  { currentAge: 34, targetAge: 34 },
  { currentAge: 40, targetAge: 40 }
];

test("the shared photo names every person with their age and keeps the safety rules", () => {
  const prompt = buildSharedPhotoPrompt({ scenePrompt: "a bench in a park", territory: "SOCIALIZING", period: "TODAY", people: pair, now });
  assert.match(prompt, /3 people together/);
  assert.match(prompt, /the first reference image shows person 1, who is 36/);
  assert.match(prompt, /the third reference image shows person 3, who is 40/);
  assert.match(prompt, /Never merge, swap or average faces/);
  assert.match(prompt, /must not resemble real or famous people/);
  assert.match(prompt, /takes place today/);
  assert.doesNotMatch(prompt, /snack package/);
});

test("a shared photo from the past uses the portraits and the era of that year", () => {
  const prompt = buildSharedPhotoPrompt({
    scenePrompt: "a bench in a park",
    territory: "SOCIALIZING",
    period: "YESTERDAY",
    people: [
      { currentAge: 46, targetAge: 16 },
      { currentAge: 44, targetAge: 14 }
    ],
    portraitReferences: true,
    productReference: true,
    productPlacement: "on the bench",
    now
  });
  assert.match(prompt, /person 1, who is 16 \(a teenager\)/);
  assert.match(prompt, /around 1996/);
  assert.match(prompt, /identical to its reference portrait/);
  assert.match(prompt, /The third reference image shows a snack package/);
  assert.match(prompt, /within reach of the whole group/);
  assert.match(prompt, /style of the photo's year/);
});

test("a shared photo in the future ages everyone from today's photos", () => {
  const prompt = buildSharedPhotoPrompt({
    scenePrompt: "a bench in a park",
    territory: "SOCIALIZING",
    period: "SOMEDAY",
    people: [
      { currentAge: 46, targetAge: 66 },
      { currentAge: 40, targetAge: 60 }
    ],
    now
  });
  assert.match(prompt, /today, aged 46; in this photo they are 66 \(an older adult, 20 years older\)/);
  assert.match(prompt, /around 2046/);
});

test("v2 scenes add one gag, the ritual of the moment and the moment's mood", () => {
  const prompt = buildPhotoPrompt({
    ...base,
    period: "TODAY",
    targetAge: 36,
    currentAge: 36,
    moment: "GAMING",
    gag: "the bowl slides along the sofa"
  });
  assert.match(prompt, /exactly one visual gag, clearly readable in the photo: the bowl slides along the sofa\./);
  assert.match(prompt, /share one ritual: games: peanut puffs between two rounds/);
  assert.match(prompt, /Mood: playful, competitive and funny\./);
  assert.match(prompt, /not a posed photo shoot/);
  assert.match(prompt, /four fingers and a thumb/);
});

test("each period has its own look from the visual direction", () => {
  const past = buildPhotoPrompt({ ...base, targetAge: 8, currentAge: 46 });
  assert.match(past, /never sepia or black and white/);
  assert.match(past, /never a costume or a retro theme party/);
  const today = buildPhotoPrompt({ ...base, period: "TODAY", targetAge: 46, currentAge: 46 });
  assert.match(today, /editorial lifestyle photo with a dynamic composition/);
  const future = buildPhotoPrompt({ ...base, period: "SOMEDAY", targetAge: 88, currentAge: 46 });
  assert.match(future, /imaginative but warm and believable future/);
  assert.match(future, /not in silver costumes/);
  assert.match(future, /age with dignity/);
});

test("the package follows the period: old design, today's design, evolved design", () => {
  const options = { productReference: true, productPlacement: "on the table" };
  const pastWithOld = buildPhotoPrompt({ ...base, ...options, targetAge: 8, currentAge: 46, pastPackshot: true });
  assert.match(pastWithOld, /package as it looked back then/);
  const pastWithToday = buildPhotoPrompt({ ...base, ...options, targetAge: 8, currentAge: 46 });
  assert.doesNotMatch(pastWithToday, /looked back then/);
  assert.match(pastWithToday, /style of the photo's year/);
  const future = buildPhotoPrompt({ ...base, ...options, period: "SOMEDAY", targetAge: 70, currentAge: 46 });
  assert.match(future, /evolved future version of this package: the same red colour, logo and brand elements/);
  const today = buildPhotoPrompt({ ...base, ...options, period: "TODAY", targetAge: 46, currentAge: 46 });
  assert.doesNotMatch(today, /evolved|looked back then/);
});

test("shared photos ask for real interaction, one gag and natural hands", () => {
  const prompt = buildSharedPhotoPrompt({
    scenePrompt: "a living room",
    territory: "RELAXING",
    moment: "MOVIE",
    gag: "the sofa reclines too far",
    period: "TODAY",
    people: [
      { currentAge: 30, targetAge: 30 },
      { currentAge: 31, targetAge: 31 }
    ],
    now
  });
  assert.match(prompt, /Real interaction between everyone/);
  assert.match(prompt, /exactly one visual gag, clearly readable in the photo: the sofa reclines too far/);
  assert.match(prompt, /Mood: cosy, warm and intimate, a real moment/);
  assert.match(prompt, /four fingers and a thumb/);
});

test("a shared photo in Juče or Jednog dana puts everyone at the same age, with up to five people", () => {
  const people = [36, 40, 33, 45, 38].map((currentAge) => ({ currentAge, targetAge: 70 }));
  const prompt = buildSharedPhotoPrompt({
    scenePrompt: "a stadium lounge",
    territory: "SPORT_CHEERING",
    period: "SOMEDAY",
    people,
    productReference: true,
    now
  });
  assert.match(prompt, /5 people together/);
  assert.match(prompt, /the fifth reference image shows person 5 today, aged 38/);
  assert.match(prompt, /Everyone is the same age in this photo: 70 \(an older adult\)/);
  assert.match(prompt, /The sixth reference image shows a snack package/);
  const today = buildSharedPhotoPrompt({
    scenePrompt: "a living room",
    territory: "RELAXING",
    period: "TODAY",
    people: [
      { currentAge: 30, targetAge: 30 },
      { currentAge: 41, targetAge: 41 }
    ],
    now
  });
  assert.doesNotMatch(today, /same age in this photo/);
});
