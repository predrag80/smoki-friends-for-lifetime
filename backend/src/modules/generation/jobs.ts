import { randomUUID } from "node:crypto";

import { findAnyScene, getAge, GENERATION_WINDOW_MS } from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { toDeliveryImage } from "../../lib/images.js";
import { deleteObjects, getObject, mediaKey, putObject } from "../../lib/storage.js";
import { leaveAllSharedMoments } from "../shared/data.js";
import { getPackshotFor } from "./product-reference.js";
import { ensureAgedPortrait, ensureFaceTraits } from "./past-moment.js";
import { buildPhotoPrompt } from "./prompt.js";
import { ProviderError, type AiProvider } from "./providers/index.js";
import type { GeneratedImage, ImageInput } from "./providers/types.js";
import { isBetterCandidate, likenessVerdict, qaFields, qualityVerdict, type Verdict } from "./quality.js";
import { nextRetryDelay } from "./retry.js";
import { processSharedPhotoJob } from "./shared-photo.js";
import { processFilmJob } from "../films/job.js";
import { onMomentPhotoReady, onSharedMomentDeleted } from "../films/data.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

/** Photo jobs started for a moment in the rolling 24-hour window (the daily limit). */
export async function countRecentPhotoJobs(
  momentId: string,
  now = new Date(),
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number> {
  return db.generationJob.count({
    where: { momentId, type: "PHOTO", createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) } }
  });
}

