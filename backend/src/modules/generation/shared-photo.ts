import { randomUUID } from "node:crypto";

import { findAnyScene, getAge, sharedPhotoAge } from "@sffl/shared";

import { getEnv } from "../../config/env.js";
import { toDeliveryImage } from "../../lib/images.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { deleteObjects, getObject, mediaKey, putObject } from "../../lib/storage.js";
import { onSharedPhotoReady } from "../films/data.js";
import { sharedPhotoReadyMessage } from "../shared/emails.js";
import { sceneTitle } from "../shared/service.js";
import { weakestScore } from "./likeness.js";
import { ensureAgedPortrait, ensureFaceTraits } from "./past-moment.js";
import { getPackshotFor } from "./product-reference.js";
import { buildSharedPhotoPrompt } from "./prompt.js";
import { isOutOfAttempts, saveOrRemove, workerLostError } from "./job-runs.js";
import { ProviderError, type AiProvider } from "./providers/index.js";
import type { GeneratedImage, ImageInput } from "./providers/types.js";
import { groupQualityVerdict, isBetterCandidate, likenessVerdict, qaFields, type Verdict } from "./quality.js";
import { nextRetryDelay } from "./retry.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

const personSelect = {
  id: true,
  email: true,
  locale: true,
  birthMonth: true,
  birthYear: true,
  deletedAt: true
} as const;

async function finishJob(jobId: string, status: "CANCELED", errorCode: string) {
  await prisma.generationJob.update({
    where: { id: jobId },
    data: { status, finishedAt: new Date(), lockedBy: null, errorCode }
  });
}

/**
 * One photo with the owner and every friend who accepted: everyone at their own age for Danas, everyone at the same
 * chosen age for Juče and Jednog dana.
 */
