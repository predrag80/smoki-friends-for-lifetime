import { momentRituals, type CatalogMoment, type LifePeriod, type Territory } from "@sffl/shared";

export type PromptInput = {
  scenePrompt: string;
  territory: Territory;
  /** Smoki moment of a v2 scene: its mood and the ritual that connects the three periods. */
  moment?: CatalogMoment;
  /** The one visual gag of the scene (v2 scenes). */
  gag?: string;
  /** The packshot shows the package as it looked in the past (PRODUCT_REFERENCE_IMAGE_PAST), for YESTERDAY. */
  pastPackshot?: boolean;
  period: LifePeriod;
  targetAge: number;
  currentAge: number;
  /** Where the package goes; used only together with `productReference`. */
  productPlacement?: string;
  /** True when a packshot of the real Smoki package is sent as the second reference image. */
  productReference?: boolean;
  /** Reference date for the calendar year of the moment (defaults to now). */
  now?: Date;
  /** Facial traits that stay recognisable at any age (from describeFace). */
  identityTraits?: string;
  /** True when a portrait of the person at the target age is sent right after the source photo. */
  agedPortraitReference?: boolean;
  /** Medium close-up so the face is large in the frame (helps likeness for other ages). */
  closeFraming?: boolean;
  /** The aged portrait is the FIRST reference (exact face); the photo of today is the second (identity details). */
  portraitPrimary?: boolean;
  /** Gentle expression and a face turned to the camera: big laughs and profiles distort the features most. */
  calmExpression?: boolean;
};

/** Up to five people (owner and four friends) plus the packshot. */
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];

const territoryMood: Record<Territory, string> = {
  RELAXING: "calm, cosy and personal",
  SOCIALIZING: "warm, friendly and full of genuine laughter",
  SPORT_CHEERING: "energetic, passionate and joyful"
};

/** Mood of a v2 scene, per Smoki moment (v1 scenes use their territory). */
const momentMood: Record<CatalogMoment, string> = {
  MOVIE: "cosy, warm and intimate",
  MUSIC: "joyful, playful and full of rhythm",
  GAMING: "playful, competitive and funny",
  CHEERING: "energetic, passionate and joyful"
};

const REGION = "Central and Southeast Europe (Serbia, Bosnia and Herzegovina, Croatia, North Macedonia, Austria)";

function lifeStage(age: number): string {
  if (age < 13) return "a child";
  if (age < 18) return "a teenager";
  if (age < 30) return "a young adult";
  if (age < 60) return "an adult";
  return "an older adult";
}

/** Calendar year in which the person is `targetAge`. */
export function momentYear(targetAge: number, currentAge: number, now: Date = new Date()): number {
  return now.getUTCFullYear() - (currentAge - targetAge);
}

function ageInstruction(targetAge: number, currentAge: number): string {
  const stage = lifeStage(targetAge);
  const unmistakable =
    `The person must unmistakably look ${targetAge} years old (${stage} of ${targetAge}` +
    (targetAge < 18 ? ", not an adult" : "") +
    ").";
  if (targetAge === currentAge) return `Keep the person at their current age of ${targetAge}. ${unmistakable}`;
  const direction = targetAge < currentAge ? "younger" : "older";
  return (
    `Show the person at age ${targetAge} (${Math.abs(currentAge - targetAge)} years ${direction} than in the reference photo), ` +
    `with believable age-appropriate changes to skin, hair, face shape and body. ${unmistakable}`
  );
}

/**
 * Period look from the client's visual direction: the past is a family photo of its year, today is editorial and
 * dynamic, the future is imaginative but warm.
 */
