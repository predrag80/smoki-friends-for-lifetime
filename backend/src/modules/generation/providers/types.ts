import type { LifePeriod } from "@sffl/shared";

export type FaceCheckResult =
  | { ok: true }
  | { ok: false; reason: "NO_FACE" | "MULTIPLE_FACES" | "FACE_NOT_CLEAR" | "FACE_OBSTRUCTED" | "NOT_A_PHOTO" };

export type ImageInput = { data: Buffer; mimeType: string };

export type GeneratePhotoInput = {
  sourceImage: Buffer;
  sourceMimeType: string;
  prompt: string;
  /** More images of the same person (e.g. an aged portrait), sent right after the source photo. */
  personReferences?: ImageInput[];
  /** Optional packshot of the real Smoki package, sent after the person references. */
  productImage?: ImageInput;
  /** Image model override for this request (defaults to GEMINI_IMAGE_MODEL). */
  model?: string;
  /** Used by the mock provider to label its placeholder image. */
  label: { sceneTitle: string; targetAge: number; period: LifePeriod };
};

export type GeneratedImage = { image: Buffer; mimeType: string; costMicroUsd: number | null };

export type QualityCheckInput = {
  /** The person: the aged portrait for Juče, today's photo otherwise. */
  reference: ImageInput;
  /** Age of the person in `reference`. */
  referenceAge: number;
  generated: ImageInput;
  targetAge: number;
  period: LifePeriod;
  /** Packshot sent with the generation; without it the package is not checked. */
  product?: ImageInput;
};

/** Answer of the quality check (client's visual direction QA checklist). */
export type QualityReport = {
  /** 1–10: how plausible it is that the main person is the person in the reference at that age. */
  likeness: number;
  /** The main person plausibly looks the target age. */
  ageMatches: boolean;
  /** Every visible hand has four fingers and a thumb; no extra hands or arms. */
  handsOk: boolean;
  /** Snack packages visible in the photo (snacks in a bowl are not packages). */
  packageCount: number;
  /** The package is recognisably the brand of the packshot; null when no packshot was checked. */
  packageMatches: boolean | null;
  /** Short note about the biggest problem (for logs). */
  issues: string;
};

export type GroupQualityCheckInput = {
  generated: ImageInput;
  /** How many people must be on the photo. */
  people: number;
  /** Age of each person on the photo (all equal for Juče and Jednog dana). */
  ages: number[];
  period: LifePeriod;
  product?: ImageInput;
};

/** Answer of the group quality check; likeness is rated per person separately (rateLikeness). */
export type GroupQualityReport = {
  peopleCount: number;
  /** Every person has a different face (no duplicated or merged faces). */
  distinctFaces: boolean;
  /** Everyone plausibly looks the age they should have. */
  agesMatch: boolean;
  handsOk: boolean;
  packageCount: number;
  packageMatches: boolean | null;
  issues: string;
};

export interface AiProvider {
  readonly name: string;
  checkFace(image: Buffer, mimeType: string): Promise<FaceCheckResult>;
  generatePhoto(input: GeneratePhotoInput): Promise<GeneratedImage>;
  /** Short description of facial traits that stay recognisable at any age (no identification). */
  describeFace(image: Buffer, mimeType: string): Promise<string>;
  /** 1–10: how plausible it is that `generated` shows the person in `reference` at `targetAge`. */
  rateLikeness(input: {
    reference: ImageInput;
    generated: ImageInput;
    targetAge: number;
    currentAge: number;
    /** `generated` is a group photo: rate the person in it who looks most like `reference`. */
    group?: boolean;
  }): Promise<number>;
  /** Quality check of a generated solo photo: likeness, age, hands, duplicate products and packaging. */
  checkQuality(input: QualityCheckInput): Promise<QualityReport>;
  /** Quality check of a shared photo: number of people, distinct faces, ages, hands and packaging. */
  checkGroupQuality(input: GroupQualityCheckInput): Promise<GroupQualityReport>;
}

/** Provider failure; `retryable` decides whether the job is retried. */
export class ProviderError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
    message?: string,
    /** Minimum wait before the next attempt (e.g. after a quota error). */
    readonly retryAfterMs?: number
  ) {
    super(message ?? code);
  }
}
