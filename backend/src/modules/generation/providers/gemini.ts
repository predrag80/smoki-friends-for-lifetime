import { ApiError, GoogleGenAI, Type } from "@google/genai";

import type { Env } from "../../../config/env.js";
import { addCost, tokenCostMicroUsd, type TokenPrices, type TokenUsage } from "../../../lib/cost-meter.js";
import { pauseProviderCalls } from "../../../lib/provider-gate.js";
import {
  ProviderError,
  type AiProvider,
  type FaceCheckResult,
  type GroupQualityCheckInput,
  type GroupQualityReport,
  type QualityCheckInput,
  type QualityReport
} from "./types.js";

const FACE_CHECK_PROMPT =
  "You check a photo that will be used to generate realistic portraits of the same person. Be lenient: reject only clear problems. " +
  "faceCount: number of clearly visible faces in the foreground; ignore small, distant or blurred faces in the background, posters and screens. " +
  "clear: false only if the main face is so blurred, dark, tiny or turned away that its features cannot be recognised; ordinary selfies, " +
  "phone photos and imperfect light are clear. " +
  "obstructed: true only if sunglasses, a mask, a hand or an object hides the eyes or most of the face; ordinary glasses, beards, hats and hair are fine. " +
  "isPhoto: false only for drawings, cartoons, screenshots of text or heavily stylised images; photos with mild filters are photos. " +
  "Do not identify the person.";

const faceCheckSchema = {
  type: Type.OBJECT,
  properties: {
    isPhoto: { type: Type.BOOLEAN },
    faceCount: { type: Type.INTEGER },
    clear: { type: Type.BOOLEAN },
    obstructed: { type: Type.BOOLEAN }
  },
  required: ["isPhoto", "faceCount", "clear", "obstructed"]
};

type FaceCheckAnswer = { isPhoto: boolean; faceCount: number; clear: boolean; obstructed: boolean };

/** Question for the likeness judge (1–10 score). */
function likenessQuestion({ targetAge, currentAge, group }: { targetAge: number; currentAge: number; group: boolean }): string {
  const intro = group
    ? `Image 1 is a reference photo of a person aged ${currentAge}. Image 2 is a generated group photo meant to include exactly this person` +
      (targetAge === currentAge ? ". " : ` at age ${targetAge}. `) +
      "Find the person in image 2 who looks most like image 1 and rate only that person: how plausible it is that they are this same individual" +
      (targetAge === currentAge ? "" : " at that age")
    : currentAge === targetAge
      ? `Image 1 is a reference portrait of a person aged ${targetAge}. Image 2 is a generated photo meant to show exactly the same person at the same age. ` +
        "Be strict: compare face shape, eye shape and spacing, eyebrows, nose, mouth, ears and hairline. " +
        "Rate from 1 to 10 how plausible it is that the main person in image 2 is this same individual at that age"
      : `Image 1 shows a person today, aged ${currentAge}. Image 2 is a generated photo meant to show the same person at age ${targetAge}. ` +
        "Rate from 1 to 10 how plausible it is that the main person in image 2 is this same individual at that age";
  return (
    `${intro}, judging stable features (bone structure, eye shape and spacing, nose, ears, distinctive marks), not clothing, expression or setting. ` +
    "10 = unmistakably the same person, 1 = clearly someone else. Do not identify the person."
  );
}

function packageRule(period: QualityCheckInput["period"], product: boolean, image: number): string {
  if (!product) return "packageMatches: null.";
  return (
    `packageMatches: true if the snack package is recognisably the same brand as the packshot in image ${image} (same red colour and logo)` +
    (period === "SOMEDAY"
      ? "; a modernised future design of the same brand is fine."
      : period === "YESTERDAY"
        ? "; the old-photo look is fine."
        : "; the design should match the packshot.")
  );
}