function eraInstruction(period: LifePeriod, year: number): string {
  if (period === "YESTERDAY") {
    const look =
      year < 2005
        ? "the look of a colour film photograph from a family album of that time (film colours, slight grain, on-camera flash indoors)"
        : "the look of an early digital camera photo of that time";
    return (
      `The moment takes place around ${year} in ${REGION}: clothing, hairstyles, furniture, interiors, cars and technology ` +
      `(TVs, phones, game consoles) are typical for ${year} there, with nothing from later years. ` +
      "It feels like a real memory from a family album: natural colours of that time, never sepia or black and white, " +
      `and real everyday clothes of that year, never a costume or a retro theme party. Photo style: ${look}.`
    );
  }
  if (period === "SOMEDAY") {
    return (
      `The moment takes place around ${year} in ${REGION}, in an imaginative but warm and believable future: ` +
      "the future shows in the setting, the technology and the way of life (smart devices, greenery, soft light, new materials), " +
      "not in silver costumes; people dress stylishly and comfortably, and older people age with dignity, lively and elegant. " +
      "Photo style: candid, warm cinematic photo, not science fiction."
    );
  }
  return (
    `The moment takes place today in ${REGION}. Photo style: editorial lifestyle photo with a dynamic composition ` +
    "(depth, a slight angle, movement in the frame), candid and not posed, warm natural or practical light."
  );
}

/** One action, one gag and the ritual that ties the three periods together (v2 scenes). */
function storyInstructions(input: { moment?: CatalogMoment; gag?: string }): string[] {
  return [
    ...(input.gag
      ? [`One concrete action and exactly one visual gag, clearly readable in the photo: ${input.gag}. No other jokes or props competing with it.`]
      : []),
    ...(input.moment
      ? [
          `This photo is one of three from the same person's life (childhood, today and the future) that share one ritual: ${momentRituals[input.moment]}.`
        ]
      : []),
    "A candid moment caught in the middle of the action, not a posed photo shoot."
  ];
}

/** Hands and duplicates are the most common defects of generated photos (visual direction QA checklist). */
const HANDS_RULE =
  "Hands look natural: every visible hand has four fingers and a thumb, with no extra, missing or merged fingers and no extra hands or arms.";

function companionsInstruction(targetAge: number): string {
  return (
    `Friends, partners, classmates and teammates in the scene are about the same age as the person (around ${targetAge}, ` +
    "within a few years). Only family members explicitly mentioned in the scene may belong to another generation."
  );
}

/**
 * Packaging per period (visual direction): the old package in the past when its packshot exists (otherwise today's
 * design in the look of that year), today's package now, an evolved package in the future that keeps the red colour
 * and the brand elements. Always one package at its real size.
 */
function productInstruction(
  placement: string | undefined,
  position: number,
  period?: LifePeriod,
  pastPackshot = false
): string {
  const design =
    period === "SOMEDAY"
      ? "Show an evolved future version of this package: the same red colour, logo and brand elements, with a slightly modernised shape or material, instantly recognisable as the same brand. "
      : period === "YESTERDAY" && pastPackshot
        ? "It shows the package as it looked back then: reproduce that design faithfully (shape, colours, logo and printing), lit and photographed in the style of the photo's year. "
        : period === "YESTERDAY"
          ? "Reproduce it faithfully (shape, colours, logo and printing), lit and photographed in the style of the photo's year so it blends into the old photo. "
          : "Reproduce it faithfully (shape, colours, logo and printing). ";
  return (
    `The ${ORDINALS[position - 1]} reference image shows a snack package. ${design}Never invent other packaging. ` +
    `Place it ${placement ?? "naturally in the scene"}, at its real size next to hands and furniture, never oversized. ` +
    "Exactly one package in the whole photo (the snacks may also be in a bowl); never two or more packages and no other snack brands. " +
    "It is a natural part of the moment, never held up or presented to the camera like an advertisement; " +
    "the person looks at the others or the scene, not posing with the product."
  );
}