export async function processSharedPhotoJob(jobId: string, provider: AiProvider, logger: Logger): Promise<void> {
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    include: {
      sharedMoment: {
        include: {
          scene: { include: { translations: true } },
          owner: { select: personSelect },
          participants: { orderBy: { joinedAt: "asc" }, include: { user: { select: personSelect } } }
        }
      }
    }
  });

  const moment = job.sharedMoment;
  if (!moment || moment.owner.deletedAt) {
    await finishJob(job.id, "CANCELED", "INVALID_JOB");
    return;
  }
  const friends = moment.participants.map((participant) => participant.user).filter((user) => !user.deletedAt);
  if (friends.length === 0) {
    await finishJob(job.id, "CANCELED", "NO_FRIENDS");
    await prisma.sharedMoment.update({ where: { id: moment.id }, data: { status: "WAITING" } });
    return;
  }

  try {
    if (isOutOfAttempts(job)) throw workerLostError();
    // Owner first, then friends in the order they joined; a friend without a usable photo is left out.
    // For YESTERDAY each person's reference is their portrait at the age on the photo (same two-step idea as
    // single past moments); for TODAY and SOMEDAY it is today's photo.
    const portraits = moment.period === "YESTERDAY";
    const model = provider.name === "mock" ? "mock" : getEnv().GEMINI_IMAGE_MODEL;
    const people: { id: string; currentAge: number; targetAge: number; reference: ImageInput }[] = [];
    for (const person of [moment.owner, ...friends]) {
      const asset = await prisma.mediaAsset.findFirst({
        where: { userId: person.id, kind: "SOURCE_PHOTO", deletedAt: null },
        orderBy: { createdAt: "desc" }
      });
      if (!asset) {
        if (person.id === moment.owner.id) throw new ProviderError("NO_SOURCE_PHOTO", false);
        logger.info({ jobId: job.id }, "Friend without a source photo left out of the shared photo");
        continue;
      }
      const currentAge = getAge({ month: person.birthMonth, year: person.birthYear });
      const targetAge = sharedPhotoAge(moment.period, currentAge, moment.targetAge) ?? currentAge;
      const photo = { data: await getObject(asset.storageKey), mimeType: asset.contentType };
      let reference: ImageInput = photo;
      if (portraits) {
        const traits = await ensureFaceTraits(provider, asset, photo);
        reference = await ensureAgedPortrait({ provider, model, source: asset, image: photo, targetAge, currentAge, traits });
      }
      people.push({ id: person.id, currentAge, targetAge, reference });
    }
    const [first, ...others] = people;
    if (!first || others.length === 0) throw new ProviderError("NO_FRIEND_PHOTOS", false);

    const env = getEnv();
    const packshot = await getPackshotFor(moment.period, {
      current: env.PRODUCT_REFERENCE_IMAGE,
      past: env.PRODUCT_REFERENCE_IMAGE_PAST
    });
    const productImage = packshot.image;
    const catalogScene = findAnyScene(moment.sceneId);
    const title = sceneTitle(moment.scene, "sr");
    const prompt = buildSharedPhotoPrompt({
      scenePrompt: moment.scene.aiPrompt ?? catalogScene?.prompt ?? moment.sceneId,
      territory: moment.scene.territory,
      moment: catalogScene && "moment" in catalogScene ? catalogScene.moment : undefined,
      gag: catalogScene && "gag" in catalogScene ? catalogScene.gag : undefined,
      pastPackshot: packshot.past,
      period: moment.period,
      people: people.map(({ currentAge, targetAge }) => ({ currentAge, targetAge })),
      portraitReferences: portraits,
      productReference: Boolean(productImage),
      productPlacement: catalogScene?.productPlacement
    });

    const generate = () =>
      provider.generatePhoto({
        sourceImage: first.reference.data,
        sourceMimeType: first.reference.mimeType,
        personReferences: others.map((person) => person.reference),
        productImage,
        prompt,
        label: { sceneTitle: title, targetAge: first.targetAge, period: moment.period }
      });
    // A portrait already shows the age on the photo; today's photo is compared across the years.
    const score = async (image: GeneratedImage) =>
      weakestScore(
        await Promise.all(
          people.map((person) =>
            provider
              .rateLikeness({
                reference: person.reference,
                generated: { data: image.image, mimeType: image.mimeType },
                targetAge: person.targetAge,
                currentAge: portraits ? person.targetAge : person.currentAge,
                group: true
              })
              .catch(() => null)
          )
        )
      );

    // Likeness of everyone, plus the group check (PHOTO_QA_CHECK): right number of people, distinct faces, ages,
    // hands and packaging.
    const evaluate = async (candidate: GeneratedImage): Promise<Verdict | null> => {
      const likeness = await score(candidate);
      if (!env.PHOTO_QA_CHECK) return likenessVerdict(likeness);
      const report = await provider
        .checkGroupQuality({
          generated: { data: candidate.image, mimeType: candidate.mimeType },
          people: people.length,
          ages: people.map((person) => person.targetAge),
          period: moment.period,
          product: productImage
        })
        .catch(() => null);
      return report
        ? groupQualityVerdict(report, { people: people.length, productExpected: Boolean(productImage), likeness })
        : likenessVerdict(likeness);
    };

    let result = await generate();
    let verdict = await evaluate(result);
    let candidates = 1;
    if (verdict && !verdict.pass) {
      logger.info({ jobId: job.id, problems: verdict.problems, likeness: verdict.likeness }, "Shared photo failed the quality check, generating another candidate");
      for (const problem of verdict.problems) void recordStat("shared_photo.qa_failed", { dimension: problem });
      void recordStat("shared_photo.second_candidate");
      const second = await generate().catch(() => null);
      if (second) candidates = 2;
      const secondVerdict = second ? await evaluate(second) : null;
      if (second && isBetterCandidate(secondVerdict, verdict)) {
        result = second;
        verdict = secondVerdict;
      }
    }
    if (verdict) logger.info({ jobId: job.id, pass: verdict.pass, problems: verdict.problems, likeness: verdict.likeness }, "Shared photo quality");

    const image = await toDeliveryImage(result.image);
    const storageKey = mediaKey(moment.ownerId, "photo", randomUUID(), image.extension);
    await putObject(storageKey, image.buffer, image.contentType);

    // A newer photo (someone joined or the owner asked again) was started meanwhile: it wins, this one is dropped.
    const newerRun = await prisma.generationJob.count({
      where: {
        sharedMomentId: moment.id,
        type: "SHARED_PHOTO",
        id: { not: job.id },
        createdAt: { gt: job.createdAt },
        status: { in: ["QUEUED", "IN_PROGRESS", "SUCCEEDED"] }
      }
    });
    if (newerRun > 0) {
      await deleteObjects([storageKey]).catch(() => undefined);
      await finishJob(job.id, "CANCELED", "SUPERSEDED");
      return;
    }

    // Someone may have left while the photo was being made; their face must not be shown.
    const stillThere = await prisma.sharedParticipant.count({
      where: { sharedMomentId: moment.id, userId: { in: others.map((person) => person.id) } }
    });
    const momentNow = await prisma.sharedMoment.findUnique({ where: { id: moment.id }, select: { photoAssetId: true } });
    if (!momentNow || stillThere < others.length) {
      await deleteObjects([storageKey]).catch(() => undefined);
      await finishJob(job.id, "CANCELED", "PARTICIPANTS_CHANGED");
      return;
    }

    await saveOrRemove(storageKey, () => prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: {
          userId: moment.ownerId,
          kind: "GENERATED_PHOTO",
          storageKey,
          contentType: image.contentType,
          byteSize: image.buffer.length,
          width: image.width,
          height: image.height
        }
      });
      await tx.sharedMoment.update({ where: { id: moment.id }, data: { photoAssetId: asset.id, status: "PHOTO_READY" } });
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
    }));

    if (momentNow.photoAssetId) {
      const previous = await prisma.mediaAsset.delete({ where: { id: momentNow.photoAssetId } }).catch(() => null);
      if (previous) await deleteObjects([previous.storageKey]).catch(() => undefined);
    }
    logger.info({ jobId: job.id, sharedMomentId: moment.id, people: people.length }, "Shared photo generated");
    void recordStat("shared_photo.generated");
    // The group film and master films with this photo are made again.
    await onSharedPhotoReady(moment.id).catch((error: unknown) =>
      logger.error({ err: error, sharedMomentId: moment.id }, "Films not queued after the shared photo")
    );

    // Tell everyone on the photo, unless a newer photo with more friends is already queued.
    const newer = await prisma.generationJob.count({ where: { sharedMomentId: moment.id, status: "QUEUED" } });
    if (newer === 0) {
      // Shared photos and group films live on "Moji ljudi", for the owner and for the friends on them.
      const link = `${getEnv().APP_URL}/people`;
      for (const person of [moment.owner, ...friends].filter((user) => people.some((p) => p.id === user.id))) {
        await sendMail(sharedPhotoReadyMessage(person.locale, person.email, link, sceneTitle(moment.scene, person.locale)), logger);
      }
    }
  } catch (error) {
    const retryable = error instanceof ProviderError ? error.retryable : true;
    const code = error instanceof ProviderError ? error.code : "INTERNAL_ERROR";
    const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
    logger.error({ jobId: job.id, code, attempt: job.attempts, err: error }, "Shared photo generation failed");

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

    const current = await prisma.sharedMoment.findUnique({ where: { id: moment.id }, select: { photoAssetId: true } });
    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), lockedBy: null, errorCode: code, errorMessage: message }
    });
    void recordStat("shared_photo.failed", { dimension: code });
    if (current) {
      await prisma.sharedMoment.update({
        where: { id: moment.id },
        data: { status: current.photoAssetId ? "PHOTO_READY" : "FAILED" }
      });
    }
  }
}