/** Question for the quality check (client's visual direction QA checklist). Images: person, generated, packshot. */
export function qualityQuestion(input: Pick<QualityCheckInput, "referenceAge" | "targetAge" | "period"> & { product: boolean }): string {
  const sameAge = input.referenceAge === input.targetAge;
  return [
    `Image 1 shows a person aged ${input.referenceAge}. Image 2 is a generated photo meant to show this same person` +
      (sameAge ? " at the same age." : ` at age ${input.targetAge}.`) +
      (input.product ? " Image 3 is the packshot of the snack package that should appear in image 2." : ""),
    "Check image 2 strictly and answer in JSON.",
    "likeness: 1 to 10, how plausible it is that the main person in image 2 is the person from image 1" +
      (sameAge ? "" : " at that age") +
      ", judging stable features (face shape, eye shape and spacing, eyebrows, nose, ears, distinctive marks), not clothing, expression or setting. 10 = unmistakably the same person, 1 = clearly someone else.",
    `ageMatches: true if the main person plausibly looks ${input.targetAge} (within about 2 years for children, about 6 years for adults).`,
    "handsOk: false if any clearly visible hand has more or fewer than four fingers and a thumb, merged or twisted fingers, or if anyone has an extra hand or arm.",
    "packageCount: how many snack packages (bags) are visible; loose snacks in a bowl or in a hand are not packages.",
    packageRule(input.period, input.product, 3),
    "issues: one short sentence about the biggest problem, or an empty string.",
    "Do not identify the person."
  ].join(" ");
}

const qualitySchema = {
  type: Type.OBJECT,
  properties: {
    likeness: { type: Type.INTEGER },
    ageMatches: { type: Type.BOOLEAN },
    handsOk: { type: Type.BOOLEAN },
    packageCount: { type: Type.INTEGER },
    packageMatches: { type: Type.BOOLEAN, nullable: true },
    issues: { type: Type.STRING }
  },
  required: ["likeness", "ageMatches", "handsOk", "packageCount", "issues"]
};

/** Parses the quality answer; an unusable answer is a retryable provider error (the job then keeps the photo). */
export function parseQualityReport(text: string | undefined, product: boolean): QualityReport {
  let answer: Partial<QualityReport>;
  try {
    answer = JSON.parse(text ?? "") as Partial<QualityReport>;
  } catch {
    throw new ProviderError("QUALITY_INVALID_RESPONSE", true);
  }
  const likeness = Number(answer.likeness);
  if (
    !Number.isFinite(likeness) ||
    typeof answer.ageMatches !== "boolean" ||
    typeof answer.handsOk !== "boolean" ||
    typeof answer.packageCount !== "number"
  ) {
    throw new ProviderError("QUALITY_INVALID_RESPONSE", true);
  }
  return {
    likeness: Math.min(10, Math.max(1, Math.round(likeness))),
    ageMatches: answer.ageMatches,
    handsOk: answer.handsOk,
    packageCount: Math.max(0, Math.round(answer.packageCount)),
    packageMatches: product && typeof answer.packageMatches === "boolean" ? answer.packageMatches : null,
    issues: typeof answer.issues === "string" ? answer.issues.slice(0, 300) : ""
  };
}

/** Question for the group quality check. Images: the generated group photo, then the packshot. */
export function groupQualityQuestion(input: Pick<GroupQualityCheckInput, "people" | "ages" | "period"> & { product: boolean }): string {
  const sameAge = input.ages.every((age) => age === input.ages[0]);
  return [
    `Image 1 is a generated photo meant to show exactly ${input.people} different people together` +
      (sameAge ? `, all aged about ${input.ages[0]}.` : `, aged ${input.ages.join(", ")}.`) +
      (input.product ? " Image 2 is the packshot of the snack package that should appear in image 1." : ""),
    "Check image 1 strictly and answer in JSON.",
    "peopleCount: how many people are clearly visible in the foreground.",
    "distinctFaces: false if two people share the same face, a face is duplicated or faces look merged.",
    "agesMatch: true if every person plausibly looks the intended age (within about 2 years for children, about 6 years for adults).",
    "handsOk: false if any clearly visible hand has more or fewer than four fingers and a thumb, merged or twisted fingers, or if anyone has an extra hand or arm.",
    "packageCount: how many snack packages (bags) are visible; loose snacks in a bowl or in a hand are not packages.",
    packageRule(input.period, input.product, 2),
    "issues: one short sentence about the biggest problem, or an empty string.",
    "Do not identify anyone."
  ].join(" ");
}

const groupQualitySchema = {
  type: Type.OBJECT,
  properties: {
    peopleCount: { type: Type.INTEGER },
    distinctFaces: { type: Type.BOOLEAN },
    agesMatch: { type: Type.BOOLEAN },
    handsOk: { type: Type.BOOLEAN },
    packageCount: { type: Type.INTEGER },
    packageMatches: { type: Type.BOOLEAN, nullable: true },
    issues: { type: Type.STRING }
  },
  required: ["peopleCount", "distinctFaces", "agesMatch", "handsOk", "packageCount", "issues"]
};