/** Internal prompt for the image model. Users never see it. */
export function buildPhotoPrompt(input: PromptInput): string {
  const productReference = input.productReference ?? false;
  const year = momentYear(input.targetAge, input.currentAge, input.now);
  // Reference images: 1 = the person today, then an optional aged portrait, then an optional packshot.
  let next = 2;
  const portraitPosition = input.agedPortraitReference && !input.portraitPrimary ? next++ : null;
  const todayPosition = input.portraitPrimary ? next++ : null;
  const productPosition = productReference ? next++ : null;
  const opening = input.portraitPrimary
    ? [
        `Create one photorealistic, natural-looking photograph of the person in the first reference image, who is ${input.targetAge} years old there.`,
        "Their face must be identical to that portrait: same face shape, eyes, eyebrows, nose, mouth, ears and hairline; only the expression, " +
          "lighting and angle may change.",
        `The ${ORDINALS[(todayPosition ?? 2) - 1]} reference image shows the same person today, aged ${input.currentAge}; use it only to confirm identity details, ` +
          "never to make the person look older."
      ]
    : [
        "Create one photorealistic, natural-looking photograph of the same person as in the first reference image.",
        "Preserve their identity: facial structure, eye colour, skin tone and distinctive features must stay recognisable."
      ];
  return [
    ...opening,
    ...(portraitPosition
      ? [
          `The ${ORDINALS[portraitPosition - 1]} reference image shows this same person at age ${input.targetAge}: ` +
            "use it as the exact face for this photo, and the first image to keep identity details."
        ]
      : []),
    ...(input.identityTraits ? [`Stable facial traits of this person, to keep at any age: ${input.identityTraits}.`] : []),
    ageInstruction(input.targetAge, input.currentAge),
    ...(input.calmExpression
      ? [
          input.territory === "SPORT_CHEERING"
            ? "The person may cheer and show joy, but the face stays turned towards the camera, eyes open and clearly visible, " +
              "never hidden by hands or in profile."
            : "The person has a gentle, natural smile (no wide open-mouth laugh), eyes open and clearly visible, " +
              "face towards the camera or at most a slight three-quarter angle, not in profile."
        ]
      : []),
    input.closeFraming
      ? "Medium close-up: the person is the main subject in the centre and foreground, the face large in the frame, in sharp focus and well lit; others are partly visible and secondary."
      : "The person is the main subject: in the centre of the frame and in the foreground (never at the edge), in sharp focus, face clearly visible and well lit; everyone else is secondary.",
    "Dress the person in everyday clothes that fit the scene, the season, their age and the year; do not copy the clothing or any printed text from the reference photo.",
    `Scene: ${input.scenePrompt}.`,
    ...storyInstructions(input),
    eraInstruction(input.period, year),
    companionsInstruction(input.targetAge),
    `Mood: ${input.moment ? momentMood[input.moment] : territoryMood[input.territory]}.`,
    ...(productPosition ? [productInstruction(input.productPlacement, productPosition, input.period, input.pastPackshot)] : []),
    HANDS_RULE,
    "Other people in the scene are fictional and must not resemble real or famous people.",
    "No logos, labels or brand names on bottles, cans, drinks, food, clothing, devices or anywhere else" +
      (productReference ? " (except the snack package from the reference image)" : "") +
      "; drinks are in plain glasses or plain unlabelled bottles.",
    "No date stamp or timestamp printed on the photo.",
    "Neutral decorative text in the local language that belongs to the scene (for example a birthday banner) is allowed; no captions, watermarks or other text.",
    "3:4 portrait framing. Family-friendly."
  ].join(" ");
}

/**
 * Step 1 of two-step generation: a neutral portrait of the person at the target age, so the model spends all its
 * effort on the face. The portrait is then sent as a reference for the scene.
 */
export function buildAgedPortraitPrompt(input: {
  targetAge: number;
  currentAge: number;
  identityTraits?: string;
  now?: Date;
}): string {
  const year = momentYear(input.targetAge, input.currentAge, input.now);
  return [
    "Create one photorealistic head-and-shoulders portrait of the same person as in the reference image.",
    "Preserve their identity: facial structure, eye shape and colour, nose, ears, skin tone and distinctive marks must stay recognisable.",
    ...(input.identityTraits ? [`Stable facial traits of this person, to keep at any age: ${input.identityTraits}.`] : []),
    ageInstruction(input.targetAge, input.currentAge),
    `Hairstyle and simple plain clothing typical for ${year} in ${REGION}.`,
    "Facing the camera, relaxed natural expression, plain light grey background, soft even daylight, sharp focus.",
    "No text, logos or other people. Family-friendly."
  ].join(" ");
}

export type SharedPerson = {
  /** Age today (in the person's reference photo, or the portrait's age for YESTERDAY). */
  currentAge: number;
  /** Age on the shared photo: own age for TODAY, the same chosen age for everyone otherwise. */
  targetAge: number;
};

/**
 * "Zajednički trenutak": one reference per person, in this order (owner and up to four friends). For YESTERDAY the
 * references are portraits that already show each person at the shared age; for TODAY and SOMEDAY they are today's
 * photos. In Juče and Jednog dana everyone has the same age (visual direction).
 */