/** Atomically claims the next due job (FOR UPDATE SKIP LOCKED keeps workers from taking the same job). */
export async function claimNextJob(workerId: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "GenerationJob"
    SET "status" = 'IN_PROGRESS'::"GenerationJobStatus",
        "lockedBy" = ${workerId},
        "lockedAt" = NOW(),
        "startedAt" = COALESCE("startedAt", NOW()),
        "attempts" = "attempts" + 1
    WHERE "id" = (
      SELECT "id" FROM "GenerationJob"
      WHERE "status" = 'QUEUED'::"GenerationJobStatus" AND "runAfter" <= NOW()
      ORDER BY "runAfter" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING "id"`;
  return rows[0]?.id ?? null;
}

/** Puts jobs from crashed or stuck workers back in the queue. */
export async function requeueStaleJobs(): Promise<number> {
  const cutoff = new Date(Date.now() - getEnv().JOB_STALE_MINUTES * 60 * 1000);
  const result = await prisma.generationJob.updateMany({
    where: { status: "IN_PROGRESS", lockedAt: { lt: cutoff } },
    data: { status: "QUEUED", lockedBy: null, lockedAt: null, runAfter: new Date() }
  });
  return result.count;
}

/** Runs a claimed job with the handler for its type. */
export async function processJob(jobId: string, provider: AiProvider, logger: Logger): Promise<void> {
  const { type } = await prisma.generationJob.findUniqueOrThrow({ where: { id: jobId }, select: { type: true } });
  if (type === "SHARED_PHOTO") return processSharedPhotoJob(jobId, provider, logger);
  if (type === "PHOTO") return processPhotoJob(jobId, provider, logger);
  if (type === "FILM" || type === "FILM_VERTICAL") return processFilmJob(jobId, logger);
  await prisma.generationJob.update({
    where: { id: jobId },
    data: { status: "CANCELED", finishedAt: new Date(), lockedBy: null, errorCode: "UNSUPPORTED_JOB" }
  });
}

export async function processPhotoJob(jobId: string, provider: AiProvider, logger: Logger): Promise<void> {
  const startedAt = Date.now();
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    include: {
      inputAsset: true,
      moment: {
        include: {
          scene: { include: { translations: { where: { locale: "sr" } } } },
          user: { select: { birthMonth: true, birthYear: true, deletedAt: true } }
        }
      }
    }
  });

  const moment = job.moment;
  if (!moment || !job.inputAsset || moment.user.deletedAt) {
    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: "CANCELED", finishedAt: new Date(), lockedBy: null, errorCode: "INVALID_JOB" }
    });
    return;
  }

  try {
    const env = getEnv();
    const source = await getObject(job.inputAsset.storageKey);
    const sourceImage = { data: source, mimeType: job.inputAsset.contentType };
    const packshot = await getPackshotFor(moment.period, {
      current: env.PRODUCT_REFERENCE_IMAGE,
      past: env.PRODUCT_REFERENCE_IMAGE_PAST
    });
    const productImage = packshot.image;
    const currentAge = getAge({ month: moment.user.birthMonth, year: moment.user.birthYear });
    const sceneTitle = moment.scene.translations[0]?.title ?? moment.sceneId;
    const scene = findAnyScene(moment.sceneId);
    const promptBase = {
      scenePrompt: moment.scene.aiPrompt ?? scene?.prompt ?? moment.sceneId,
      territory: moment.scene.territory,
      moment: scene && "moment" in scene ? scene.moment : undefined,
      gag: scene && "gag" in scene ? scene.gag : undefined,
      period: moment.period,
      targetAge: moment.targetAge,
      currentAge,
      productReference: Boolean(productImage),
      productPlacement: scene?.productPlacement,
      pastPackshot: packshot.past
    };
    const label = { sceneTitle, targetAge: moment.targetAge, period: moment.period };

    // The person the result is compared with: the aged portrait for Juče, today's photo otherwise.
    let reference: ImageInput = sourceImage;
    let referenceAge = currentAge;
    let generate: () => Promise<GeneratedImage>;
    if (moment.period === "YESTERDAY") {
      // Two steps (chosen in the likeness experiment, variant E): a portrait at the target age is the exact face,
      // today's photo only confirms identity details. The portrait is reused for every scene of that age.
      const traits = await ensureFaceTraits(provider, job.inputAsset, sourceImage);
      const portrait = await ensureAgedPortrait({
        provider,
        model: provider.name === "mock" ? "mock" : env.GEMINI_IMAGE_MODEL,
        source: job.inputAsset,
        image: sourceImage,
        targetAge: moment.targetAge,
        currentAge,
        traits
      });
      reference = portrait;
      referenceAge = moment.targetAge;
      generate = () =>
        provider.generatePhoto({
          sourceImage: portrait.data,
          sourceMimeType: portrait.mimeType,
          personReferences: [sourceImage],
          productImage,
          prompt: buildPhotoPrompt({
            ...promptBase,
            identityTraits: traits || undefined,
            closeFraming: true,
            agedPortraitReference: true,
            portraitPrimary: true,
            calmExpression: true
          }),
          label
        });
    } else {
      generate = () =>
        provider.generatePhoto({
          sourceImage: source,
          sourceMimeType: job.inputAsset!.contentType,
          prompt: buildPhotoPrompt(promptBase),
          productImage,
          label
        });
    }

    // Quality check (PHOTO_QA_CHECK, visual direction checklist); without it Juče keeps the strict likeness check.
    const evaluate = async (candidate: GeneratedImage): Promise<Verdict | null> => {
      const generated = { data: candidate.image, mimeType: candidate.mimeType };
      if (env.PHOTO_QA_CHECK) {
        const report = await provider
          .checkQuality({ reference, referenceAge, generated, targetAge: moment.targetAge, period: moment.period, product: productImage })
          .catch(() => null);
        return report ? qualityVerdict(report, { productExpected: Boolean(productImage) }) : null;
      }
      if (moment.period !== "YESTERDAY") return null;
      const score = await provider
        .rateLikeness({ reference, generated, targetAge: moment.targetAge, currentAge: moment.targetAge })
        .catch(() => null);
      return likenessVerdict(score);
    };

    // A failed candidate is made once more in the same job (no extra user limit); the better one is kept.
    let result = await generate();
    let verdict = await evaluate(result);
    let candidates = 1;
    if (verdict && !verdict.pass) {
      logger.info({ jobId: job.id, problems: verdict.problems, likeness: verdict.likeness }, "Photo failed the quality check, generating another candidate");
      for (const problem of verdict.problems) void recordStat("photo.qa_failed", { dimension: problem });
      void recordStat("photo.second_candidate");
      const second = await generate().catch(() => null);
      if (second) candidates = 2;
      const secondVerdict = second ? await evaluate(second) : null;
      if (second && isBetterCandidate(secondVerdict, verdict)) {
        result = second;
        verdict = secondVerdict;
      }
    }
    if (verdict) logger.info({ jobId: job.id, pass: verdict.pass, problems: verdict.problems, likeness: verdict.likeness }, "Photo quality");

    const image = await toDeliveryImage(result.image);
    const storageKey = mediaKey(job.userId, "photo", randomUUID(), image.extension);
    await putObject(storageKey, image.buffer, image.contentType);

    const previousPhotoId = moment.photoAssetId;
    await prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: {
          userId: job.userId,
          kind: "GENERATED_PHOTO",
          storageKey,
          contentType: image.contentType,
          byteSize: image.buffer.length,
          width: image.width,
          height: image.height
        }
      });
      await tx.moment.update({ where: { id: moment.id }, data: { photoAssetId: asset.id, status: "PHOTO_READY" } });
      await tx.generationJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          outputAssetId: asset.id,
          provider: provider.name,
          ...qaFields(verdict, candidates),
          finishedAt: new Date(),
          lockedBy: null,
          errorCode: null,
          errorMessage: null
        }
      });
    });

    // A regenerated photo replaces the previous one; remove the old file.
    if (previousPhotoId) {
      const previous = await prisma.mediaAsset.delete({ where: { id: previousPhotoId } }).catch(() => null);
      if (previous) await deleteObjects([previous.storageKey]).catch(() => undefined);
    }

    logger.info({ jobId: job.id, momentId: moment.id, provider: provider.name }, "Photo generated");
    void recordStat("photo.generated", { dimension: moment.period });
    void recordStat("photo.duration_ms", { dimension: moment.period, by: Date.now() - startedAt });
    // The story film (once all frames are done) and master films with this frame are made again.
    await onMomentPhotoReady(moment.id, { changed: true }).catch((error: unknown) =>
      logger.error({ err: error, momentId: moment.id }, "Films not queued after the photo")
    );
  } catch (error) {
    const retryable = error instanceof ProviderError ? error.retryable : true;
    const code = error instanceof ProviderError ? error.code : "INTERNAL_ERROR";
    const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
    logger.error({ jobId: job.id, code, attempt: job.attempts, err: error }, "Photo generation failed");

    if (retryable && job.attempts < job.maxAttempts) {
      await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          status: "QUEUED",
          runAfter: new Date(Date.now() + nextRetryDelay(error, job.attempts)),
          lockedBy: null,
          lockedAt: null,
          errorCode: code,
          errorMessage: message
        }
      });
      return;
    }

    await prisma.$transaction([
      prisma.generationJob.update({
        where: { id: job.id },
        data: { status: "FAILED", finishedAt: new Date(), lockedBy: null, errorCode: code, errorMessage: message }
      }),
      prisma.moment.update({
        where: { id: moment.id },
        data: { status: moment.photoAssetId ? "PHOTO_READY" : "FAILED" }
      })
    ]);
    void recordStat("photo.failed", { dimension: code });
    // The photo did not change, but the story may now be complete (its other frames are done).
    await onMomentPhotoReady(moment.id, { changed: false }).catch((error: unknown) =>
      logger.error({ err: error, momentId: moment.id }, "Story film not queued after a failed photo")
    );
  }
}

/** Removes files and all rows of accounts the users deleted. */
export async function purgeDeletedAccounts(logger: Logger, batchSize = 20): Promise<number> {
  const users = await prisma.user.findMany({
    where: { deletedAt: { not: null } },
    select: { id: true, mediaAssets: { select: { storageKey: true } } },
    take: batchSize
  });

  for (const user of users) {
    // Shared photos of other people that show this user are removed and made again without them; the user's own
    // shared photo also leaves the master films of the friends on it.
    await leaveAllSharedMoments(user.id, logger);
    const owned = await prisma.sharedMoment.findUnique({ where: { ownerId: user.id }, select: { id: true } });
    const filmKeys = owned ? await prisma.$transaction((tx) => onSharedMomentDeleted(tx, owned.id)) : [];
    await deleteObjects([...user.mediaAssets.map((asset) => asset.storageKey), ...filmKeys]);
    await prisma.$transaction([
      prisma.generationJob.deleteMany({ where: { userId: user.id } }),
      prisma.sharedMoment.deleteMany({ where: { ownerId: user.id } }),
      prisma.shareLink.deleteMany({ where: { userId: user.id } }),
      prisma.film.deleteMany({ where: { userId: user.id } }),
      prisma.moment.deleteMany({ where: { userId: user.id } }),
      prisma.story.deleteMany({ where: { userId: user.id } }),
      prisma.agedPortrait.deleteMany({ where: { userId: user.id } }),
      prisma.mediaAsset.deleteMany({ where: { userId: user.id } }),
      prisma.user.delete({ where: { id: user.id } })
    ]);
    logger.info({ files: user.mediaAssets.length }, "Deleted account purged");
  }
  return users.length;
}