/** Parses the group quality answer; an unusable answer is a retryable provider error. */
export function parseGroupQualityReport(text: string | undefined, product: boolean): GroupQualityReport {
  let answer: Partial<GroupQualityReport>;
  try {
    answer = JSON.parse(text ?? "") as Partial<GroupQualityReport>;
  } catch {
    throw new ProviderError("QUALITY_INVALID_RESPONSE", true);
  }
  if (
    typeof answer.peopleCount !== "number" ||
    typeof answer.distinctFaces !== "boolean" ||
    typeof answer.agesMatch !== "boolean" ||
    typeof answer.handsOk !== "boolean" ||
    typeof answer.packageCount !== "number"
  ) {
    throw new ProviderError("QUALITY_INVALID_RESPONSE", true);
  }
  return {
    peopleCount: Math.max(0, Math.round(answer.peopleCount)),
    distinctFaces: answer.distinctFaces,
    agesMatch: answer.agesMatch,
    handsOk: answer.handsOk,
    packageCount: Math.max(0, Math.round(answer.packageCount)),
    packageMatches: product && typeof answer.packageMatches === "boolean" ? answer.packageMatches : null,
    issues: typeof answer.issues === "string" ? answer.issues.slice(0, 300) : ""
  };
}

/** Parses the model's JSON answer; an empty or incomplete answer means the model declined to look at the photo. */
export function parseFaceCheckAnswer(text: string | undefined): FaceCheckAnswer {
  if (!text?.trim()) throw new ProviderError("FACE_CHECK_REFUSED", false, "Empty face check answer");
  let answer: Partial<FaceCheckAnswer>;
  try {
    answer = JSON.parse(text) as Partial<FaceCheckAnswer>;
  } catch {
    throw new ProviderError("FACE_CHECK_INVALID_RESPONSE", true);
  }
  if (
    typeof answer.isPhoto !== "boolean" ||
    typeof answer.faceCount !== "number" ||
    typeof answer.clear !== "boolean" ||
    typeof answer.obstructed !== "boolean"
  ) {
    throw new ProviderError("FACE_CHECK_INVALID_RESPONSE", true);
  }
  return answer as FaceCheckAnswer;
}

export function interpretFaceCheck(answer: FaceCheckAnswer): FaceCheckResult {
  if (!answer.isPhoto) return { ok: false, reason: "NOT_A_PHOTO" };
  if (answer.faceCount === 0) return { ok: false, reason: "NO_FACE" };
  if (answer.faceCount > 1) return { ok: false, reason: "MULTIPLE_FACES" };
  if (answer.obstructed) return { ok: false, reason: "FACE_OBSTRUCTED" };
  if (!answer.clear) return { ok: false, reason: "FACE_NOT_CLEAR" };
  return { ok: true };
}

const SAFETY_FINISH_REASONS = ["SAFETY", "PROHIBITED", "BLOCKLIST", "SPII", "RECITATION"];

/** Finish reasons such as IMAGE_SAFETY or PROHIBITED_CONTENT mean the provider refused the request. */
export function isSafetyStop(finishReason: string): boolean {
  return SAFETY_FINISH_REASONS.some((marker) => finishReason.includes(marker));
}

const RATE_LIMIT_WAIT_MS = 30_000;

/** Maps an HTTP status from the Gemini/Vertex API to our retry policy. */
export function classifyApiStatus(status: number): { code: string; retryable: boolean; retryAfterMs?: number } {
  if (status === 429) return { code: "RATE_LIMITED", retryable: true, retryAfterMs: RATE_LIMIT_WAIT_MS };
  if (status >= 500) return { code: "PROVIDER_UNAVAILABLE", retryable: true };
  if (status === 408) return { code: "TIMEOUT", retryable: true };
  return { code: "PROVIDER_REJECTED", retryable: false };
}

function toProviderError(error: unknown): unknown {
  if (error instanceof ApiError) {
    const { code, retryable, retryAfterMs } = classifyApiStatus(error.status);
    // The quota is shared by every job: this worker starts no AI work until it has had time to recover.
    if (code === "RATE_LIMITED" && retryAfterMs) pauseProviderCalls(retryAfterMs);
    return new ProviderError(code, retryable, error.message.slice(0, 500), retryAfterMs);
  }
  return error;
}

/**
 * Runs one provider request with a timeout. The request is aborted, so the connection is freed and no late answer
 * arrives; the provider may still bill a request it already started (the SDK's abort is client-side only).
 */