export function buildSharedPhotoPrompt(input: {
  scenePrompt: string;
  territory: Territory;
  moment?: CatalogMoment;
  gag?: string;
  pastPackshot?: boolean;
  period: LifePeriod;
  people: SharedPerson[];
  /** True for YESTERDAY: the references are portraits at the target age. */
  portraitReferences?: boolean;
  productReference?: boolean;
  productPlacement?: string;
  now?: Date;
}): string {
  const count = input.people.length;
  const productReference = input.productReference ?? false;
  const first = input.people[0];
  const year = first ? momentYear(first.targetAge, first.currentAge, input.now) : new Date().getUTCFullYear();
  const describe = (person: SharedPerson, index: number) => {
    const intro = `the ${ORDINALS[index]} reference image shows person ${index + 1}`;
    if (input.portraitReferences || person.targetAge === person.currentAge) {
      return `${intro}, who is ${person.targetAge} (${lifeStage(person.targetAge)}) in this photo`;
    }
    return (
      `${intro} today, aged ${person.currentAge}; in this photo they are ${person.targetAge} ` +
      `(${lifeStage(person.targetAge)}, ${person.targetAge - person.currentAge} years older)`
    );
  };
  const sameAge =
    input.period !== "TODAY" && first !== undefined && input.people.every((person) => person.targetAge === first.targetAge);
  const ageRule =
    input.period === "SOMEDAY"
      ? "Show everyone older with believable age-appropriate changes to skin, hair, face shape and body, while each face stays clearly recognisable."
      : input.portraitReferences
        ? "Each face must be identical to its reference portrait, which already shows the person at their age in this photo; only expression, lighting and angle may change."
        : "Everyone keeps their current age as in their reference image.";
  return [
    `Create one photorealistic, natural-looking photograph of ${count} people together: ${input.people.map(describe).join("; ")}.`,
    `All ${count} people appear exactly once, side by side as one group, each with the face from their own reference image: ` +
      "same face shape, eyes, eyebrows, nose, mouth, ears, hairline and skin tone. Never merge, swap or average faces, and never add a second copy of anyone.",
    ageRule,
    ...(sameAge && first
      ? [`Everyone is the same age in this photo: ${first.targetAge} (${lifeStage(first.targetAge)}), like friends who grew up together.`]
      : []),
    "Each person must unmistakably look their age in this photo" +
      (input.people.some((person) => person.targetAge < 18) ? "; children and teenagers look like children and teenagers, not adults" : "") +
      ".",
    "All of them are in the foreground and in sharp focus, faces turned towards the camera or at most a slight three-quarter angle, " +
      "eyes open and clearly visible, gentle natural smiles; nobody is cut off by the frame or hidden behind someone else.",
    "Dress everyone in everyday clothes that fit the scene, the season, their age and the year; do not copy the clothing or any printed text from the reference photos.",
    `Scene: ${input.scenePrompt}.`,
    ...(input.gag ? [`One concrete action and exactly one visual gag, clearly readable in the photo: ${input.gag}.`] : []),
    "Real interaction between everyone (talking, laughing, sharing), not separate portraits side by side.",
    eraInstruction(input.period, year),
    `Mood: ${input.moment ? momentMood[input.moment] : territoryMood[input.territory]}, a real moment shared by friends.`,
    ...(productReference
      ? [
          productInstruction(
            `${input.productPlacement ?? "in the scene"}, within reach of the whole group`,
            count + 1,
            input.period,
            input.pastPackshot
          )
        ]
      : []),
    HANDS_RULE,
    "If anyone else is in the scene, they are few, in the background, out of focus, fictional and must not resemble real or famous people.",
    "No logos, labels or brand names on bottles, cans, drinks, food, clothing, devices or anywhere else" +
      (productReference ? " (except the snack package from the reference image)" : "") +
      "; drinks are in plain glasses or plain unlabelled bottles.",
    "No date stamp or timestamp printed on the photo.",
    "Neutral decorative text in the local language that belongs to the scene (for example a birthday banner) is allowed; no captions, watermarks or other text.",
    "3:4 portrait framing. Family-friendly."
  ].join(" ");
}