async function call<T>(request: (abortSignal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ProviderError("TIMEOUT", true));
    }, ms);
  });
  try {
    return await Promise.race([request(controller.signal), timeout]);
  } catch (error) {
    throw toProviderError(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gemini through the Gemini API (API key) or Vertex AI (GEMINI_USE_VERTEX=true, Google Cloud credentials).
 * Images are sent inline; nothing is uploaded to the provider's file storage.
 */
const DESCRIBE_FACE_PROMPT =
  "Describe the facial traits of the person in this photo that stay recognisable at any age, for an artist who must draw " +
  "the same person younger or older. Be concrete and short. Do not identify the person and do not guess their name.";

const describeFaceSchema = {
  type: Type.OBJECT,
  properties: {
    faceShape: { type: Type.STRING },
    eyes: { type: Type.STRING, description: "shape, spacing and colour" },
    eyebrows: { type: Type.STRING },
    nose: { type: Type.STRING },
    mouthAndChin: { type: Type.STRING },
    ears: { type: Type.STRING },
    skinTone: { type: Type.STRING },
    naturalHair: { type: Type.STRING, description: "colour and texture" },
    distinctiveMarks: { type: Type.STRING, description: "moles, freckles, dimples, scars; or none" }
  },
  required: ["faceShape", "eyes", "eyebrows", "nose", "mouthAndChin", "skinTone", "naturalHair", "distinctiveMarks"]
};

/** Turns the structured description into one prompt sentence. */
export function formatFaceTraits(traits: Record<string, string | undefined>): string {
  const labels: Record<string, string> = {
    faceShape: "face shape",
    eyes: "eyes",
    eyebrows: "eyebrows",
    nose: "nose",
    mouthAndChin: "mouth and chin",
    ears: "ears",
    skinTone: "skin tone",
    naturalHair: "natural hair",
    distinctiveMarks: "distinctive marks"
  };
  return Object.entries(labels)
    .map(([key, label]) => (traits[key]?.trim() ? `${label}: ${traits[key]!.trim()}` : null))
    .filter(Boolean)
    .join("; ");
}

const likenessSchema = {
  type: Type.OBJECT,
  properties: { score: { type: Type.INTEGER }, reason: { type: Type.STRING } },
  required: ["score"]
};

export function createGeminiProvider(env: Env): AiProvider {
  const ai = env.GEMINI_USE_VERTEX
    ? new GoogleGenAI({ vertexai: true, project: env.GOOGLE_CLOUD_PROJECT, location: env.GOOGLE_CLOUD_LOCATION })
    : new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const prices: Record<"image" | "check", TokenPrices> = {
    image: { inputPerMillion: env.AI_PRICE_IMAGE_INPUT_PER_MILLION_TOKENS, outputPerMillion: env.AI_PRICE_IMAGE_OUTPUT_PER_MILLION_TOKENS },
    check: { inputPerMillion: env.AI_PRICE_CHECK_INPUT_PER_MILLION_TOKENS, outputPerMillion: env.AI_PRICE_CHECK_OUTPUT_PER_MILLION_TOKENS }
  };
  /** Adds the call's cost to the running job's meter (admin cost statistics) and returns it. */
  const bill = (kind: "image" | "check", response: { usageMetadata?: TokenUsage }): number => {
    const cost = tokenCostMicroUsd(response.usageMetadata, prices[kind]);
    addCost(cost);
    return cost;
  };

  return {
    name: env.GEMINI_USE_VERTEX ? "vertex" : "gemini",

    async checkFace(image, mimeType) {
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: env.GEMINI_CHECK_MODEL,
            contents: [{ inlineData: { mimeType, data: image.toString("base64") } }, { text: FACE_CHECK_PROMPT }],
            config: {
              responseMimeType: "application/json",
              responseSchema: faceCheckSchema,
              temperature: 0,
              abortSignal
            }
          }),
        30000
      );
      bill("check", response);
      if (response.promptFeedback?.blockReason) {
        throw new ProviderError("FACE_CHECK_REFUSED", false, String(response.promptFeedback.blockReason));
      }
      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason && isSafetyStop(String(finishReason))) {
        throw new ProviderError("FACE_CHECK_REFUSED", false, String(finishReason));
      }
      return interpretFaceCheck(parseFaceCheckAnswer(response.text));
    },

    async describeFace(image, mimeType) {
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: env.GEMINI_CHECK_MODEL,
            contents: [{ inlineData: { mimeType, data: image.toString("base64") } }, { text: DESCRIBE_FACE_PROMPT }],
            config: {
              responseMimeType: "application/json",
              responseSchema: describeFaceSchema,
              temperature: 0,
              abortSignal
            }
          }),
        30000
      );
      bill("check", response);
      try {
        return formatFaceTraits(JSON.parse(response.text ?? "{}") as Record<string, string>);
      } catch {
        return "";
      }
    },

    async rateLikeness({ reference, generated, targetAge, currentAge, group }) {
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: env.GEMINI_CHECK_MODEL,
            contents: [
              { inlineData: { mimeType: reference.mimeType, data: reference.data.toString("base64") } },
              { inlineData: { mimeType: generated.mimeType, data: generated.data.toString("base64") } },
              {
                text: likenessQuestion({ targetAge, currentAge, group: group ?? false })
              }
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: likenessSchema,
              temperature: 0,
              abortSignal
            }
          }),
        30000
      );
      bill("check", response);
      const score = Number((JSON.parse(response.text ?? "{}") as { score?: number }).score);
      if (!Number.isFinite(score)) throw new ProviderError("LIKENESS_INVALID_RESPONSE", true);
      return Math.min(10, Math.max(1, Math.round(score)));
    },

    async checkQuality(input) {
      const image = (item: { data: Buffer; mimeType: string }) => ({
        inlineData: { mimeType: item.mimeType, data: item.data.toString("base64") }
      });
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: env.GEMINI_CHECK_MODEL,
            contents: [
              image(input.reference),
              image(input.generated),
              ...(input.product ? [image(input.product)] : []),
              { text: qualityQuestion({ ...input, product: Boolean(input.product) }) }
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: qualitySchema,
              temperature: 0,
              abortSignal
            }
          }),
        30000
      );
      bill("check", response);
      return parseQualityReport(response.text, Boolean(input.product));
    },

    async checkGroupQuality(input) {
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: env.GEMINI_CHECK_MODEL,
            contents: [
              { inlineData: { mimeType: input.generated.mimeType, data: input.generated.data.toString("base64") } },
              ...(input.product
                ? [{ inlineData: { mimeType: input.product.mimeType, data: input.product.data.toString("base64") } }]
                : []),
              { text: groupQualityQuestion({ ...input, product: Boolean(input.product) }) }
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: groupQualitySchema,
              temperature: 0,
              abortSignal
            }
          }),
        30000
      );
      bill("check", response);
      return parseGroupQualityReport(response.text, Boolean(input.product));
    },

    async generatePhoto(input) {
      const response = await call(
        (abortSignal) =>
          ai.models.generateContent({
            model: input.model ?? env.GEMINI_IMAGE_MODEL,
            contents: [
              { inlineData: { mimeType: input.sourceMimeType, data: input.sourceImage.toString("base64") } },
              ...(input.personReferences ?? []).map((reference) => ({
                inlineData: { mimeType: reference.mimeType, data: reference.data.toString("base64") }
              })),
              ...(input.productImage
                ? [{ inlineData: { mimeType: input.productImage.mimeType, data: input.productImage.data.toString("base64") } }]
                : []),
              { text: input.prompt }
            ],
            config: {
              responseModalities: ["IMAGE"],
              imageConfig: { aspectRatio: env.GEMINI_IMAGE_ASPECT_RATIO },
              abortSignal
            }
          }),
        env.GENERATION_TIMEOUT_MS
      );
      const costMicroUsd = bill("image", response);

      if (response.promptFeedback?.blockReason) {
        throw new ProviderError("BLOCKED", false, String(response.promptFeedback.blockReason));
      }

      for (const candidate of response.candidates ?? []) {
        for (const part of candidate.content?.parts ?? []) {
          if (part.inlineData?.data) {
            return {
              image: Buffer.from(part.inlineData.data, "base64"),
              mimeType: part.inlineData.mimeType ?? "image/png",
              costMicroUsd
            };
          }
        }
      }

      // No image: a safety stop is final, anything else (empty answer, truncated output) is worth a retry.
      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason && isSafetyStop(String(finishReason))) {
        throw new ProviderError("BLOCKED", false, String(finishReason));
      }
      throw new ProviderError("NO_IMAGE", true, finishReason ? String(finishReason) : "The model returned no image");
    }
  };
}
